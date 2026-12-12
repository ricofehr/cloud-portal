package application_test

import (
	"context"
	"errors"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/ricofehr/cloud-portal/internal/application"
	"github.com/ricofehr/cloud-portal/internal/application/apptest"
	"github.com/ricofehr/cloud-portal/internal/domain"
	"github.com/ricofehr/cloud-portal/internal/infrastructure/memory"
)

const pendingCapacity = 3

type fixture struct {
	sessions  *application.Sessions
	provider  *apptest.Provider
	exchanger *apptest.Exchanger
	clock     *apptest.Clock
	store     *memory.Sessions
}

func newFixture() *fixture {
	clock := apptest.NewClock()
	f := &fixture{
		provider:  apptest.NewProvider(),
		exchanger: &apptest.Exchanger{Clock: clock},
		clock:     clock,
		store:     memory.NewSessions(),
	}
	f.sessions = application.NewSessions(
		f.provider, f.exchanger, f.store, memory.NewPending(pendingCapacity), clock.Now,
		domain.Lifetimes{Idle: 2 * time.Hour, Absolute: 8 * time.Hour},
	)
	return f
}

func (f *fixture) signIn(t *testing.T, returnTo string) (domain.Session, string) {
	t.Helper()
	_, state, err := f.sessions.BeginSignIn(returnTo)
	if err != nil {
		t.Fatalf("BeginSignIn: %v", err)
	}
	session, path, err := f.sessions.CompleteSignIn(context.Background(), state, "code")
	if err != nil {
		t.Fatalf("CompleteSignIn: %v", err)
	}
	return session, path
}

func TestSignInOpensASessionAndReturnsToTheRequestedPage(t *testing.T) {
	f := newFixture()

	redirect, state, err := f.sessions.BeginSignIn("/iam?project=demo")
	if err != nil {
		t.Fatalf("BeginSignIn: %v", err)
	}
	parsed, err := url.Parse(redirect)
	if err != nil || parsed.Query().Get("state") != state {
		t.Fatalf("redirect %q does not carry the state", redirect)
	}

	session, returnTo, err := f.sessions.CompleteSignIn(context.Background(), state, "code")
	if err != nil {
		t.Fatalf("CompleteSignIn: %v", err)
	}
	if returnTo != "/iam?project=demo" {
		t.Errorf("returnTo = %q", returnTo)
	}
	if session.Identity.Email != "ada@example.com" || session.AccessToken != "platform-token-1" {
		t.Errorf("unexpected session: %+v", session.Identity)
	}
	if _, ok := f.store.Get(session.ID); !ok {
		t.Error("session was not stored")
	}
}

func TestSignInRejectsAStateItDidNotIssueOrAlreadyUsed(t *testing.T) {
	f := newFixture()

	if _, _, err := f.sessions.CompleteSignIn(context.Background(), "forged", "code"); !errors.Is(err, domain.ErrSignInRejected) {
		t.Errorf("forged state: got %v", err)
	}

	_, state, _ := f.sessions.BeginSignIn("/")
	if _, _, err := f.sessions.CompleteSignIn(context.Background(), state, "code"); err != nil {
		t.Fatalf("first use: %v", err)
	}
	if _, _, err := f.sessions.CompleteSignIn(context.Background(), state, "code"); !errors.Is(err, domain.ErrSignInRejected) {
		t.Errorf("second use: got %v", err)
	}
}

func TestSignInRejectsAnAbandonedRequest(t *testing.T) {
	f := newFixture()
	_, state, _ := f.sessions.BeginSignIn("/")
	f.clock.Advance(11 * time.Minute)

	if _, _, err := f.sessions.CompleteSignIn(context.Background(), state, "code"); !errors.Is(err, domain.ErrSignInRejected) {
		t.Errorf("got %v", err)
	}
}

func TestSignInRejectsAnIDTokenThatFailsVerification(t *testing.T) {
	f := newFixture()
	f.provider.ExchangeErr = errors.New("bad signature")
	_, state, _ := f.sessions.BeginSignIn("/")

	_, _, err := f.sessions.CompleteSignIn(context.Background(), state, "code")
	if !errors.Is(err, domain.ErrSignInRejected) {
		t.Errorf("got %v", err)
	}
}

func TestSignInCreatesNoSessionWhenThePlatformRefusesTheIdentity(t *testing.T) {
	f := newFixture()
	f.exchanger.SetErr(domain.ErrIdentityNotAccepted)
	_, state, _ := f.sessions.BeginSignIn("/")

	_, _, err := f.sessions.CompleteSignIn(context.Background(), state, "code")
	if !errors.Is(err, domain.ErrIdentityNotAccepted) {
		t.Fatalf("got %v", err)
	}
	stored := 0
	f.store.Purge(func(domain.Session) bool { stored++; return false })
	if stored != 0 {
		t.Errorf("%d session(s) stored", stored)
	}
}

func TestSignInReportsAnUnavailableProvider(t *testing.T) {
	f := newFixture()
	f.provider.Unavailable = true

	if _, _, err := f.sessions.BeginSignIn("/"); !errors.Is(err, domain.ErrProviderUnavailable) {
		t.Errorf("got %v", err)
	}
}

func TestReturnAddressOutsideTheConsoleIsIgnored(t *testing.T) {
	for _, returnTo := range []string{
		"", "https://evil.example.com/", "//evil.example.com/", `/\evil.example.com`, "iam", "javascript:alert(1)",
	} {
		f := newFixture()
		if _, path := f.signIn(t, returnTo); path != "/" {
			t.Errorf("return address %q led to %q", returnTo, path)
		}
	}
}

func TestAnOverlongReturnAddressIsIgnored(t *testing.T) {
	f := newFixture()
	if _, path := f.signIn(t, "/"+strings.Repeat("a", 4096)); path != "/" {
		t.Errorf("an overlong return address was kept (%d bytes)", len(path))
	}
}

func TestSignInsUnderWayAreBounded(t *testing.T) {
	f := newFixture()
	for range pendingCapacity {
		if _, _, err := f.sessions.BeginSignIn("/"); err != nil {
			t.Fatalf("BeginSignIn: %v", err)
		}
	}
	if _, _, err := f.sessions.BeginSignIn("/"); !errors.Is(err, domain.ErrTooManySignIns) {
		t.Fatalf("got %v", err)
	}

	f.clock.Advance(11 * time.Minute)
	f.sessions.Sweep()
	if _, _, err := f.sessions.BeginSignIn("/"); err != nil {
		t.Errorf("abandoned sign-ins still hold the store: %v", err)
	}
}

func TestAccessTokenIsReusedUntilCloseToExpiry(t *testing.T) {
	f := newFixture()
	session, _ := f.signIn(t, "/")
	f.clock.Advance(58 * time.Minute)

	token, err := f.sessions.AccessToken(context.Background(), session.ID)
	if err != nil || token != "platform-token-1" {
		t.Fatalf("got %q, %v", token, err)
	}
	if f.provider.Refreshes() != 0 {
		t.Errorf("refreshed %d time(s)", f.provider.Refreshes())
	}
}

func TestAccessTokenIsRenewedBeforeExpiry(t *testing.T) {
	f := newFixture()
	session, _ := f.signIn(t, "/")
	f.clock.Advance(59*time.Minute + 30*time.Second)

	token, err := f.sessions.AccessToken(context.Background(), session.ID)
	if err != nil || token != "platform-token-2" {
		t.Fatalf("got %q, %v", token, err)
	}
	stored, _ := f.store.Get(session.ID)
	if stored.RefreshToken != "refresh-token-1" {
		t.Errorf("rotated refresh token not stored: %q", stored.RefreshToken)
	}
}

func TestFailedRenewalEndsTheSession(t *testing.T) {
	f := newFixture()
	session, _ := f.signIn(t, "/")
	f.provider.RefreshErr = domain.ErrIdentityRevoked
	f.clock.Advance(time.Hour)

	if _, err := f.sessions.AccessToken(context.Background(), session.ID); !errors.Is(err, domain.ErrNoSession) {
		t.Fatalf("got %v", err)
	}
	if _, err := f.sessions.Identity(session.ID); !errors.Is(err, domain.ErrNoSession) {
		t.Errorf("session still usable: %v", err)
	}
}

func TestRenewalRefusedByThePlatformEndsTheSession(t *testing.T) {
	f := newFixture()
	session, _ := f.signIn(t, "/")
	f.exchanger.SetErr(domain.ErrIdentityNotAccepted)
	f.clock.Advance(time.Hour)

	if _, err := f.sessions.AccessToken(context.Background(), session.ID); !errors.Is(err, domain.ErrNoSession) {
		t.Fatalf("got %v", err)
	}
}

func TestRenewalForAnotherSubjectEndsTheSession(t *testing.T) {
	f := newFixture()
	session, _ := f.signIn(t, "/")
	f.provider.Identity.Subject = "someone-else"
	f.clock.Advance(time.Hour)

	if _, err := f.sessions.AccessToken(context.Background(), session.ID); !errors.Is(err, domain.ErrNoSession) {
		t.Fatalf("got %v", err)
	}
}

func TestASessionWithoutARefreshTokenEndsWhenItsTokenExpires(t *testing.T) {
	f := newFixture()
	session, _ := f.signIn(t, "/")
	f.store.Update(session.ID, func(stored *domain.Session) { stored.RefreshToken = "" })
	f.clock.Advance(time.Hour)

	if _, err := f.sessions.AccessToken(context.Background(), session.ID); !errors.Is(err, domain.ErrNoSession) {
		t.Fatalf("got %v", err)
	}
	if _, err := f.sessions.Identity(session.ID); !errors.Is(err, domain.ErrNoSession) {
		t.Errorf("the session can neither renew nor end: %v", err)
	}
}

func TestAnUnreachableProviderOrPlatformKeepsTheSession(t *testing.T) {
	f := newFixture()
	session, _ := f.signIn(t, "/")
	f.clock.Advance(59*time.Minute + 30*time.Second)

	f.provider.RefreshErr = errors.New("connection refused")
	if token, err := f.sessions.AccessToken(context.Background(), session.ID); err != nil || token != "platform-token-1" {
		t.Fatalf("a token that is still valid was not used: %q, %v", token, err)
	}
	f.clock.Advance(time.Minute)
	if _, err := f.sessions.AccessToken(context.Background(), session.ID); err == nil || errors.Is(err, domain.ErrNoSession) {
		t.Fatalf("unreachable provider: got %v", err)
	}
	f.provider.RefreshErr = nil
	f.exchanger.SetErr(errors.New("gateway timeout"))
	if _, err := f.sessions.AccessToken(context.Background(), session.ID); err == nil || errors.Is(err, domain.ErrNoSession) {
		t.Fatalf("unreachable platform: got %v", err)
	}

	f.exchanger.SetErr(nil)
	token, err := f.sessions.AccessToken(context.Background(), session.ID)
	if err != nil || token == "platform-token-1" {
		t.Errorf("the session did not recover: %q, %v", token, err)
	}
}

func TestConcurrentCallersShareOneRenewal(t *testing.T) {
	f := newFixture()
	session, _ := f.signIn(t, "/")
	f.clock.Advance(time.Hour)
	f.provider.RefreshGate = make(chan struct{})

	const callers = 8
	tokens := make([]string, callers)
	var wg sync.WaitGroup
	for i := range callers {
		wg.Go(func() {
			tokens[i], _ = f.sessions.AccessToken(context.Background(), session.ID)
		})
	}
	time.Sleep(50 * time.Millisecond)
	close(f.provider.RefreshGate)
	wg.Wait()

	if f.provider.Refreshes() != 1 {
		t.Errorf("refreshed %d time(s)", f.provider.Refreshes())
	}
	for _, token := range tokens {
		if token != "platform-token-2" {
			t.Errorf("caller got %q", token)
		}
	}
}

func TestARenewalThatJustFinishedIsNotRepeatedWithTheRotatedToken(t *testing.T) {
	for range 200 {
		f := newFixture()
		session, _ := f.signIn(t, "/")
		f.clock.Advance(time.Hour)

		var wg sync.WaitGroup
		for range 4 {
			wg.Go(func() {
				if _, err := f.sessions.AccessToken(context.Background(), session.ID); err != nil {
					t.Errorf("a valid session was ended: %v", err)
				}
			})
		}
		wg.Wait()
		if f.provider.Refreshes() != 1 {
			t.Fatalf("refreshed %d time(s)", f.provider.Refreshes())
		}
	}
}

func TestSessionEndsAfterTheIdleLifetime(t *testing.T) {
	f := newFixture()
	session, _ := f.signIn(t, "/")
	f.clock.Advance(2 * time.Hour)

	if _, err := f.sessions.Identity(session.ID); !errors.Is(err, domain.ErrNoSession) {
		t.Errorf("got %v", err)
	}
}

func TestSessionEndsAfterTheAbsoluteLifetimeEvenWhenUsed(t *testing.T) {
	f := newFixture()
	session, _ := f.signIn(t, "/")
	for range 7 {
		f.clock.Advance(time.Hour)
		if _, err := f.sessions.AccessToken(context.Background(), session.ID); err != nil {
			t.Fatalf("active session ended early: %v", err)
		}
	}
	f.clock.Advance(time.Hour)

	if _, err := f.sessions.AccessToken(context.Background(), session.ID); !errors.Is(err, domain.ErrNoSession) {
		t.Errorf("got %v", err)
	}
}

func TestSignOutDestroysTheSessionAndPointsAtTheProviderLogout(t *testing.T) {
	f := newFixture()
	session, _ := f.signIn(t, "/")

	redirect := f.sessions.SignOut(session.ID, "https://portal.example.com/")
	if redirect != "https://idp.example.com/logout?to=https://portal.example.com/" {
		t.Errorf("redirect = %q", redirect)
	}
	if _, err := f.sessions.Identity(session.ID); !errors.Is(err, domain.ErrNoSession) {
		t.Errorf("session survived sign-out: %v", err)
	}
	if again := f.sessions.SignOut(session.ID, "https://portal.example.com/"); again != "https://portal.example.com/" {
		t.Errorf("signing out twice led to %q", again)
	}
}

func TestSweepForgetsExpiredSessions(t *testing.T) {
	f := newFixture()
	session, _ := f.signIn(t, "/")
	f.clock.Advance(3 * time.Hour)

	f.sessions.Sweep()
	if _, ok := f.store.Get(session.ID); ok {
		t.Error("expired session was kept")
	}
}
