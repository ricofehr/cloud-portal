package httpapi_test

import (
	"encoding/json"
	"net/http"
	"slices"
	"testing"
)

func TestConsoleConfigNeedsASession(t *testing.T) {
	p := newPortal(t)

	response := p.get("/portal/config")
	if response.StatusCode != http.StatusUnauthorized || response.Header.Get("X-Portal-Sign-In") != "required" {
		t.Errorf("config without a session = %d, sign-in header %q",
			response.StatusCode, response.Header.Get("X-Portal-Sign-In"))
	}
}

func TestConsoleConfigListsTheImageProjectsInOrder(t *testing.T) {
	p := newPortal(t)
	p.signIn("/")

	response := p.get("/portal/config")
	var config struct {
		ImageProjects []string `json:"imageProjects"`
	}
	if err := json.NewDecoder(response.Body).Decode(&config); err != nil {
		t.Fatalf("decoding the config: %v", err)
	}
	if response.StatusCode != http.StatusOK ||
		!slices.Equal(config.ImageProjects, []string{"debian-cloud", "ubuntu-os-cloud"}) {
		t.Errorf("config = %d %v", response.StatusCode, config.ImageProjects)
	}
	if got := response.Header.Get("Cache-Control"); got != "no-store" {
		t.Errorf("Cache-Control = %q", got)
	}
}

func TestUnknownPortalPathsAreNotFound(t *testing.T) {
	p := newPortal(t)
	p.signIn("/")

	if got := p.get("/portal/other").StatusCode; got != http.StatusNotFound {
		t.Errorf("/portal/other = %d", got)
	}
}
