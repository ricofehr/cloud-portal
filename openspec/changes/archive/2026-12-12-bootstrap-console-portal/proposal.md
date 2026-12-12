# Proposal

## Why

cloud-in-k8s exposes a Google-Cloud-compatible API that today can only be driven from `gcloud` and
Terraform. A web console in the style of the Google Cloud console makes the platform usable by
people who sign in with their own identity, and this repository has nothing in it yet.

## What Changes

- Add a web console (single-page application) with the Google Cloud console layout: top bar,
  project picker, service navigation. It lists only the services cloud-in-k8s implements.
- Add a backend-for-frontend (BFF) that serves the console, signs people in through an OpenID
  Connect provider, exchanges their identity for a federated cloud-in-k8s access token (workforce
  identity federation, Google's token-exchange shape) and forwards API calls to the cloud-in-k8s
  gateway. The browser never holds a provider or platform token.
- Deliver the first two service areas with full create, edit and delete: **Projects**
  (Resource Manager) and **IAM** (project access bindings, service accounts, keys, predefined
  roles), including the polling of long-running operations.
- Deliver the packaging: one container image, a Helm chart, an example Argo CD Application, and a
  CI pipeline (lint, tests, chart validation, image build and smoke test).

Out of scope, each a later change: VPC networks, firewall rules, routers and NAT, images, disks,
any service cloud-in-k8s does not implement yet, and the end-to-end suite (a browser signing in
against a real cloud-in-k8s and identity provider), which needs the prerequisite below.

**Prerequisite outside this repository:** cloud-in-k8s must accept federated identities (token
exchange endpoint, workforce pool and OIDC provider, `principal://` and `principalSet://` policy
members). That is a separate change in cloud-in-k8s, not merged yet. This change is built and
unit-tested against the token-exchange contract assumed in design.md; signing in for real, and
the end-to-end suite, follow once that change exists.

## Capabilities

### New Capabilities

- `sign-in`: how a person signs in to and out of the console through the identity provider, and
  how long the resulting session lasts.
- `api-proxy`: how the BFF forwards console requests to the cloud-in-k8s gateway on behalf of the
  signed-in person, and what it refuses to forward.
- `console-shell`: the console frame — navigation restricted to supported services, project
  selection, feedback on long-running operations and on API errors.
- `projects`: listing, creating, editing and deleting projects from the console.
- `iam`: project access bindings, service accounts, service account keys and predefined roles in
  the console.
- `platform-delivery`: how the portal is packaged, configured and installed on a Kubernetes
  cluster, and what the pipeline verifies.

### Modified Capabilities

None. The repository has no specs yet.

## Impact

- Branch: `feat/bootstrap-console-portal`.
- New code: a Go module for the BFF (`cmd/portal`, `internal/`), a React and TypeScript
  application (`web/`), a Helm chart and an example Argo CD Application (`deploy/`), CI
  workflows (`.github/workflows`), `Makefile`, `Dockerfile`, README and docs.
- Depends at run time on: a cloud-in-k8s gateway with identity federation, and an OpenID Connect
  provider (Keycloak is the intended one) holding a confidential client for the portal.
- Consumes the cloud-in-k8s OpenAPI description to generate the console's API types; a snapshot of
  it is vendored in this repository.
- No change to cloud-in-k8s or to any cluster is made by this change; rolling the portal out to a
  cluster is done from that cluster's GitOps repository.
