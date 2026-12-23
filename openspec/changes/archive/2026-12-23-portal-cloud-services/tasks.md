# Tasks

## 1. API description

- [x] 1.1 Refresh `web/openapi/cloud-in-k8s.json` from cloud-in-k8s `main` (`make api-snapshot GATEWAY_URL=...`, or the throwaway `httpapi.OpenAPI` program described in design.md, formatted with the same pipeline) and run `make api-types`; verify the instances, disks, images, zones, machine types, disk types, subnetworks, `serialPort` and the three operation scopes are in `web/src/api/schema.d.ts` and `make lint-web` passes

## 2. Portal backend

- [x] 2.1 Add `PORTAL_IMAGE_PROJECTS` to `internal/wiring/config.go` (comma-separated, default `debian-cloud,ubuntu-os-cloud`, each entry checked against the project id pattern, error naming the setting) with table tests in `config_test.go` for default, custom order, blanks trimmed and an invalid entry; verify `make test-go`
- [x] 2.2 Add `ImageProjects` to `httpapi.Options` and a `GET /portal/config` handler answering `{"imageProjects": [...]}` with `no-store` to a valid session and `writeSignInRequired` otherwise; tests in `handler_test.go` for both cases; verify `make test-go`
- [x] 2.3 Add `compute` to `services` in `internal/wiring/wiring.go`, pass `ImageProjects` through, and extend `proxy_test.go` / `run_test.go` so a `/api/compute/...` request is forwarded and an unlisted service still answers 404; verify `make test-go` and `make lint-go`
- [x] 2.4 Chart: `imageProjects` list in `values.yaml` (default the two projects), rendered as `PORTAL_IMAGE_PROJECTS` in `templates/deployment.yaml`, set in `ci/default-values.yaml`; verify `make chart-lint`
- [x] 2.5 Document `PORTAL_IMAGE_PROJECTS` / `imageProjects` in `docs/configuration.md` (keep it in line with the cloud-in-k8s chart's `images`) and `GET /portal/config` in DEEP.md's HTTP surface; verify the table row and section render and name the default

## 3. Operations

- [x] 3.1 Generalize `web/src/api/operations.ts`: derive the poll path from `zone` / `region` / `kind` / `selfLink` (zonal, regional, global Compute, Resource Manager), treat `done` or `status: DONE` as finished, map Compute's `error.errors[].message`; extend `operations.test.tsx` with one case per scope and a Compute error; verify `make test-web`
- [x] 3.2 Update DEEP.md's Console "Operations" bullet for the scopes; verify it names all four

## 4. Compute foundations

- [x] 4.1 Create `web/src/services/compute/` with `names.ts` (resource name rule), `aggregated.ts` (flatten aggregated lists across pages), `config.ts` (`useConsoleConfig` on `/portal/config`), `locations.ts` (zones, machine types, disk types, subnetworks), `images.ts`, `disks.ts`, `instances.ts` (types, query keys, fetchers, mutations); unit tests for `names.ts` and `aggregated.ts`; verify `make test-web`
- [x] 4.2 Extend the fake backend `web/src/test/backend.ts` with zones, machine and disk types, subnetworks, images per project, disks, instances (with fingerprints, 412 on stale), serial port output (offsets, 429), zonal operations and `/portal/config`; verify existing tests still pass with `make test-web`

## 5. Images

- [x] 5.1 `ImagesPage` listing the images of every configured image project grouped by project, with an error naming a project whose listing fails; `ImageSourcePicker` (project, then image or family, only `READY` images); registry entry `Images` in group `Compute Engine` at `/compute/images` (not project-scoped); tests for both projects, one failing project and a non-ready image; verify `make test-web`

## 6. Disks

- [x] 6.1 `DisksPage` (aggregated list with zone, size, type, status, source image, labels, users) and registry entry `Disks` at `/compute/disks` (project-scoped); test listing across zones and pages; verify `make test-web`
- [x] 6.2 Create dialog (name rule, zone, disk type, size, blank or from `ImageSourcePicker` with the image's size as minimum, labels) following the operation; tests for blank creation, size below the image and a platform error; verify `make test-web`
- [x] 6.3 Resize (grow only), labels (fingerprint, 412 handling) and delete (disabled with the user named while in use, confirmation otherwise); tests for each scenario of the disk requirements; verify `make test-web`

## 7. VM instances

- [x] 7.1 `InstancesPage` (aggregated list: name, zone, status, machine type, internal IP, labels; empty state offering creation; row links to the detail route) and registry entry `VM instances` at `/compute/instances` and `/compute/instances/:zone/:name` (project-scoped); tests for listing across zones, empty project and project switch; verify `make test-web`
- [x] 7.2 `CreateInstanceDialog`: zone-driven machine types, disk types, unattached disks and subnetworks; boot disk from `ImageSourcePicker` or an existing disk; tags, labels, `ssh-keys` / `startup-script` / `user-data`; name validation; operation followed; tests for the family, existing-disk, zone-change, invalid-name, no-subnetwork and platform-error scenarios and the request body sent; verify `make test-web`
- [x] 7.3 `InstancePage` details (status, zone, machine type, IP, network/subnetwork, disks, tags, labels, metadata keys, creation time; not-found state) with start / stop / reset (confirm, reset warning) offered per status and delete with typed-name confirmation; tests for each power action, delete and not-found; verify `make test-web`
- [x] 7.4 `InstanceDisksPanel` (attach an unattached disk of the zone, detach a data disk, no detach on the boot disk) and settings dialogs for labels, tags and metadata (fingerprint, 412 keeps the edit and reloads, next-boot note for metadata); tests for attach, boot disk, tags, concurrent change and metadata note; verify `make test-web`
- [x] 7.5 `SerialPortPanel`: read on open, refresh appends from `next`, 429 keeps text and asks to retry; tests for refresh and 429; verify `make test-web`

## 8. Docs and shell

- [x] 8.1 Update the navigation test in `web/src/app/shell.test.tsx` to expect the Compute Engine entries and nothing else; verify `make test-web`
- [x] 8.2 Add a `## Compute Engine` section to `docs/console.md` (pages, what each action does, metadata at next boot, images from the configured projects, no browser SSH) and note the new services in `README.md` and DEEP.md's console tree; verify the documented pages match the registry

## 9. Integration

- [x] 9.1 Run `make lint`, `make test`, `make chart-lint` and `make build`; verify all pass and `bin/portal` embeds the console
- [x] 9.2 Scan the diff and the change folder for home paths, private addresses and key prefixes; verify nothing is found
