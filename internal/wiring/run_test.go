package wiring_test

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/rsa"
	"encoding/json"
	"encoding/pem"
	"log/slog"
	"net"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"testing/fstest"
	"time"

	"github.com/go-jose/go-jose/v4"
	"github.com/go-jose/go-jose/v4/jwt"

	"github.com/ricofehr/cloud-portal/internal/wiring"
)

const (
	providerRefused = "identity provider not reachable yet"
	platformToken   = "platform-access-token"
)

// tlsProvider is an identity provider served over HTTPS with httptest's own certificate, which
// no system authority vouches for.
type tlsProvider struct {
	server *httptest.Server
	key    *rsa.PrivateKey
	mu     sync.Mutex
	nonce  string
}

func newTLSProvider(t *testing.T) *tlsProvider {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("generating a key: %v", err)
	}
	p := &tlsProvider{key: key}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /.well-known/openid-configuration", func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{
			"issuer":                                p.server.URL,
			"authorization_endpoint":                p.server.URL + "/auth",
			"token_endpoint":                        p.server.URL + "/token",
			"jwks_uri":                              p.server.URL + "/keys",
			"id_token_signing_alg_values_supported": []string{"RS256"},
		})
	})
	mux.HandleFunc("GET /keys", func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode(jose.JSONWebKeySet{Keys: []jose.JSONWebKey{
			{Key: &key.PublicKey, KeyID: "key-1", Algorithm: "RS256", Use: "sig"},
		}})
	})
	mux.HandleFunc("POST /token", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"access_token": "provider-access-token",
			"token_type":   "Bearer",
			"expires_in":   300,
			"id_token":     p.sign(t),
		})
	})
	p.server = httptest.NewTLSServer(mux)
	t.Cleanup(p.server.Close)
	return p
}

// expect records the nonce of the sign-in under way, which the ID token must carry.
func (p *tlsProvider) expect(nonce string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.nonce = nonce
}

func (p *tlsProvider) sign(t *testing.T) string {
	t.Helper()
	p.mu.Lock()
	defer p.mu.Unlock()
	signer, err := jose.NewSigner(
		jose.SigningKey{Algorithm: jose.RS256, Key: p.key},
		(&jose.SignerOptions{}).WithHeader("kid", "key-1"),
	)
	if err != nil {
		t.Fatalf("creating a signer: %v", err)
	}
	token, err := jwt.Signed(signer).Claims(map[string]any{
		"iss":   p.server.URL,
		"aud":   "portal",
		"sub":   "subject-1",
		"exp":   time.Now().Add(5 * time.Minute).Unix(),
		"iat":   time.Now().Unix(),
		"nonce": p.nonce,
	}).Serialize()
	if err != nil {
		t.Fatalf("signing: %v", err)
	}
	return token
}

// newTLSGateway is a gateway served over HTTPS with the same kind of certificate: it exchanges
// any identity and answers API calls made with the credential it issued.
func newTLSGateway(t *testing.T) *httptest.Server {
	t.Helper()
	mux := http.NewServeMux()
	mux.HandleFunc("POST /sts/v1/token", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{"access_token": platformToken, "expires_in": 3600})
	})
	answer := func(body string) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if r.Header.Get("Authorization") != "Bearer "+platformToken {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(body))
		}
	}
	mux.HandleFunc("GET /iam/v1/roles", answer(`{"roles":[]}`))
	mux.HandleFunc("GET /compute/v1/projects/demo/zones", answer(`{"items":[]}`))
	gateway := httptest.NewTLSServer(mux)
	t.Cleanup(gateway.Close)
	return gateway
}

// writeBundle writes the server's certificate as a PEM bundle and returns its path.
func writeBundle(t *testing.T, server *httptest.Server) string {
	t.Helper()
	bundle := filepath.Join(t.TempDir(), "ca.crt")
	encoded := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: server.Certificate().Raw})
	if err := os.WriteFile(bundle, encoded, 0o600); err != nil {
		t.Fatalf("writing the bundle: %v", err)
	}
	return bundle
}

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

// runningPortal is the assembled portal, listening on a loopback port.
type runningPortal struct {
	base string
	logs *syncBuffer
}

// runPortal runs the portal against the provider and the gateway, with bundle as its CA bundle
// setting when not empty.
func runPortal(t *testing.T, provider *tlsProvider, gateway *httptest.Server, bundle string) runningPortal {
	t.Helper()
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("finding a free port: %v", err)
	}
	address := listener.Addr().String()
	if err := listener.Close(); err != nil {
		t.Fatalf("releasing the port: %v", err)
	}

	env := validEnv(t)
	env["PORTAL_LISTEN_ADDR"] = address
	env["PORTAL_EXTERNAL_URL"] = "http://" + address
	env["PORTAL_GATEWAY_URL"] = gateway.URL
	env["PORTAL_OIDC_ISSUER_URL"] = provider.server.URL
	env["PORTAL_CA_BUNDLE_FILE"] = bundle
	config, err := load(env)
	if err != nil {
		t.Fatalf("LoadConfig: %v", err)
	}

	logs := &syncBuffer{}
	ctx, cancel := context.WithCancel(context.Background())
	stopped := make(chan error, 1)
	go func() {
		stopped <- wiring.Run(ctx, config, fstest.MapFS{"index.html": {Data: []byte("console")}}, slog.New(slog.NewTextHandler(logs, nil)))
	}()
	t.Cleanup(func() {
		cancel()
		if err := <-stopped; err != nil {
			t.Errorf("Run: %v", err)
		}
	})
	return runningPortal{base: "http://" + address, logs: logs}
}

// eventually polls until condition holds; the portal loads its provider in the background.
func eventually(t *testing.T, what string, condition func() bool) {
	t.Helper()
	deadline := time.Now().Add(10 * time.Second)
	for !condition() {
		if time.Now().After(deadline) {
			t.Fatalf("timed out waiting for %s", what)
		}
		time.Sleep(20 * time.Millisecond)
	}
}

func status(client *http.Client, address string) int {
	response, err := client.Get(address)
	if err != nil {
		return 0
	}
	_ = response.Body.Close()
	return response.StatusCode
}

func newBrowser(t *testing.T) *http.Client {
	t.Helper()
	jar, err := cookiejar.New(nil)
	if err != nil {
		t.Fatalf("cookie jar: %v", err)
	}
	return &http.Client{
		Jar:           jar,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
}

// The bundle holds the provider's certificate only: every httptest TLS server presents the same
// built-in certificate, so it is the gateway's authority too.
func TestProviderAndGatewayOfAPrivateAuthorityAreTrustedThroughTheBundle(t *testing.T) {
	provider, gateway := newTLSProvider(t), newTLSGateway(t)
	portal := runPortal(t, provider, gateway, writeBundle(t, provider.server))
	browser := newBrowser(t)

	eventually(t, "the portal to be ready", func() bool { return status(browser, portal.base+"/readyz") == http.StatusOK })

	login, err := browser.Get(portal.base + "/auth/login")
	if err != nil {
		t.Fatalf("login: %v", err)
	}
	_ = login.Body.Close()
	authorize, err := url.Parse(login.Header.Get("Location"))
	if err != nil || !strings.HasPrefix(authorize.String(), provider.server.URL+"/auth") {
		t.Fatalf("login redirected to %q (%v)", login.Header.Get("Location"), err)
	}
	provider.expect(authorize.Query().Get("nonce"))

	callback := status(browser, portal.base+"/auth/callback?code=the-code&state="+authorize.Query().Get("state"))
	if callback != http.StatusFound {
		t.Fatalf("callback answered %d: %s", callback, portal.logs)
	}
	if roles := status(browser, portal.base+"/api/iam/v1/roles"); roles != http.StatusOK {
		t.Errorf("the API call through the gateway answered %d: %s", roles, portal.logs)
	}
	if zones := status(browser, portal.base+"/api/compute/v1/projects/demo/zones"); zones != http.StatusOK {
		t.Errorf("the Compute call through the gateway answered %d: %s", zones, portal.logs)
	}
	if config := status(browser, portal.base+"/portal/config"); config != http.StatusOK {
		t.Errorf("the console configuration answered %d", config)
	}
}

func TestProviderOfAnUnknownAuthorityIsRefused(t *testing.T) {
	provider, gateway := newTLSProvider(t), newTLSGateway(t)
	portal := runPortal(t, provider, gateway, "")
	browser := newBrowser(t)

	eventually(t, "the provider to be refused", func() bool { return strings.Contains(portal.logs.String(), providerRefused) })

	if !strings.Contains(portal.logs.String(), "certificate") {
		t.Errorf("the provider was not refused for its certificate: %s", portal.logs)
	}
	if ready := status(browser, portal.base+"/readyz"); ready != http.StatusServiceUnavailable {
		t.Errorf("readyz answered %d", ready)
	}
	if login := status(browser, portal.base+"/auth/login"); login != http.StatusServiceUnavailable {
		t.Errorf("sign-in answered %d", login)
	}
}
