package httpapi

import (
	"errors"
	"html/template"
	"log/slog"
	"net/http"
	"net/url"
	"time"

	"github.com/ricofehr/cloud-portal/internal/domain"
)

const (
	sessionCookie = "portal-session"
	signInCookie  = "portal-signin"
	signInMaxAge  = 10 * time.Minute
	loginPath     = "/auth/login"
)

// cookies names and scopes the portal's cookies. Served over HTTPS they carry the __Host-
// prefix, which browsers only accept as Secure, host-only cookies.
type cookies struct {
	secure bool
}

func newCookies(externalURL *url.URL) cookies {
	return cookies{secure: externalURL.Scheme == "https"}
}

func (c cookies) name(base string) string {
	if c.secure {
		return "__Host-" + base
	}
	return base
}

func (c cookies) set(w http.ResponseWriter, base, value string, maxAge time.Duration) {
	//nolint:gosec // Secure follows the scheme the portal is served over, see newCookies
	http.SetCookie(w, &http.Cookie{
		Name:     c.name(base),
		Value:    value,
		Path:     "/",
		MaxAge:   int(maxAge.Seconds()),
		HttpOnly: true,
		Secure:   c.secure,
		SameSite: http.SameSiteLaxMode,
	})
}

func (c cookies) clear(w http.ResponseWriter, base string) {
	//nolint:gosec // Secure follows the scheme the portal is served over, see newCookies
	http.SetCookie(w, &http.Cookie{
		Name:     c.name(base),
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   c.secure,
		SameSite: http.SameSiteLaxMode,
	})
}

func (c cookies) get(r *http.Request, base string) string {
	cookie, err := r.Cookie(c.name(base))
	if err != nil {
		return ""
	}
	return cookie.Value
}

type authHandlers struct {
	sessions    Sessions
	cookies     cookies
	externalURL *url.URL
	logger      *slog.Logger
}

func (h *authHandlers) login(w http.ResponseWriter, r *http.Request) {
	redirectURL, state, err := h.sessions.BeginSignIn(r.URL.Query().Get("return_to"))
	if err != nil {
		h.signInFailed(w, http.StatusServiceUnavailable, "Sign-in is not available right now.", err)
		return
	}
	h.cookies.set(w, signInCookie, state, signInMaxAge)
	w.Header().Set("Cache-Control", "no-store")
	//nolint:gosec // the address is built from the identity provider's own metadata
	http.Redirect(w, r, redirectURL, http.StatusFound)
}

func (h *authHandlers) callback(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	state := query.Get("state")
	expected := h.cookies.get(r, signInCookie)
	h.cookies.clear(w, signInCookie)

	if state == "" || state != expected || query.Get("code") == "" {
		h.signInFailed(w, http.StatusBadRequest, "The sign-in could not be completed.", domain.ErrSignInRejected)
		return
	}
	session, returnTo, err := h.sessions.CompleteSignIn(r.Context(), state, query.Get("code"))
	switch {
	case errors.Is(err, domain.ErrIdentityNotAccepted):
		h.signInFailed(w, http.StatusForbidden, "Your identity is not accepted by the platform.", err)
		return
	case errors.Is(err, domain.ErrSignInRejected):
		h.signInFailed(w, http.StatusBadRequest, "The sign-in could not be completed.", err)
		return
	case err != nil:
		h.signInFailed(w, http.StatusBadGateway, "Sign-in is not available right now.", err)
		return
	}
	h.cookies.set(w, sessionCookie, session.ID, 0)
	w.Header().Set("Cache-Control", "no-store")
	//nolint:gosec // the use case only returns a path of the console itself
	http.Redirect(w, r, returnTo, http.StatusFound)
}

func (h *authHandlers) me(w http.ResponseWriter, r *http.Request) {
	identity, err := h.sessions.Identity(h.cookies.get(r, sessionCookie))
	if err != nil {
		writeSignInRequired(w)
		return
	}
	writeJSON(w, map[string]string{
		"subject": identity.Subject,
		"name":    identity.Name,
		"email":   identity.Email,
	})
}

func (h *authHandlers) logout(w http.ResponseWriter, r *http.Request) {
	home := h.externalURL.JoinPath("/").String()
	redirectTo := h.sessions.SignOut(h.cookies.get(r, sessionCookie), home)
	h.cookies.clear(w, sessionCookie)
	writeJSON(w, map[string]string{"redirectTo": redirectTo})
}

var signInErrorPage = template.Must(template.New("sign-in-error").Parse(`<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sign-in error</title></head>
<body style="font-family: system-ui, sans-serif; max-width: 32rem; margin: 4rem auto; padding: 0 1rem">
<h1 style="font-size: 1.25rem">Sign-in error</h1>
<p>{{.Message}}</p>
<p><a href="{{.Retry}}">Try again</a></p>
</body>
</html>
`))

func (h *authHandlers) signInFailed(w http.ResponseWriter, code int, message string, cause error) {
	h.logger.Warn("sign-in failed", "status", code, "cause", cause.Error())
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = signInErrorPage.Execute(w, struct{ Message, Retry string }{Message: message, Retry: loginPath})
}
