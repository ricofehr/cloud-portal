package httpapi_test

import (
	"crypto/x509"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/ricofehr/cloud-portal/internal/domain"
)

func TestProxyForwardsAsTheSignedInPerson(t *testing.T) {
	p := newPortal(t)
	p.signIn("/")

	response := p.get("/api/cloudresourcemanager/v1/projects?pageSize=50")
	if response.StatusCode != http.StatusOK || read(t, response) != `{"projects":[{"projectId":"demo"}]}` {
		t.Fatalf("answer = %d", response.StatusCode)
	}
	calls := p.gateway.received()
	if len(calls) != 1 {
		t.Fatalf("gateway received %d call(s)", len(calls))
	}
	call := calls[0]
	if call.URL.Path != "/cloudresourcemanager/v1/projects" || call.URL.RawQuery != "pageSize=50" {
		t.Errorf("gateway path = %s?%s", call.URL.Path, call.URL.RawQuery)
	}
	if call.Header.Get("Authorization") != "Bearer platform-token-1" {
		t.Errorf("gateway credential = %q", call.Header.Get("Authorization"))
	}
}

func TestProxyForwardsCompute(t *testing.T) {
	p := newPortal(t)
	p.signIn("/")

	if got := p.get("/api/compute/v1/projects/demo/aggregated/instances").StatusCode; got != http.StatusOK {
		t.Fatalf("answer = %d", got)
	}
	calls := p.gateway.received()
	if len(calls) != 1 || calls[0].URL.Path != "/compute/v1/projects/demo/aggregated/instances" {
		t.Fatalf("gateway calls = %v", calls)
	}
	if calls[0].Header.Get("Authorization") != "Bearer platform-token-1" {
		t.Errorf("gateway credential = %q", calls[0].Header.Get("Authorization"))
	}
}

func TestProxyForwardsTheBodyOfAWrite(t *testing.T) {
	p := newPortal(t)
	p.signIn("/")
	var received string
	p.gateway.respond = func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		received = r.Method + " " + string(body)
		_, _ = w.Write([]byte(`{"name":"operations/op-1"}`))
	}

	response := p.do(http.MethodPost, "/api/cloudresourcemanager/v1/projects",
		map[string]string{"X-Requested-With": "portal", "Content-Type": "application/json"}, `{"projectId":"demo"}`)
	if response.StatusCode != http.StatusOK || received != `POST {"projectId":"demo"}` {
		t.Errorf("status %d, gateway received %q", response.StatusCode, received)
	}
}

func TestProxyReturnsThePlatformErrorUnchanged(t *testing.T) {
	p := newPortal(t)
	p.signIn("/")
	denied := `{"error":{"code":403,"message":"Permission 'iam.serviceAccounts.list' denied","status":"PERMISSION_DENIED"}}`
	p.gateway.respond = func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusForbidden)
		_, _ = w.Write([]byte(denied))
	}

	response := p.get("/api/iam/v1/projects/demo/serviceAccounts")
	if response.StatusCode != http.StatusForbidden || read(t, response) != denied {
		t.Errorf("answer = %d", response.StatusCode)
	}
}

func TestProxyKeepsAPlatformAuthenticationErrorApartFromALostSession(t *testing.T) {
	p := newPortal(t)
	p.signIn("/")
	p.gateway.respond = func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("X-Portal-Sign-In", "required")
		w.WriteHeader(http.StatusUnauthorized)
	}

	response := p.get("/api/iam/v1/roles")
	if response.StatusCode != http.StatusUnauthorized || response.Header.Get("X-Portal-Sign-In") != "" {
		t.Errorf("a platform 401 looks like a lost session: %d %q",
			response.StatusCode, response.Header.Get("X-Portal-Sign-In"))
	}
	if got := p.get("/auth/me").StatusCode; got != http.StatusOK {
		t.Errorf("the session was ended: %d", got)
	}
}

func TestProxyWithoutASessionContactsNoGateway(t *testing.T) {
	p := newPortal(t)

	for name, headers := range map[string]map[string]string{
		"no cookie":      nil,
		"unknown cookie": {"Cookie": "portal-session=forged"},
	} {
		response := p.do(http.MethodGet, "/api/cloudresourcemanager/v1/projects", headers, "")
		if response.StatusCode != http.StatusUnauthorized || response.Header.Get("X-Portal-Sign-In") != "required" ||
			!strings.Contains(read(t, response), "UNAUTHENTICATED") {
			t.Errorf("%s: %d", name, response.StatusCode)
		}
	}
	if calls := p.gateway.received(); len(calls) != 0 {
		t.Errorf("gateway received %d call(s)", len(calls))
	}
}

func TestProxyWithAnExpiredSession(t *testing.T) {
	p := newPortal(t)
	p.signIn("/")
	p.clock.Advance(2 * time.Hour)

	if got := p.get("/api/cloudresourcemanager/v1/projects").StatusCode; got != http.StatusUnauthorized {
		t.Errorf("status = %d", got)
	}
	if calls := p.gateway.received(); len(calls) != 0 {
		t.Errorf("gateway received %d call(s)", len(calls))
	}
}

func TestProxyRenewsTheTokenDuringUse(t *testing.T) {
	p := newPortal(t)
	p.signIn("/")
	p.clock.Advance(59*time.Minute + 30*time.Second)

	if got := p.get("/api/cloudresourcemanager/v1/projects").StatusCode; got != http.StatusOK {
		t.Fatalf("status = %d", got)
	}
	if got := p.gateway.received()[0].Header.Get("Authorization"); got != "Bearer platform-token-2" {
		t.Errorf("gateway credential = %q", got)
	}
}

func TestProxyEndsTheSessionWhenTheProviderRevokesTheIdentity(t *testing.T) {
	p := newPortal(t)
	p.signIn("/")
	p.provider.RefreshErr = domain.ErrIdentityRevoked
	p.clock.Advance(59*time.Minute + 30*time.Second)

	if got := p.get("/api/cloudresourcemanager/v1/projects").StatusCode; got != http.StatusUnauthorized {
		t.Errorf("status = %d", got)
	}
	if got := p.get("/auth/me").StatusCode; got != http.StatusUnauthorized {
		t.Errorf("the session survived: %d", got)
	}
}

func TestProxyKeepsTheSessionWhenTheProviderCannotBeReached(t *testing.T) {
	p := newPortal(t)
	p.signIn("/")
	p.provider.RefreshErr = errors.New("connection refused")
	p.clock.Advance(59*time.Minute + 30*time.Second)

	if got := p.get("/api/cloudresourcemanager/v1/projects").StatusCode; got != http.StatusOK {
		t.Errorf("a token that is still valid was not used: %d", got)
	}
	p.clock.Advance(time.Minute)

	response := p.get("/api/cloudresourcemanager/v1/projects")
	if response.StatusCode != http.StatusServiceUnavailable || response.Header.Get("X-Portal-Sign-In") != "" {
		t.Errorf("status = %d, sign-in header %q", response.StatusCode, response.Header.Get("X-Portal-Sign-In"))
	}
	if strings.Contains(read(t, response), "connection refused") {
		t.Error("the answer leaks the cause")
	}
	p.provider.RefreshErr = nil
	if got := p.get("/api/cloudresourcemanager/v1/projects").StatusCode; got != http.StatusOK {
		t.Errorf("the session did not recover: %d", got)
	}
}

func TestProxyReachesOnlySupportedServices(t *testing.T) {
	p := newPortal(t)
	p.signIn("/")

	for _, path := range []string{
		"/api/token", "/api/sts/v1/token", "/api/batch", "/api/openapi.json", "/api/swagger",
		"/api/sqladmin/v1/projects/demo/instances", "/api/", "/api/iamx/v1/roles",
	} {
		if got := p.do(http.MethodPost, path, console, "").StatusCode; got != http.StatusNotFound {
			t.Errorf("%s = %d", path, got)
		}
	}
	if calls := p.gateway.received(); len(calls) != 0 {
		t.Errorf("gateway received %d call(s)", len(calls))
	}
}

func TestProxyCannotBeWalkedOutOfAService(t *testing.T) {
	p := newPortal(t)
	p.signIn("/")

	for _, path := range []string{"/api/iam/../token", "/api/iam/%2e%2e/token"} {
		response := p.do(http.MethodGet, path, nil, "")
		if response.StatusCode == http.StatusOK {
			t.Errorf("%s was forwarded", path)
		}
	}
	for _, call := range p.gateway.received() {
		if !strings.HasPrefix(call.URL.Path, "/iam/") && !strings.HasPrefix(call.URL.Path, "/cloudresourcemanager/") {
			t.Errorf("gateway received %s", call.URL.Path)
		}
	}
}

func TestProxyDiscardsBrowserCredentials(t *testing.T) {
	p := newPortal(t)
	p.signIn("/")

	p.do(http.MethodGet, "/api/iam/v1/roles", map[string]string{
		"Authorization":          "Bearer forged",
		"X-Goog-User-Project":    "another-project",
		"X-Http-Method-Override": "DELETE",
		"Upgrade":                "h2c",
		"Connection":             "Upgrade",
		"If-Match":               "etag-1",
	}, "")

	call := p.gateway.received()[0]
	if call.Header.Get("Authorization") != "Bearer platform-token-1" {
		t.Errorf("gateway credential = %q", call.Header.Get("Authorization"))
	}
	for _, name := range []string{"Cookie", "X-Requested-With", "X-Goog-User-Project", "X-Http-Method-Override", "Upgrade"} {
		if call.Header.Get(name) != "" {
			t.Errorf("gateway received %s: %q", name, call.Header.Get(name))
		}
	}
	if call.Header.Get("If-Match") != "etag-1" {
		t.Errorf("a header the API needs was dropped: %v", call.Header)
	}
}

func TestProxyRefusesCrossSiteWrites(t *testing.T) {
	p := newPortal(t)
	p.signIn("/")

	cases := map[string]map[string]string{
		"no console header": nil,
		"foreign origin":    {"X-Requested-With": "portal", "Origin": "https://evil.example.com"},
	}
	for name, headers := range cases {
		for _, method := range []string{http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete} {
			response := p.do(method, "/api/cloudresourcemanager/v1/projects", headers, "{}")
			if response.StatusCode != http.StatusForbidden {
				t.Errorf("%s %s = %d", name, method, response.StatusCode)
			}
		}
	}
	if calls := p.gateway.received(); len(calls) != 0 {
		t.Errorf("gateway received %d call(s)", len(calls))
	}

	own := p.do(http.MethodPost, "/api/cloudresourcemanager/v1/projects",
		map[string]string{"X-Requested-With": "portal", "Origin": p.server.URL}, "{}")
	if own.StatusCode != http.StatusOK {
		t.Errorf("write from the console itself = %d", own.StatusCode)
	}
}

func TestProxyDropsCookiesSetByTheGateway(t *testing.T) {
	p := newPortal(t)
	p.signIn("/")
	p.gateway.respond = func(w http.ResponseWriter, _ *http.Request) {
		http.SetCookie(w, &http.Cookie{Name: "upstream", Value: "x"})
		w.Header().Set("Server", "gateway/1.0")
		w.Header().Set("Via", "1.1 internal-proxy")
		w.Header().Set("Location", "http://gateway.internal/elsewhere")
		w.Header().Set("Clear-Site-Data", `"cookies"`)
		w.Header().Set("Cache-Control", "public, max-age=600")
		w.Header().Set("Etag", `"v1"`)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusEarlyHints)
		_, _ = w.Write([]byte(`{}`))
	}

	response := p.get("/api/iam/v1/roles")
	if response.StatusCode != http.StatusOK || read(t, response) != `{}` {
		t.Fatalf("status = %d", response.StatusCode)
	}
	for _, name := range []string{"Set-Cookie", "Server", "Via", "Location", "Clear-Site-Data"} {
		if got := response.Header.Get(name); got != "" {
			t.Errorf("%s = %q", name, got)
		}
	}
	if got := response.Header.Get("Cache-Control"); got != "no-store" {
		t.Errorf("Cache-Control = %q", got)
	}
	if response.Header.Get("Etag") != `"v1"` || response.Header.Get("Content-Type") != "application/json" {
		t.Errorf("headers the console needs were dropped: %v", response.Header)
	}
	if response.Header.Get("Content-Security-Policy") == "" || response.Header.Get("X-Content-Type-Options") != "nosniff" {
		t.Errorf("the proxied answer lost the portal's security headers: %v", response.Header)
	}
}

func TestProxyAnswersAGenericErrorWhenTheGatewayIsDown(t *testing.T) {
	p := newPortal(t)
	p.signIn("/")
	address := p.gateway.server.Listener.Addr().String()
	p.gateway.server.Close()

	response := p.get("/api/iam/v1/roles")
	body := read(t, response)
	if response.StatusCode != http.StatusBadGateway {
		t.Fatalf("status = %d", response.StatusCode)
	}
	if strings.Contains(body, address) || strings.Contains(body, "dial") {
		t.Errorf("the answer leaks internals: %s", body)
	}
}

func TestProxyReachesAGatewayOfAPrivateAuthorityOnlyThroughTheConfiguredAuthorities(t *testing.T) {
	gateway := startGateway(t, httptest.NewTLSServer)
	roots := x509.NewCertPool()
	roots.AddCert(gateway.server.Certificate())

	trusting := servePortal(t, false, gateway, roots)
	trusting.signIn("/")
	if response := trusting.get("/api/iam/v1/roles"); response.StatusCode != http.StatusOK {
		t.Errorf("with the gateway's authority configured: status = %d", response.StatusCode)
	}

	systemOnly := servePortal(t, false, gateway, nil)
	systemOnly.signIn("/")
	if response := systemOnly.get("/api/iam/v1/roles"); response.StatusCode != http.StatusBadGateway {
		t.Errorf("without it: status = %d", response.StatusCode)
	}
	if calls := len(gateway.received()); calls != 1 {
		t.Errorf("the gateway received %d calls, want the trusted one only", calls)
	}
}

func TestNoTokenIsLogged(t *testing.T) {
	p := newPortal(t)
	p.signIn("/")

	p.clock.Advance(59*time.Minute + 30*time.Second)
	p.provider.RefreshErr = errors.New("connection refused")
	p.get("/api/iam/v1/roles")
	p.provider.RefreshErr = nil
	p.get("/api/iam/v1/roles")
	p.gateway.server.Close()
	p.get("/api/iam/v1/roles?pageToken=opaque")
	p.exchanger.SetErr(domain.ErrIdentityNotAccepted)
	login := p.get("/auth/login")
	p.get("/auth/callback?code=the-code&state=" + mustURL(t, login.Header.Get("Location")).Query().Get("state"))

	logged := p.logs.String()
	if !strings.Contains(logged, "gateway call failed") || !strings.Contains(logged, "sign-in failed") {
		t.Fatalf("the failures were not logged: %s", logged)
	}
	for _, secret := range []string{"platform-token", "id-token-", "refresh-token", "the-code"} {
		if strings.Contains(logged, secret) {
			t.Errorf("the log carries %q: %s", secret, logged)
		}
	}
}

func TestProxyAnswersAGenericErrorWhenTheGatewayIsTooSlow(t *testing.T) {
	p := newPortal(t)
	p.signIn("/")
	release := make(chan struct{})
	t.Cleanup(func() { close(release) })
	p.gateway.respond = func(http.ResponseWriter, *http.Request) { <-release }

	if got := p.get("/api/iam/v1/roles").StatusCode; got != http.StatusBadGateway {
		t.Errorf("status = %d", got)
	}
}
