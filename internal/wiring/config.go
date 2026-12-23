// Package wiring loads the configuration and assembles the portal.
package wiring

import (
	"crypto/x509"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/url"
	"os"
	"regexp"
	"slices"
	"strings"
	"time"
)

const (
	envListenAddr      = "PORTAL_LISTEN_ADDR"
	envExternalURL     = "PORTAL_EXTERNAL_URL"
	envGatewayURL      = "PORTAL_GATEWAY_URL"
	envGatewayTimeout  = "PORTAL_GATEWAY_TIMEOUT"
	envIssuerURL       = "PORTAL_OIDC_ISSUER_URL"
	envClientID        = "PORTAL_OIDC_CLIENT_ID"
	envClientSecretRef = "PORTAL_OIDC_CLIENT_SECRET_FILE"
	envAudience        = "PORTAL_FEDERATION_AUDIENCE"
	envSessionIdle     = "PORTAL_SESSION_IDLE_TIMEOUT"
	envSessionMax      = "PORTAL_SESSION_MAX_LIFETIME"
	envCABundle        = "PORTAL_CA_BUNDLE_FILE"
	envImageProjects   = "PORTAL_IMAGE_PROJECTS"

	audiencePrefix = "//iam.googleapis.com/locations/global/workforcePools/"
)

var (
	// defaultImageProjects match the image catalogue cloud-in-k8s's chart ships by default.
	defaultImageProjects = []string{"debian-cloud", "ubuntu-os-cloud"}
	projectIDPattern     = regexp.MustCompile(`^[a-z][-a-z0-9]{4,28}[a-z0-9]$`)
)

// Secret is a value that must never be printed.
type Secret string

const redacted = "[redacted]"

// String hides the value from formatted output.
func (Secret) String() string { return redacted }

// MarshalText hides the value from encoders such as JSON.
func (Secret) MarshalText() ([]byte, error) { return []byte(redacted), nil }

// GoString hides the value from the %#v format.
func (Secret) GoString() string { return redacted }

// LogValue hides the value from structured logs.
func (Secret) LogValue() slog.Value { return slog.StringValue(redacted) }

// Config is the portal's configuration.
type Config struct {
	ListenAddr     string
	ExternalURL    *url.URL
	GatewayURL     *url.URL
	GatewayTimeout time.Duration
	IssuerURL      string
	ClientID       string
	ClientSecret   Secret
	Audience       string
	SessionIdle    time.Duration
	SessionMax     time.Duration
	// RootCAs is the system's certificate authorities plus the configured bundle; nil without a
	// bundle, which means the system's alone.
	RootCAs *x509.CertPool
	// ImageProjects are the projects holding the installation's public images, in the order the
	// console shows them.
	ImageProjects []string
}

// LoadConfig reads the configuration from the environment. It reports every problem at once,
// each naming its setting.
func LoadConfig(getenv func(string) string) (Config, error) {
	loader := loader{getenv: getenv}
	config := Config{
		ListenAddr:     loader.optional(envListenAddr, ":8080"),
		ExternalURL:    loader.baseURL(envExternalURL),
		GatewayURL:     loader.baseURL(envGatewayURL),
		GatewayTimeout: loader.duration(envGatewayTimeout, 30*time.Second),
		IssuerURL:      loader.required(envIssuerURL),
		ClientID:       loader.required(envClientID),
		ClientSecret:   loader.secretFile(envClientSecretRef),
		Audience:       loader.required(envAudience),
		SessionIdle:    loader.duration(envSessionIdle, time.Hour),
		SessionMax:     loader.duration(envSessionMax, 8*time.Hour),
		RootCAs:        loader.caBundle(envCABundle),
		ImageProjects:  loader.projectIDs(envImageProjects, defaultImageProjects),
	}
	if config.ExternalURL != nil {
		loader.checkExternalURL(config.ExternalURL)
	}
	if config.IssuerURL != "" {
		if _, err := absoluteURL(config.IssuerURL); err != nil {
			loader.fail(envIssuerURL, err.Error())
		}
	}
	if config.Audience != "" && !strings.HasPrefix(config.Audience, audiencePrefix) {
		loader.fail(envAudience, "must start with "+audiencePrefix)
	}
	if config.SessionIdle > config.SessionMax {
		loader.fail(envSessionIdle, "must not exceed "+envSessionMax)
	}
	return config, errors.Join(loader.problems...)
}

type loader struct {
	getenv   func(string) string
	problems []error
}

func (l *loader) fail(name, reason string) {
	l.problems = append(l.problems, fmt.Errorf("%s %s", name, reason))
}

// checkExternalURL keeps the public address to what a browser states as its origin, and plain
// HTTP to the machine itself: over HTTP the session cookie is neither Secure nor host-bound.
func (l *loader) checkExternalURL(external *url.URL) {
	if strings.Trim(external.Path, "/") != "" || external.RawQuery != "" || external.Fragment != "" || external.User != nil {
		l.fail(envExternalURL, "must not carry a path, a query, a fragment or credentials")
	}
	port := external.Port()
	if (external.Scheme == "https" && port == "443") || (external.Scheme == "http" && port == "80") {
		l.fail(envExternalURL, "must not state the default port of its scheme")
	}
	if external.Scheme == "http" && !isLoopback(external.Hostname()) {
		l.fail(envExternalURL, "must use https unless the host is localhost or a loopback address")
	}
}

func isLoopback(host string) bool {
	if host == "localhost" {
		return true
	}
	address := net.ParseIP(host)
	return address != nil && address.IsLoopback()
}

func (l *loader) optional(name, fallback string) string {
	if value := l.getenv(name); value != "" {
		return value
	}
	return fallback
}

func (l *loader) required(name string) string {
	value := l.getenv(name)
	if value == "" {
		l.fail(name, "is required")
	}
	return value
}

func (l *loader) baseURL(name string) *url.URL {
	value := l.required(name)
	if value == "" {
		return nil
	}
	parsed, err := absoluteURL(value)
	if err != nil {
		l.fail(name, err.Error())
		return nil
	}
	return parsed
}

func (l *loader) duration(name string, fallback time.Duration) time.Duration {
	value := l.getenv(name)
	if value == "" {
		return fallback
	}
	parsed, err := time.ParseDuration(value)
	if err != nil || parsed <= 0 {
		l.fail(name, "must be a positive duration such as 30s or 1h")
		return fallback
	}
	return parsed
}

func (l *loader) secretFile(name string) Secret {
	path := l.required(name)
	if path == "" {
		return ""
	}
	content, err := os.ReadFile(path) //nolint:gosec // the path is the operator's own configuration
	if err != nil {
		l.fail(name, "names a file that cannot be read")
		return ""
	}
	secret := strings.TrimSpace(string(content))
	if secret == "" {
		l.fail(name, "names an empty file")
	}
	return Secret(secret)
}

// projectIDs reads a comma-separated list of project ids, blanks around each entry ignored.
func (l *loader) projectIDs(name string, fallback []string) []string {
	value := l.getenv(name)
	if strings.TrimSpace(value) == "" {
		return fallback
	}
	var ids []string
	for _, entry := range strings.Split(value, ",") {
		id := strings.TrimSpace(entry)
		switch {
		case !projectIDPattern.MatchString(id):
			l.fail(name, fmt.Sprintf("holds %q, which is not a project id", id))
		case slices.Contains(ids, id):
			l.fail(name, fmt.Sprintf("lists %q twice", id))
		default:
			ids = append(ids, id)
		}
	}
	return ids
}

// caBundle adds the certificates of the named PEM file to a copy of the system's authorities.
func (l *loader) caBundle(name string) *x509.CertPool {
	path := l.getenv(name)
	if path == "" {
		return nil
	}
	content, err := os.ReadFile(path) //nolint:gosec // the path is the operator's own configuration
	if err != nil {
		l.fail(name, "names a file that cannot be read")
		return nil
	}
	roots, err := x509.SystemCertPool()
	if err != nil {
		l.fail(name, "cannot be added to the system's certificate authorities: "+err.Error())
		return nil
	}
	if !roots.AppendCertsFromPEM(content) {
		l.fail(name, "names a file that holds no certificate")
		return nil
	}
	return roots
}

func absoluteURL(value string) (*url.URL, error) {
	parsed, err := url.Parse(value)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		return nil, errors.New("must be an absolute http or https URL")
	}
	return parsed, nil
}
