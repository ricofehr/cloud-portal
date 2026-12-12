# Tasks

Built against the federation contract assumed in design.md decision 2; cloud-in-k8s does not
implement it yet. The end-to-end suite is a follow-up change.

## 1. Repository scaffolding

- [x] 1.1 Initialise the Go module, `cmd/portal/main.go` and the `internal/{domain,application,infrastructure,wiring}` tree; verify `go build ./...` succeeds
- [x] 1.2 Scaffold `web/` with Vite, React, TypeScript, MUI, React Router, TanStack Query, ESLint, Vitest, Testing Library and MSW; verify `npm run build`, `npm run lint` and `npm test` succeed on the empty app
- [x] 1.3 Add `Makefile` targets (`build`, `test`, `lint`, `web`, `api-types`, `api-snapshot`, `chart-lint`, `image`), `.golangci.yml`, `.gitignore` and `.dockerignore`; verify `make lint test` passes

## 2. BFF domain and use cases

- [x] 2.1 Add `internal/domain` (Session, Identity, sentinel errors) and the ports in `internal/application` (IdentityProvider, TokenExchanger, SessionStore, Clock); verify the domain package imports only the standard library (`go list -deps`)
- [x] 2.2 Implement the SignIn and CompleteSignIn use cases (state, nonce, PKCE verifier, return-path validation, exchange, session creation); verify unit tests with fakes cover success, unknown state, rejected exchange and an off-site return address
- [x] 2.3 Implement the AccessToken use case (renew within 60 s of expiry, single flight per session, idle and absolute lifetime) and SignOut; verify unit tests with a fake clock cover renewal, failed renewal ending the session, both lifetimes and concurrent callers triggering one renewal

## 3. BFF adapters

- [x] 3.1 Implement the OIDC adapter (`go-oidc`, `x/oauth2`: discovery, code exchange with PKCE, ID token verification, refresh, end-session URL); verify tests against an in-process fake issuer cover bad signature, wrong audience, wrong nonce and expiry
- [x] 3.2 Implement the STS token-exchange adapter per design decision 2; verify tests against `httptest` assert the exact form fields and cover a rejected exchange and a malformed answer
- [x] 3.3 Implement the in-memory session store with expiry sweep; verify tests under `-race` cover create, get, delete and expiry
- [x] 3.4 Implement the HTTP layer: `/auth/login`, `/auth/callback`, `/auth/logout`, `/auth/me`, the `__Host-` session cookie, `/healthz`, `/readyz`; verify handler tests cover the sign-in spec scenarios, including no token in any response
- [x] 3.5 Implement the allow-listed reverse proxy with header stripping, cross-site check, upstream timeout and generic 502; verify handler tests cover every api-proxy spec scenario and assert the upstream received nothing where the spec says so
- [x] 3.6 Implement configuration loading and validation in `internal/wiring` and embed and serve `web/dist` with SPA fallback; verify tests cover each missing setting being named, the secret never printed, and a deep console path returning the app
- [x] 3.7 Document the BFF in `DEEP.md` and `docs/configuration.md` (every setting, the session model, what is proxied); verify each documented setting exists in the validation code

## 4. Console shell

- [x] 4.1 Vendor `web/openapi/cloud-in-k8s.json`, generate `web/src/api/schema.d.ts`, and write the typed fetch client (adds `X-Requested-With`, maps platform errors, redirects to sign-in on 401); verify `make api-types` leaves no diff and client unit tests cover error mapping and the 401 redirect
- [x] 4.2 Build the layout: top bar with signed-in identity and sign-out, navigation generated from `web/src/services/registry.ts`, error boundary; verify component tests show only registered service areas
- [x] 4.3 Build the project picker and the URL-carried current project, including the no-project state; verify component tests cover switching, opening an address naming a project, and no project
- [x] 4.4 Build `useOperation` and the notification queue; verify tests with MSW cover success with list refresh and a failed operation showing the platform message
- [x] 4.5 Build the shared pieces the pages need (data table with paging, confirm-by-typing dialog, labels editor, permission-denied state); verify component tests for each

## 5. Projects

- [x] 5.1 Build the manage-resources page listing projects across result pages; verify a component test with a two-page MSW answer shows all projects
- [x] 5.2 Build project creation with id validation and operation follow-up; verify tests cover creation, an invalid id not submitting, and an id already taken keeping the form open
- [x] 5.3 Build project editing (display name, labels) and deletion with typed confirmation, including deleting the current project; verify tests cover each projects spec scenario

## 6. IAM

- [x] 6.1 Build the policy read-modify-write helper with `etag` and one retry on conflict; verify unit tests cover grant, revoking a last role and a concurrent change
- [x] 6.2 Build the IAM page (by principal, by role) with grant and revoke dialogs and principal validation; verify component tests cover the access view and both dialogs
- [x] 6.3 Build the service accounts list and lifecycle (create, edit, disable, enable, delete); verify tests cover each service account scenario
- [x] 6.4 Build the keys panel with one-time download and deletion; verify a test asserts the key material is downloaded once and absent from the query cache
- [x] 6.5 Build the roles list with search and the role detail; verify component tests cover search and the permissions view
- [x] 6.6 Write `docs/console.md` (what each page does, differences from the Google console); verify every page in the registry is covered

## 7. Packaging

- [x] 7.1 Write the three-stage `Dockerfile` (distroless, non-root); verify the CI `image` job builds it, runs it with a read-only root filesystem and gets the liveness probe, the console and a not-ready answer
- [x] 7.2 Write the Helm chart `deploy/chart/cloud-portal` and `deploy/argocd/application.yaml` with placeholder values; verify `make chart-lint` passes for each exposure type and the CI `install` job (`test/chart/install.sh`) installs it on kind in a namespace enforcing the restricted Pod Security Standard, sees it ready and reaches it through its Service
- [x] 7.3 Write `docs/install.md` (prerequisites: OIDC client, workforce pool provider, client-secret Secret; install; uninstall) and the README; verify the documented install command renders with `helm template`

## 8. CI

- [x] 8.1 Write `.github/workflows/ci.yml` (backend, web with generated-types check, chart, image, install, publish on the default branch only); verify with `actionlint` and a green run on the pull request

## 9. Integration check

- [x] 9.1 Run `openspec validate bootstrap-console-portal --strict` and walk every spec scenario against a test; verify none is left without one
- [x] 9.2 Scan the diff for environment-specific data (host names, private addresses, home paths, key prefixes); verify the scan is empty

## 10. Review follow-ups

- [x] 10.1 Keep tokens out of the logout address, bound the sign-ins under way and the return address, and test the HTTPS cookie path; verify the handler and use-case tests cover each
- [x] 10.2 Tell a platform 401 from a lost session (`X-Portal-Sign-In`), in the proxy and in the console client; verify tests on both sides
- [x] 10.3 Renew from the stored session, end the session only on a refusal (provider, platform, or another subject) and answer 503 when the provider or the platform could not be reached; verify use-case, adapter and handler tests
- [x] 10.4 Forward only listed request headers, drop `Set-Cookie`, `Server` and `Via`, mark proxied answers `no-store`, send `Strict-Transport-Security` over HTTPS; verify handler tests
- [x] 10.5 Refuse a plain-HTTP public address off the machine itself and a default port in it; verify configuration tests
- [x] 10.6 Pin base images by digest, mount the client secret group-readable only, extend the layer rules to infrastructure; verify `make lint chart-lint` and the CI `image` and `install` jobs
- [x] 10.7 Console: keep a created key from being lost, stop project changes refetching every project query, bound the polling of deletions and operations, validate the project named by the address, correct the deletion wording; verify component tests
- [x] 10.8 Rewrite `README.md` and add `DEEP.md` (architecture, request flows, security model, code layout, technologies); verify every linked file exists and every `make` target named exists

## Workflow follow-up

- Add identity federation to cloud-in-k8s, then compare its token-exchange endpoint and policy
  member forms with design.md decision 2.
- Follow-up change here: the end-to-end suite (kind, cloud-in-k8s, Keycloak, Playwright).
- Roll the portal out from the cluster's GitOps repository once the image is published.
- Next changes, one per service area: VPC networks and firewall rules, routers and NAT, images
  and disks, instances.
