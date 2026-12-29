# v0.1.0

## Changes by Kind

### Improvement

- Add a web console for cloud-in-k8s with a project picker and navigation limited to the services it implements
- Sign in with OpenID Connect through a backend that keeps tokens server-side, exchanges the ID token for a platform access token and proxies only allow-listed calls to the gateway
- Manage Projects and IAM: project access, service accounts, keys and predefined roles
- Ship one image embedding the console, a Helm chart and an example Argo CD Application
