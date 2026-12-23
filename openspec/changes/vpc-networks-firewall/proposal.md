# Proposal

## Why

A new cloud-in-k8s project has no network, so the VM creation form shipped with the Compute
Engine pages has no subnetwork to offer until someone creates one with `gcloud` or Terraform.
cloud-in-k8s already serves VPC networks, subnetworks and firewall rules; this change adds their
console pages, so a person can go from an empty project to a reachable VM in the browser.

This is the first of two network changes. Cloud NAT, external IP addresses and external IPs on
VMs come in the next one.

## What Changes

- New **VPC network** navigation group with two project-scoped areas:
  - **VPC networks**: list; create in auto or custom subnet mode; detail page with the network's
    subnetworks (add with a validated IPv4 range, delete) and its firewall rules; delete the
    network, showing the platform's refusal while something still depends on it.
  - **Firewall**: list every rule of the project; create and edit (network, direction,
    priority, allow or deny, protocols and ports, target tags, sources or destinations,
    disabled); enable or disable; delete.
- The VM creation form links to the VPC networks page when the zone's region has no subnetwork,
  and the VM details link its network to the network's page.
- Features the platform refuses (IPv6, secondary ranges, global routing, service-account
  targets, firewall logging, protocols other than tcp, udp, icmp and all) are not offered.

## Capabilities

### New Capabilities
- `vpc-network`: the VPC network areas of the console: networks, subnetworks and firewall rules.

### Modified Capabilities
- `console-shell`: navigation now also offers the VPC network entries.
- `compute`: VM creation points to network creation when no subnetwork exists, and VM details
  link to the network.

## Impact

- Branch: `feat/vpc-networks-firewall`
- Console: `web/src/services/registry.ts`, new `web/src/services/network/`, small changes in
  `web/src/services/compute/` (create dialog, instance page), `web/src/test/backend.ts`
  (networks, subnetworks, firewall rules, regions, global and regional operations).
- No backend, chart or API description change: the proxy already forwards `compute`, the
  console already follows global and regional operations, and the vendored API description
  already holds these paths.
- Docs: `docs/console.md`, `README.md`, `DEEP.md` (console tree, services).
