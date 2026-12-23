package wiring_test

import (
	"bytes"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/ricofehr/cloud-portal/internal/wiring"
)

const clientSecret = "s3cr3t-value"

func validEnv(t *testing.T) map[string]string {
	t.Helper()
	secretFile := filepath.Join(t.TempDir(), "client-secret")
	if err := os.WriteFile(secretFile, []byte(clientSecret+"\n"), 0o600); err != nil {
		t.Fatalf("writing the secret file: %v", err)
	}
	return map[string]string{
		"PORTAL_EXTERNAL_URL":            "https://portal.example.com",
		"PORTAL_GATEWAY_URL":             "http://gateway.example.svc",
		"PORTAL_OIDC_ISSUER_URL":         "https://idp.example.com/realms/cloud",
		"PORTAL_OIDC_CLIENT_ID":          "portal",
		"PORTAL_OIDC_CLIENT_SECRET_FILE": secretFile,
		"PORTAL_FEDERATION_AUDIENCE":     "//iam.googleapis.com/locations/global/workforcePools/people/providers/corp-idp",
	}
}

func load(env map[string]string) (wiring.Config, error) {
	return wiring.LoadConfig(func(name string) string { return env[name] })
}

func TestLoadConfigAppliesDefaults(t *testing.T) {
	config, err := load(validEnv(t))
	if err != nil {
		t.Fatalf("LoadConfig: %v", err)
	}
	if config.ListenAddr != ":8080" || config.SessionIdle != time.Hour || config.SessionMax != 8*time.Hour ||
		config.GatewayTimeout != 30*time.Second {
		t.Errorf("defaults: %+v", config)
	}
	if string(config.ClientSecret) != clientSecret {
		t.Errorf("the secret was not read from its file")
	}
}

func TestLoadConfigNamesEachMissingSetting(t *testing.T) {
	for name := range validEnv(t) {
		env := validEnv(t)
		delete(env, name)

		_, err := load(env)
		if err == nil || !strings.Contains(err.Error(), name+" is required") {
			t.Errorf("without %s: %v", name, err)
		}
	}
}

func TestLoadConfigReportsEveryProblemAtOnce(t *testing.T) {
	_, err := load(map[string]string{})
	if err == nil {
		t.Fatal("an empty environment was accepted")
	}
	for _, name := range []string{"PORTAL_EXTERNAL_URL", "PORTAL_GATEWAY_URL", "PORTAL_OIDC_ISSUER_URL"} {
		if !strings.Contains(err.Error(), name) {
			t.Errorf("%s is not named in: %v", name, err)
		}
	}
}

func TestLoadConfigRejectsInconsistentSettings(t *testing.T) {
	cases := map[string]struct{ name, value, want string }{
		"relative external URL":  {"PORTAL_EXTERNAL_URL", "portal.example.com", "PORTAL_EXTERNAL_URL must be an absolute"},
		"external URL path":      {"PORTAL_EXTERNAL_URL", "https://example.com/portal", "PORTAL_EXTERNAL_URL must not carry a path"},
		"external URL user":      {"PORTAL_EXTERNAL_URL", "https://someone@example.com", "PORTAL_EXTERNAL_URL must not carry a path"},
		"external default port":  {"PORTAL_EXTERNAL_URL", "https://example.com:443", "must not state the default port"},
		"plain HTTP off host":    {"PORTAL_EXTERNAL_URL", "http://portal.example.com", "must use https unless"},
		"gateway scheme":         {"PORTAL_GATEWAY_URL", "ftp://gateway.example.svc", "PORTAL_GATEWAY_URL must be an absolute"},
		"issuer":                 {"PORTAL_OIDC_ISSUER_URL", "cloud", "PORTAL_OIDC_ISSUER_URL must be an absolute"},
		"audience":               {"PORTAL_FEDERATION_AUDIENCE", "portal", "PORTAL_FEDERATION_AUDIENCE must start with"},
		"duration":               {"PORTAL_GATEWAY_TIMEOUT", "soon", "PORTAL_GATEWAY_TIMEOUT must be a positive duration"},
		"idle above maximum":     {"PORTAL_SESSION_IDLE_TIMEOUT", "24h", "PORTAL_SESSION_IDLE_TIMEOUT must not exceed"},
		"secret file missing":    {"PORTAL_OIDC_CLIENT_SECRET_FILE", "/nonexistent/secret", "names a file that cannot be read"},
		"image project":          {"PORTAL_IMAGE_PROJECTS", "debian-cloud,Ubuntu", `PORTAL_IMAGE_PROJECTS holds "Ubuntu"`},
		"empty image project":    {"PORTAL_IMAGE_PROJECTS", "debian-cloud,,ubuntu-os-cloud", `PORTAL_IMAGE_PROJECTS holds ""`},
		"repeated image project": {"PORTAL_IMAGE_PROJECTS", "debian-cloud, debian-cloud", `PORTAL_IMAGE_PROJECTS lists "debian-cloud" twice`},
	}
	for label, c := range cases {
		env := validEnv(t)
		env[c.name] = c.value

		_, err := load(env)
		if err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("%s: %v", label, err)
		}
	}
}

func TestLoadConfigReadsImageProjects(t *testing.T) {
	cases := map[string]struct {
		value string
		want  []string
	}{
		"default":         {"", []string{"debian-cloud", "ubuntu-os-cloud"}},
		"order kept":      {"ubuntu-os-cloud,debian-cloud", []string{"ubuntu-os-cloud", "debian-cloud"}},
		"blanks trimmed":  {" rocky-linux-cloud , debian-cloud ", []string{"rocky-linux-cloud", "debian-cloud"}},
		"single projects": {"my-images", []string{"my-images"}},
	}
	for label, c := range cases {
		env := validEnv(t)
		env["PORTAL_IMAGE_PROJECTS"] = c.value

		config, err := load(env)
		if err != nil {
			t.Fatalf("%s: %v", label, err)
		}
		if !slices.Equal(config.ImageProjects, c.want) {
			t.Errorf("%s: got %v, want %v", label, config.ImageProjects, c.want)
		}
	}
}

func TestLoadConfigAcceptsPlainHTTPOnTheMachineItself(t *testing.T) {
	for _, external := range []string{"http://localhost:5173", "http://127.0.0.1:8080", "http://[::1]:8080"} {
		env := validEnv(t)
		env["PORTAL_EXTERNAL_URL"] = external
		if _, err := load(env); err != nil {
			t.Errorf("%s: %v", external, err)
		}
	}
}

func TestLoadConfigRejectsAnEmptySecretFile(t *testing.T) {
	env := validEnv(t)
	if err := os.WriteFile(env["PORTAL_OIDC_CLIENT_SECRET_FILE"], []byte("\n"), 0o600); err != nil {
		t.Fatalf("emptying the secret file: %v", err)
	}
	if _, err := load(env); err == nil || !strings.Contains(err.Error(), "names an empty file") {
		t.Errorf("got %v", err)
	}
}

func TestLoadConfigTrustsTheSystemAuthoritiesWithoutABundle(t *testing.T) {
	config, err := load(validEnv(t))
	if err != nil {
		t.Fatalf("LoadConfig: %v", err)
	}
	if config.RootCAs != nil {
		t.Errorf("a pool of authorities was built without a bundle")
	}
}

func TestLoadConfigRejectsABundleWithoutCertificates(t *testing.T) {
	cases := map[string]struct{ content, want string }{
		"empty":          {"", "PORTAL_CA_BUNDLE_FILE names a file that holds no certificate"},
		"no certificate": {"-----BEGIN PUBLIC KEY-----\nAAAA\n-----END PUBLIC KEY-----\n", "PORTAL_CA_BUNDLE_FILE names a file that holds no certificate"},
	}
	for label, c := range cases {
		env := validEnv(t)
		env["PORTAL_CA_BUNDLE_FILE"] = filepath.Join(t.TempDir(), "ca.crt")
		if err := os.WriteFile(env["PORTAL_CA_BUNDLE_FILE"], []byte(c.content), 0o600); err != nil {
			t.Fatalf("writing the bundle: %v", err)
		}
		if _, err := load(env); err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("%s: %v", label, err)
		}
	}
}

func TestLoadConfigRejectsAnUnreadableBundle(t *testing.T) {
	env := validEnv(t)
	env["PORTAL_CA_BUNDLE_FILE"] = "/nonexistent/ca.crt"
	if _, err := load(env); err == nil || !strings.Contains(err.Error(), "PORTAL_CA_BUNDLE_FILE names a file that cannot be read") {
		t.Errorf("got %v", err)
	}
}

func TestTheSecretIsNeverPrinted(t *testing.T) {
	config, err := load(validEnv(t))
	if err != nil {
		t.Fatalf("LoadConfig: %v", err)
	}
	var logged bytes.Buffer
	slog.New(slog.NewJSONHandler(&logged, nil)).Info("configuration", "config", config, "secret", config.ClientSecret)

	printed := fmt.Sprintf("%v %+v %#v %s", config, config, config, config.ClientSecret) + logged.String()
	if strings.Contains(printed, clientSecret) {
		t.Errorf("the secret was printed: %s", printed)
	}
}
