# cloud-portal

The web console of [cloud-in-k8s](https://github.com/ricofehr/cloud-in-k8s), a private cloud that
speaks the Google Cloud API on top of Kubernetes. It follows the layout of the Google Cloud
console and shows only the services cloud-in-k8s implements.

**Status: first service areas.** Projects, IAM, the first Compute Engine pages (VM instances,
disks, images) and VPC networks with their firewall rules, Cloud NAT and external IP addresses are
implemented. An end-to-end suite signs in and works through projects and IAM
against a real cloud-in-k8s; see [Limits](#limits).

## What it does

| Area | Pages |
|---|---|
| Manage Resources | List projects; create, edit (display name, labels) and delete a project |
| IAM | See who has which role on a project, by principal or by role; grant and revoke roles |
| Service Accounts | Create, edit, disable, enable and delete service accounts; create and delete their keys |
| Roles | Browse and search the predefined roles and their permissions |
| VM instances | List across zones; create from an image, an image family or an existing disk, with SSH keys, a startup script, cloud-init data and an external IP; start, stop, reset and delete; attach and detach disks; edit labels, network tags and metadata; add or remove the external IP; read the serial port output |
| Disks | List across zones; create blank or from an image; grow; edit labels; delete an unused disk |
| Images | Browse the installation's public image catalogue |
| VPC networks | List, create (auto or custom subnet mode) and delete networks; add and delete subnetworks; see the firewall rules of a network |
| Firewall | List, create, edit, enable, disable and delete firewall rules |
| Cloud NAT | List NATs across regions with their address; create one on a new or existing router; change what it covers; delete it |
| IP addresses | List static external addresses and the instance using each; reserve, label and release them |

Next: Cloud SQL and Pub/Sub, once cloud-in-k8s serves them.

## How it works

```
 browser --> portal (Go backend + React console) --> cloud-in-k8s gateway
                 |
                 +--> OpenID Connect provider (sign-in)
```

- **People sign in with their own identity**, through an OpenID Connect provider. The portal
  exchanges that identity for a cloud-in-k8s access token (workforce identity federation), so
  cloud-in-k8s IAM decides what each person may do. The portal holds no service account.
- **The browser never holds a token.** It has an opaque session cookie; the portal keeps the
  tokens and forwards the console's API calls to the gateway.
- **One container image, one Helm chart.** The Go binary embeds the console.

The details are in [DEEP.md](DEEP.md): architecture, request flows, security model, code layout
and the technologies used.

## Install

Requirements: a cloud-in-k8s gateway with workforce identity federation, an OpenID Connect
provider with a confidential client for the portal, and a Secret holding the client secret.

The chart is published as an OCI artifact for every commit of the default branch, as version
`0.0.0-g<commit>`; that version runs the image built from the same commit.

```sh
helm install cloud-portal oci://ghcr.io/<owner>/charts/cloud-portal --version 0.0.0-g<commit> \
  --namespace cloud-portal \
  --set image.repository=ghcr.io/<owner>/cloud-portal \
  --set externalURL=https://console.example.com \
  --set gateway.url=http://cloud-in-k8s-gateway.cloud-in-k8s.svc \
  --set oidc.issuerURL=https://idp.example.com/realms/cloud \
  --set oidc.clientID=cloud-portal \
  --set oidc.existingSecret.name=cloud-portal-oidc \
  --set federation.audience=//iam.googleapis.com/locations/global/workforcePools/people/providers/corp-idp
```

The full procedure, with the provider and Secret prerequisites, a private certificate authority
for the provider or the gateway, exposure through an Ingress or a Gateway API route, installing
from a checkout, and an Argo CD example, is in [docs/install.md](docs/install.md).

## Documentation

| Document | Content |
|---|---|
| [docs/install.md](docs/install.md) | Prerequisites, Helm and Argo CD installation, uninstall |
| [docs/configuration.md](docs/configuration.md) | Every setting and chart value, health endpoints |
| [docs/console.md](docs/console.md) | The console page by page, and how it differs from the Google Cloud console |
| [DEEP.md](DEEP.md) | Architecture, request flows, security model, code layout, technologies |

## Development

Requirements: Go 1.27, Node.js 26, `golangci-lint`, `helm`, `kubeconform`, `shellcheck`; Docker
and kind for the image and the end-to-end suite.

```sh
make build        # console, then the binary embedding it: bin/portal
make test         # Go and console unit tests
make lint         # golangci-lint and eslint
make chart-lint   # helm lint and kubeconform, for each values file of the chart's ci/ folder
make chart-package  # the chart as bin/cloud-portal-0.0.0-g<commit>.tgz, as CI publishes it
make api-types    # regenerate the console's API types from web/openapi/cloud-in-k8s.json
make e2e-local    # the end-to-end suite, see below
make help         # the main targets
```

### End-to-end suite

`make e2e-local` builds the image and runs `test/e2e/run.sh`: on a kind cluster it installs
Keycloak over HTTPS with a test realm, cloud-in-k8s at a pinned commit with a declared workforce
pool, and the portal from this checkout's chart, then a browser (Playwright, Chromium) signs in
as a platform administrator, creates a project, grants a role to a group, creates a service
account and a key, deletes the project and signs out; a second person, in no group, gets the
permission-denied state. It needs Docker, kind, kubectl, helm, git, curl, jq, openssl and Node.js; every
certificate, key and password is made for the run under `test/e2e/.work/`. CI runs it on every
pull request (job `e2e`). How it is put together is in [DEEP.md](DEEP.md#testing).

Repository layout:

```
cmd/portal        the binary
internal/         backend: domain, application, infrastructure, wiring
web/              console (React + TypeScript); web/dist is embedded into the binary
deploy/           Helm chart and Argo CD example
test/chart/       chart install test, run on kind by CI
test/e2e/         end-to-end suite: cluster script, realm template, Playwright specs
docs/, DEEP.md    documentation
openspec/         specifications and changes
```

### Working on the console with hot reload

Run the portal and the Vite development server side by side:

```sh
PORTAL_EXTERNAL_URL=http://localhost:5173 ... bin/portal    # other settings: docs/configuration.md
npm --prefix web run dev                                    # http://localhost:5173
```

The development server forwards `/api`, `/auth` and `/portal` to the portal on port 8080. The portal's
public address must be the development server's (`http://localhost:5173`), and
`http://localhost:5173/auth/callback` must be a redirect address of the client at the provider:
otherwise the portal refuses the console's writes as coming from another origin, and sign-in
comes back to the wrong port.

### Specifications

Changes are specified with [OpenSpec](https://github.com/Fission-AI/OpenSpec) under
[`openspec/`](openspec/) before they are built.

### Agent-driven workflow

The repository is set up for agent-driven, spec-driven development. It works the same in Claude
Code, opencode and Antigravity (`agy`), with no configuration needed in your home directory:

| Path | Contents |
|---|---|
| `CLAUDE.md`, `AGENTS.md` | Rules for every coding agent (workflow, dev rules, style, no personal data). |
| `.agents/` | Skills shared by every harness (`new-task`, `post-impl-check`, `push-pr`, `openspec-*`), and the agents and rules for `agy`. |
| `.claude/` | Claude Code agents, settings, helper scripts, and links to the shared skills. |
| `.opencode/` | The agents for opencode. |
| `.github/workflows/` | `ci` (lint, tests, image, chart install, end-to-end on kind), `openspec-archive` (archives merged changes), `release` and `release-notes` (see [Releases](#releases)). |

Start a task with `/new-task <what you want>` (Claude Code) or by asking the agent to run the
`new-task` skill. Prerequisites: `git`, `gh` (authenticated), and the `openspec` CLI.

The `openspec-archive` workflow, and the `release` workflow for its notes PR, need the
`OPENSPEC_ARCHIVE_TOKEN` repository secret: a fine-grained token with *Contents* and *Pull
requests* read/write on this repository, stored with `gh secret set OPENSPEC_ARCHIVE_TOKEN` (it
prompts for the value).

## Limits

- **One replica.** Sessions are kept in the portal's memory, and a restart signs everyone out.
- **Releases carry no artifacts of their own.** Merged features and fixes are tagged and released
  (see [Releases](#releases)), but the image and the chart are published per commit of the default
  branch: install a release through its commit's chart version.

## Releases

Every merged pull request whose title is `feat` (minor), `fix` (patch) or `<type>!` (breaking) is
tagged `vX.Y.Z` on its merge commit and released by `.github/workflows/release.yml`, from the
one-line bullets it adds to `CHANGELOG/unreleased.md` (the `release-notes` check fails such a PR
without them). The notes then move to `CHANGELOG/CHANGELOG-X.Y.md`. The PR title's type picks the
bump, so pull requests are squash-merged with their title; any other type (`chore`, `ci`, `docs`,
…) cuts no release. The history is backfilled from `v0.1.0`. The project is pre-1.0: the major
version stays 0, so avoid `!` titles until it is declared stable.

## License

[MIT](LICENSE).
