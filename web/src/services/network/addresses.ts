import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';
import type { Operation } from '../../api/operations';
import { listAggregated } from '../compute/aggregated';
import { nameOf } from '../compute/names';

export interface Address {
  name: string;
  /** Link to the address's region. */
  region: string;
  /** The IP held, absent while the platform reserves it. */
  address?: string;
  status?: 'RESERVING' | 'RESERVED' | 'IN_USE';
  description?: string;
  /** Links to the instances using the address: at most one. */
  users?: string[];
  labels?: Record<string, string>;
  labelFingerprint?: string;
  creationTimestamp?: string;
}

export interface AddressInput {
  name: string;
  region: string;
  description: string;
  labels: Record<string, string>;
}

export const addressesKey = (project: string) => ['compute', project, 'addresses'] as const;

export function useAddresses(project: string) {
  return useQuery({
    queryKey: addressesKey(project),
    queryFn: () =>
      listAggregated<Address>('addresses', (pageToken) =>
        api.get('/compute/v1/projects/{project}/aggregated/addresses', { params: { project }, query: { pageToken } }),
      ),
  });
}

/** The addresses of a region that an instance can take: reserved, held, and used by none. */
export function reservedAddresses(addresses: Address[], region: string): Address[] {
  return addresses.filter((address) => nameOf(address.region) === region && address.status === 'RESERVED' && address.address);
}

export function reserveAddress(project: string, input: AddressInput): Promise<Operation> {
  return api.post<Operation>('/compute/v1/projects/{project}/regions/{region}/addresses', {
    params: { project, region: input.region },
    body: { name: input.name, description: input.description || undefined, labels: input.labels },
  });
}

const addressParams = (project: string, address: Address) => ({ project, region: nameOf(address.region), address: address.name });

export function setAddressLabels(project: string, address: Address, labels: Record<string, string>): Promise<Operation> {
  return api.post<Operation>('/compute/v1/projects/{project}/regions/{region}/addresses/{address}/setLabels', {
    params: addressParams(project, address),
    body: { labels, labelFingerprint: address.labelFingerprint },
  });
}

export function releaseAddress(project: string, address: Address): Promise<Operation> {
  return api.delete<Operation>('/compute/v1/projects/{project}/regions/{region}/addresses/{address}', {
    params: addressParams(project, address),
  });
}
