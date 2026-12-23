package httpapi

import "net/http"

// consoleConfig serves what the console must know about the installation and cannot learn from
// the platform API, to signed-in people only.
type consoleConfig struct {
	sessions      Sessions
	cookies       cookies
	imageProjects []string
}

type consoleConfigBody struct {
	ImageProjects []string `json:"imageProjects"`
}

func (c *consoleConfig) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if _, err := c.sessions.Identity(c.cookies.get(r, sessionCookie)); err != nil {
		writeSignInRequired(w)
		return
	}
	writeJSON(w, consoleConfigBody{ImageProjects: c.imageProjects})
}
