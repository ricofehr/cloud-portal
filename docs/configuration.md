# Configuration

The portal is configured through environment variables; the Helm chart sets them from its
values. On an incomplete or inconsistent configuration it exits at start and names every setting
at fault.

| Variable | Chart value | Default | Meaning |
|---|---|---|---|
| `PORTAL_LISTEN_ADDR` | — | `:8080` | Address the portal listens on. |
| `PORTAL_EXTERNAL_URL` | `externalURL` | required | Public address of the portal, without a path or a default port. It must use `https`, except on `localhost` or a loopback address. The identity provider redirects to `<it>/auth/callback`. |
| `PORTAL_GATEWAY_URL` | `gateway.url` | required | Address of the cloud-in-k8s gateway. |
| `PORTAL_GATEWAY_TIMEOUT` | `gateway.timeout` | `30s` | How long to wait for the gateway to start answering. |
| `PORTAL_OIDC_ISSUER_URL` | `oidc.issuerURL` | required | Issuer of the OpenID Connect provider. |
| `PORTAL_OIDC_CLIENT_ID` | `oidc.clientID` | required | Confidential client registered for the portal. |
| `PORTAL_OIDC_CLIENT_SECRET_FILE` | `oidc.existingSecret` | required | File holding the client secret. The secret is never taken as a plain value and never logged. |
| `PORTAL_FEDERATION_AUDIENCE` | `federation.audience` | required | Workforce pool provider: `//iam.googleapis.com/locations/global/workforcePools/<pool>/providers/<provider>`. |
| `PORTAL_CA_BUNDLE_FILE` | `caBundle.existingConfigMap` | none | PEM file of certificate authorities trusted **in addition to** the system's when the portal calls the identity provider and the gateway. The portal exits at start when the file cannot be read or holds no certificate. |
| `PORTAL_IMAGE_PROJECTS` | `imageProjects` | `debian-cloud,ubuntu-os-cloud` | Comma-separated projects holding the installation's public images, in the order the console shows them (the chart takes a list). The platform API cannot list them, so keep this in line with the image catalogue of the cloud-in-k8s chart (the `project` of its compute images); a project listed here but absent there shows an error on the Images page. Each entry must be a valid project id, listed once. |
| `PORTAL_SESSION_IDLE_TIMEOUT` | `session.idleTimeout` | `1h` | A session ends after this long without a request. Must not exceed the maximum lifetime. |
| `PORTAL_SESSION_MAX_LIFETIME` | `session.maxLifetime` | `8h` | A session ends at the latest after this long. |

Durations use Go's syntax (`30s`, `15m`, `8h`).

## Private certificate authorities

An identity provider or a gateway served over HTTPS with a certificate of a private authority is
refused unless that authority is in the CA bundle: with an unknown provider the portal stays not
ready and sign-in answers 503; with an unknown gateway sign-in cannot obtain the platform
credential and API calls answer 502. The bundle is read once, at start; restart the portal after
changing it. The chart takes it from an existing ConfigMap, `caBundle.existingConfigMap.name`
and `.key` (default `ca.crt`), mounted read-only; it never takes a bundle as a value.

## Health

- `GET /healthz` answers 200 while the process runs.
- `GET /readyz` answers 200 once the identity provider's metadata is loaded, 503 before. The
  portal keeps retrying, and sign-in answers 503 meanwhile.
