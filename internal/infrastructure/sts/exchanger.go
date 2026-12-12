// Package sts exchanges an identity provider's ID token for a platform access token at the
// platform's token-exchange endpoint, in Google's Security Token Service shape.
package sts

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/ricofehr/cloud-portal/internal/application"
	"github.com/ricofehr/cloud-portal/internal/domain"
)

const (
	tokenPath          = "/sts/v1/token"
	grantTokenExchange = "urn:ietf:params:oauth:grant-type:token-exchange"
	typeIDToken        = "urn:ietf:params:oauth:token-type:id_token"
	typeAccessToken    = "urn:ietf:params:oauth:token-type:access_token"
	scopeCloudPlatform = "https://www.googleapis.com/auth/cloud-platform"
	maxAnswerBytes     = 1 << 20
)

// Exchanger is an application.TokenExchanger backed by the platform gateway.
type Exchanger struct {
	client   *http.Client
	endpoint string
	audience string
	clock    application.Clock
}

// New returns an exchanger for the workforce pool provider named by audience.
func New(client *http.Client, gatewayURL, audience string, clock application.Clock) *Exchanger {
	return &Exchanger{
		client:   client,
		endpoint: strings.TrimSuffix(gatewayURL, "/") + tokenPath,
		audience: audience,
		clock:    clock,
	}
}

type answer struct {
	AccessToken string `json:"access_token"`
	ExpiresIn   int64  `json:"expires_in"`
}

// Exchange trades the ID token for a platform access token.
func (e *Exchanger) Exchange(ctx context.Context, idToken string) (application.PlatformToken, error) {
	form := url.Values{
		"grant_type":           {grantTokenExchange},
		"audience":             {e.audience},
		"subject_token":        {idToken},
		"subject_token_type":   {typeIDToken},
		"requested_token_type": {typeAccessToken},
		"scope":                {scopeCloudPlatform},
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, e.endpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return application.PlatformToken{}, fmt.Errorf("building the token exchange: %w", err)
	}
	request.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	response, err := e.client.Do(request)
	if err != nil {
		return application.PlatformToken{}, fmt.Errorf("calling the token exchange: %w", err)
	}
	defer response.Body.Close() //nolint:errcheck // nothing to do about a failed close of a read body

	refused := response.StatusCode >= 400 && response.StatusCode < 500 &&
		response.StatusCode != http.StatusTooManyRequests && response.StatusCode != http.StatusRequestTimeout
	if refused {
		return application.PlatformToken{}, fmt.Errorf("%w: token exchange answered %d", domain.ErrIdentityNotAccepted, response.StatusCode)
	}
	if response.StatusCode != http.StatusOK {
		return application.PlatformToken{}, fmt.Errorf("token exchange answered %d", response.StatusCode)
	}

	var parsed answer
	if err := json.NewDecoder(io.LimitReader(response.Body, maxAnswerBytes)).Decode(&parsed); err != nil {
		return application.PlatformToken{}, fmt.Errorf("reading the token exchange answer: %w", err)
	}
	if parsed.AccessToken == "" || parsed.ExpiresIn <= 0 {
		return application.PlatformToken{}, fmt.Errorf("token exchange answer carries no usable access token")
	}
	return application.PlatformToken{
		AccessToken: parsed.AccessToken,
		Expiry:      e.clock().Add(time.Duration(parsed.ExpiresIn) * time.Second),
	}, nil
}
