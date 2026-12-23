## Context

cloud-in-k8s serves Compute networks, subnetworks and firewall rules under the `compute`
service, which the portal's proxy already allows (since `portal-cloud-services`), and the
vendored OpenAPI description (`web/openapi/cloud-in-k8s.json`) already lists their paths:
`global/networks[/{network}]`, `regions/{region}/subnetworks[/{subnetwork}]`,
`aggregated/subnetworks`, `regions`, `global/firewalls[/{firewall}]` (GET, POST, PUT, PATCH,
DELETE). The description types request and response bodies loosely, so, like the Compute pages,
the console declares local interfaces for the fields it reads.

A new project has no network, so `CreateInstanceDialog` currently dead-ends on "the region has
no subnetwork". This change adds the pages that create one. It is console-only: no Go, chart or
OpenAPI change.

## Goals / Non-Goals

**Goals:**
- VPC networks list / create (auto or custom) / details / delete, with subnetworks added and
  deleted from the network page.
- Firewall rules list / create / edit / enable-disable / delete.
- The VM create dialog and VM details link into these pages.

**Non-Goals:**
- Cloud NAT, routers, external addresses, VM external IPs: the next change.
- Features the platform refuses: GLOBAL routing mode, IPv6, secondary ranges, Private Google
  Access, flow logs, purposes other than PRIVATE, range expansion, auto-to-custom switch,
  service-account targets, firewall logging. They are not offered rather than offered and failed.

## Decisions

- **One `network` service folder.** `web/src/services/network/` holds `networks.ts`
  (types, hooks and mutations for networks and subnetworks), `firewalls.ts` (same for rules),
  `ranges.ts` (pure IPv4 CIDR and port validation), and the pages and dialogs. It reuses
  `compute/names.ts` (`nameOf`, resource name rule), `compute/TagsField.tsx`, `api/operations`
  (`useOperation`) and `listAll`. Tags/name helpers stay in `compute/`; moving them is churn
  without a third consumer.
- **Registry group `VPC_NETWORK`** with two project-scoped entries: *VPC networks*
  (`/networking/networks`, `/networking/networks/:name`) and *Firewall*
  (`/networking/firewalls`), with MUI icons `Hub` and `Security`. Paths follow the Google
  console's `/networking/...` naming.
- **Network list columns come from one aggregated call.** The list fetches networks and
  `aggregated/subnetworks` (already wrapped by `compute/aggregated.ts`) and groups subnetworks by
  their `network` link to show the count and regions. The network's own `subnetworks` URL list
  would also do, but the aggregated call is what the details page needs anyway and keeps one
  source of truth. Details fetch the network, filter the aggregated subnetworks and list the
  firewall rules whose `network` link names it.
- **Subnetwork region picker** uses `GET regions` (new `useRegions` in `compute/locations.ts`,
  beside `useZones`), so the regions match the installation.
- **Range validation client-side, overlap server-side.** `ranges.ts` checks IPv4 dotted quad,
  prefix 8–29 and host bits zero; overlaps and reserved ranges are left to the platform, whose
  message is shown (same pattern as other create forms).
- **Firewall edit uses PUT, enable/disable uses PATCH.** The editor builds the full rule from the
  form and replaces it, so clearing target tags or source ranges really clears them (PATCH keeps
  unspecified fields and an omitted empty array would be a no-op). Network, direction and name are
  read-only in the editor. The enable/disable toggle sends PATCH `{disabled}` only, leaving the
  rest untouched. Firewall rules carry no fingerprint, so the last write wins, as in the Google
  console; the dialog reloads the rule when it opens.
- **One form component for create and edit** (`FirewallRuleDialog`) with a pure
  `toFirewall(form)` / `fromFirewall(rule)` pair tested on its own. Protocols are entered as a
  list of `protocol[:ports]` lines like the Google console's "specified protocols and ports"
  (`tcp:22,80`, `udp:1000-2000`, `icmp`), or a single "all" toggle.
- **Operations.** Network and firewall writes return global operations, subnetwork writes
  regional ones; `useOperation` already follows both. Lists are invalidated when the operation
  is done.
- **Network deletion confirmation types the name**, because the delete also removes an auto
  network's subnetworks. Subnetwork and rule deletion use the plain confirm dialog already used
  by disks.
- **VM integration.** `CreateInstanceDialog`'s "no subnetwork" message gains a link to
  `/networking/networks` (with the current project query, as the shell's links do);
  `InstancePage`'s network value becomes a link to `/networking/networks/<name>`.
- **Fake backend.** `web/src/test/backend.ts` gains `networks`, `firewalls`, regions, global
  network/firewall routes and subnetwork insert/delete. Auto-mode insert creates one subnetwork
  per known region named after the network; delete refuses with 400
  `resourceInUseByAnotherResource` while a rule names the network, as cloud-in-k8s does.

## Risks / Trade-offs

- [Last-write-wins on firewall edits] → the dialog loads the rule fresh on open; a concurrent
  edit between open and save is overwritten. Same behaviour as the Google console; the platform
  gives no fingerprint to do better.
- [Range check duplicates platform logic] → kept to syntax (prefix bounds, host bits); everything
  semantic stays on the platform and its message is displayed.
- [Aggregated subnetworks on every list view] → one extra request; acceptable at console scale.
- [No end-to-end coverage] → like Compute, the pages are covered by component tests against the
  fake backend; DEEP.md's Limits already say Compute is not in the end-to-end suite.
