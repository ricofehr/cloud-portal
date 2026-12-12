# Design

## Context

See proposal.md for motivation. Facts about cloud-in-k8s that shape the approach, observed in its
repository:

- The gateway serves Google's REST paths (`/cloudresourcemanager/v1`, `/iam/v1`, `/compute/v1`),
  sends no CORS headers, and publishes its whole surface as OpenAPI 3 at `/openapi.json`.
- Mutations of Resource Manager and Compute return operations that are polled; IAM calls answer
  directly. `setIamPolicy` is guarded by an `etag`.
- Today it authenticates service account keys only. A separate cloud-in-k8s change is to add
  identity federation; this design is written against the contract assumed for it (decision 2).
  Until it exists nobody can sign in for real, so the end-to-end suite is left to a follow-up
  change.
- Its repository layout (`cmd/`, `internal/{domain,application,infrastructure,wiring}`,
  `deploy/chart`, `deploy/argocd`, `test/e2e`, one CI workflow) is the pattern this repository
  follows, so both read the same way.

## Goals / Non-Goals

**Goals:**

- A BFF small enough to audit: sign-in, session, token exchange, allow-listed reverse proxy,
  static files. No business logic about projects or IAM in Go.
- A console where adding a service area later is additive: a navigation entry, routes and pages,
  no change to the shell or the BFF beyond one allow-list line.
- Everything in this change verifiable without a running cloud-in-k8s: unit and component
  tests, chart validation, an image smoke test.

**Non-Goals:**

- Horizontal scaling of the BFF (sessions are in memory, one replica).
- Hiding actions the person may not perform (`testIamPermissions`-driven UI); the platform's
  permission error is shown instead.
- Custom roles, IAM conditions, audit logs, organization or folder views.
- Theming beyond a Google-console-like Material look; no internationalisation.
- Managing the identity provider (realm, users, groups) or the workforce pool: those belong to the
  cluster's GitOps repository and to cloud-in-k8s.

## Decisions

### 1. One Go binary serves the SPA and the API path

`cmd/portal` serves the built console (embedded with `embed`) at `/`, the auth endpoints at
`/auth/*`, and the proxy at `/api/*`. Same origin, so no CORS and a `SameSite=Lax` cookie works.

*Alternative:* nginx for static files plus a separate BFF — two images and an extra hop for no
benefit at this size.

### 2. Federation contract assumed from cloud-in-k8s

The BFF calls `POST {gateway}/sts/v1/token` with Google's token-exchange form:

| Field | Value |
|---|---|
| `grant_type` | `urn:ietf:params:oauth:grant-type:token-exchange` |
| `audience` | `//iam.googleapis.com/locations/global/workforcePools/{pool}/providers/{provider}` |
| `subject_token` | the ID token |
| `subject_token_type` | `urn:ietf:params:oauth:token-type:id_token` |
| `requested_token_type` | `urn:ietf:params:oauth:token-type:access_token` |
| `scope` | `https://www.googleapis.com/auth/cloud-platform` |

and expects `access_token` and `expires_in`. The audience is one configuration value
(`federation.audience`), so pool and provider names stay out of the code. The exchange sits behind
a port (`application.TokenExchanger`) with one adapter; if the cloud-in-k8s change settles on a
different path or field, only that adapter and its test change.

*Alternative:* a service account key mounted in the BFF — rejected by the user: no per-person
identity, and not how the Google console works.

### 3. Sessions in memory, opaque cookie

A session holds the subject, display name, email, refresh token, platform access token and its
expiry. It lives in a mutex-guarded map behind an `application.SessionStore` port, keyed by a
256-bit random id carried in a `__Host-` prefixed, `HttpOnly`, `Secure`, `SameSite=Lax` cookie.
Idle and absolute lifetimes are configurable (defaults 1 h and 8 h). A restart signs everyone
out, which is acceptable for a single replica.

*Alternatives:* encrypted cookie sessions (tokens leave the server, size limits with refresh
tokens — contradicts the sign-in spec); Redis or Valkey (a dependency nothing needs yet — the port
leaves room for it).

### 4. Renewal on demand, not in the background

Before forwarding, the proxy asks the session for a valid access token. If it expires within 60 s
the BFF uses the refresh token at the provider for a new ID token, exchanges it again, and stores
the result; concurrent requests of one session share a single renewal (`singleflight`). Failure
ends the session and answers 401, which the console turns into a sign-in redirect.

*Alternative:* a background refresher per session — keeps idle sessions alive and needs lifecycle
management.

### 5. Allow-listed reverse proxy

`httputil.ReverseProxy` forwards `/api/{service}/...` to `{gateway}/{service}/...` only for
services in an allow-list (`cloudresourcemanager`, `iam` in this change). It strips `Cookie` and
`Authorization` from the inbound request, sets the bearer token, strips `Set-Cookie` from the
answer, bounds the upstream time, and maps transport failures to a generic 502. `/token`, `/sts`,
`/batch`, `/swagger` and `/openapi.json` are not forwarded.

Cross-site protection: unsafe methods must carry `X-Requested-With: portal` (a non-safelisted
header, so a cross-origin page cannot send it without a preflight that the BFF never grants) and,
when present, an `Origin` equal to the portal's public address.

*Alternative:* hand-written BFF endpoints per resource — duplicates cloud-in-k8s' API in Go and
makes every later service a backend change.

### 6. Clean Architecture in the BFF, proportionate

```
internal/domain          Session, Identity, errors            (no imports beyond stdlib)
internal/application     SignIn, CompleteSignIn, SignOut,     ports: IdentityProvider,
                         AccessToken (renewal)                TokenExchanger, SessionStore, Clock
internal/infrastructure  oidc (go-oidc + x/oauth2), sts, memory session store,
                         httpapi (router, auth handlers, proxy, static files, health)
internal/wiring          configuration loading and validation, assembly
cmd/portal               main
```

Dependencies point inward only. The proxy is HTTP plumbing and lives in infrastructure; it
depends on the `AccessToken` use case, not on the store.

### 7. Console stack

React 19 with TypeScript, Vite, MUI (Material is what the Google console looks like), React
Router, TanStack Query for server state. Tests with Vitest, Testing Library and MSW.

```
web/src/app        shell: layout, top bar, project picker, navigation, notifications, routing
web/src/api        generated types (schema.d.ts), a typed fetch client, operation polling
web/src/services   registry.ts  + one folder per service area: resource-manager/, iam/
```

`registry.ts` is the single list of service areas (title, group, icon, routes). The navigation
and the router are built from it; a later change adds a folder and a registry entry. This is what
"only the supported services" means in code.

The current project lives in the URL (`?project=<id>`), as in the Google console, with the last
choice remembered in `localStorage` as a convenience.

*Alternative:* deriving the navigation at run time from `/openapi.json` — an API description says
which methods exist, not which pages do.

### 8. API types generated from a vendored snapshot

`web/openapi/cloud-in-k8s.json` is a committed copy of the gateway's `/openapi.json`;
`make api-types` runs `openapi-typescript` into `web/src/api/schema.d.ts`; `make api-snapshot
GATEWAY_URL=...` refreshes the copy. CI regenerates and fails on a diff. Builds stay offline and
reproducible, and an API change shows up as a reviewable diff.

### 9. Operations and policy writes

One hook, `useOperation`, polls an operation URL with backoff until `done`, feeds a notification
queue in the shell, and invalidates the query keys named by the caller. IAM policy writes are a
read-modify-write helper: get the policy, apply a pure function, set it with the `etag`, and on a
conflict answer retry once from a fresh read before reporting.

A created service account key is turned into a `Blob` download in the browser from the single
create response and then dropped; nothing is cached by TanStack Query for that mutation.

### 10. Delivery

- `Dockerfile`: three stages — Node builds `web/dist`, Go builds a static binary embedding it,
  a distroless non-root runtime.
- `deploy/chart/cloud-portal`: Deployment (one replica, `Recreate`, read-only root
  filesystem, restricted security context), Service, optional Ingress or HTTPRoute under
  `exposure.type` (same values shape as the cloud-in-k8s chart), ServiceAccount without token
  automount. Values: `externalURL`, `gateway.url`, `oidc.issuerURL`, `oidc.clientID`,
  `oidc.existingSecret` (name and key), `federation.audience`, `session.*`.
- `deploy/argocd/application.yaml`: example with `example.com` placeholders.
- `.github/workflows/ci.yml`: `backend` (golangci-lint, `go test -race`), `web` (eslint, `tsc`,
  vitest, generated-types check), `chart` (helm lint, kubeconform), `image` (build, then run it read-only and probe
  it), `install` (`test/chart/install.sh`: the chart installed on kind in a namespace enforcing
  the restricted Pod Security Standard, against a stand-in provider that serves only the
  discovery document, then probed through its Service), `publish` (GHCR, default branch, needs all others).
- Follow-up change, once cloud-in-k8s has federation: `test/e2e` with kind, cloud-in-k8s, a
  Keycloak with an imported test realm, and a Playwright suite.

## Risks / Trade-offs

- [The federation contract in cloud-in-k8s may differ from decision 2] → isolated behind one port
  and one configuration value. Nothing in this change proves the contract against a
  real gateway: the first real sign-in, and the follow-up end-to-end suite, are where a mismatch
  shows.
- [In-memory sessions: a restart signs everyone out, and one replica only] → documented; the
  chart pins one replica; the store is a port.
- [The BFF holds refresh tokens in memory] → never logged, never sent to the browser, dropped at
  sign-out and expiry; the client is confidential, so a leaked refresh token alone is not enough.
- [The vendored OpenAPI snapshot drifts from the deployed gateway] → `make api-snapshot` refreshes it
  from a running gateway, and the diff is reviewed.
- [No test drives a real browser against a real backend in this change] → component tests
  cover every console scenario against mocked platform answers and handler tests cover every
  BFF scenario; the look and the real redirects are checked by hand at first deployment.
- [Reading `/openapi.json` of cloud-in-k8s for Compute paths the console does not use yet bloats the
  generated types] → types only, no run-time cost.

## Migration Plan

Nothing to migrate: first content of the repository. Rollback is uninstalling the chart. Rolling
out to a cluster is a change in that cluster's GitOps repository and needs, there: a confidential
OIDC client with the portal's redirect address, the workforce pool provider registered in
cloud-in-k8s, and a Secret holding the client secret.

## Open Questions

- Whether the provider's group claim needs a mapper to reach the ID token depends on the realm
  configuration, which lives outside this repository.
