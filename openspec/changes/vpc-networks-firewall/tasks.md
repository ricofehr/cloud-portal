## 1. Fake backend

- [x] 1.1 Extend `web/src/test/backend.ts`: `networks[project]`, `firewalls[project]`, `GET regions`, network insert/get/list/delete (auto mode creates one subnetwork per region; delete refused with 400 `resourceInUseByAnotherResource` while a firewall rule names the network or it holds custom subnetworks), subnetwork insert/get/delete, firewall insert/get/list/put/patch/delete, all returning global or regional operations

## 2. Data layer

- [x] 2.1 `web/src/services/network/ranges.ts`: IPv4 CIDR check (dotted quad, prefix 8–29 for subnetworks, 0–32 for firewall ranges, host bits zero) and port check (number 0–65535 or `low-high`), with unit tests
- [x] 2.2 `useRegions` in `web/src/services/compute/locations.ts`
- [x] 2.3 `web/src/services/network/networks.ts`: `Network` type, list/get hooks, subnetworks grouped by network from the aggregated list, create/delete network and subnetwork mutations following their operations and invalidating the lists
- [x] 2.4 `web/src/services/network/firewalls.ts`: `Firewall` type, list/get hooks, create/replace (PUT)/set-disabled (PATCH)/delete mutations, `toFirewall`/`fromFirewall` form mapping with unit tests (direction-specific fields, ports only on tcp/udp, `all`)

## 3. VPC networks pages

- [x] 3.1 `NetworksPage.tsx`: list (name, subnet mode, subnetwork count, regions, creation), empty state explaining VMs need a network, Create button
- [x] 3.2 `CreateNetworkDialog.tsx`: name (validated), description, subnet mode auto|custom; custom shows that subnetworks are added on the network page
- [x] 3.3 `NetworkPage.tsx`: subnet and routing mode, MTU, subnetworks table (name, region, range, gateway, delete with confirm), firewall rules of the network linking to the firewall page, not-found state
- [x] 3.4 `AddSubnetworkDialog.tsx`: name, region (from `useRegions`), range validated by `ranges.ts`, platform errors shown with the input kept
- [x] 3.5 Network deletion dialog requiring the typed name, staying open with the platform's message on refusal, returning to the list on success
- [x] 3.6 Component tests covering each `vpc-network` scenario for networks and subnetworks

## 4. Firewall pages

- [x] 4.1 `FirewallsPage.tsx`: list (name, network, direction, priority, action, targets with "all instances", sources/destinations, protocols:ports, enabled), enable/disable toggle, delete with confirm, Create button
- [x] 4.2 `FirewallRuleDialog.tsx`: shared create/edit form with defaults (ingress, 1000, allow), direction-specific fields, validation messages, name/network/direction read-only when editing, rule reloaded on open
- [x] 4.3 Component tests covering each firewall scenario (create, defaults, ports rule, invalid values, direction switch, remove last target tag via PUT, disable keeps fields, delete, project switch)

## 5. Shell and Compute integration

- [x] 5.1 Registry: group `VPC_NETWORK` with *VPC networks* and *Firewall* (project-scoped); update `web/src/app/shell.test.tsx` navigation expectations
- [x] 5.2 `CreateInstanceDialog`: link to the VPC networks page in the "no subnetwork" message, with a test
- [x] 5.3 `InstancePage`: network name links to the network page, with a test

## 6. Docs and checks

- [x] 6.1 `docs/console.md` VPC network section; README feature table and "Next" line; DEEP.md console tree (`network/`) and limits
- [x] 6.2 `make lint`, `make test`, `make build`, `openspec validate vpc-networks-firewall --strict`
