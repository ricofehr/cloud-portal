import { useQuery } from '@tanstack/react-query';
import { api, listAll } from '../../api/client';
import type { Operation } from '../../api/operations';
import type { Region } from '../compute/locations';
import { nameOf } from '../compute/names';

export const ALL_SUBNETWORKS = 'ALL_SUBNETWORKS_ALL_IP_RANGES';
export const LIST_OF_SUBNETWORKS = 'LIST_OF_SUBNETWORKS';

export interface Nat {
  name: string;
  natIpAllocateOption?: string;
  sourceSubnetworkIpRangesToNat?: string;
  /** The covered subnetworks, by link, when the NAT lists them. */
  subnetworks?: { name: string; sourceIpRangesToNat?: string[] }[];
}

export interface Router {
  name: string;
  /** Link to the router's region. */
  region: string;
  /** Link to the router's network. */
  network: string;
  nats?: Nat[];
  /** BGP settings, which the platform stores without acting on them. */
  bgp?: Record<string, unknown>;
}

export interface NatRow {
  nat: Nat;
  router: Router;
}

/** Every subnetwork of the router's network in its region, or the subnetworks named. */
export type NatCoverage = { all: true } | { all: false; subnetworks: string[] };

export interface RouterStatus {
  result?: { natStatus?: { name: string; autoAllocatedNatIps?: string[] }[] };
}

type Page<Item> = { items?: Item[]; nextPageToken?: string };

export const routersKey = (project: string) => ['compute', project, 'routers'] as const;

/** Every router of the project: the platform has no aggregated list, so each region is read. */
export function useRouters(project: string) {
  return useQuery({
    queryKey: routersKey(project),
    queryFn: async () => {
      const regions = await listAll<Region>((pageToken) =>
        api.get<Page<Region>>('/compute/v1/projects/{project}/regions', { params: { project }, query: { pageToken } }),
      );
      const perRegion = await Promise.all(
        regions.map(({ name: region }) =>
          listAll<Router>((pageToken) =>
            api.get<Page<Router>>('/compute/v1/projects/{project}/regions/{region}/routers', {
              params: { project, region },
              query: { pageToken },
            }),
          ),
        ),
      );
      return perRegion.flat();
    },
  });
}

export function routerStatusQuery(project: string, router: Router) {
  const region = nameOf(router.region);
  return {
    queryKey: [...routersKey(project), 'status', region, router.name],
    queryFn: () =>
      api.get<RouterStatus>('/compute/v1/projects/{project}/regions/{region}/routers/{router}/getRouterStatus', {
        params: { project, region, router: router.name },
      }),
  };
}

export function natRows(routers: Router[]): NatRow[] {
  return routers.flatMap((router) => (router.nats ?? []).map((nat) => ({ nat, router })));
}

/** The routers of a network in a region that can take a NAT: those holding none. */
export function routersWithoutNat(routers: Router[], network: string, region: string): Router[] {
  return routers.filter(
    (router) => nameOf(router.network) === network && nameOf(router.region) === region && (router.nats ?? []).length === 0,
  );
}

export function natAddress(status: RouterStatus | undefined, nat: string): string | undefined {
  return status?.result?.natStatus?.find((entry) => entry.name === nat)?.autoAllocatedNatIps?.[0];
}

export function coverageOf(nat: Nat): NatCoverage {
  if (nat.sourceSubnetworkIpRangesToNat === LIST_OF_SUBNETWORKS) {
    return { all: false, subnetworks: (nat.subnetworks ?? []).map((subnetwork) => nameOf(subnetwork.name)) };
  }
  return { all: true };
}

export function coverageLabel(nat: Nat): string {
  const coverage = coverageOf(nat);
  return coverage.all ? 'All subnetworks' : coverage.subnetworks.join(', ');
}

/** The coverage fields of a NAT of a router in `region` of `project`. */
function coverageFields(project: string, region: string, coverage: NatCoverage): Pick<Nat, 'sourceSubnetworkIpRangesToNat' | 'subnetworks'> {
  if (coverage.all) return { sourceSubnetworkIpRangesToNat: ALL_SUBNETWORKS, subnetworks: [] };
  return {
    sourceSubnetworkIpRangesToNat: LIST_OF_SUBNETWORKS,
    subnetworks: coverage.subnetworks.map((name) => ({
      name: `projects/${project}/regions/${region}/subnetworks/${name}`,
      sourceIpRangesToNat: ['ALL_IP_RANGES'],
    })),
  };
}

export function natBody(project: string, region: string, name: string, coverage: NatCoverage): Nat {
  return { name, natIpAllocateOption: 'AUTO_ONLY', ...coverageFields(project, region, coverage) };
}

export interface NatInput {
  name: string;
  network: string;
  region: string;
  coverage: NatCoverage;
  /** An existing router of the network and region holding no NAT, or the name of a new one. */
  router: { existing: string } | { create: string };
}

export async function createNat(project: string, input: NatInput): Promise<Operation> {
  const nat = natBody(project, input.region, input.name, input.coverage);
  if ('existing' in input.router) {
    const router = await getRouter(project, input.region, input.router.existing);
    const held = router.nats?.[0];
    if (held) throw new Error(`Router ${router.name} already has NAT ${held.name}; reload the page`);
    return api.patch<Operation>('/compute/v1/projects/{project}/regions/{region}/routers/{router}', {
      params: { project, region: input.region, router: router.name },
      body: { nats: [nat] },
    });
  }
  return api.post<Operation>('/compute/v1/projects/{project}/regions/{region}/routers', {
    params: { project, region: input.region },
    body: { name: input.router.create, network: `projects/${project}/global/networks/${input.network}`, nats: [nat] },
  });
}

const routerParams = (project: string, router: Router) => ({ project, region: nameOf(router.region), router: router.name });

function getRouter(project: string, region: string, router: string): Promise<Router> {
  return api.get<Router>('/compute/v1/projects/{project}/regions/{region}/routers/{router}', {
    params: { project, region, router },
  });
}

/**
 * The router of the row and its NAT as the platform holds them now. Routers carry no fingerprint,
 * so a write re-reads them first rather than replaying what the page loaded earlier.
 */
async function currentNat(project: string, row: NatRow): Promise<NatRow> {
  const router = await getRouter(project, nameOf(row.router.region), row.router.name);
  const nat = router.nats?.find((candidate) => candidate.name === row.nat.name);
  if (!nat) throw new Error(`NAT ${row.nat.name} is no longer on router ${router.name}; reload the page`);
  return { nat, router };
}

/** Changes what the NAT covers, keeping every other setting of the NAT as the platform holds it. */
export async function setNatCoverage(project: string, row: NatRow, coverage: NatCoverage): Promise<Operation> {
  const current = await currentNat(project, row);
  const nat = { ...current.nat, ...coverageFields(project, nameOf(current.router.region), coverage) };
  return api.patch<Operation>('/compute/v1/projects/{project}/regions/{region}/routers/{router}', {
    params: routerParams(project, current.router),
    body: { nats: [nat] },
  });
}

/** Whether deleting the NAT deletes its router too: the router holds nothing else. */
export function deletesRouter(router: Router): boolean {
  return (router.nats ?? []).length <= 1 && Object.keys(router.bgp ?? {}).length === 0;
}

export async function deleteNat(project: string, row: NatRow): Promise<Operation> {
  const { router } = await currentNat(project, row);
  if (deletesRouter(router)) {
    return api.delete<Operation>('/compute/v1/projects/{project}/regions/{region}/routers/{router}', {
      params: routerParams(project, router),
    });
  }
  return api.patch<Operation>('/compute/v1/projects/{project}/regions/{region}/routers/{router}', {
    params: routerParams(project, router),
    body: { nats: [] },
  });
}
