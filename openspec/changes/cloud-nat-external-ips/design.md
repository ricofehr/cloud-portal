## Context

cloud-in-k8s serves, under the `compute` service the proxy already allows, routers
(`regions/{region}/routers[/{router}]`, GET/POST/PUT/PATCH/DELETE, plus `getRouterStatus`),
static addresses (`regions/{region}/addresses[/{address}]`, `aggregated/addresses`, `setLabels`)
and access configurations (`instances/{instance}/addAccessConfig|deleteAccessConfig`). The
vendored OpenAPI description lists them all; bodies are loosely typed, so the console declares
local interfaces as for the other Compute pages.

Platform rules the console follows (read from cloud-in-k8s):
- A router is only a holder of a network's NAT; its BGP settings are stored but inert. There is
  no aggregated router list.
- A router holds at most one NAT and a network has at most one NAT. Addresses are allocated
  automatically only (`natIpAllocateOption: AUTO_ONLY`); coverage is
  `ALL_SUBNETWORKS_ALL_IP_RANGES` or `LIST_OF_SUBNETWORKS`. Manual addresses, NAT rules, logging
  and per-range coverage are refused. A router PATCH replaces `nats` when the body states it,
  even empty, and keeps every field it does not state. `getRouterStatus` returns
  `result.natStatus[].autoAllocatedNatIps`.
- An address is external IPv4, regional, `RESERVING` until the platform holds an IP, then
  `RESERVED` or `IN_USE` by one instance (`users`). Labels use a fingerprint. Releasing an
  address in use is refused with `resourceInUseByAnotherResource`. The network tier is stored
  and ignored.
- An instance interface (`nic0`) holds at most one `ONE_TO_ONE_NAT` access configuration, named
  `External NAT` by default, ephemeral (no `natIP`) or naming a reserved static address of the
  instance's region by its IP. It can be added or removed running or not; there is no update.

## Goals / Non-Goals

**Goals:** Cloud NAT list / create / coverage edit / delete; IP addresses list / reserve /
labels / release; external IP at VM creation, on the VM page (add, remove) and in the VM list.

**Non-Goals:** a routers page; BGP; manual NAT addresses, NAT rules or logging; network tiers;
internal or global addresses; promoting an ephemeral address to static; changing an instance's
external IP in place (remove, then add).

## Decisions

- **Files.** `web/src/services/network/routers.ts` (Router and NAT types, NAT rows, router
  status, create/patch/delete calls), `addresses.ts` (Address type, aggregated list, reserve,
  labels, release), pages `NatsPage.tsx`, `AddressesPage.tsx` and their dialogs. The external IP
  helpers live with the instance in `compute/instances.ts`; the dialogs in `compute/`.
- **Registry**: two more entries in the `VPC network` group, *Cloud NAT* (`/networking/nats`,
  icon `Router`) and *IP addresses* (`/networking/addresses`, icon `Public`), project-scoped.
- **NAT rows across regions.** `useNats` reads the regions (`useRegions`), lists the routers of
  each region (`listAll`, all regions in parallel within one query) and flattens them into one
  row per router holding a NAT. Routers without NAT are kept in the same query's data for the
  router choice of the create form but not listed. The NAT address comes from one
  `getRouterStatus` per listed router (`useQueries`); no address yet reads "Allocating".
- **Creating a NAT.** The form picks network, region, coverage, then the router: "New router"
  (name, default `<nat>-router`) or one of the network's routers in that region without NAT. New
  router: POST the router with `network` and `nats: [nat]`. Existing router: PATCH `{nats: [nat]}`
  so its other fields stay. The NAT body is `{name, natIpAllocateOption: 'AUTO_ONLY',
  sourceSubnetworkIpRangesToNat, subnetworks?: [{name: <subnetwork link>, sourceIpRangesToNat:
  ['ALL_IP_RANGES']}]}`. The one-NAT-per-network rule is left to the platform, whose message is
  shown.
- **Editing coverage** PATCHes `{nats: [{...currentNat, coverage fields}]}`, spreading the NAT as
  read so settings the platform returns unchanged (ports, timeouts) survive.
- **Deleting a NAT.** If the router holds no `bgp` setting and only that NAT, DELETE the router;
  otherwise PATCH `{nats: []}`. The confirmation says which of the two will happen.
- **Router re-read before each write.** Routers carry no fingerprint, so adding a NAT to an existing
  router, editing coverage and deleting a NAT first GET the router and decide from it: adding is
  refused when the router holds a NAT by then, an edit or delete of a NAT no longer on the router
  is refused, the edit spreads the NAT as held now, and the delete-or-PATCH choice uses the
  router's current `bgp`. This narrows the window for concurrent editors; it cannot close it.
- **Addresses** follow the disks pattern: aggregated list (`compute/aggregated.ts`), reserve with
  name/region/description/labels, release with confirm (refusal shown), labels dialog with the
  opened-snapshot fingerprint and the 412 handling of `DiskLabelsDialog`. That makes three
  fingerprinted labels dialogs (instance, disk, address): `DiskLabelsDialog` becomes a generic
  `FingerprintedLabelsDialog` in `components/` taking the resource's labels and fingerprint, a
  save function and the keys to invalidate, used by disks and addresses (the instance dialog shares
  a file with tags and metadata and stays as it is).
- **External IP at creation.** A select "External IP": None (default), Ephemeral, then the
  `RESERVED` addresses of the zone's region (from the aggregated address list), shown as
  `name (IP)`. The instance body gets `accessConfigs: [{name: 'External NAT', type:
  'ONE_TO_ONE_NAT', natIP?}]` on its interface, nothing for None. Changing the zone resets a
  static choice.
- **VM page.** A row "External IP": the `natIP` of the access configuration, "Allocating" while
  a running instance has none, "Ephemeral, assigned at start" on an instance that is not running
  (the platform gives an ephemeral address only while it runs), "None" without one. Actions: *Add* opens a small dialog (Ephemeral or a reserved
  address of the instance's region) and POSTs `addAccessConfig?networkInterface=nic0`; *Remove*
  confirms and POSTs `deleteAccessConfig?networkInterface=nic0&accessConfig=<name>`. Both
  invalidate the instance, the instance list and the address list.
- **VM list** gains an "External IP" column.
- **Fake backend.** `routers[project]`, `addresses[project]`; router list/get/insert (one NAT per
  network enforced, as the platform does)/patch/delete; `getRouterStatus` with a configurable NAT
  IP; address aggregated list/insert (IP taken from `203.0.113.0/24`)/get/setLabels (fingerprint)
  /delete (in-use refused); instance insert keeps `accessConfigs`; add/delete access
  configuration updating the static address's `users`. Documentation addresses only.

## Risks / Trade-offs

- [One `getRouterStatus` per NAT] → a handful of requests; NATs are one per network.
- [Region fan-out for routers] → one request per region; the installation has few regions.
- [Deleting the router with its NAT] → only when the router holds nothing else, and the
  confirmation says so; a router with BGP settings is kept.
- [Static address choice built from a list read earlier] → the platform refuses an address taken
  meanwhile, and its message is shown.
