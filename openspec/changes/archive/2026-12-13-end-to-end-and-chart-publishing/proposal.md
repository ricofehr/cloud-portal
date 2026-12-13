# Proposal

## Why

cloud-in-k8s now implements workforce identity federation, so the console can be driven for
real: until now no test opened it in a browser or signed in against the platform, and the token
exchange it sends was an assumption. The console is also about to be deployed from a GitOps
repository whose applications are wrapper charts around a published upstream chart, and its
chart is only available in git.

## What Changes

- **End-to-end suite**: a disposable cluster with cloud-in-k8s (federation enabled, a declared
  pool, provider and administrator group), a real OpenID Connect provider, and the console's
  image and chart; a browser signs in, creates a project, grants a role, creates a service
  account and a key, deletes the project and signs out; a second person without rights sees the
  permission-denied state. It runs in CI on every pull request and locally with one command.
- **Chart published as an OCI artifact**, next to the image, from the default branch: one chart
  version per commit, whose `appVersion` is the commit, so a consumer pins one chart version and
  gets the image built from the same commit.
- **Private certificate authority for the identity provider and the gateway**: a setting names a
  CA bundle the portal trusts in addition to the system's, for identity providers and gateways
  served with a private certificate. The end-to-end suite needs it, and so do internal
  providers.
- **Example identifiers follow the platform's rules**: the provider id `idp` used in the docs,
  chart examples and tests is refused by cloud-in-k8s (provider ids are 4 to 32 characters); it
  becomes `corp-idp`.
- **Licence**: the repository is public; it gets the MIT licence, as cloud-in-k8s has.
- Docs: the "nobody can sign in yet" limits are removed from README and DEEP.md, the install
  guide gains the CA bundle and the chart's OCI address.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-delivery`: the pipeline runs an end-to-end suite and publishes the chart; the chart
  and the configuration accept a CA bundle.
- `sign-in`: the portal trusts an identity provider served with a certificate from a configured
  CA bundle.

## Impact

- Branch: `feat/end-to-end-and-chart-publishing`.
- Code: `internal/wiring` (the CA bundle setting and the HTTP clients built from it), the chart
  (`oidc`/`gateway` CA bundle value, mounted ConfigMap), `test/e2e/` (cluster script, realm
  template, Playwright suite), `.github/workflows/ci.yml` (an `e2e` job, chart publishing in
  `publish`), `Makefile` (`e2e-local`, `chart-package`), `LICENSE`, docs.
- New development dependency: Playwright, in `test/e2e` only.
- The end-to-end suite pins a cloud-in-k8s commit and an identity provider image by digest.
- Consumers: the chart becomes available at `oci://ghcr.io/<owner>/charts/cloud-portal`; the
  chart in git stays installable as before.
