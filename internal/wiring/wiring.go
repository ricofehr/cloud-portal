package wiring

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"io/fs"
	"log/slog"
	"net/http"
	"time"

	"github.com/ricofehr/cloud-portal/internal/application"
	"github.com/ricofehr/cloud-portal/internal/domain"
	"github.com/ricofehr/cloud-portal/internal/infrastructure/httpapi"
	"github.com/ricofehr/cloud-portal/internal/infrastructure/memory"
	"github.com/ricofehr/cloud-portal/internal/infrastructure/oidc"
	"github.com/ricofehr/cloud-portal/internal/infrastructure/sts"
)

const (
	callbackPath       = "/auth/callback"
	providerRetryDelay = 5 * time.Second
	sweepInterval      = time.Minute
	outboundTimeout    = 15 * time.Second
	shutdownGrace      = 10 * time.Second
	// maxPendingSignIns bounds what unauthenticated sign-in requests can make the portal keep.
	maxPendingSignIns = 10000
	maxHeaderBytes    = 16 << 10
	idleTimeout       = 2 * time.Minute
)

// services are the gateway path prefixes the console reaches. A service area added to the
// console adds its prefix here.
var services = []string{"cloudresourcemanager", "iam", "compute"}

// Run serves the portal until ctx is cancelled.
func Run(ctx context.Context, config Config, console fs.FS, logger *slog.Logger) error {
	outbound := outboundClient(config.RootCAs)
	provider := oidc.New(oidc.Config{
		IssuerURL:    config.IssuerURL,
		ClientID:     config.ClientID,
		ClientSecret: string(config.ClientSecret),
		RedirectURL:  config.ExternalURL.JoinPath(callbackPath).String(),
	}, outbound)

	sessions := application.NewSessions(
		provider,
		sts.New(outbound, config.GatewayURL.String(), config.Audience, time.Now),
		memory.NewSessions(),
		memory.NewPending(maxPendingSignIns),
		time.Now,
		domain.Lifetimes{Idle: config.SessionIdle, Absolute: config.SessionMax},
	)

	server := &http.Server{
		Addr: config.ListenAddr,
		Handler: httpapi.NewHandler(httpapi.Options{
			Sessions:       sessions,
			ExternalURL:    config.ExternalURL,
			GatewayURL:     config.GatewayURL,
			GatewayTimeout: config.GatewayTimeout,
			RootCAs:        config.RootCAs,
			Services:       services,
			ImageProjects:  config.ImageProjects,
			Console:        console,
			Ready:          provider.Ready,
			Logger:         logger,
		}),
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       idleTimeout,
		MaxHeaderBytes:    maxHeaderBytes,
	}

	go loadProvider(ctx, provider, logger)
	go sweep(ctx, sessions)

	failed := make(chan error, 1)
	go func() { failed <- server.ListenAndServe() }()
	logger.Info("portal listening", "addr", config.ListenAddr, "externalURL", config.ExternalURL.String())

	select {
	case err := <-failed:
		return err
	case <-ctx.Done():
	}
	stopping, cancel := context.WithTimeout(context.WithoutCancel(ctx), shutdownGrace)
	defer cancel()
	if err := server.Shutdown(stopping); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

// outboundClient calls the identity provider and the token exchange, trusting roots when a CA
// bundle is configured and the system's authorities otherwise.
func outboundClient(roots *x509.CertPool) *http.Client {
	transport := http.DefaultTransport.(*http.Transport).Clone()
	if roots != nil {
		transport.TLSClientConfig = &tls.Config{RootCAs: roots, MinVersion: tls.VersionTLS12}
	}
	return &http.Client{Timeout: outboundTimeout, Transport: transport}
}

// loadProvider retries until the identity provider's metadata is loaded; the portal reports
// not ready meanwhile.
func loadProvider(ctx context.Context, provider *oidc.Provider, logger *slog.Logger) {
	for {
		err := provider.Load(ctx)
		if err == nil {
			logger.Info("identity provider metadata loaded")
			return
		}
		logger.Warn("identity provider not reachable yet", "cause", err.Error())
		select {
		case <-ctx.Done():
			return
		case <-time.After(providerRetryDelay):
		}
	}
}

func sweep(ctx context.Context, sessions *application.Sessions) {
	ticker := time.NewTicker(sweepInterval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			sessions.Sweep()
		}
	}
}
