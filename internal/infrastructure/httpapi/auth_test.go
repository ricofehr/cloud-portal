package httpapi_test

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"testing"

	"github.com/ricofehr/cloud-portal/internal/domain"
)

func sessionCookie(t *testing.T, p *portal) *http.Cookie {
	t.Helper()
	for _, cookie := range p.browser.Jar.Cookies(mustURL(t, p.server.URL)) {
		if cookie.Name == "portal-session" {
			return cookie
		}
	}
	return nil
}

func TestSignInReturnsToTheRequestedPage(t *testing.T) {
	p := newPortal(t)

	if got := p.get("/auth/me").StatusCode; got != http.StatusUnauthorized {
		t.Fatalf("me before sign-in = %d", got)
	}
	if location := p.signIn("/iam?project=demo"); location != "/iam?project=demo" {
		t.Errorf("returned to %q", location)
	}

	me := p.get("/auth/me")
	var identity map[string]string
	if err := json.NewDecoder(me.Body).Decode(&identity); err != nil {
		t.Fatalf("decoding me: %v", err)
	}
	if me.StatusCode != http.StatusOK || identity["email"] != "ada@example.com" || identity["name"] != "Ada Example" {
		t.Errorf("me = %d %v", me.StatusCode, identity)
	}
}

func TestSessionCookieIsOpaqueAndHiddenFromScripts(t *testing.T) {
	p := newPortal(t)
	login := p.get("/auth/login")
	state := mustURL(t, login.Header.Get("Location")).Query().Get("state")
	callback := p.get("/auth/callback?code=the-code&state=" + state)

	var session *http.Cookie
	for _, cookie := range callback.Cookies() {
		if cookie.Name == "portal-session" {
			session = cookie
		}
	}
	if session == nil {
		t.Fatal("no session cookie set")
	}
	if !session.HttpOnly || session.SameSite != http.SameSiteLaxMode || session.Path != "/" {
		t.Errorf("cookie attributes: %+v", session)
	}
	for _, secret := range []string{"platform-token", "id-token", "refresh-token"} {
		if strings.Contains(session.Value, secret) {
			t.Errorf("session cookie carries %q", secret)
		}
	}
}

func TestNoTokenReachesTheBrowser(t *testing.T) {
	p := newPortal(t)
	login := p.get("/auth/login")
	state := mustURL(t, login.Header.Get("Location")).Query().Get("state")
	responses := []*http.Response{
		login,
		p.get("/auth/callback?code=the-code&state=" + state),
		p.get("/auth/me"),
		p.get("/api/cloudresourcemanager/v1/projects"),
		p.do(http.MethodPost, "/auth/logout", console, ""),
	}
	for _, response := range responses {
		exposed := read(t, response)
		for name, values := range response.Header {
			exposed += name + strings.Join(values, " ")
		}
		for _, secret := range []string{"platform-token", "id-token-", "refresh-token"} {
			if strings.Contains(exposed, secret) {
				t.Errorf("%s exposes %q", response.Request.URL.Path, secret)
			}
		}
	}
}

func TestCookiesAreHostBoundAndSecureOverHTTPS(t *testing.T) {
	p := startPortal(t, true)
	login := p.get("/auth/login")
	state := mustURL(t, login.Header.Get("Location")).Query().Get("state")
	callback := p.get("/auth/callback?code=the-code&state=" + state)

	issued := map[string]*http.Cookie{}
	for _, response := range []*http.Response{login, callback} {
		for _, cookie := range response.Cookies() {
			if cookie.MaxAge >= 0 {
				issued[cookie.Name] = cookie
			}
		}
	}
	for _, name := range []string{"__Host-portal-signin", "__Host-portal-session"} {
		cookie := issued[name]
		if cookie == nil {
			t.Errorf("%s was not set (got %v)", name, issued)
			continue
		}
		if !cookie.Secure || !cookie.HttpOnly || cookie.Path != "/" || cookie.Domain != "" ||
			cookie.SameSite != http.SameSiteLaxMode {
			t.Errorf("%s attributes: %+v", name, cookie)
		}
	}
	me := p.get("/auth/me")
	if me.StatusCode != http.StatusOK {
		t.Errorf("the session does not work over HTTPS: %d", me.StatusCode)
	}
	if me.Header.Get("Strict-Transport-Security") == "" {
		t.Error("no Strict-Transport-Security over HTTPS")
	}
}

func TestSignInIsRefusedWhenTooManyAreUnderWay(t *testing.T) {
	p := newPortal(t)
	for range 64 {
		p.get("/auth/login")
	}
	if got := p.get("/auth/login").StatusCode; got != http.StatusServiceUnavailable {
		t.Errorf("sign-in beyond the bound = %d", got)
	}
}

func TestCallbackWithAStateThePortalDidNotIssue(t *testing.T) {
	p := newPortal(t)
	p.get("/auth/login")

	response := p.get("/auth/callback?code=the-code&state=forged")
	body := read(t, response)
	if response.StatusCode != http.StatusBadRequest || !strings.Contains(body, `href="/auth/login"`) {
		t.Errorf("forged state: %d %s", response.StatusCode, body)
	}
	if sessionCookie(t, p) != nil {
		t.Error("a session was created")
	}
}

func TestCallbackFromABrowserThatDidNotStartTheSignIn(t *testing.T) {
	victim := newPortal(t)
	login := victim.get("/auth/login")
	state := mustURL(t, login.Header.Get("Location")).Query().Get("state")
	victim.browser.Jar = nil

	response := victim.get("/auth/callback?code=the-code&state=" + state)
	if response.StatusCode != http.StatusBadRequest {
		t.Errorf("callback without the sign-in cookie = %d", response.StatusCode)
	}
}

func TestCallbackWithAnIDTokenThatFailsVerification(t *testing.T) {
	p := newPortal(t)
	p.provider.ExchangeErr = errors.New("bad signature")
	login := p.get("/auth/login")
	state := mustURL(t, login.Header.Get("Location")).Query().Get("state")

	response := p.get("/auth/callback?code=the-code&state=" + state)
	if response.StatusCode != http.StatusBadRequest || sessionCookie(t, p) != nil {
		t.Errorf("status %d, session %v", response.StatusCode, sessionCookie(t, p))
	}
}

func TestIdentityNotAcceptedByThePlatform(t *testing.T) {
	p := newPortal(t)
	p.exchanger.SetErr(domain.ErrIdentityNotAccepted)
	login := p.get("/auth/login")
	state := mustURL(t, login.Header.Get("Location")).Query().Get("state")

	response := p.get("/auth/callback?code=the-code&state=" + state)
	body := read(t, response)
	if response.StatusCode != http.StatusForbidden || !strings.Contains(body, "not accepted by the platform") {
		t.Errorf("status %d: %s", response.StatusCode, body)
	}
	if sessionCookie(t, p) != nil {
		t.Error("a session was created")
	}
}

func TestReturnAddressOutsideTheConsole(t *testing.T) {
	p := newPortal(t)
	if location := p.signIn("https://evil.example.com/"); location != "/" {
		t.Errorf("returned to %q", location)
	}
}

func TestSignInUnavailableWhileTheProviderIsUnreachable(t *testing.T) {
	p := newPortal(t)
	p.provider.Unavailable = true

	if got := p.get("/auth/login").StatusCode; got != http.StatusServiceUnavailable {
		t.Errorf("login = %d", got)
	}
}

func TestSignOutEndsTheSessionAndTheProviderSession(t *testing.T) {
	p := newPortal(t)
	p.signIn("/")
	old := sessionCookie(t, p)

	response := p.do(http.MethodPost, "/auth/logout", console, "")
	var answer map[string]string
	if err := json.NewDecoder(response.Body).Decode(&answer); err != nil {
		t.Fatalf("decoding logout: %v", err)
	}
	if response.StatusCode != http.StatusOK || answer["redirectTo"] != "https://idp.example.com/logout?to="+p.server.URL+"/" {
		t.Errorf("logout = %d %v", response.StatusCode, answer)
	}
	if sessionCookie(t, p) != nil {
		t.Error("the cookie was not cleared")
	}

	replay := p.do(http.MethodGet, "/auth/me", map[string]string{"Cookie": old.Name + "=" + old.Value}, "")
	if replay.StatusCode != http.StatusUnauthorized {
		t.Errorf("the old cookie still grants access: %d", replay.StatusCode)
	}
}

func TestSignOutFromAnotherSiteIsRefused(t *testing.T) {
	p := newPortal(t)
	p.signIn("/")

	if got := p.do(http.MethodPost, "/auth/logout", nil, "").StatusCode; got != http.StatusForbidden {
		t.Errorf("logout without the console header = %d", got)
	}
	if got := p.get("/auth/me").StatusCode; got != http.StatusOK {
		t.Errorf("the session was ended anyway: %d", got)
	}
}
