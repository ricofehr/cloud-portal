# cloud-portal in depth

How the portal is built and why: the architecture, what happens on each kind of request, the
security model, how the code is organised, and the technologies it uses. For installing and
configuring it, see [docs/install.md](docs/install.md) and
[docs/configuration.md](docs/configuration.md); for what each page does,
[docs/console.md](docs/console.md).

## Contents

- [Overview](#overview)
- [Request flows](#request-flows)
- [HTTP surface](#http-surface)
- [Security model](#security-model)
- [Backend](#backend)
- [Console](#console)
- [Build and delivery](#build-and-delivery)
- [Testing](#testing)
- [Technologies](#technologies)
- [Limits and what is next](#limits-and-what-is-next)

## Overview

The portal is **one process**: a Go backend-for-frontend (BFF) that embeds and serves a React
single-page console. The browser only ever talks to the portal, same origin; the portal talks to
the identity provider and to the cloud-in-k8s gateway.

```
 browser
 +-----------------------------+
 | console (React SPA)         |
 +-----------------------------+
        |  HTTPS, same origin, opaque session cookie
        v
 +---------------------------------------------------+
 | portal (one Go binary, one replica)               |
 |                                                   |
 |  /            console files, embedded             |
 |  /auth/*      sign-in, sign-out, who am I         |
 |  /api/<svc>/  allow-listed reverse proxy          |
 |                                                   |
 |  sessions in memory: identity, refresh token,     |
 |  platform access token                            |
 +---------------------------------------------------+
        |                              |
        | OpenID Connect               | Bearer access token
        | (code flow + PKCE,           |
        |  refresh, logout)            v
        v                       +-----------------------------+
 +--------------------+         | cloud-in-k8s gateway        |
 | identity provider  |         |  /sts/v1/token  exchange    |
 | (e.g. Keycloak)    |         |  /cloudresourcemanager/v1   |
 +--------------------+         |  /iam/v1                    |
                                +-----------------------------+
```

Three ideas shape everything else:

1. **The browser never holds a token.** It has a cookie that means nothing outside the portal.
   The ID token, the refresh token and the platform access token stay in the portal's memory.
2. **The portal has no business logic.** It knows nothing about projects or IAM. It signs people
   in and forwards their API calls; the console calls the platform API as it is. A new service
   area is pages in the console plus one line in the proxy's allow-list.
3. **The platform decides who may do what.** The person's identity is exchanged for a platform
   credential of their own (workforce identity federation), so cloud-in-k8s IAM applies to them
   as it does to any caller. The portal holds no service account and grants nothing.

## Request flows

### Sign-in

```
 browser                portal                     identity provider        gateway
    |  GET /iam-admin/iam  |                              |                    |
    |--------------------->|  (console files)             |                    |
    |  GET /auth/me        |                              |                    |
    |--------------------->|  401 + X-Portal-Sign-In      |                    |
    |  GET /auth/login?return_to=...                      |                    |
    |--------------------->|  remember state, nonce,      |                    |
    |                      |  PKCE verifier, return path  |                    |
    |  302 + state cookie  |                              |                    |
    |<---------------------|                              |                    |
    |  authorize (state, nonce, code_challenge S256)      |                    |
    |---------------------------------------------------->|                    |
    |  302 /auth/callback?code&state                      |                    |
    |<----------------------------------------------------|                    |
    |  GET /auth/callback  |                              |                    |
    |--------------------->|  state == cookie, known, once|                    |
    |                      |  code + verifier ----------->|                    |
    |                      |  <--- ID token, refresh token|                    |
    |                      |  verify: signature, issuer,  |                    |
    |                      |  audience, expiry, nonce     |                    |
    |                      |  POST /sts/v1/token (ID token) ------------------>|
    |                      |  <------------------------------ access token, 1h |
    |  302 return path     |  create session              |                    |
    |  + session cookie    |                              |                    |
    |<---------------------|                              |                    |
```

- The state is single-use and bound to the browser by a short-lived cookie, so a callback only
  completes in the browser that started it.
- The return path is kept only if it is a path of the console (no host, no scheme, at most
  2 KB); anything else leads to the home page.
- If the platform refuses the exchange, no session is created and the person is told their
  identity is not accepted by the platform.
- Sign-ins under way are bounded (10,000, ten minutes each): starting one takes no
  authentication, so the portal must not keep an unbounded number of them.

The token exchange follows Google's Security Token Service:

| Field | Value |
|---|---|
| `grant_type` | `urn:ietf:params:oauth:grant-type:token-exchange` |
| `audience` | `//iam.googleapis.com/locations/global/workforcePools/<pool>/providers/<provider>` |
| `subject_token` | the ID token |
| `subject_token_type` | `urn:ietf:params:oauth:token-type:id_token` |
| `requested_token_type` | `urn:ietf:params:oauth:token-type:access_token` |
| `scope` | `https://www.googleapis.com/auth/cloud-platform` |

### An API call

```
 console                         portal                               gateway
    |  GET /api/iam/v1/roles       |                                     |
    |  cookie                      |                                     |
    |----------------------------->|  service in the allow-list?         |
    |                              |  session valid? token fresh?        |
    |                              |  GET /iam/v1/roles                  |
    |                              |  Authorization: Bearer <token> ---->|
    |                              |  <------------------ status, body   |
    |  same status, same body      |                                     |
    |<-----------------------------|                                     |
```

`/api/<service>/<path>` maps one to one onto `<gateway>/<service>/<path>`, query included. The
gateway's status and body come back unchanged, so the console shows the platform's own errors.

### Renewal

The platform access token lives one hour. When a request finds it within one minute of expiry,
the portal asks the identity provider for a new ID token with the refresh token and exchanges it
again. Concurrent requests of one session share a single renewal, and the renewal starts from the
session as stored, not from what the request read earlier: providers that rotate refresh tokens
would otherwise see a token used twice.

| Outcome of the renewal | Result |
|---|---|
| Provider refuses the refresh token, or answers for another subject | Session ends; the console is sent to sign-in |
| Platform refuses the exchange | Session ends; the console is sent to sign-in |
| Provider or platform could not be reached, answered a server error, or rate-limited | The session is kept. The token in hand is used while it is still valid; after that requests answer 503 until a renewal succeeds |
| The provider issued no refresh token | The session ends when its access token is about to expire |

A session also ends after the idle timeout without a request, and at the latest after the
maximum lifetime, whatever the provider says.

### Sign-out

`POST /auth/logout` destroys the session, clears the cookie and answers with the provider's
logout address, which the console navigates to. That address names the portal's client and the
address to come back to; it carries no token, because it ends up in the browser's history.

## HTTP surface

| Method | Path | What it does | Needs |
|---|---|---|---|
| `GET` | `/healthz` | Liveness | nothing |
| `GET` | `/readyz` | 200 once the identity provider's metadata is loaded, 503 before | nothing |
| `GET` | `/auth/login` | Starts a sign-in; `return_to` is the console path to come back to | nothing |
| `GET` | `/auth/callback` | Completes a sign-in and opens the session | the state cookie |
| `GET` | `/auth/me` | Who is signed in: `subject`, `name`, `email` | session |
| `POST` | `/auth/logout` | Ends the session; answers `{"redirectTo": ...}` | console header |
| any | `/api/cloudresourcemanager/...` | Forwarded to the gateway's Resource Manager API | session; console header on writes |
| any | `/api/iam/...` | Forwarded to the gateway's IAM API | session; console header on writes |
| any | `/api/<anything else>` | 404, the gateway is not contacted | — |
| `GET` | `/assets/*` | Console assets, cached immutably | nothing |
| `GET` | anything else | The console application, so deep links work | nothing |

Errors of the portal itself use the platform API's JSON shape,
`{"error": {"code", "message", "status"}}`, so the console handles one format. The portal's own
"no session" answer is a 401 carrying `X-Portal-Sign-In: required`. A 401 of the platform does
not carry it (the proxy strips it from gateway answers), so the console only goes back to sign-in
when signing in again can help.

## Security model

| Threat | Defence |
|---|---|
| Script or person reading a token in the browser | Tokens never leave the server. The cookie is opaque, `HttpOnly`, `SameSite=Lax`; over HTTPS it is `Secure` with the `__Host-` prefix. The logout address carries no token. |
| Stolen or planted cookie over plain HTTP | The portal refuses to start with an `http://` public address unless the host is the machine itself. `Strict-Transport-Security` is sent over HTTPS. |
| Forged or replayed sign-in callback, login CSRF | State is random, single-use, expires, and must match the browser's state cookie. PKCE and the nonce bind the code and the ID token to the request. |
| Open redirect after sign-in | Only a path of the console is accepted as return address. |
| Cross-site request forgery on the API or on sign-out | State-changing requests must carry `X-Requested-With: portal`, which another site cannot send without a preflight the portal never grants, and their `Origin`, when stated, must be the portal's own. |
| Reaching gateway endpoints the console has no business with | Allow-list on the first path segment; the token endpoints, the batch endpoint and the API description are not reachable. Dot segments are refused, including encoded ones. |
| Smuggling headers to the gateway | Only `Accept`, `Accept-Encoding`, `Accept-Language`, `Content-Type`, `If-Match`, `If-None-Match` and `User-Agent` are forwarded, plus the session's own `Authorization`. No cookie, no browser credential, no protocol upgrade. |
| Gateway headers acting on the browser | Only `Content-Type`, `Content-Length`, `Content-Encoding`, `ETag`, `Date` and `Vary` come back, with the portal's own security headers; interim (1xx) answers are not relayed. |
| Gateway answers leaking into shared caches or exposing internals | Proxied answers are `no-store`; a gateway failure answers a generic 502. |
| Memory exhaustion without authentication | Bounded pending sign-ins, capped return address, 16 KB header limit, idle connection timeout. |
| Identity revoked at the provider | Noticed at the next renewal, at most one hour later; the session then ends. |
| Secrets in logs or configuration | The client secret is read from a file, never taken as a value, and redacted in every output format. Tokens are never logged; tests assert it. |
| Content injection in the console | A Content Security Policy limits scripts, images and connections to the portal's origin and forbids framing. Platform strings are rendered as text. |

What the portal does **not** protect against: a compromised identity provider (the portal trusts
its signatures), and anything the platform's IAM allows the signed-in person to do.

## Backend

Clean Architecture, sized for a small service. Dependencies point inward only and the linter
(`depguard`) enforces it.

```
cmd/portal                         main: configuration, signals, exit codes
internal/domain                    Session, Identity, PendingSignIn, Lifetimes, errors
                                   (standard library only)
internal/application               Sessions: BeginSignIn, CompleteSignIn, Identity,
                                   AccessToken, SignOut, Sweep
                                   ports: IdentityProvider, TokenExchanger,
                                          SessionStore, PendingStore, Clock
internal/application/apptest       fakes of the ports, for tests
internal/infrastructure/oidc       IdentityProvider over go-oidc and x/oauth2
internal/infrastructure/sts        TokenExchanger over the gateway's token exchange
internal/infrastructure/memory     SessionStore and PendingStore, in the process
internal/infrastructure/httpapi    router, auth handlers, proxy, console files, health
internal/wiring                    configuration loading and validation, assembly, lifecycle
web/embed.go                       the built console, embedded
```

| Port | Adapter | Why it is a port |
|---|---|---|
| `IdentityProvider` | `oidc.Provider` | The provider is external; tests use an in-process issuer or a fake. |
| `TokenExchanger` | `sts.Exchanger` | The federation contract is the gateway's; if it changes, one adapter changes. |
| `SessionStore` | `memory.Sessions` | A shared store can replace memory without touching the use cases. |
| `PendingStore` | `memory.Pending` | Same, and it carries the bound on unauthenticated state. |
| `Clock` | `time.Now` | Expiry and renewal are tested with a clock moved by hand. |

Details that matter:

- **Sessions are in memory**, in a mutex-guarded map. A restart signs everyone out and the
  portal runs as one replica. `Update` applies a change under the lock, so a "last used" touch
  cannot overwrite tokens a renewal just stored.
- **Renewal is on demand**, never in the background: an idle session is not kept alive, and
  there is no per-session goroutine to manage. `singleflight` shares one renewal among the
  concurrent requests of a session.
- **Provider metadata is loaded in the background** with retries. Until it is loaded the portal
  is alive but not ready, and sign-in answers 503.
- **The proxy is `httputil.ReverseProxy`** with a `Rewrite` that maps the path, an explicit
  allow-list for request headers and another for answer headers, a response header timeout, and an error handler that answers a generic 502.
- **Configuration is validated as a whole** and every problem is reported at once, each naming
  its setting.

## Console

A single-page application. The address bar is the source of truth for where the person is and
which project they work in; server state lives in a query cache; there is no global store.

```
web/src/main.tsx        providers: theme, query client, router
web/src/app             the shell: Layout (top bar, drawer), ProjectPicker, RequireProject,
                        notifications, ErrorBoundary, session (who am I, sign-out), theme
web/src/api             client (typed paths, error mapping, sign-in redirect), operations
                        (polling), errors, schema.d.ts (generated)
web/src/components      DataTable, ConfirmDialog, FormDialog, LabelsEditor, ErrorState,
                        PageHeader
web/src/services        registry.ts and one folder per service area
  resource-manager/     projects: list, create, edit, delete
  iam/                  access policy, service accounts, keys, roles
web/src/test            MSW server and a fake backend for the tests
```

- **Service registry.** `services/registry.ts` is the single list of service areas: title, group,
  icon, routes, and whether each route needs a project. The navigation and the router are built
  from it, which is how the console shows only what cloud-in-k8s implements. A later service
  area adds a folder and a registry entry; the shell does not change.
- **Current project.** Carried in the address as `?project=<id>`, so links are shareable; the
  last choice is remembered in `localStorage` as a convenience only. Project-level routes are
  wrapped in `RequireProject`, which asks for a project instead of rendering without one.
- **API client.** `api.get('/iam/v1/roles')` and friends check the path and method against the
  generated `schema.d.ts`, add the console header on writes, turn platform errors into an
  `ApiError`, and go to sign-in on the portal's own 401. The API description leaves request and
  answer bodies untyped, so resource shapes (`Project`, `Policy`, `ServiceAccount`, ...) are
  written by hand next to the code that uses them.
- **Server state.** TanStack Query holds every list and detail; mutations invalidate the keys
  they affect. Lists follow `nextPageToken` to the last page.
- **Operations.** Project creation returns a long-running operation. `useOperation` polls it
  with backoff, shows progress and outcome in the shell's notification queue, and invalidates
  the lists named by the caller.
- **Access policy writes.** `modifyPolicy` reads the policy, applies a pure change (`grantRoles`,
  `revokeRole`), and writes it with the `etag`. On a conflict it starts again from a fresh read
  once, then reports. Other bindings are never overwritten.
- **Service account keys.** The key file arrives once, in the creation answer. It is turned into
  a download in the browser and dropped; it is kept out of the query cache.
- **Errors.** A permission error renders a dedicated state naming the missing permission when
  the platform states it; other failures show the platform's message. An error boundary contains
  a page that fails to render.

## Build and delivery

```
 web/openapi/cloud-in-k8s.json --(openapi-typescript)--> web/src/api/schema.d.ts
 web/src --(tsc, vite build)--> web/dist --(go:embed)--> portal binary --> distroless image
```

- **API types.** `web/openapi/cloud-in-k8s.json` is a committed snapshot of the gateway's
  `/openapi.json`. `make api-types` regenerates `schema.d.ts` from it and CI fails when the two
  disagree; `make api-snapshot GATEWAY_URL=...` refreshes the snapshot from a running gateway.
  Builds are offline and an API change is a reviewable diff.
- **Image.** Three stages: Node builds the console, Go builds a static binary embedding it, and
  a distroless runtime runs it as a non-root user with no shell. Base images are pinned by
  digest.
- **Chart.** `deploy/chart/cloud-portal`: a single-replica `Recreate` Deployment with liveness
  and readiness probes, a read-only root filesystem and the restricted Pod Security Standard; a
  Service; an optional Ingress or Gateway API HTTPRoute whose host comes from `externalURL`. The
  client secret is mounted from an existing Secret.
- **Pipeline** (`.github/workflows/ci.yml`):

  | Job | Proves |
  |---|---|
  | `backend` | `golangci-lint`, `go test -race` |
  | `web` | generated types are current, `eslint`, tests, type-check and build |
  | `chart` | `helm lint`, and `kubeconform` on the manifests of each exposure type |
  | `image` | the image builds, runs with a read-only root filesystem as a non-root user, serves the console and the API path, and reports not ready without a provider |
  | `install` | the chart installs on kind in a namespace enforcing the restricted Pod Security Standard, the portal becomes ready and answers through its Service |
  | `publish` | pushes the image, tagged with the commit, from the default branch only and only when every other job passed |

## Testing

| Layer | How | Where |
|---|---|---|
| Use cases | Fakes of the ports and a clock moved by hand: expiry, renewal, rotation, refusals, bounds | `internal/application` |
| OIDC adapter | An in-process issuer signing real tokens: bad signature, audience, issuer, nonce, expiry, refused refresh | `internal/infrastructure/oidc` |
| Token exchange | `httptest`: the exact form sent, refusals, malformed answers | `internal/infrastructure/sts` |
| HTTP layer | The real handler and use cases, a browser-like client with a cookie jar, a fake gateway recording what reaches it; one test serves it over TLS | `internal/infrastructure/httpapi` |
| Configuration | Every setting missing or inconsistent, the secret never printed | `internal/wiring` |
| Console | Component and hook tests against a fake backend (MSW): each scenario of the specs | `web/src/**/*.test.ts(x)` |
| Image and chart | CI jobs `image` and `install` | `.github/workflows/ci.yml`, `test/chart` |

Every scenario of the specs under `openspec/` maps to one of these. There is no test driving a
real browser against a real cloud-in-k8s yet; see the limits below.

## Technologies

### Backend

| Technology | Version | Used for |
|---|---|---|
| Go | 1.27 | The BFF. Standard library for HTTP (`net/http` with method-and-path routing, `httputil.ReverseProxy`), logging (`log/slog`, JSON), embedding (`embed`), templates. |
| `github.com/coreos/go-oidc/v3` | 3.22 | OpenID Connect discovery and ID token verification (signature through the provider's keys, issuer, audience, expiry). |
| `golang.org/x/oauth2` | 0.38 | Authorization code exchange with PKCE, refresh. |
| `golang.org/x/sync/singleflight` | 0.25 | One renewal shared among the concurrent requests of a session. |
| `github.com/go-jose/go-jose/v4` | 4.1 | Indirect, through go-oidc; used directly only by the tests' in-process issuer. |
| `golangci-lint` | 2.15 | Linting and formatting: `gofmt`, `goimports`, `gosec`, `errorlint`, `bodyclose`, `depguard` for the layer rules, and others. |

No web framework, no ORM, no database.

### Console

| Technology | Version | Used for |
|---|---|---|
| TypeScript | 6.0 | Everything, in strict mode. |
| React | 19 | The user interface. |
| Vite | 8 | Development server (proxying `/api` and `/auth` to the portal) and production build. |
| MUI (`@mui/material`, `@mui/icons-material`) with Emotion | 9 / 11 | Components and theme, in the Material style of the Google Cloud console. |
| React Router | 8 | Routing, built from the service registry. |
| TanStack Query | 5 | Server state: caching, invalidation, polling. |
| `openapi-typescript` | 7 | Generates `schema.d.ts` from the API description. It declares support for TypeScript 5 only; an npm override makes it use the project's compiler, and CI checks its output is unchanged. |
| Vitest, Testing Library, `user-event`, jsdom | 5 / 16 / 14 / 31 | Component and hook tests. |
| MSW | 3 | The fake backend of the tests. |
| ESLint with `typescript-eslint` and `react-hooks` | 10 / 8 / 7 | Linting, with no warning allowed. |

No global state library, no CSS framework beyond MUI, nothing loaded from a CDN.

### Delivery

| Technology | Used for |
|---|---|
| Docker (multi-stage), distroless `static-debian12:nonroot` | The image. |
| Helm 3 | The chart. |
| `kubeconform` | Validating rendered manifests against Kubernetes schemas. |
| kind | The disposable cluster of the `install` job. |
| GitHub Actions, GitHub Container Registry | Pipeline and image registry. Actions are pinned by commit. |
| Argo CD (example only) | `deploy/argocd/application.yaml` shows a GitOps installation. |
| OpenSpec | Changes are specified under `openspec/` before they are built. |

### Around it

| System | Role |
|---|---|
| cloud-in-k8s | The platform: the gateway the portal forwards to, and the IAM that authorizes each person. |
| An OpenID Connect provider (Keycloak is the intended one) | Where people sign in. Any compliant provider with the authorization code flow, PKCE, refresh tokens and RP-initiated logout should do. |

## Limits and what is next

- **Nobody can sign in for real yet.** cloud-in-k8s does not implement identity federation at
  the time of writing. The token exchange targets the contract described above, which is an
  assumption until cloud-in-k8s implements it; it is isolated in `internal/infrastructure/sts`
  and one configuration value.
- **No end-to-end test.** Once federation exists: kind, cloud-in-k8s, a provider with a test
  realm, and a browser signing in and working through the console.
- **One replica.** Sessions live in memory. A shared session store is the way to more replicas.
- **Actions are not hidden** when the person lacks a permission; the platform's answer is shown.
- **Services.** Projects and IAM today. Networks and firewall rules, routers and NAT, images and
  disks, and instances each come as their own change: pages, a registry entry, one allow-list
  line.
