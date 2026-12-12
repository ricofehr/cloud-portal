# Install

## Prerequisites

1. **cloud-in-k8s** with identity federation, reachable from the portal's namespace.
2. **An OpenID Connect provider** (Keycloak is the intended one; any compliant provider should do) with a *confidential* client for
   the portal:
   - redirect address `<externalURL>/auth/callback`;
   - post-logout redirect address `<externalURL>/`;
   - standard flow (authorization code) with PKCE `S256`;
   - if access is granted to groups, a mapper that puts the groups in the ID token.
3. **A workforce pool provider** registered in cloud-in-k8s for that issuer and client. Its
   resource name is the portal's `federation.audience`.
4. **A Secret** holding the client secret, in the portal's namespace:

   ```sh
   kubectl create namespace cloud-portal
   kubectl -n cloud-portal create secret generic cloud-portal-oidc \
     --from-file=client-secret=./client-secret.txt
   ```

People sign in with their provider identity. What they may do is decided by cloud-in-k8s IAM:
grant roles to `principal://…/subject/<subject>` or `principalSet://…/group/<group>` members.

## Install with Helm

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
  --set federation.audience=//iam.googleapis.com/locations/global/workforcePools/people/providers/idp \
  --set exposure.type=ingress \
  --set exposure.ingress.className=example \
  --set exposure.ingress.tls.clusterIssuer=example-issuer \
  --wait
```

`image.tag` is required in practice: the pipeline publishes one image per commit of the default
branch, tagged with the full commit id, and no other tag.

`exposure.type` is `none` (Service only), `ingress` or `httpRoute`; the host is taken from
`externalURL`. Every setting is described in [configuration.md](configuration.md). The pod runs
under the restricted Pod Security Standard.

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
