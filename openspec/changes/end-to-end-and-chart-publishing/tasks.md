# Tasks

## 1. CA bundle

- [x] 1.1 Add `PORTAL_CA_BUNDLE_FILE` to the configuration and build the outbound client and the proxy transport from it; verify configuration tests (unreadable, empty, no certificate) and an adapter test where the identity provider and the gateway are served by `httptest` TLS servers trusted only through the bundle
- [x] 1.2 Add `caBundle.existingConfigMap` to the chart and document the setting in `docs/configuration.md` and `docs/install.md`; verify `make chart-lint` with a values file using it

## 2. Identifiers and licence

- [x] 2.1 Replace the example provider id `idp` by `corp-idp` in docs, chart example values, the install test and test fixtures; verify no `providers/idp` remains and the gates pass
- [x] 2.2 Add the MIT `LICENSE` and name it in the README; verify GitHub detects it after the push

## 3. End-to-end suite

- [x] 3.1 Write `test/e2e/run.sh`: throwaway CA and realm key, kind cluster, Keycloak over HTTPS with the imported realm, cloud-in-k8s at a pinned commit with the declared pool, provider and administrator group, the portal from the local chart and image; verify it brings everything to ready and passes `shellcheck`
- [x] 3.2 Write the Playwright suite (administrator's journey, person without rights); verify it passes against the stack of 3.1 with `make e2e-local`
- [x] 3.3 Add the `e2e` job to CI, required by `publish`; verify `actionlint` and a green run on the pull request

## 4. Chart publishing

- [x] 4.1 Add `make chart-package` and the chart push to the `publish` job; verify the packaged chart's version and application version locally, and that `helm template` of the package without an image tag renders the commit as tag
- [x] 4.2 Document the chart's OCI address and version scheme in `docs/install.md` and the README; verify the documented command against the packaged chart

## 5. Docs and integration

- [x] 5.1 Remove the "sign-in does not work yet" limits from README and DEEP.md and describe the end-to-end suite; verify every statement against the suite
- [x] 5.2 Run `openspec validate end-to-end-and-chart-publishing --strict` and walk every scenario of the delta specs against a test or a suite step; verify none is left without one
- [x] 5.3 After merge: the chart version of the merge commit is in the registry and installs the image of that commit

## Workflow follow-up

- The GitOps repository depends on the published chart.
