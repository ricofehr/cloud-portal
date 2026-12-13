package httpapi

import (
	"crypto/tls"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httputil"
	"net/url"
	"strings"

	"github.com/ricofehr/cloud-portal/internal/domain"
)

const apiPrefix = "/api/"

// forwardedHeaders are the only request headers of the browser that reach the gateway.
var forwardedHeaders = []string{
	"Accept", "Accept-Encoding", "Accept-Language", "Content-Type", "If-Match", "If-None-Match", "User-Agent",
}

// returnedHeaders are the only answer headers of the gateway that reach the browser.
var returnedHeaders = []string{"Content-Type", "Content-Length", "Content-Encoding", "Etag", "Date", "Vary"}

// proxy forwards console calls to the platform gateway with the session's access token.
type proxy struct {
	sessions Sessions
	cookies  cookies
	services map[string]bool
	forward  *httputil.ReverseProxy
	logger   *slog.Logger
}

func newProxy(options Options, cookies cookies) *proxy {
	services := make(map[string]bool, len(options.Services))
	for _, service := range options.Services {
		services[service] = true
	}
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.ResponseHeaderTimeout = options.GatewayTimeout
	if options.RootCAs != nil {
		transport.TLSClientConfig = &tls.Config{RootCAs: options.RootCAs, MinVersion: tls.VersionTLS12}
	}

	return &proxy{
		sessions: options.Sessions,
		cookies:  cookies,
		services: services,
		logger:   options.Logger,
		forward: &httputil.ReverseProxy{
			Rewrite:   rewriteTo(options.GatewayURL),
			Transport: transport,
			ModifyResponse: func(response *http.Response) error {
				returned := make(http.Header, len(returnedHeaders)+4)
				for _, name := range returnedHeaders {
					if values := response.Header.Values(name); len(values) > 0 {
						returned[name] = values
					}
				}
				returned.Set("Cache-Control", "no-store")
				setSecurityHeaders(returned, options.ExternalURL.Scheme == "https")
				response.Header = returned
				return nil
			},
			ErrorHandler: gatewayUnavailable(options.Logger),
		},
	}
}

func (p *proxy) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	service, _, _ := strings.Cut(strings.TrimPrefix(r.URL.Path, apiPrefix), "/")
	if !p.services[service] || !isPlainPath(r.URL.Path) {
		writeError(w, http.StatusNotFound, "NOT_FOUND", "Not found.")
		return
	}
	token, err := p.sessions.AccessToken(r.Context(), p.cookies.get(r, sessionCookie))
	switch {
	case errors.Is(err, domain.ErrNoSession):
		writeSignInRequired(w)
		return
	case err != nil:
		p.logger.Error("renewing the platform credential failed", "cause", err.Error())
		writeError(w, http.StatusServiceUnavailable, "UNAVAILABLE", "Your session could not be renewed right now. Try again.")
		return
	}
	// Only the listed headers of the browser go to the gateway, with the session's own
	// credential: no cookie, no credential of the browser's, no protocol upgrade.
	outbound := make(http.Header, len(forwardedHeaders)+1)
	for _, name := range forwardedHeaders {
		if values := r.Header.Values(name); len(values) > 0 {
			outbound[name] = values
		}
	}
	outbound.Set("Authorization", "Bearer "+token)
	r.Header = outbound
	p.forward.ServeHTTP(finalAnswerOnly{w}, r)
}

// finalAnswerOnly drops interim (1xx) answers of the gateway: the reverse proxy relays them with
// the gateway's headers as they are, and clears the headers already set for the final answer.
type finalAnswerOnly struct {
	http.ResponseWriter
}

func (w finalAnswerOnly) WriteHeader(status int) {
	if status >= http.StatusContinue && status < http.StatusOK {
		return
	}
	w.ResponseWriter.WriteHeader(status)
}

// Unwrap lets the reverse proxy reach the underlying writer to flush.
func (w finalAnswerOnly) Unwrap() http.ResponseWriter {
	return w.ResponseWriter
}

// isPlainPath refuses dot segments, which the gateway could resolve to a path outside the
// service the allow-list checked. The router does not clean them when they arrive encoded.
func isPlainPath(requested string) bool {
	for segment := range strings.SplitSeq(requested, "/") {
		if segment == "." || segment == ".." {
			return false
		}
	}
	return true
}

func rewriteTo(gateway *url.URL) func(*httputil.ProxyRequest) {
	return func(request *httputil.ProxyRequest) {
		request.Out.URL.Scheme = gateway.Scheme
		request.Out.URL.Host = gateway.Host
		request.Out.URL.Path = strings.TrimSuffix(gateway.Path, "/") + "/" + strings.TrimPrefix(request.In.URL.Path, apiPrefix)
		request.Out.URL.RawPath = ""
		request.Out.Host = gateway.Host
	}
}

func gatewayUnavailable(logger *slog.Logger) func(http.ResponseWriter, *http.Request, error) {
	return func(w http.ResponseWriter, r *http.Request, err error) {
		logger.Error("gateway call failed", "method", r.Method, "path", r.URL.Path, "cause", err.Error())
		writeError(w, http.StatusBadGateway, "UNAVAILABLE", "The platform API is not reachable.")
	}
}
