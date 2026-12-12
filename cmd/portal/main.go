// Command portal serves the cloud-in-k8s web console and its backend-for-frontend.
package main

import (
	"context"
	"log/slog"
	"os"
	"os/signal"
	"syscall"

	"github.com/ricofehr/cloud-portal/internal/wiring"
	"github.com/ricofehr/cloud-portal/web"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))

	config, err := wiring.LoadConfig(os.Getenv)
	if err != nil {
		logger.Error("invalid configuration", "problems", err.Error())
		os.Exit(2)
	}
	console, err := web.Console()
	if err != nil {
		logger.Error("console files missing from the build", "cause", err.Error())
		os.Exit(2)
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	if err := wiring.Run(ctx, config, console, logger); err != nil {
		logger.Error("portal stopped", "cause", err.Error())
		os.Exit(1)
	}
}
