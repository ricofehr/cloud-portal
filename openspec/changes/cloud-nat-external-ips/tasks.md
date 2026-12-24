## 1. Fake backend

- [x] 1.1 Extend `web/src/test/backend.ts`: `routers[project]` with list/get/insert/patch/delete and `getRouterStatus`, one NAT per network refused as the platform does; `addresses[project]` with aggregated list, insert (IP from `203.0.113.0/24`), get, setLabels (fingerprint), delete (refused while in use); instance insert keeps `accessConfigs`; `addAccessConfig`/`deleteAccessConfig` updating a static address's users

## 2. Data layer

- [x] 2.1 `web/src/services/network/routers.ts`: Router/NAT types, `useRouters` across regions, NAT rows, router status hook, `natBody`, create (new router or PATCH existing), coverage edit, delete (router or NAT only), with unit tests for the body and the delete decision
- [x] 2.2 `web/src/services/network/addresses.ts`: Address type, aggregated list, reserve, set labels, release, reserved addresses of a region
- [x] 2.3 `compute/instances.ts`: access configuration type, `externalIP`, external IP in `createInstance`, `addAccessConfig`, `deleteAccessConfig`, with unit tests

## 3. Cloud NAT page

- [x] 3.1 `NatsPage.tsx`: list (name, network, region, router, coverage, NAT IP or "Allocating"), empty state, create, edit coverage, delete
- [x] 3.2 `CreateNatDialog.tsx` and coverage dialog: network, region, coverage (all or chosen subnetworks of that network and region), router (new with name, or an existing NAT-less router of that network and region), name validation, platform errors kept
- [x] 3.3 NAT deletion confirmation stating whether the router goes with it
- [x] 3.4 Component tests covering each Cloud NAT scenario

## 4. IP addresses page

- [x] 4.1 Generalize `compute/DiskLabelsDialog.tsx` into a fingerprinted labels dialog in `web/src/components/` used by disks and addresses (disk tests stay green)
- [x] 4.2 `AddressesPage.tsx`: list (name, address, region, status, user linking to the instance, labels), empty state, reserve dialog, labels, release with confirm
- [x] 4.3 Component tests covering each IP address scenario

## 5. VM external IP

- [x] 5.1 `CreateInstanceDialog`: External IP select (None, Ephemeral, reserved addresses of the zone's region), with tests
- [x] 5.2 `InstancePage`: External IP row, Add dialog (ephemeral or static of the region) and Remove confirmation, with tests
- [x] 5.3 `InstancesPage`: External IP column, with a test

## 6. Shell, docs and checks

- [x] 6.1 Registry entries Cloud NAT and IP addresses; navigation test updated
- [x] 6.2 `docs/console.md` (Cloud NAT, IP addresses, VM external IP), README feature table and "Next" line, DEEP.md console tree and limits
- [x] 6.3 `make lint`, `make test`, `make build`, `openspec validate cloud-nat-external-ips --strict`
