## Why

VM instances created through the console reach nothing outside their network: there is no way to
give them outbound access (Cloud NAT) or an inbound address (an external IP). This is the second
of the two network changes; the first (`vpc-networks-firewall`) added networks, subnetworks and
firewall rules.

## What Changes

- **Cloud NAT page** (VPC network group): list the NATs of the project across regions with their
  network, region, router, coverage and NAT address; create a NAT on a network and region,
  covering all its subnetworks there or chosen ones, on an existing router of that network and
  region that holds no NAT or on a new router; edit its coverage; delete it. Routers have no page
  of their own: deleting a NAT also deletes its router when the router holds nothing else.
- **IP addresses page** (VPC network group): list the static external addresses of the project
  across regions with their status and the instance using them; reserve one; edit its labels;
  release one no instance uses.
- **VM external IP**: the VM create form offers no external IP, an ephemeral one, or a reserved
  static address of the zone's region; the VM page shows the external IP and adds or removes it;
  the VM list shows it.
- Not offered, because the platform refuses or ignores them: manual NAT addresses, NAT logging,
  NAT rules, NAT on chosen ranges of a subnetwork, network tiers, BGP, internal addresses.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `vpc-network`: Cloud NAT and IP address requirements added; project scoping covers the new
  pages.
- `console-shell`: navigation lists Cloud NAT and IP addresses.
- `compute`: the VM list, creation and details show and set the external IP; adding and removing
  it is a new requirement.

## Impact

- Branch: `feat/cloud-nat-external-ips`.
- Console only (`web/`): new files in `web/src/services/network/` (routers and NATs, addresses,
  their pages and dialogs); `web/src/services/registry.ts`; `web/src/services/compute/`
  (instances data, create dialog, instance page, instances list); the fake backend
  `web/src/test/backend.ts` (routers, router status, addresses, access configurations).
- No backend, chart or API description change: the `compute` proxy entry and the vendored
  OpenAPI description already cover routers, addresses and access configurations.
- Docs: `docs/console.md`, `README.md`, `DEEP.md`.
