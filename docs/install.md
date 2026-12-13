# Install

## Prerequisites

1. **cloud-in-k8s** with workforce identity federation, reachable from the portal's namespace.
2. **An OpenID Connect provider** (Keycloak is the intended one; any compliant provider should do) with a *confidential* client for
   the portal:
   - redirect address `<externalURL>/auth/callback`;
   - post-logout redirect address `<externalURL>/`;
   - standard flow (authorization code) with PKCE `S256`;
   - if access is granted to groups, a mapper that puts the groups in the ID token.
3. **A workforce pool provider** registered in cloud-in-k8s for that issuer and client. Its
   resource name is the portal's `federation.audience`. cloud-in-k8s wants a provider id of 4 to
   32 characters and an HTTPS issuer.
4. **A Secret** holding the client secret, in the portal's namespace:

   ```sh
   kubectl create namespace cloud-portal
   kubectl -n cloud-portal create secret generic cloud-portal-oidc \
     --from-file=client-secret=./client-secret.txt
   ```

People sign in with their provider identity. What they may do is decided by cloud-in-k8s IAM:
grant roles to `principal://…/subject/<subject>` or `principalSet://…/group/<group>` members.

## Install with Helm

The pipeline publishes, for every commit of the default branch, one image tagged with the full
commit id and one chart, as an OCI artifact:

| | Address | Version |
|---|---|---|
| Chart | `oci://ghcr.io/<owner>/charts/cloud-portal` | `0.0.0-g<commit>` |
| Image | `ghcr.io/<owner>/cloud-portal` | tag `<commit>` |

`<owner>` is the owner of the repository the pipeline runs in, in lower case, and `<commit>` the
full commit id. A chart version carries its commit as application version, which is the default
image tag: pinning the chart version pins the image built from the same commit.

```sh
helm install cloud-portal oci://ghcr.io/<owner>/charts/cloud-portal --version 0.0.0-g<commit> \
  --namespace cloud-portal \
  --set image.repository=ghcr.io/<owner>/cloud-portal \
  --set externalURL=https://console.example.com \
  --set gateway.url=http://cloud-in-k8s-gateway.cloud-in-k8s.svc \
  --set oidc.issuerURL=https://idp.example.com/realms/cloud \
  --set oidc.clientID=cloud-portal \
  --set oidc.existingSecret.name=cloud-portal-oidc \
  --set federation.audience=//iam.googleapis.com/locations/global/workforcePools/people/providers/corp-idp \
  --set exposure.type=ingress \
  --set exposure.ingress.className=example \
  --set exposure.ingress.tls.clusterIssuer=example-issuer \
  --wait
```

- `image.repository` has to be given: the chart's default is a placeholder.
- For an immutable deployment, also set `image.tag` to `<commit>@sha256:<digest>`.
- `0.0.0-g<commit>` is a pre-release version: `helm` only resolves it when `--version` names it
  exactly, and a dependency in a wrapper chart must name it exactly too.
- The first publication creates the chart package in the registry. A new package does not
  follow the repository's visibility by itself: check that it is public, or that the cluster
  has credentials for it, before a cluster depends on it.

### From a checkout

The chart in git installs as before; its application version is not a published image, so the
image tag has to be given:

```sh
helm install cloud-portal deploy/chart/cloud-portal \
  --namespace cloud-portal \
  --set image.repository=ghcr.io/<owner>/cloud-portal \
  --set image.tag=<commit> \
  ...
```

`exposure.type` is `none` (Service only), `ingress` or `httpRoute`; the host is taken from
`externalURL`. Every setting is described in [configuration.md](configuration.md). The pod runs
under the restricted Pod Security Standard.

### Identity provider or gateway with a private certificate

When the identity provider or the gateway is served with a certificate of a private authority,
give the portal that authority's certificate, in PEM, through a ConfigMap of its namespace:

```sh
kubectl -n cloud-portal create configmap private-authorities --from-file=ca.crt=./ca.crt
```

```sh
  --set caBundle.existingConfigMap.name=private-authorities
```

The bundle is trusted in addition to the system's authorities. `caBundle.existingConfigMap.key`
names the key when it is not `ca.crt`. Without it the portal refuses such a provider and stays
not ready; see [configuration.md](configuration.md#private-certificate-authorities).

The portal runs as **one replica**: sessions are kept in its memory, see
[DEEP.md](../DEEP.md#backend).

## Install with Argo CD

[`deploy/argocd/application.yaml`](../deploy/argocd/application.yaml) is an example Application.
Keep the values of your environment in your GitOps repository.

## Uninstall

```sh
helm uninstall cloud-portal --namespace cloud-portal
kubectl delete namespace cloud-portal
```
