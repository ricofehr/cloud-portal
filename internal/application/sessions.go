package application

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"net/url"
	"strings"
	"time"

	"golang.org/x/sync/singleflight"

	"github.com/ricofehr/cloud-portal/internal/domain"
)

const (
	// pendingLifetime is how long a person has to complete a sign-in at the provider.
	pendingLifetime = 10 * time.Minute
	// renewalMargin is how long before expiry an access token is renewed.
	renewalMargin = time.Minute
	homePath      = "/"
	// maxReturnTo bounds the return address kept for a sign-in nobody is authenticated for yet.
	maxReturnTo = 2048
)

// Sessions signs people in and out and keeps their platform credential valid.
type Sessions struct {
	provider  IdentityProvider
	exchanger TokenExchanger
	sessions  SessionStore
	pending   PendingStore
	clock     Clock
	lifetimes domain.Lifetimes
	renewals  singleflight.Group
}

// NewSessions assembles the use cases.
func NewSessions(
	provider IdentityProvider,
	exchanger TokenExchanger,
	sessions SessionStore,
	pending PendingStore,
	clock Clock,
	lifetimes domain.Lifetimes,
) *Sessions {
	return &Sessions{
		provider:  provider,
		exchanger: exchanger,
		sessions:  sessions,
		pending:   pending,
		clock:     clock,
		lifetimes: lifetimes,
	}
}

// BeginSignIn starts a sign-in and returns the provider address to send the browser to, with
// the state that ties the answer to this browser.
func (s *Sessions) BeginSignIn(returnTo string) (redirectURL, state string, err error) {
	state = randomToken()
	pending := domain.PendingSignIn{
		Nonce:     randomToken(),
		Verifier:  randomToken(),
		ReturnTo:  consolePath(returnTo),
		StartedAt: s.clock(),
	}
	redirectURL, err = s.provider.AuthCodeURL(state, pending.Nonce, pending.Verifier)
	if err != nil {
		return "", "", err
	}
	if !s.pending.Put(state, pending) {
		return "", "", domain.ErrTooManySignIns
	}
	return redirectURL, state, nil
}

// CompleteSignIn redeems the provider's answer and opens a session. It returns the console path
// the person asked for.
func (s *Sessions) CompleteSignIn(ctx context.Context, state, code string) (domain.Session, string, error) {
	pending, ok := s.pending.Take(state)
	if !ok || s.clock().Sub(pending.StartedAt) >= pendingLifetime {
		return domain.Session{}, "", domain.ErrSignInRejected
	}
	tokens, err := s.provider.Exchange(ctx, code, pending.Verifier, pending.Nonce)
	if err != nil {
		return domain.Session{}, "", fmt.Errorf("%w: %w", domain.ErrSignInRejected, err)
	}
	platform, err := s.exchanger.Exchange(ctx, tokens.IDToken)
	if err != nil {
		return domain.Session{}, "", err
	}
	now := s.clock()
	session := domain.Session{
		ID:                randomToken(),
		Identity:          tokens.Identity,
		RefreshToken:      tokens.RefreshToken,
		AccessToken:       platform.AccessToken,
		AccessTokenExpiry: platform.Expiry,
		CreatedAt:         now,
		LastUsedAt:        now,
	}
	s.sessions.Save(session)
	return session, pending.ReturnTo, nil
}

// Identity returns who the session belongs to and records that the session was used.
func (s *Sessions) Identity(id string) (domain.Identity, error) {
	session, err := s.use(id)
	if err != nil {
		return domain.Identity{}, err
	}
	return session.Identity, nil
}

// AccessToken returns a platform access token that is valid for at least the renewal margin,
// renewing it through the identity provider when needed. The session ends when the provider or
// the platform refuses the renewal; when one of them could not be reached, the call fails and
// the session is kept for the next attempt.
func (s *Sessions) AccessToken(ctx context.Context, id string) (string, error) {
	session, err := s.use(id)
	if err != nil {
		return "", err
	}
	if session.AccessTokenExpiry.Sub(s.clock()) > renewalMargin {
		return session.AccessToken, nil
	}
	token, err, _ := s.renewals.Do(id, func() (any, error) {
		return s.renewIfDue(context.WithoutCancel(ctx), id)
	})
	switch {
	case err == nil:
		return token.(string), nil
	case errors.Is(err, domain.ErrNoSession) || !session.AccessTokenExpiry.After(s.clock()):
		return "", err
	default:
		// The renewal could not be done, but the token in hand is still good for a moment.
		return session.AccessToken, nil
	}
}

// SignOut ends the session and returns where to send the browser to end the provider session.
func (s *Sessions) SignOut(id, returnTo string) string {
	_, ok := s.sessions.Get(id)
	s.sessions.Delete(id)
	if !ok {
		return returnTo
	}
	return s.provider.EndSessionURL(returnTo)
}

// Sweep forgets expired sessions and abandoned sign-ins.
func (s *Sessions) Sweep() {
	now := s.clock()
	s.sessions.Purge(func(session domain.Session) bool {
		return session.Expired(now, s.lifetimes)
	})
	s.pending.Purge(func(pending domain.PendingSignIn) bool {
		return now.Sub(pending.StartedAt) >= pendingLifetime
	})
}

func (s *Sessions) use(id string) (domain.Session, error) {
	now := s.clock()
	session, ok := s.sessions.Get(id)
	if !ok {
		return domain.Session{}, domain.ErrNoSession
	}
	if session.Expired(now, s.lifetimes) {
		s.sessions.Delete(id)
		return domain.Session{}, domain.ErrNoSession
	}
	s.sessions.Update(id, func(stored *domain.Session) { stored.LastUsedAt = now })
	return session, nil
}

// renewIfDue reads the session again once it holds the renewal: a renewal that finished between
// the caller's read and this one already rotated the refresh token, and using the old one would
// fail and end a session that is in fact valid.
func (s *Sessions) renewIfDue(ctx context.Context, id string) (string, error) {
	session, ok := s.sessions.Get(id)
	if !ok {
		return "", domain.ErrNoSession
	}
	if session.AccessTokenExpiry.Sub(s.clock()) > renewalMargin {
		return session.AccessToken, nil
	}
	return s.renew(ctx, session)
}

func (s *Sessions) renew(ctx context.Context, session domain.Session) (string, error) {
	if session.RefreshToken == "" {
		return "", s.end(session.ID, fmt.Errorf("%w: the provider issued no refresh token", domain.ErrIdentityRevoked))
	}
	tokens, err := s.provider.Refresh(ctx, session.RefreshToken)
	if err != nil {
		return "", s.failedRenewal(session.ID, err)
	}
	if tokens.Identity.Subject != session.Identity.Subject {
		return "", s.end(session.ID, fmt.Errorf("%w: the provider renewed another subject", domain.ErrIdentityRevoked))
	}
	// The provider may have rotated the refresh token: keep the new one even if the exchange
	// below cannot be completed, or the next attempt would present a token already used.
	if tokens.RefreshToken != "" {
		s.sessions.Update(session.ID, func(stored *domain.Session) { stored.RefreshToken = tokens.RefreshToken })
	}
	platform, err := s.exchanger.Exchange(ctx, tokens.IDToken)
	if err != nil {
		return "", s.failedRenewal(session.ID, err)
	}
	s.sessions.Update(session.ID, func(stored *domain.Session) {
		stored.AccessToken = platform.AccessToken
		stored.AccessTokenExpiry = platform.Expiry
	})
	return platform.AccessToken, nil
}

// failedRenewal ends the session only when the identity was refused. A provider or a platform
// that could not be reached says nothing about the person.
func (s *Sessions) failedRenewal(id string, cause error) error {
	if errors.Is(cause, domain.ErrIdentityRevoked) || errors.Is(cause, domain.ErrIdentityNotAccepted) {
		return s.end(id, cause)
	}
	return fmt.Errorf("renewing the platform credential: %w", cause)
}

func (s *Sessions) end(id string, cause error) error {
	s.sessions.Delete(id)
	return errors.Join(domain.ErrNoSession, cause)
}

// consolePath keeps a return address only when it is a path of the console itself.
func consolePath(returnTo string) string {
	if len(returnTo) > maxReturnTo || !strings.HasPrefix(returnTo, "/") ||
		strings.HasPrefix(returnTo, "//") || strings.Contains(returnTo, `\`) {
		return homePath
	}
	parsed, err := url.Parse(returnTo)
	if err != nil || parsed.IsAbs() || parsed.Host != "" {
		return homePath
	}
	return returnTo
}

func randomToken() string {
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		panic(fmt.Sprintf("reading random bytes: %v", err))
	}
	return base64.RawURLEncoding.EncodeToString(raw)
}
