# Design

## Context

- cloud-in-k8s serves `POST /sts/v1/token` as the portal sends it; its own tests exchange a
  token the way `internal/infrastructure/sts` does. A provider's `issuerUri` must be HTTPS, and
  the ID token's `iss` must equal it. A pool, its provider (with inline keys) and its
  administrators can be declared in the chart values, which is the only way to give a person
  the right to create projects.
- The portal refuses a plain-HTTP public address unless it is a loopback one, and has no way to
  trust a private certificate authority: Go's HTTP clients use the system roots.
- The chart is `deploy/chart/cloud-portal`, version `0.1.0`, application version `0.1.0`; the
  image tag defaults to the application version, and CI publishes images tagged with the full
  commit id only.

## Goals / Non-Goals

**Goals:**

- One command (`make e2e-local`) and one CI job that prove sign-in and the pages against the
  real platform, with nothing stubbed between the browser and cloud-in-k8s.
- A chart a GitOps repository can depend on by version.

**Non-Goals:**

- Testing cloud-in-k8s itself, or every page in depth: component tests keep that role.
- Releases with human-chosen version numbers.
- Running the suite against a shared or remote cluster.

## Decisions

### 1. The suite's topology

```
 runner
   Playwright (Chromium)  --host-resolver-rules-->  port-forwards
        |                                              |
        | http://localhost:<p1>   portal               | https://idp.e2e.svc.cluster.local
        v                                              v
 kind cluster
   namespace e2e-portal   portal (chart + image under test)
   namespace cloud-in-k8s gateway + controller + bootstrap (pinned commit)
   namespace e2e          Keycloak (dev mode, HTTPS, imported realm)
```

- **One issuer address for everyone.** The browser, the portal and the token's `iss` must agree
  on the issuer, and cloud-in-k8s requires HTTPS. Keycloak is served in the cluster at
  `https://idp.e2e.svc.cluster.local` with a certificate the script creates from a throwaway
  CA; the portal trusts that CA through the new bundle setting; the browser reaches the same
  name through a port-forward and Chromium's `--host-resolver-rules`, ignoring certificate
  errors for the test only.
- **Keys known before installation.** The script generates the realm's signing key, writes it
  into the realm import and derives the key set from it, so cloud-in-k8s is installed with a
  declared pool `people`, a declared provider `corp-idp` carrying those keys inline, and the
  group `admins` as declared administrator. Nothing is fetched from the issuer by the gateway.
- **The portal's public address** is `http://localhost:<port>` through a port-forward, which the
  loopback rule allows.
- Everything throwaway (CA, keys, passwords) is generated at run time under `test/e2e/.work/`,
  which is ignored by git.

*Alternative:* Keycloak over plain HTTP — refused by cloud-in-k8s' provider rules, and it would
test a setup nobody deploys. *Alternative:* the test issuer program of cloud-in-k8s instead of a
real provider — it has no login page, so the browser flow would not be exercised.

### 2. What the suite covers

Two Playwright specs, run serially against one installation: the administrator's journey
(sign-in, create a project and wait for its operation, grant a role to a group, create a service
account, create and download a key, delete the project, sign-out and the provider's logout), and
a person outside every group (permission-denied state, navigation still usable). Selectors go
by role and label, not by CSS.

### 3. CA bundle

A new optional setting `PORTAL_CA_BUNDLE_FILE`: a PEM file appended to a copy of the system
pool, used by the one outbound HTTP client (identity provider and token exchange) and by the
proxy's transport. Empty, unreadable or certificate-less → refused at start. In the chart:
`caBundle.existingConfigMap` (`name`, `key`), mounted read-only; no bundle is ever taken as a
value.

*Alternative:* `SSL_CERT_FILE` through generic extra environment values — it replaces the system
roots instead of adding to them, and adds untyped escape hatches to the chart.

### 4. Chart publishing

The `publish` job packages the chart with `--version 0.0.0-g<commit> --app-version <commit>`
and pushes it to `oci://ghcr.io/<owner>/charts`, after the image. `0.0.0-g<commit>` is a valid
semantic version (a pre-release identifier that always starts with a letter), sorts below any
future release, and names exactly one commit. `Chart.yaml` in git keeps `0.1.0`: only the
packaged artifact is restamped. A consumer pins the chart version and, for immutability, sets
`image.tag` to `<commit>@sha256:<digest>` as today.

*Alternative:* release tags and numbered versions — a release process this project does not
have yet; the commit-derived scheme does not prevent adding it later.

### 5. Identifiers and licence

`…/providers/idp` becomes `…/providers/corp-idp` in docs, chart example values, the install
test and Go test fixtures; the configuration only requires the workforce pool prefix, so no
code changes. `LICENSE` is the MIT text with the year and the repository owner's GitHub handle.

## Risks / Trade-offs

- [The suite is heavy: kind, three installations and a browser] → one job, images pinned by
  digest, Keycloak in dev mode with an imported realm; it runs in parallel with the other jobs.
- [It pins a cloud-in-k8s commit] → Dependabot does not move it; the pin is one variable in the
  script, moved deliberately with the vendored API description.
- [Chromium ignores certificate errors in the suite] → only the browser; the portal itself
  verifies the provider through the CA bundle, which is the code path under test.
- [The chart package in the registry is public once pushed] → the repository is public.

## Migration Plan

Additive. The first run of `publish` after the merge creates the chart package in the registry;
it inherits the repository's visibility only if linked — the install guide says to check it is
public before a cluster depends on it.
