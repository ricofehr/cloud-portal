// Package httpapi is the portal's HTTP surface: sign-in, the API proxy, the console files and
// the health endpoints.
package httpapi

import (
	"context"
	"crypto/x509"
	"encoding/json"
	"io/fs"
	"log/slog"
	"net/http"
	"net/url"
	"time"

	"github.com/ricofehr/cloud-portal/internal/domain"
)

const (
	consoleHeader      = "X-Requested-With"
	consoleHeaderValue = "portal"
	// signInHeader marks the portal's own "no session" answer, so the console can tell it from
	// an authentication error of the platform, which signing in again would not cure.
	signInHeader      = "X-Portal-Sign-In"
	signInHeaderValue = "required"
	contentSecurity   = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
		"object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
	strictTransport = "max-age=31536000"
)

// Sessions is what the HTTP layer needs from the sign-in use cases.
type Sessions interface {
	BeginSignIn(returnTo string) (redirectURL, state string, err error)
	CompleteSignIn(ctx context.Context, state, code string) (domain.Session, string, error)
	Identity(id string) (domain.Identity, error)
	AccessToken(ctx context.Context, id string) (string, error)
	SignOut(id, returnTo string) string
}

// Options configures the HTTP surface.
type Options struct {
	Sessions       Sessions
	ExternalURL    *url.URL
	GatewayURL     *url.URL
	GatewayTimeout time.Duration
	// RootCAs are the certificate authorities trusted when calling the gateway; nil means the
	// system's.
	RootCAs *x509.CertPool
	// Services are the gateway path prefixes the console may reach.
	Services []string
	// ImageProjects are the projects holding the installation's public images, served to the
	// console.
	ImageProjects []string
	// Console holds the built console files, with index.html at its root.
	Console fs.FS
	// Ready reports whether the portal can serve sign-in.
	Ready  func() bool
	Logger *slog.Logger
}

// NewHandler assembles the portal's routes.
func NewHandler(options Options) http.Handler {
	cookies := newCookies(options.ExternalURL)
	auth := &authHandlers{
		sessions:    options.Sessions,
		cookies:     cookies,
		externalURL: options.ExternalURL,
		logger:      options.Logger,
	}
	proxy := newProxy(options, cookies)
	fromConsole := requireConsole(options.ExternalURL)

	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
	mux.HandleFunc("GET /readyz", func(w http.ResponseWriter, _ *http.Request) {
		if !options.Ready() {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		w.WriteHeader(http.StatusOK)
	})
	mux.HandleFunc("GET /auth/login", auth.login)
	mux.HandleFunc("GET /auth/callback", auth.callback)
	mux.HandleFunc("GET /auth/me", auth.me)
	mux.Handle("POST /auth/logout", fromConsole(http.HandlerFunc(auth.logout)))
	mux.HandleFunc("/auth/", http.NotFound)
	mux.Handle("GET /portal/config", &consoleConfig{
		sessions:      options.Sessions,
		cookies:       cookies,
		imageProjects: options.ImageProjects,
	})
	mux.HandleFunc("/portal/", http.NotFound)
	mux.Handle("/api/", fromConsole(proxy))
	mux.Handle("/", newConsole(options.Console))

	return securityHeaders(options.ExternalURL.Scheme == "https", mux)
}

func securityHeaders(overHTTPS bool, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		setSecurityHeaders(w.Header(), overHTTPS)
		next.ServeHTTP(w, r)
	})
}

func setSecurityHeaders(header http.Header, overHTTPS bool) {
	if overHTTPS {
		header.Set("Strict-Transport-Security", strictTransport)
	}
	header.Set("Content-Security-Policy", contentSecurity)
	header.Set("X-Content-Type-Options", "nosniff")
	header.Set("Referrer-Policy", "same-origin")
}

// requireConsole rejects a state-changing request that does not prove it comes from the console:
// it must carry a header a cross-origin page cannot send without a preflight, and its Origin,
// when the browser states one, must be the portal's own.
func requireConsole(externalURL *url.URL) func(http.Handler) http.Handler {
	origin := externalURL.Scheme + "://" + externalURL.Host
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if isSafe(r.Method) {
				next.ServeHTTP(w, r)
				return
			}
			stated := r.Header.Get("Origin")
			if r.Header.Get(consoleHeader) != consoleHeaderValue || (stated != "" && stated != origin) {
				writeError(w, http.StatusForbidden, "PERMISSION_DENIED", "The request does not come from the console.")
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

func isSafe(method string) bool {
	return method == http.MethodGet || method == http.MethodHead || method == http.MethodOptions
}

type errorBody struct {
	Error errorDetail `json:"error"`
}

type errorDetail struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
	Status  string `json:"status"`
}

// writeError answers in the error shape of the platform API, so the console handles one format.
func writeError(w http.ResponseWriter, code int, status, message string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(errorBody{Error: errorDetail{Code: code, Message: message, Status: status}})
}

func writeSignInRequired(w http.ResponseWriter) {
	w.Header().Set(signInHeader, signInHeaderValue)
	writeError(w, http.StatusUnauthorized, "UNAUTHENTICATED", "Sign in to continue.")
}

func writeJSON(w http.ResponseWriter, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_ = json.NewEncoder(w).Encode(value)
}
