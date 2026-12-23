import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';
import type { Operation } from '../../api/operations';
import { listAggregated } from './aggregated';
import { nameOf } from './names';

export interface Disk {
  name: string;
  /** Link to the disk's zone. */
  zone: string;
  sizeGb?: string;
  /** Link to the disk's type. */
  type?: string;
  status?: string;
  sourceImage?: string;
  labels?: Record<string, string>;
  labelFingerprint?: string;
  /** Links to the instances using the disk. */
  users?: string[];
  creationTimestamp?: string;
}

export interface DiskInput {
  name: string;
  zone: string;
  type: string;
  sizeGb: number;
  sourceImage?: string;
  labels: Record<string, string>;
}

export const disksKey = (project: string) => ['compute', project, 'disks'] as const;

export function useDisks(project: string) {
  return useQuery({
    queryKey: disksKey(project),
    queryFn: () =>
      listAggregated<Disk>('disks', (pageToken) =>
        api.get('/compute/v1/projects/{project}/aggregated/disks', { params: { project }, query: { pageToken } }),
      ),
  });
}

/** A size typed by the person: a whole number of GB of at least 1, or nothing when it is not one. */
export function parseSizeGb(text: string): number | undefined {
  return /^[1-9][0-9]*$/.test(text.trim()) ? Number(text) : undefined;
}

export function isUnused(disk: Disk): boolean {
  return (disk.users ?? []).length === 0;
}

export function createDisk(project: string, input: DiskInput): Promise<Operation> {
  return api.post<Operation>('/compute/v1/projects/{project}/zones/{zone}/disks', {
    params: { project, zone: input.zone },
    body: {
      name: input.name,
      type: `zones/${input.zone}/diskTypes/${input.type}`,
      sizeGb: String(input.sizeGb),
      sourceImage: input.sourceImage,
      labels: input.labels,
    },
  });
}

const diskParams = (project: string, disk: Disk) => ({ project, zone: nameOf(disk.zone), disk: disk.name });

export function resizeDisk(project: string, disk: Disk, sizeGb: number): Promise<Operation> {
  return api.post<Operation>('/compute/v1/projects/{project}/zones/{zone}/disks/{disk}/resize', {
    params: diskParams(project, disk),
    body: { sizeGb: String(sizeGb) },
  });
}

export function setDiskLabels(project: string, disk: Disk, labels: Record<string, string>): Promise<Operation> {
  return api.post<Operation>('/compute/v1/projects/{project}/zones/{zone}/disks/{disk}/setLabels', {
    params: diskParams(project, disk),
    body: { labels, labelFingerprint: disk.labelFingerprint },
  });
}

export function deleteDisk(project: string, disk: Disk): Promise<Operation> {
  return api.delete<Operation>('/compute/v1/projects/{project}/zones/{zone}/disks/{disk}', {
    params: diskParams(project, disk),
  });
}
