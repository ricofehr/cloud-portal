package httpapi

import (
	"io/fs"
	"net/http"
	"path"
	"strings"
)

const (
	indexFile    = "index.html"
	assetsPrefix = "/assets/"
)

// console serves the built console. Any path that is not a file is a console route and gets the
// application itself, so deep links work.
type console struct {
	files  fs.FS
	server http.Handler
}

func newConsole(files fs.FS) *console {
	return &console{files: files, server: http.FileServerFS(files)}
}

func (c *console) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	name := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
	if name != "" && c.isFile(name) {
		if strings.HasPrefix(r.URL.Path, assetsPrefix) {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		}
		c.server.ServeHTTP(w, r)
		return
	}
	if strings.HasPrefix(r.URL.Path, assetsPrefix) {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "no-cache")
	http.ServeFileFS(w, r, c.files, indexFile)
}

func (c *console) isFile(name string) bool {
	info, err := fs.Stat(c.files, name)
	return err == nil && !info.IsDir()
}
