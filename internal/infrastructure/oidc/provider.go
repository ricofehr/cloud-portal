// Package oidc signs people in through an OpenID Connect provider.
package oidc

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"sync/atomic"

	gooidc "github.com/coreos/go-oidc/v3/oidc"
	"golang.org/x/oauth2"

	"github.com/ricofehr/cloud-portal/internal/application"
	"github.com/ricofehr/cloud-portal/internal/domain"
)

// Config names the provider and the portal's client at it.
type Config struct {
	IssuerURL    string
	ClientID     string
	ClientSecret string
	RedirectURL  string
}

// Provider is an application.IdentityProvider. Its metadata is loaded by Load, which may be
// retried; until it succeeds every call answers domain.ErrProviderUnavailable.
type Provider struct {
	config Config
	client *http.Client
	loaded atomic.Pointer[metadata]
}

type metadata struct {
	oauth      oauth2.Config
	verifier   *gooidc.IDTokenVerifier
	endSession string
}

// New returns a provider that has not loaded its metadata yet.
func New(config Config, client *http.Client) *Provider {
	return &Provider{config: config, client: client}
}

// Load fetches the provider's metadata and signing keys location.
func (p *Provider) Load(ctx context.Context) error {
	discovered, err := gooidc.NewProvider(p.withClient(ctx), p.config.IssuerURL)
	if err != nil {
		return fmt.Errorf("loading the identity provider metadata: %w", err)
	}
	var extra struct {
		EndSession string `json:"end_session_endpoint"`
	}
	if err := discovered.Claims(&extra); err != nil {
		return fmt.Errorf("reading the identity provider metadata: %w", err)
	}
	p.loaded.Store(&metadata{
		oauth: oauth2.Config{
			ClientID:     p.config.ClientID,
			ClientSecret: p.config.ClientSecret,
			Endpoint:     discovered.Endpoint(),
			RedirectURL:  p.config.RedirectURL,
			Scopes:       []string{gooidc.ScopeOpenID, "profile", "email"},
		},
		verifier:   discovered.Verifier(&gooidc.Config{ClientID: p.config.ClientID}),
		endSession: extra.EndSession,
	})
	return nil
}

// Ready reports whether the metadata is loaded.
func (p *Provider) Ready() bool {
	return p.loaded.Load() != nil
}

// AuthCodeURL returns the provider's sign-in address for an authorization code flow with PKCE.
func (p *Provider) AuthCodeURL(state, nonce, verifier string) (string, error) {
	meta := p.loaded.Load()
	if meta == nil {
		return "", domain.ErrProviderUnavailable
	}
	return meta.oauth.AuthCodeURL(state, gooidc.Nonce(nonce), oauth2.S256ChallengeOption(verifier)), nil
}

// Exchange redeems an authorization code and verifies the ID token, including its nonce.
func (p *Provider) Exchange(ctx context.Context, code, verifier, nonce string) (application.ProviderTokens, error) {
	meta := p.loaded.Load()
	if meta == nil {
		return application.ProviderTokens{}, domain.ErrProviderUnavailable
	}
	token, err := meta.oauth.Exchange(p.withClient(ctx), code, oauth2.VerifierOption(verifier))
	if err != nil {
		return application.ProviderTokens{}, fmt.Errorf("redeeming the authorization code: %w", err)
	}
	return p.verified(ctx, meta, token, func(idToken *gooidc.IDToken) error {
		if idToken.Nonce != nonce {
			return errors.New("the ID token nonce does not match the sign-in request")
		}
		return nil
	})
}

// Refresh obtains a new ID token from a refresh token.
func (p *Provider) Refresh(ctx context.Context, refreshToken string) (application.ProviderTokens, error) {
	meta := p.loaded.Load()
	if meta == nil {
		return application.ProviderTokens{}, domain.ErrProviderUnavailable
	}
	source := meta.oauth.TokenSource(p.withClient(ctx), &oauth2.Token{RefreshToken: refreshToken})
	token, err := source.Token()
	if err != nil {
		return application.ProviderTokens{}, refreshFailure(err)
	}
	tokens, err := p.verified(ctx, meta, token, func(*gooidc.IDToken) error { return nil })
	if err != nil {
		return application.ProviderTokens{}, refreshFailure(err)
	}
	return tokens, nil
}

// refreshFailure tells a provider that could not answer from one that no longer vouches for
// the person. Only what is known to be temporary keeps the session: a failed connection, a
// server error, a rate limit. Anything else, such as a refused refresh token or an answer that
// does not verify, counts as a revoked identity.
func refreshFailure(err error) error {
	var answered *oauth2.RetrieveError
	if errors.As(err, &answered) && answered.Response != nil {
		if temporaryStatus(answered.Response.StatusCode) {
			return fmt.Errorf("refreshing the identity: provider answered %d", answered.Response.StatusCode)
		}
		return fmt.Errorf("%w: %s", domain.ErrIdentityRevoked, answered.ErrorCode)
	}
	var unreachable *url.Error
	if errors.As(err, &unreachable) {
		return fmt.Errorf("refreshing the identity: %w", err)
	}
	return fmt.Errorf("%w: %w", domain.ErrIdentityRevoked, err)
}

func temporaryStatus(code int) bool {
	return code >= 500 || code == http.StatusTooManyRequests || code == http.StatusRequestTimeout
}

// EndSessionURL returns the provider's logout address, or returnTo when it has none. It names
// the client rather than hinting with the ID token, which must not reach the browser.
func (p *Provider) EndSessionURL(returnTo string) string {
	meta := p.loaded.Load()
	if meta == nil || meta.endSession == "" {
		return returnTo
	}
	endSession, err := url.Parse(meta.endSession)
	if err != nil {
		return returnTo
	}
	query := endSession.Query()
	query.Set("client_id", p.config.ClientID)
	query.Set("post_logout_redirect_uri", returnTo)
	endSession.RawQuery = query.Encode()
	return endSession.String()
}

func (p *Provider) verified(
	ctx context.Context,
	meta *metadata,
	token *oauth2.Token,
	check func(*gooidc.IDToken) error,
) (application.ProviderTokens, error) {
	raw, ok := token.Extra("id_token").(string)
	if !ok || raw == "" {
		return application.ProviderTokens{}, errors.New("the identity provider returned no ID token")
	}
	idToken, err := meta.verifier.Verify(p.withClient(ctx), raw)
	if err != nil {
		return application.ProviderTokens{}, fmt.Errorf("verifying the ID token: %w", err)
	}
	if err := check(idToken); err != nil {
		return application.ProviderTokens{}, err
	}
	var claims struct {
		Name     string `json:"name"`
		Username string `json:"preferred_username"`
		Email    string `json:"email"`
	}
	if err := idToken.Claims(&claims); err != nil {
		return application.ProviderTokens{}, fmt.Errorf("reading the ID token claims: %w", err)
	}
	name := claims.Name
	if name == "" {
		name = claims.Username
	}
	return application.ProviderTokens{
		Identity:     domain.Identity{Subject: idToken.Subject, Name: name, Email: claims.Email},
		IDToken:      raw,
		RefreshToken: token.RefreshToken,
	}, nil
}

func (p *Provider) withClient(ctx context.Context) context.Context {
	return gooidc.ClientContext(ctx, p.client)
}
