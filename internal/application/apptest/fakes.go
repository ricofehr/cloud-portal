// Package apptest provides fakes of the application ports for tests.
package apptest

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"time"

	"github.com/ricofehr/cloud-portal/internal/application"
	"github.com/ricofehr/cloud-portal/internal/domain"
)

// Clock is a clock tests move by hand.
type Clock struct {
	mu  sync.Mutex
	now time.Time
}

// NewClock returns a clock set at a fixed instant.
func NewClock() *Clock {
	return &Clock{now: time.Date(2030, 1, 1, 12, 0, 0, 0, time.UTC)}
}

// Now tells the clock's time.
func (c *Clock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.now
}

// Advance moves the clock forward.
func (c *Clock) Advance(d time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.now = c.now.Add(d)
}

// Provider is a fake identity provider that vouches for one person.
type Provider struct {
	mu          sync.Mutex
	Identity    domain.Identity
	ExchangeErr error
	RefreshErr  error
	Unavailable bool
	// RefreshGate, when set, blocks Refresh until it is closed.
	RefreshGate chan struct{}
	refreshes   int
	lastNonce   string
	// current is the only refresh token the provider still accepts: it rotates them.
	current string
}

// NewProvider returns a provider vouching for a sample person.
func NewProvider() *Provider {
	return &Provider{Identity: domain.Identity{Subject: "subject-1", Name: "Ada Example", Email: "ada@example.com"}}
}

// AuthCodeURL returns a recognisable sign-in address.
func (p *Provider) AuthCodeURL(state, nonce, _ string) (string, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.Unavailable {
		return "", domain.ErrProviderUnavailable
	}
	p.lastNonce = nonce
	return "https://idp.example.com/auth?state=" + state, nil
}

// Exchange accepts any code unless ExchangeErr is set or the nonce is not the one last issued.
func (p *Provider) Exchange(_ context.Context, _, _, nonce string) (application.ProviderTokens, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.ExchangeErr != nil {
		return application.ProviderTokens{}, p.ExchangeErr
	}
	if nonce != p.lastNonce {
		return application.ProviderTokens{}, errors.New("nonce mismatch")
	}
	p.current = "refresh-token-0"
	return application.ProviderTokens{Identity: p.Identity, IDToken: "id-token-0", RefreshToken: p.current}, nil
}

// Refresh issues a new ID token unless RefreshErr is set.
func (p *Provider) Refresh(_ context.Context, refreshToken string) (application.ProviderTokens, error) {
	if p.RefreshGate != nil {
		<-p.RefreshGate
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	p.refreshes++
	if p.RefreshErr != nil {
		return application.ProviderTokens{}, p.RefreshErr
	}
	if refreshToken != p.current {
		return application.ProviderTokens{}, errors.New("refresh token already used")
	}
	p.current = fmt.Sprintf("refresh-token-%d", p.refreshes)
	return application.ProviderTokens{
		Identity:     p.Identity,
		IDToken:      fmt.Sprintf("id-token-%d", p.refreshes),
		RefreshToken: p.current,
	}, nil
}

// EndSessionURL returns a recognisable logout address.
func (p *Provider) EndSessionURL(returnTo string) string {
	return "https://idp.example.com/logout?to=" + returnTo
}

// Refreshes tells how many times Refresh ran.
func (p *Provider) Refreshes() int {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.refreshes
}

// Exchanger is a fake platform token exchange.
type Exchanger struct {
	mu        sync.Mutex
	Clock     *Clock
	Err       error
	exchanges int
}

// Exchange issues a numbered access token valid for one hour unless Err is set.
func (e *Exchanger) Exchange(_ context.Context, _ string) (application.PlatformToken, error) {
	e.mu.Lock()
	defer e.mu.Unlock()
	if e.Err != nil {
		return application.PlatformToken{}, e.Err
	}
	e.exchanges++
	return application.PlatformToken{
		AccessToken: fmt.Sprintf("platform-token-%d", e.exchanges),
		Expiry:      e.Clock.Now().Add(time.Hour),
	}, nil
}

// SetErr makes the following exchanges fail.
func (e *Exchanger) SetErr(err error) {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.Err = err
}
