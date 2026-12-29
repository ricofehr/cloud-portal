# v0.2.1

## Changes by Kind

### Bug Fix

- Merge the OpenSpec archive PR through the ruleset admin bypass, so the archive workflow no longer fails while required checks are pending

# v0.2.0

## Changes by Kind

### Improvement

- Add an end-to-end suite driving the console in a browser against cloud-in-k8s and Keycloak on a kind cluster
- Publish the chart as an OCI artifact for every commit of main, each chart version running the image of the same commit
- Trust additional certificate authorities for the identity provider and the gateway with PORTAL_CA_BUNDLE_FILE or caBundle.existingConfigMap
- License the project under MIT
