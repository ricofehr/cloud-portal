# Design

## Context

See proposal.md for the motivation. The pieces this change builds on:

- **Service registry** (`web/src/services/registry.ts`): the single list the navigation and the
  router come from. A new area adds a folder under `web/src/services/` and registry entries; the
  shell does not change.
- **Proxy allowlist** (`internal/wiring/wiring.go`, `services`): the gateway path prefixes the
  console reaches. Today `cloudresourcemanager` and `iam`.
- **Operations** (`web/src/api/operations.ts`): `useOperation` polls only
  `/cloudresourcemanager/v1/operations/{operation}`. Compute returns operations scoped to a zone
  (`zone` field), a region (`region` field) or global, each retrievable only at that scope.
- **API client** (`web/src/api/client.ts`): paths and methods are checked against the generated
  `schema.d.ts`; bodies are untyped, so resource shapes are written by hand next to their use.
  The vendored `web/openapi/cloud-in-k8s.json` predates the `addresses` paths.
- **Compute API facts** (cloud-in-k8s specs `instances`, `disks`, `images`,
  `machine-and-disk-types`, `operations`): exactly one boot disk (new from `sourceImage`, image
  or family, or an existing disk via `source`); data disks are existing disks; exactly one
  network interface on a subnetwork of the zone's region (named directly or through an auto mode
  network); labels, tags and metadata are replaced with their fingerprint, HTTP 412 when stale;
  serial port output reads from `start` and returns `next`, HTTP 429 beyond two reads in
  progress per caller; images are public, read-only, per image project, and no endpoint lists
  image projects.

## Goals / Non-Goals

**Goals:**
- Compute pages built on the existing shell, components and query patterns, with no new
  dependency.
- One operation follower for every scope.

**Non-Goals:**
- Network, firewall, Cloud NAT and address pages (next change). The create form only reads
  subnetworks.
- Cloud SQL and Pub/Sub (not served by cloud-in-k8s).
- An SSH or VNC console in the browser: the serial port output is read-only text.
- Extending the end-to-end suite to Compute: a kind cluster in CI cannot run KubeVirt guests
  reliably. Compute is covered by Vitest against the fake backend; the e2e suite keeps checking
  sign-in, projects and IAM.

## Decisions

### Console configuration endpoint: `GET /portal/config`
The portal reads `PORTAL_IMAGE_PROJECTS` (comma-separated, default
`debian-cloud,ubuntu-os-cloud`, each entry validated against the project id pattern
`^[a-z][-a-z0-9]{4,28}[a-z0-9]$`, start refused otherwise) into `Config.ImageProjects`, passed to
`httpapi.Options.ImageProjects`. A new handler answers `{"imageProjects": [...]}` with
`Cache-Control: no-store` to a valid session, and the portal's sign-in-required 401 otherwise
(same check as `/auth/me`, through `Sessions.Identity`).

- *Why a portal endpoint:* the catalogue is an installation fact the API cannot report; the
  person installing the platform knows it and sets it next to the gateway URL.
- *Alternatives:* fold it into `/auth/me` (mixes identity with configuration, SRP); a fixed
  list of Google image projects in the console (silently misses custom names); render it into
  `index.html` (breaks the static, cacheable console and its CSP-friendly build).
- Under `/portal/` rather than `/api/` because `/api/` is the proxy and only forwards gateway
  services; a GET needs no console header.

### Generic operation follower
`pollUntilDone` gets the operation's path from the operation itself:
- `zone` set: `/compute/v1/projects/{project}/zones/{zone}/operations/{operation}`
- `region` set: `/compute/v1/projects/{project}/regions/{region}/operations/{operation}`
- a Compute operation without either (`kind` `compute#operation`): the global path
- otherwise: the Resource Manager path, as today.

The project, zone and region are taken from the last path segments of the `zone` / `region` /
`selfLink` URLs, never by calling those URLs (they name the gateway, not the portal). It keeps
`get` with the existing backoff and bound, rather than Compute's `wait`, so one loop serves every
scope and no call holds a proxy connection open near the gateway timeout. Compute marks
completion with `status: DONE`; the follower treats `done: true` or `status === 'DONE'` as done.
The `Operation` type gains `zone`, `region`, `selfLink`, `status`, `kind`, and Compute's error
shape (`error.errors[].message`), mapped to the same notification text.

### Pages, routes and modules
Registry group `Compute Engine`, below `IAM & Admin`:

| Area | Route | Scope |
|---|---|---|
| VM instances | `/compute/instances`, `/compute/instances/:zone/:name` | project |
| Disks | `/compute/disks` | project |
| Images | `/compute/images` | none (public catalogue) |

`web/src/services/compute/` holds, following the `iam/` layout:
- `instances.ts`, `disks.ts`, `images.ts`, `locations.ts` (zones, machine types, disk types,
  subnetworks): hand-written types, query keys, fetchers and mutation helpers;
- `aggregated.ts`: flattens an aggregated list (`items` keyed by `zones/<zone>`) across pages,
  reusing `listAll`'s page loop;
- `names.ts`: the resource name rule `^[a-z]([-a-z0-9]{0,61}[a-z0-9])?$` and its message;
- `config.ts`: `useConsoleConfig()` querying `/portal/config` once per session
  (`staleTime: Infinity`) with `send`, since it is not a gateway path;
- pages: `InstancesPage`, `CreateInstanceDialog`, `InstancePage` (with `SerialPortPanel`,
  `InstanceDisksPanel`, settings dialogs), `DisksPage` (create, resize, labels, delete dialogs),
  `ImagesPage`; plus a shared `ImageSourcePicker` (image project, then image or family) used by
  instance and disk creation.

Existing components are reused: `DataTable`, `FormDialog`, `ConfirmDialog` (typed-name
confirmation for instance deletion, as project deletion does), `LabelsEditor`, `ErrorState`,
`PageHeader`. Mutations go through `useOperation` with the instance or disk list keys to
invalidate, plus the instance detail key.

### Create form choices
- Zone first; machine types, disk types, unattached disks (`users` empty, `status` `READY`) and
  subnetworks reload when the zone changes. The region is the zone's `region` field.
- Network: a single picker over the region's subnetworks, shown as `network / subnetwork`; the
  instance is created with `subnetwork` only, which covers both custom networks and the per-region
  subnetworks of auto mode networks. No subnetwork in the region: the form says so and does not
  submit.
- Boot disk: either `initializeParams` (`sourceImage` as
  `projects/<p>/global/images/<image>` or `projects/<p>/global/images/family/<family>`,
  `diskSizeGb` defaulting to and not below the image's `diskSizeGb`, `diskType` of the zone,
  `autoDelete: true`), or `source` of an existing disk (`autoDelete: false`).
- Metadata: three optional text areas (`ssh-keys`, `startup-script`, `user-data`), sent only when
  filled. Settings editing later shows every metadata key and edits these three as text.

### Fingerprinted writes
Labels, tags and metadata dialogs send the fingerprint of the copy they opened from. On HTTP 412
the dialog keeps the person's edit, refetches the instance or disk, and shows that it changed
meanwhile; the person then saves again on the new fingerprint. No automatic retry: unlike the IAM
policy merge, a label or tag replacement cannot be safely rebased on someone else's change.

### Serial port output
`SerialPortPanel` keeps the text and `next` in component state, not in the query cache (an
append-only stream, not a cached resource). Refresh calls `serialPort` with `start=next` and
appends. HTTP 429 shows a retry message and keeps the text. No automatic polling, so the per-caller
read limit is not consumed in the background.

### API description refresh
`make api-snapshot GATEWAY_URL=<gateway>` against a gateway running cloud-in-k8s `main`, then
`make api-types`. If no such gateway is reachable, a throwaway program outside the repository that
calls cloud-in-k8s's `httpapi.OpenAPI` with its route table produces the same document; the
result is formatted by the same `api-snapshot` pipeline. The task checks that every path the
console calls is in the refreshed `schema.d.ts` (compile-time, through `api.*`).

## Risks / Trade-offs

- [Aggregated lists can be large on busy projects] → pages fetch every page like the other
  lists; acceptable for a lab-scale platform, revisit with server-side filtering if needed.
- [Forwarding the whole `compute` prefix also lets the console's session reach network and
  firewall writes before their pages exist] → the gateway authorizes every call with the
  person's own credential, exactly as `gcloud` would; the allowlist limits services, not
  permissions.
- [Image projects drift from the catalogue] → a missing project shows an error naming it on the
  images page and in the pickers, the rest keep working; `docs/configuration.md` tells to keep
  the setting in line with the cloud-in-k8s chart's `images`.
- [Operations followed by path derivation break if Compute changes its operation shape] →
  covered by unit tests on the three scopes and the Resource Manager case.

## Migration Plan

Additive. A deployment that does not set `imageProjects` gets the default, which matches the
cloud-in-k8s chart's default catalogue. Rollback is the previous image and chart; nothing is
stored.
