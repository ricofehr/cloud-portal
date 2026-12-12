# cloud-portal

The web console of [cloud-in-k8s](https://github.com/ricofehr/cloud-in-k8s), a private cloud that
speaks the Google Cloud API on top of Kubernetes. It follows the layout of the Google Cloud
console and shows only the services cloud-in-k8s implements.

**Status: first service areas.** Projects and IAM are implemented. Signing in needs identity
federation in cloud-in-k8s, which is not available yet; see [Limits](#limits).

## What it does

| Area | Pages |
|---|---|
| Manage Resources | List projects; create, edit (display name, labels) and delete a project |
| IAM | See who has which role on a project, by principal or by role; grant and revoke roles |
| Service Accounts | Create, edit, disable, enable and delete service accounts; create and delete their keys |
| Roles | Browse and search the predefined roles and their permissions |

Next, one change each: VPC networks and firewall rules, routers and NAT, images and disks,
instances.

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

Requirements: a cloud-in-k8s gateway with identity federation, an OpenID Connect provider with a
confidential client for the portal, and a Secret holding the client secret.

```sh
helm install cloud-portal deploy/chart/cloud-portal \
  --namespace cloud-portal \
  --set image.repository=ghcr.io/example/cloud-portal \
  --set image.tag=<commit> \
  --set externalURL=https://console.example.com \
  --set gateway.url=http://cloud-in-k8s-gateway.cloud-in-k8s.svc \
  --set oidc.issuerURL=https://idp.example.com/realms/cloud \
  --set oidc.clientID=cloud-portal \
  --set oidc.existingSecret.name=cloud-portal-oidc \
  --set federation.audience=//iam.googleapis.com/locations/global/workforcePools/people/providers/idp
```

The full procedure, with the provider and Secret prerequisites, exposure through an Ingress or a
Gateway API route, and an Argo CD example, is in [docs/install.md](docs/install.md).

## Documentation

| Document | Content |
|---|---|
| [docs/install.md](docs/install.md) | Prerequisites, Helm and Argo CD installation, uninstall |
| [docs/configuration.md](docs/configuration.md) | Every setting and chart value, health endpoints |
| [docs/console.md](docs/console.md) | The console page by page, and how it differs from the Google Cloud console |
| [DEEP.md](DEEP.md) | Architecture, request flows, security model, code layout, technologies |

## Development

Requirements: Go 1.27, Node.js 24, `golangci-lint`, `helm`, `kubeconform`.

```sh
make build        # console, then the binary embedding it: bin/portal
make test         # Go and console unit tests
make lint         # golangci-lint and eslint
make chart-lint   # helm lint and kubeconform, for each exposure type
make api-types    # regenerate the console's API types from web/openapi/cloud-in-k8s.json
make help         # the main targets
```

Repository layout:

```
cmd/portal        the binary
internal/         backend: domain, application, infrastructure, wiring
web/              console (React + TypeScript); web/dist is embedded into the binary
deploy/           Helm chart and Argo CD example
test/chart/       chart install test, run on kind by CI
docs/, DEEP.md    documentation
openspec/         specifications and changes
```

### Working on the console with hot reload

Run the portal and the Vite development server side by side:

```sh
PORTAL_EXTERNAL_URL=http://localhost:5173 ... bin/portal    # other settings: docs/configuration.md
npm --prefix web run dev                                    # http://localhost:5173
```

The development server forwards `/api` and `/auth` to the portal on port 8080. The portal's
public address must be the development server's (`http://localhost:5173`), and
`http://localhost:5173/auth/callback` must be a redirect address of the client at the provider:
otherwise the portal refuses the console's writes as coming from another origin, and sign-in
comes back to the wrong port.

### Specifications

Changes are specified with [OpenSpec](https://github.com/Fission-AI/OpenSpec) under
[`openspec/`](openspec/) before they are built.

## Limits

- **Sign-in does not work against cloud-in-k8s yet.** It has no identity federation at the time
  of writing; the portal is built against the token exchange it is expected to offer.
- **One replica.** Sessions are kept in the portal's memory, and a restart signs everyone out.
- **No end-to-end test yet**; it follows identity federation in cloud-in-k8s.
