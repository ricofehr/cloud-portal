package oidc_test

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/go-jose/go-jose/v4"
	"github.com/go-jose/go-jose/v4/jwt"

	"github.com/ricofehr/cloud-portal/internal/domain"
	"github.com/ricofehr/cloud-portal/internal/infrastructure/oidc"
)

const (
	clientID    = "portal"
	redirectURL = "https://portal.example.com/auth/callback"
)

// issuer is an in-process OpenID Connect provider whose next ID token the test shapes.
type issuer struct {
	server     *httptest.Server
	key        *rsa.PrivateKey
	signingKey *rsa.PrivateKey
	claims     map[string]any
	lastForm   url.Values
	// refuseTokens makes the token endpoint answer invalid_grant.
	refuseTokens bool
	// tokenStatus, when set, makes the token endpoint fail with that status.
	tokenStatus int
	// emptyAnswer makes the token endpoint answer 200 with no token.
	emptyAnswer bool
}

func newIssuer(t *testing.T) *issuer {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("generating a key: %v", err)
	}
	i := &issuer{key: key, signingKey: key}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /.well-known/openid-configuration", func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{
			"issuer":                                i.server.URL,
			"authorization_endpoint":                i.server.URL + "/auth",
			"token_endpoint":                        i.server.URL + "/token",
			"jwks_uri":                              i.server.URL + "/keys",
			"end_session_endpoint":                  i.server.URL + "/logout",
			"id_token_signing_alg_values_supported": []string{"RS256"},
		})
	})
	mux.HandleFunc("GET /keys", func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode(jose.JSONWebKeySet{Keys: []jose.JSONWebKey{
			{Key: &i.key.PublicKey, KeyID: "key-1", Algorithm: "RS256", Use: "sig"},
		}})
	})
	mux.HandleFunc("POST /token", func(w http.ResponseWriter, r *http.Request) {
		_ = r.ParseForm()
		i.lastForm = r.PostForm
		if i.tokenStatus != 0 {
			w.WriteHeader(i.tokenStatus)
			return
		}
		if i.emptyAnswer {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{}`))
			return
		}
		if i.refuseTokens {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusBadRequest)
			_, _ = w.Write([]byte(`{"error":"invalid_grant"}`))
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"access_token":  "provider-access-token",
			"token_type":    "Bearer",
			"expires_in":    300,
			"refresh_token": "provider-refresh-token",
			"id_token":      i.sign(t),
		})
	})
	i.server = httptest.NewServer(mux)
	t.Cleanup(i.server.Close)
	i.claims = map[string]any{
		"iss":   i.server.URL,
		"aud":   clientID,
		"sub":   "subject-1",
		"exp":   time.Now().Add(5 * time.Minute).Unix(),
		"iat":   time.Now().Unix(),
		"nonce": "the-nonce",
		"name":  "Ada Example",
		"email": "ada@example.com",
	}
	return i
}

func (i *issuer) sign(t *testing.T) string {
	t.Helper()
	signer, err := jose.NewSigner(
		jose.SigningKey{Algorithm: jose.RS256, Key: i.signingKey},
		(&jose.SignerOptions{}).WithHeader("kid", "key-1"),
	)
	if err != nil {
		t.Fatalf("creating a signer: %v", err)
	}
	token, err := jwt.Signed(signer).Claims(i.claims).Serialize()
	if err != nil {
		t.Fatalf("signing: %v", err)
	}
	return token
}

func (i *issuer) provider(t *testing.T) *oidc.Provider {
	t.Helper()
	provider := oidc.New(oidc.Config{
		IssuerURL:    i.server.URL,
		ClientID:     clientID,
		ClientSecret: "client-secret",
		RedirectURL:  redirectURL,
	}, i.server.Client())
	if err := provider.Load(context.Background()); err != nil {
		t.Fatalf("Load: %v", err)
	}
	return provider
}

func TestAuthCodeURLCarriesStateNonceAndPKCEChallenge(t *testing.T) {
	provider := newIssuer(t).provider(t)

	raw, err := provider.AuthCodeURL("the-state", "the-nonce", "the-verifier")
	if err != nil {
		t.Fatalf("AuthCodeURL: %v", err)
	}
	query := mustParse(t, raw).Query()
	for field, want := range map[string]string{
		"response_type":         "code",
		"client_id":             clientID,
		"redirect_uri":          redirectURL,
		"state":                 "the-state",
		"nonce":                 "the-nonce",
		"code_challenge_method": "S256",
	} {
		if query.Get(field) != want {
			t.Errorf("%s = %q, want %q", field, query.Get(field), want)
		}
	}
	if challenge := query.Get("code_challenge"); challenge == "" || challenge == "the-verifier" {
		t.Errorf("code_challenge = %q", challenge)
	}
	if !strings.Contains(query.Get("scope"), "openid") {
		t.Errorf("scope = %q", query.Get("scope"))
	}
}

func TestExchangeVerifiesTheIDTokenAndReadsTheIdentity(t *testing.T) {
	issuer := newIssuer(t)
	provider := issuer.provider(t)

	tokens, err := provider.Exchange(context.Background(), "the-code", "the-verifier", "the-nonce")
	if err != nil {
		t.Fatalf("Exchange: %v", err)
	}
	want := domain.Identity{Subject: "subject-1", Name: "Ada Example", Email: "ada@example.com"}
	if tokens.Identity != want {
		t.Errorf("identity = %+v", tokens.Identity)
	}
	if tokens.RefreshToken != "provider-refresh-token" || tokens.IDToken == "" {
		t.Errorf("tokens not returned")
	}
	if issuer.lastForm.Get("code_verifier") != "the-verifier" || issuer.lastForm.Get("code") != "the-code" {
		t.Errorf("token request form = %v", issuer.lastForm)
	}
}

func TestExchangeRejectsAnIDTokenThatFailsVerification(t *testing.T) {
	cases := map[string]func(*testing.T, *issuer){
		"wrong nonce":    func(_ *testing.T, i *issuer) { i.claims["nonce"] = "another-nonce" },
		"wrong audience": func(_ *testing.T, i *issuer) { i.claims["aud"] = "another-client" },
		"wrong issuer":   func(_ *testing.T, i *issuer) { i.claims["iss"] = "https://idp.example.com" },
		"expired":        func(_ *testing.T, i *issuer) { i.claims["exp"] = time.Now().Add(-time.Minute).Unix() },
		"bad signature": func(t *testing.T, i *issuer) {
			other, err := rsa.GenerateKey(rand.Reader, 2048)
			if err != nil {
				t.Fatalf("generating a key: %v", err)
			}
			i.signingKey = other
		},
	}
	for name, tamper := range cases {
		t.Run(name, func(t *testing.T) {
			issuer := newIssuer(t)
			provider := issuer.provider(t)
			tamper(t, issuer)

			if _, err := provider.Exchange(context.Background(), "the-code", "the-verifier", "the-nonce"); err == nil {
				t.Error("the ID token was accepted")
			}
		})
	}
}

func TestRefreshReturnsANewVerifiedIdentity(t *testing.T) {
	issuer := newIssuer(t)
	provider := issuer.provider(t)
	delete(issuer.claims, "nonce")

	tokens, err := provider.Refresh(context.Background(), "old-refresh-token")
	if err != nil {
		t.Fatalf("Refresh: %v", err)
	}
	if tokens.Identity.Subject != "subject-1" {
		t.Errorf("identity = %+v", tokens.Identity)
	}
	if issuer.lastForm.Get("grant_type") != "refresh_token" || issuer.lastForm.Get("refresh_token") != "old-refresh-token" {
		t.Errorf("token request form = %v", issuer.lastForm)
	}
}

func TestRefreshRefusedByTheProviderIsARevokedIdentity(t *testing.T) {
	issuer := newIssuer(t)
	provider := issuer.provider(t)
	issuer.refuseTokens = true

	if _, err := provider.Refresh(context.Background(), "old-refresh-token"); !errors.Is(err, domain.ErrIdentityRevoked) {
		t.Errorf("got %v", err)
	}
}

func TestRefreshRateLimitedOrFailingAtTheProviderIsNotARevokedIdentity(t *testing.T) {
	for _, status := range []int{http.StatusTooManyRequests, http.StatusServiceUnavailable} {
		issuer := newIssuer(t)
		provider := issuer.provider(t)
		issuer.tokenStatus = status

		_, err := provider.Refresh(context.Background(), "old-refresh-token")
		if err == nil || errors.Is(err, domain.ErrIdentityRevoked) {
			t.Errorf("status %d: got %v", status, err)
		}
	}
}

func TestRefreshAnsweredWithoutTokensIsARevokedIdentity(t *testing.T) {
	issuer := newIssuer(t)
	provider := issuer.provider(t)
	issuer.emptyAnswer = true

	if _, err := provider.Refresh(context.Background(), "old-refresh-token"); !errors.Is(err, domain.ErrIdentityRevoked) {
		t.Errorf("got %v", err)
	}
}

func TestRefreshWithAnUnreachableProviderIsNotARevokedIdentity(t *testing.T) {
	issuer := newIssuer(t)
	provider := issuer.provider(t)
	issuer.server.Close()

	_, err := provider.Refresh(context.Background(), "old-refresh-token")
	if err == nil || errors.Is(err, domain.ErrIdentityRevoked) {
		t.Errorf("got %v", err)
	}
}

func TestRefreshWithAnIDTokenThatFailsVerificationIsARevokedIdentity(t *testing.T) {
	issuer := newIssuer(t)
	provider := issuer.provider(t)
	issuer.claims["aud"] = "another-client"

	if _, err := provider.Refresh(context.Background(), "old-refresh-token"); !errors.Is(err, domain.ErrIdentityRevoked) {
		t.Errorf("got %v", err)
	}
}

func TestEndSessionURLPointsAtTheProviderLogout(t *testing.T) {
	issuer := newIssuer(t)
	provider := issuer.provider(t)

	parsed := mustParse(t, provider.EndSessionURL("https://portal.example.com/"))
	if parsed.Path != "/logout" ||
		parsed.Query().Get("client_id") != clientID ||
		parsed.Query().Get("post_logout_redirect_uri") != "https://portal.example.com/" {
		t.Errorf("end session URL = %s", parsed)
	}
	if parsed.Query().Has("id_token_hint") {
		t.Error("the logout address carries a token")
	}
}

func TestProviderIsUnavailableUntilItsMetadataLoads(t *testing.T) {
	down := httptest.NewServer(http.NotFoundHandler())
	t.Cleanup(down.Close)
	provider := oidc.New(oidc.Config{IssuerURL: down.URL, ClientID: clientID, RedirectURL: redirectURL}, down.Client())

	if err := provider.Load(context.Background()); err == nil {
		t.Fatal("Load succeeded without metadata")
	}
	if provider.Ready() {
		t.Error("provider reports ready")
	}
	if _, err := provider.AuthCodeURL("s", "n", "v"); !errors.Is(err, domain.ErrProviderUnavailable) {
		t.Errorf("AuthCodeURL: %v", err)
	}
	if _, err := provider.Exchange(context.Background(), "c", "v", "n"); !errors.Is(err, domain.ErrProviderUnavailable) {
		t.Errorf("Exchange: %v", err)
	}
	if got := provider.EndSessionURL("https://portal.example.com/"); got != "https://portal.example.com/" {
		t.Errorf("EndSessionURL = %q", got)
	}
}

func mustParse(t *testing.T, raw string) *url.URL {
	t.Helper()
	parsed, err := url.Parse(raw)
	if err != nil {
		t.Fatalf("parsing %q: %v", raw, err)
	}
	return parsed
}
