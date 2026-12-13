package sts_test

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"
	"time"

	"github.com/ricofehr/cloud-portal/internal/domain"
	"github.com/ricofehr/cloud-portal/internal/infrastructure/sts"
)

const audience = "//iam.googleapis.com/locations/global/workforcePools/people/providers/corp-idp"

var now = time.Date(2030, 1, 1, 12, 0, 0, 0, time.UTC)

func exchange(t *testing.T, handler http.HandlerFunc) (string, time.Time, error) {
	t.Helper()
	gateway := httptest.NewServer(handler)
	t.Cleanup(gateway.Close)
	exchanger := sts.New(gateway.Client(), gateway.URL+"/", audience, func() time.Time { return now })
	token, err := exchanger.Exchange(context.Background(), "the-id-token")
	return token.AccessToken, token.Expiry, err
}

func TestExchangeSendsGooglesTokenExchangeForm(t *testing.T) {
	var path, contentType string
	var form url.Values
	token, expiry, err := exchange(t, func(w http.ResponseWriter, r *http.Request) {
		path, contentType = r.URL.Path, r.Header.Get("Content-Type")
		_ = r.ParseForm()
		form = r.PostForm
		_, _ = w.Write([]byte(`{"access_token":"platform","expires_in":3600,"token_type":"Bearer"}`))
	})
	if err != nil {
		t.Fatalf("Exchange: %v", err)
	}
	if token != "platform" || !expiry.Equal(now.Add(time.Hour)) {
		t.Errorf("token = %q, expiry = %v", token, expiry)
	}
	if path != "/sts/v1/token" || contentType != "application/x-www-form-urlencoded" {
		t.Errorf("path = %q, content type = %q", path, contentType)
	}
	want := map[string]string{
		"grant_type":           "urn:ietf:params:oauth:grant-type:token-exchange",
		"audience":             audience,
		"subject_token":        "the-id-token",
		"subject_token_type":   "urn:ietf:params:oauth:token-type:id_token",
		"requested_token_type": "urn:ietf:params:oauth:token-type:access_token",
		"scope":                "https://www.googleapis.com/auth/cloud-platform",
	}
	if len(form) != len(want) {
		t.Errorf("form has %d fields, want %d: %v", len(form), len(want), form)
	}
	for field, value := range want {
		if form.Get(field) != value {
			t.Errorf("%s = %q, want %q", field, form.Get(field), value)
		}
	}
}

func TestExchangeRejectedByThePlatform(t *testing.T) {
	_, _, err := exchange(t, func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, `{"error":"invalid_grant"}`, http.StatusBadRequest)
	})
	if !errors.Is(err, domain.ErrIdentityNotAccepted) {
		t.Errorf("got %v", err)
	}
}

func TestExchangeFailureOfThePlatformIsNotARejection(t *testing.T) {
	for _, status := range []int{http.StatusInternalServerError, http.StatusTooManyRequests, http.StatusRequestTimeout} {
		_, _, err := exchange(t, func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(status)
		})
		if err == nil || errors.Is(err, domain.ErrIdentityNotAccepted) {
			t.Errorf("status %d: got %v", status, err)
		}
	}
}

func TestExchangeMalformedAnswer(t *testing.T) {
	for name, body := range map[string]string{
		"not json":   `<html>`,
		"no token":   `{"expires_in":3600}`,
		"no expiry":  `{"access_token":"platform"}`,
		"bad expiry": `{"access_token":"platform","expires_in":-1}`,
	} {
		_, _, err := exchange(t, func(w http.ResponseWriter, _ *http.Request) {
			_, _ = w.Write([]byte(body))
		})
		if err == nil {
			t.Errorf("%s: no error", name)
		}
	}
}
