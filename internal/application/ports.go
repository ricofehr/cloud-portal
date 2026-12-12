// Package application holds the portal's use cases and the ports they need.
package application

import (
	"context"
	"time"

	"github.com/ricofehr/cloud-portal/internal/domain"
)

// ProviderTokens is what the identity provider returns for a person.
type ProviderTokens struct {
	Identity     domain.Identity
	IDToken      string
	RefreshToken string
}

// PlatformToken is the access token the platform issued for a person.
type PlatformToken struct {
	AccessToken string
	Expiry      time.Time
}

// IdentityProvider is the OpenID Connect provider people sign in with.
type IdentityProvider interface {
	// AuthCodeURL returns where to send the browser to sign in.
	AuthCodeURL(state, nonce, verifier string) (string, error)
	// Exchange redeems an authorization code and verifies the ID token against the nonce.
	Exchange(ctx context.Context, code, verifier, nonce string) (ProviderTokens, error)
	// Refresh asks the provider to vouch for the person again. It answers
	// domain.ErrIdentityRevoked when the provider refuses, and any other error when the provider
	// could not be asked.
	Refresh(ctx context.Context, refreshToken string) (ProviderTokens, error)
	// EndSessionURL returns where to send the browser to end the provider session. The address
	// carries no token: it ends up in the browser's history.
	EndSessionURL(returnTo string) string
}

// TokenExchanger turns a person's ID token into a platform access token. It answers
// domain.ErrIdentityNotAccepted when the platform refuses the identity.
type TokenExchanger interface {
	Exchange(ctx context.Context, idToken string) (PlatformToken, error)
}

// SessionStore keeps sessions on the server.
type SessionStore interface {
	Save(session domain.Session)
	Get(id string) (domain.Session, bool)
	// Update applies fn to the stored session atomically; it reports whether the session exists.
	Update(id string, fn func(*domain.Session)) bool
	Delete(id string)
	// Purge deletes every session for which expired answers true.
	Purge(expired func(domain.Session) bool)
}

// PendingStore keeps the sign-ins that are under way.
type PendingStore interface {
	// Put remembers a sign-in; it reports false when the store is full.
	Put(state string, pending domain.PendingSignIn) bool
	// Take returns the pending sign-in and forgets it, so a state works once.
	Take(state string) (domain.PendingSignIn, bool)
	Purge(expired func(domain.PendingSignIn) bool)
}

// Clock tells the time.
type Clock func() time.Time
