import { useQuery } from '@tanstack/react-query';
import { api, listAll } from '../../api/client';
import { nameOf } from './names';

export interface Zone {
  name: string;
  /** Link to the zone's region. */
  region: string;
  status?: string;
}

export interface MachineType {
  name: string;
  description?: string;
  guestCpus?: number;
  memoryMb?: number;
}

export interface DiskType {
  name: string;
  description?: string;
  defaultDiskSizeGb?: string;
}

export interface Subnetwork {
  name: string;
  network: string;
  region: string;
  ipCidrRange?: string;
  gatewayAddress?: string;
}

export interface Region {
  name: string;
}

type Page<Item> = { items?: Item[]; nextPageToken?: string };

export function regionOf(zone: Zone | undefined): string {
  return nameOf(zone?.region);
}

export function useZones(project: string) {
  return useQuery({
    queryKey: ['compute', project, 'zones'],
    queryFn: () =>
      listAll<Zone>((pageToken) =>
        api.get<Page<Zone>>('/compute/v1/projects/{project}/zones', { params: { project }, query: { pageToken } }),
      ),
  });
}

export function useRegions(project: string) {
  return useQuery({
    queryKey: ['compute', project, 'regions'],
    queryFn: () =>
      listAll<Region>((pageToken) =>
        api.get<Page<Region>>('/compute/v1/projects/{project}/regions', { params: { project }, query: { pageToken } }),
      ),
  });
}

export function useMachineTypes(project: string, zone: string) {
  return useQuery({
    queryKey: ['compute', project, 'machineTypes', zone],
    enabled: zone !== '',
    queryFn: () =>
      listAll<MachineType>((pageToken) =>
        api.get<Page<MachineType>>('/compute/v1/projects/{project}/zones/{zone}/machineTypes', {
          params: { project, zone },
          query: { pageToken },
        }),
      ),
  });
}

export function useDiskTypes(project: string, zone: string) {
  return useQuery({
    queryKey: ['compute', project, 'diskTypes', zone],
    enabled: zone !== '',
    queryFn: () =>
      listAll<DiskType>((pageToken) =>
        api.get<Page<DiskType>>('/compute/v1/projects/{project}/zones/{zone}/diskTypes', {
          params: { project, zone },
          query: { pageToken },
        }),
      ),
  });
}

export function useSubnetworks(project: string, region: string) {
  return useQuery({
    queryKey: ['compute', project, 'subnetworks', region],
    enabled: region !== '',
    queryFn: () =>
      listAll<Subnetwork>((pageToken) =>
        api.get<Page<Subnetwork>>('/compute/v1/projects/{project}/regions/{region}/subnetworks', {
          params: { project, region },
          query: { pageToken },
        }),
      ),
  });
}
