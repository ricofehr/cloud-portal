# Proposal

## Why

The console only manages projects and IAM, while cloud-in-k8s already serves a Compute Engine
API: people can create virtual machines with `gcloud` or Terraform, but not from the console.
This change adds the first Compute Engine areas (VM instances, disks, images) so the most common
task, creating and running a VM, can be done in the browser.

Cloud SQL and Pub/Sub were asked for too, but cloud-in-k8s does not serve them yet (its API
covers Resource Manager, IAM and Compute only). They stay out of scope until the platform ships
them. VPC networks, firewall rules, Cloud NAT and external addresses get their own pages in the
next change.

## What Changes

- New **Compute Engine** navigation group with three areas:
  - **VM instances**: list across zones; create (name, zone, machine type, boot disk from an
    image, an image family or an existing disk, network or subnetwork, network tags, labels,
    metadata `ssh-keys` / `startup-script` / `user-data`); detail page with start, stop, reset,
    delete, attach and detach of data disks, labels, tags and metadata editing, and the serial
    port output.
  - **Disks**: list across zones; create blank or from an image; grow; labels; delete (refused
    while a VM uses the disk).
  - **Images**: read-only catalogue of the installation's public images.
- The API proxy forwards the `compute` service.
- New portal setting `PORTAL_IMAGE_PROJECTS` (chart value `imageProjects`, default
  `debian-cloud,ubuntu-os-cloud`), served to signed-in people by a new `GET /portal/config`
  endpoint, because the API cannot list the image projects of an installation.
- The console follows the zonal, regional and global operations Compute returns, as well as the
  Resource Manager ones.
- The vendored API description is refreshed from cloud-in-k8s and the console types regenerated.

## Capabilities

### New Capabilities
- `compute`: the Compute Engine areas of the console: VM instances, disks and images.

### Modified Capabilities
- `console-shell`: navigation now also offers the Compute Engine entries.
- `api-proxy`: the forwarded services now include Compute, and the portal serves the console's
  configuration (the image projects) to signed-in people.

## Impact

- Branch: `feat/portal-cloud-services`
- Backend: `internal/wiring/wiring.go` (services list), `internal/wiring/config.go` (new
  setting), `internal/infrastructure/httpapi/router.go` plus a new config handler.
- Console: `web/src/services/registry.ts`, new `web/src/services/compute/`,
  `web/src/api/operations.ts`, `web/src/test/backend.ts`, `web/openapi/cloud-in-k8s.json`,
  `web/src/api/schema.d.ts` (generated).
- Chart: `values.yaml`, `templates/deployment.yaml`, `ci/default-values.yaml`.
- Docs: `docs/configuration.md`, `docs/console.md`, `DEEP.md` (HTTP surface, console),
  `README.md` (feature list).
- No new dependency. People need Compute permissions on the platform to use the new pages; the
  portal still holds no credential of its own.
