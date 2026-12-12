// Package domain holds the portal's own notions: who is signed in and what a session carries.
package domain

import (
	"errors"
	"time"
)

var (
	// ErrSignInRejected means a sign-in attempt could not be tied to a request the portal
	// issued, or the identity provider's answer failed verification.
	ErrSignInRejected = errors.New("sign-in rejected")
	// ErrIdentityNotAccepted means the platform refused to exchange the person's identity.
	ErrIdentityNotAccepted = errors.New("identity not accepted by the platform")
	// ErrIdentityRevoked means the identity provider no longer vouches for the person.
	ErrIdentityRevoked = errors.New("identity revoked at the provider")
	// ErrNoSession means there is no valid session: unknown, expired or ended.
	ErrNoSession = errors.New("no valid session")
	// ErrProviderUnavailable means the identity provider's metadata is not loaded yet.
	ErrProviderUnavailable = errors.New("identity provider unavailable")
	// ErrTooManySignIns means too many sign-ins are under way to start another one.
	ErrTooManySignIns = errors.New("too many sign-ins under way")
)

// Identity is the person the identity provider vouched for.
type Identity struct {
	Subject string
	Name    string
	Email   string
}

// Session is a signed-in person and the credentials held for them on the server.
type Session struct {
	ID                string
	Identity          Identity
	RefreshToken      string
	AccessToken       string
	AccessTokenExpiry time.Time
	CreatedAt         time.Time
	LastUsedAt        time.Time
}

// Lifetimes bound how long a session lasts.
type Lifetimes struct {
	Idle     time.Duration
	Absolute time.Duration
}

// Expired reports whether the session outlived either lifetime at the given instant.
func (s Session) Expired(now time.Time, l Lifetimes) bool {
	return now.Sub(s.CreatedAt) >= l.Absolute || now.Sub(s.LastUsedAt) >= l.Idle
}

// PendingSignIn is a sign-in the portal started and is waiting to see come back.
type PendingSignIn struct {
	Nonce     string
	Verifier  string
	ReturnTo  string
	StartedAt time.Time
}
