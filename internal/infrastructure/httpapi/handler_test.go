package httpapi_test

import (
	"bytes"
	"crypto/x509"
	"io"
	"log/slog"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
	"testing/fstest"
	"time"

	"github.com/ricofehr/cloud-portal/internal/application"
	"github.com/ricofehr/cloud-portal/internal/application/apptest"
	"github.com/ricofehr/cloud-portal/internal/domain"
	"github.com/ricofehr/cloud-portal/internal/infrastructure/httpapi"
	"github.com/ricofehr/cloud-portal/internal/infrastructure/memory"
)

// gateway is a fake platform gateway that records what reaches it.
type gateway struct {
	server  *httptest.Server
	mu      sync.Mutex
	calls   []*http.Request
	respond http.HandlerFunc
}

func newGateway(t *testing.T) *gateway {
	t.Helper()
	return startGateway(t, httptest.NewServer)
}

// startGateway serves the fake gateway with start: httptest.NewServer or httptest.NewTLSServer.
func startGateway(t *testing.T, start func(http.Handler) *httptest.Server) *gateway {
	t.Helper()
	g := &gateway{respond: func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"projects":[{"projectId":"demo"}]}`))
	}}
	g.server = start(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		g.mu.Lock()
		g.calls = append(g.calls, r.Clone(r.Context()))
		g.mu.Unlock()
		g.respond(w, r)
	}))
	t.Cleanup(g.server.Close)
	return g
}

func (g *gateway) received() []*http.Request {
	g.mu.Lock()
	defer g.mu.Unlock()
	return g.calls
}

// portal is the handler under test, served to a browser-like client.
type portal struct {
	t         *testing.T
	server    *httptest.Server
	browser   *http.Client
	gateway   *gateway
	provider  *apptest.Provider
	exchanger *apptest.Exchanger
	clock     *apptest.Clock
	logs      syncBuffer
	ready     bool
}

// syncBuffer collects what the handler logs from its own goroutines.
type syncBuffer struct {
	mu     sync.Mutex
	buffer bytes.Buffer
}

func (b *syncBuffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buffer.Write(p)
}

func (b *syncBuffer) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buffer.String()
}

func newPortal(t *testing.T) *portal {
	t.Helper()
	return startPortal(t, false)
}

// startPortal serves the handler over HTTPS when secure is set, as in production.
func startPortal(t *testing.T, secure bool) *portal {
	t.Helper()
	return servePortal(t, secure, newGateway(t), nil)
}

// servePortal serves the handler in front of the given gateway, trusting gatewayRoots when it
// calls it.
func servePortal(t *testing.T, secure bool, gateway *gateway, gatewayRoots *x509.CertPool) *portal {
	t.Helper()
	clock := apptest.NewClock()
	p := &portal{
		t:         t,
		gateway:   gateway,
		provider:  apptest.NewProvider(),
		exchanger: &apptest.Exchanger{Clock: clock},
		clock:     clock,
		ready:     true,
	}
	sessions := application.NewSessions(
		p.provider, p.exchanger, memory.NewSessions(), memory.NewPending(64), clock.Now,
		domain.Lifetimes{Idle: 2 * time.Hour, Absolute: 8 * time.Hour},
	)
	p.server = httptest.NewUnstartedServer(nil)
	if secure {
		p.server.StartTLS()
	} else {
		p.server.Start()
	}
	t.Cleanup(p.server.Close)

	p.server.Config.Handler = httpapi.NewHandler(httpapi.Options{
		Sessions:       sessions,
		ExternalURL:    mustURL(t, p.server.URL),
		GatewayURL:     mustURL(t, p.gateway.server.URL),
		GatewayTimeout: 2 * time.Second,
		RootCAs:        gatewayRoots,
		Services:       []string{"cloudresourcemanager", "iam", "compute"},
		ImageProjects:  []string{"debian-cloud", "ubuntu-os-cloud"},
		Console: fstest.MapFS{
			"index.html":    {Data: []byte("<html>console</html>")},
			"assets/app.js": {Data: []byte("console.log('app')")},
		},
		Ready:  func() bool { return p.ready },
		Logger: slog.New(slog.NewTextHandler(&p.logs, nil)),
	})

	jar, err := cookiejar.New(nil)
	if err != nil {
		t.Fatalf("cookie jar: %v", err)
	}
	p.browser = p.server.Client()
	p.browser.Jar = jar
	p.browser.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	return p
}

func (p *portal) do(method, path string, headers map[string]string, body string) *http.Response {
	p.t.Helper()
	request, err := http.NewRequest(method, p.server.URL+path, strings.NewReader(body))
	if err != nil {
		p.t.Fatalf("building the request: %v", err)
	}
	for name, value := range headers {
		request.Header.Set(name, value)
	}
	response, err := p.browser.Do(request)
	if err != nil {
		p.t.Fatalf("%s %s: %v", method, path, err)
	}
	p.t.Cleanup(func() { _ = response.Body.Close() })
	return response
}

func (p *portal) get(path string) *http.Response {
	return p.do(http.MethodGet, path, nil, "")
}

// signIn walks the browser through the sign-in and returns where the portal sent it afterwards.
func (p *portal) signIn(returnTo string) string {
	p.t.Helper()
	login := p.get("/auth/login?return_to=" + url.QueryEscape(returnTo))
	if login.StatusCode != http.StatusFound {
		p.t.Fatalf("login answered %d", login.StatusCode)
	}
	state := mustURL(p.t, login.Header.Get("Location")).Query().Get("state")
	callback := p.get("/auth/callback?code=the-code&state=" + state)
	if callback.StatusCode != http.StatusFound {
		p.t.Fatalf("callback answered %d: %s", callback.StatusCode, read(p.t, callback))
	}
	return callback.Header.Get("Location")
}

var console = map[string]string{"X-Requested-With": "portal"}

func read(t *testing.T, response *http.Response) string {
	t.Helper()
	body, err := io.ReadAll(response.Body)
	if err != nil {
		t.Fatalf("reading the body: %v", err)
	}
	return string(body)
}

func mustURL(t *testing.T, raw string) *url.URL {
	t.Helper()
	parsed, err := url.Parse(raw)
	if err != nil {
		t.Fatalf("parsing %q: %v", raw, err)
	}
	return parsed
}

func TestHealthAndReadiness(t *testing.T) {
	p := newPortal(t)
	if got := p.get("/healthz").StatusCode; got != http.StatusOK {
		t.Errorf("healthz = %d", got)
	}
	if got := p.get("/readyz").StatusCode; got != http.StatusOK {
		t.Errorf("readyz = %d", got)
	}
	p.ready = false
	if got := p.get("/readyz").StatusCode; got != http.StatusServiceUnavailable {
		t.Errorf("readyz while the provider is unreachable = %d", got)
	}
}

func TestConsoleServesTheApplicationOnAnyRoute(t *testing.T) {
	p := newPortal(t)

	for _, path := range []string{"/", "/iam", "/iam/service-accounts?project=demo"} {
		response := p.get(path)
		if response.StatusCode != http.StatusOK || !strings.Contains(read(t, response), "console") {
			t.Errorf("%s did not return the application (%d)", path, response.StatusCode)
		}
		if policy := response.Header.Get("Content-Security-Policy"); !strings.Contains(policy, "object-src 'none'") ||
			!strings.Contains(policy, "frame-ancestors 'none'") {
			t.Errorf("%s content security policy = %q", path, policy)
		}
	}
	asset := p.get("/assets/app.js")
	if asset.StatusCode != http.StatusOK || !strings.Contains(asset.Header.Get("Cache-Control"), "immutable") {
		t.Errorf("asset: %d, %q", asset.StatusCode, asset.Header.Get("Cache-Control"))
	}
	if got := p.get("/assets/missing.js").StatusCode; got != http.StatusNotFound {
		t.Errorf("missing asset = %d", got)
	}
	if got := p.do(http.MethodPost, "/iam", nil, "").StatusCode; got != http.StatusMethodNotAllowed {
		t.Errorf("POST on a console route = %d", got)
	}
}
