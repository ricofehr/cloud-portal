import { useQuery } from '@tanstack/react-query';
import { api, listAll } from '../../api/client';
import type { Operation } from '../../api/operations';
import { listAggregated } from '../compute/aggregated';
import type { Subnetwork } from '../compute/locations';
import { nameOf } from '../compute/names';

export interface Network {
  name: string;
  description?: string;
  /** True for an auto mode network, false for a custom mode one. */
  autoCreateSubnetworks?: boolean;
  routingConfig?: { routingMode?: string };
  mtu?: number;
  creationTimestamp?: string;
}

export interface NetworkInput {
  name: string;
  description: string;
  autoMode: boolean;
}

export interface SubnetworkInput {
  name: string;
  region: string;
  ipCidrRange: string;
}

type Page<Item> = { items?: Item[]; nextPageToken?: string };

export const networksKey = (project: string) => ['compute', project, 'networks'] as const;
export const networkKey = (project: string, name: string) => ['compute', project, 'networks', name] as const;
/** Prefix of every subnetwork query of the project, the regional lists of the VM form included. */
export const subnetworksKey = (project: string) => ['compute', project, 'subnetworks'] as const;

export function useNetworks(project: string) {
  return useQuery({
    queryKey: networksKey(project),
    queryFn: () =>
      listAll<Network>((pageToken) =>
        api.get<Page<Network>>('/compute/v1/projects/{project}/global/networks', { params: { project }, query: { pageToken } }),
      ),
  });
}

export function useNetwork(project: string, name: string) {
  return useQuery({
    queryKey: networkKey(project, name),
    queryFn: () => api.get<Network>('/compute/v1/projects/{project}/global/networks/{network}', { params: { project, network: name } }),
  });
}

/** Every subnetwork of the project, across regions. */
export function useAllSubnetworks(project: string) {
  return useQuery({
    queryKey: [...subnetworksKey(project), 'all'],
    queryFn: () =>
      listAggregated<Subnetwork>('subnetworks', (pageToken) =>
        api.get('/compute/v1/projects/{project}/aggregated/subnetworks', { params: { project }, query: { pageToken } }),
      ),
  });
}

export function subnetworksOf(network: string, subnetworks: Subnetwork[]): Subnetwork[] {
  return subnetworks.filter((subnetwork) => nameOf(subnetwork.network) === network);
}

export function regionsOf(subnetworks: Subnetwork[]): string[] {
  return [...new Set(subnetworks.map((subnetwork) => nameOf(subnetwork.region)))].sort();
}

/** A subnetwork an auto mode network created for itself: it goes with the network and cannot be deleted alone. */
export function isAutoCreated(network: Network, subnetwork: Subnetwork): boolean {
  return network.autoCreateSubnetworks !== false && subnetwork.name === network.name;
}

export function subnetMode(network: Network): 'Auto' | 'Custom' {
  return network.autoCreateSubnetworks === false ? 'Custom' : 'Auto';
}

export function createNetwork(project: string, input: NetworkInput): Promise<Operation> {
  return api.post<Operation>('/compute/v1/projects/{project}/global/networks', {
    params: { project },
    body: { name: input.name, description: input.description || undefined, autoCreateSubnetworks: input.autoMode },
  });
}

export function deleteNetwork(project: string, name: string): Promise<Operation> {
  return api.delete<Operation>('/compute/v1/projects/{project}/global/networks/{network}', { params: { project, network: name } });
}

export function createSubnetwork(project: string, network: string, input: SubnetworkInput): Promise<Operation> {
  return api.post<Operation>('/compute/v1/projects/{project}/regions/{region}/subnetworks', {
    params: { project, region: input.region },
    body: { name: input.name, network: `projects/${project}/global/networks/${network}`, ipCidrRange: input.ipCidrRange.trim() },
  });
}

export function deleteSubnetwork(project: string, subnetwork: Subnetwork): Promise<Operation> {
  return api.delete<Operation>('/compute/v1/projects/{project}/regions/{region}/subnetworks/{subnetwork}', {
    params: { project, region: nameOf(subnetwork.region), subnetwork: subnetwork.name },
  });
}
