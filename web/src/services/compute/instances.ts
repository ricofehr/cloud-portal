import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';
import type { Operation } from '../../api/operations';
import { listAggregated } from './aggregated';
import { type Disk, isUnused } from './disks';
import { nameOf } from './names';

export interface AttachedDisk {
  deviceName?: string;
  /** Link to the disk. */
  source?: string;
  boot?: boolean;
  autoDelete?: boolean;
}

export interface MetadataItem {
  key: string;
  value?: string;
}

export interface AccessConfig {
  name?: string;
  type?: string;
  /** The external address, absent until the platform allocates an ephemeral one. */
  natIP?: string;
}

export interface Instance {
  name: string;
  /** Link to the instance's zone. */
  zone: string;
  status?: string;
  /** Link to the machine type. */
  machineType?: string;
  creationTimestamp?: string;
  networkInterfaces?: { network?: string; subnetwork?: string; networkIP?: string; accessConfigs?: AccessConfig[] }[];
  disks?: AttachedDisk[];
  tags?: { items?: string[]; fingerprint?: string };
  labels?: Record<string, string>;
  labelFingerprint?: string;
  metadata?: { items?: MetadataItem[]; fingerprint?: string };
}

/** The metadata keys the platform hands to the guest. */
export const GUEST_METADATA_KEYS = ['ssh-keys', 'startup-script', 'user-data'] as const;
export type GuestMetadata = Partial<Record<(typeof GUEST_METADATA_KEYS)[number], string>>;

export type BootDisk =
  | { kind: 'image'; sourceImage: string; sizeGb: number; type: string }
  | { kind: 'existing'; disk: string };

export interface InstanceInput {
  name: string;
  zone: string;
  machineType: string;
  bootDisk: BootDisk;
  /** `projects/<p>/regions/<r>/subnetworks/<s>`. */
  subnetwork: string;
  tags: string[];
  labels: Record<string, string>;
  metadata: GuestMetadata;
  externalIp: ExternalIpChoice;
}

/** No external address, an ephemeral one, or a reserved static address given by its IP. */
export type ExternalIpChoice = { kind: 'none' } | { kind: 'ephemeral' } | { kind: 'static'; address: string };

export type PowerAction = 'start' | 'stop' | 'reset';

export const instancesKey = (project: string) => ['compute', project, 'instances'] as const;
export const instanceKey = (project: string, zone: string, name: string) =>
  ['compute', project, 'instance', zone, name] as const;

export function useInstances(project: string) {
  return useQuery({
    queryKey: instancesKey(project),
    queryFn: () =>
      listAggregated<Instance>('instances', (pageToken) =>
        api.get('/compute/v1/projects/{project}/aggregated/instances', { params: { project }, query: { pageToken } }),
      ),
  });
}

export function useInstance(project: string, zone: string, name: string) {
  return useQuery({
    queryKey: instanceKey(project, zone, name),
    queryFn: () =>
      api.get<Instance>('/compute/v1/projects/{project}/zones/{zone}/instances/{instance}', {
        params: { project, zone, instance: name },
      }),
  });
}

/** The actions that apply to an instance in its current status. */
export function powerActions(instance: Instance): PowerAction[] {
  if (instance.status === 'RUNNING') return ['stop', 'reset'];
  if (instance.status === 'TERMINATED') return ['start'];
  return [];
}

/** The ready disks of a zone that no instance uses: those an instance can boot from or attach. */
export function unattachedDisks(disks: Disk[], zone: string): Disk[] {
  return disks.filter((disk) => nameOf(disk.zone) === zone && isUnused(disk) && disk.status === 'READY');
}

export function bootDiskOf(instance: Instance): AttachedDisk | undefined {
  return instance.disks?.find((disk) => disk.boot);
}

export function internalIP(instance: Instance): string | undefined {
  return instance.networkInterfaces?.[0]?.networkIP;
}

export function accessConfigOf(instance: Instance): AccessConfig | undefined {
  return instance.networkInterfaces?.[0]?.accessConfigs?.[0];
}

/** The access configuration a choice asks for, or nothing for no external address. */
export function accessConfigFor(choice: ExternalIpChoice): AccessConfig | undefined {
  if (choice.kind === 'none') return undefined;
  return { name: EXTERNAL_ACCESS_CONFIG, type: 'ONE_TO_ONE_NAT', ...(choice.kind === 'static' ? { natIP: choice.address } : {}) };
}

export const EXTERNAL_ACCESS_CONFIG = 'External NAT';
const NETWORK_INTERFACE = 'nic0';

export function metadataItems(metadata: GuestMetadata): MetadataItem[] {
  return GUEST_METADATA_KEYS.filter((key) => metadata[key]).map((key) => ({ key, value: metadata[key] }));
}

function externalAccess(choice: ExternalIpChoice): AccessConfig[] | undefined {
  const config = accessConfigFor(choice);
  return config ? [config] : undefined;
}

export function createInstance(project: string, input: InstanceInput): Promise<Operation> {
  const { bootDisk } = input;
  const disk =
    bootDisk.kind === 'image'
      ? {
          boot: true,
          autoDelete: true,
          initializeParams: {
            sourceImage: bootDisk.sourceImage,
            diskSizeGb: String(bootDisk.sizeGb),
            diskType: `zones/${input.zone}/diskTypes/${bootDisk.type}`,
          },
        }
      : { boot: true, autoDelete: false, source: `projects/${project}/zones/${input.zone}/disks/${bootDisk.disk}` };
  const items = metadataItems(input.metadata);
  return api.post<Operation>('/compute/v1/projects/{project}/zones/{zone}/instances', {
    params: { project, zone: input.zone },
    body: {
      name: input.name,
      machineType: `zones/${input.zone}/machineTypes/${input.machineType}`,
      disks: [disk],
      networkInterfaces: [{ subnetwork: input.subnetwork, accessConfigs: externalAccess(input.externalIp) }],
      tags: input.tags.length > 0 ? { items: input.tags } : undefined,
      labels: input.labels,
      metadata: items.length > 0 ? { items } : undefined,
    },
  });
}

type InstanceRef = Pick<Instance, 'name' | 'zone'>;

const instanceParams = (project: string, instance: InstanceRef) => ({
  project,
  zone: nameOf(instance.zone),
  instance: instance.name,
});

export function runPowerAction(project: string, instance: Instance, action: PowerAction): Promise<Operation> {
  const paths = {
    start: '/compute/v1/projects/{project}/zones/{zone}/instances/{instance}/start',
    stop: '/compute/v1/projects/{project}/zones/{zone}/instances/{instance}/stop',
    reset: '/compute/v1/projects/{project}/zones/{zone}/instances/{instance}/reset',
  } as const;
  return api.post<Operation>(paths[action], { params: instanceParams(project, instance) });
}

export function deleteInstance(project: string, instance: Instance): Promise<Operation> {
  return api.delete<Operation>('/compute/v1/projects/{project}/zones/{zone}/instances/{instance}', {
    params: instanceParams(project, instance),
  });
}

export function attachDisk(project: string, instance: Instance, disk: string): Promise<Operation> {
  return api.post<Operation>('/compute/v1/projects/{project}/zones/{zone}/instances/{instance}/attachDisk', {
    params: instanceParams(project, instance),
    body: { source: `projects/${project}/zones/${nameOf(instance.zone)}/disks/${disk}` },
  });
}

export function detachDisk(project: string, instance: Instance, deviceName: string): Promise<Operation> {
  return api.post<Operation>('/compute/v1/projects/{project}/zones/{zone}/instances/{instance}/detachDisk', {
    params: instanceParams(project, instance),
    query: { deviceName },
  });
}

export function addAccessConfig(project: string, instance: Instance, choice: Exclude<ExternalIpChoice, { kind: 'none' }>): Promise<Operation> {
  return api.post<Operation>('/compute/v1/projects/{project}/zones/{zone}/instances/{instance}/addAccessConfig', {
    params: instanceParams(project, instance),
    query: { networkInterface: NETWORK_INTERFACE },
    body: accessConfigFor(choice),
  });
}

export function deleteAccessConfig(project: string, instance: Instance, config: AccessConfig): Promise<Operation> {
  return api.post<Operation>('/compute/v1/projects/{project}/zones/{zone}/instances/{instance}/deleteAccessConfig', {
    params: instanceParams(project, instance),
    query: { networkInterface: NETWORK_INTERFACE, accessConfig: config.name ?? EXTERNAL_ACCESS_CONFIG },
  });
}

export function setInstanceLabels(
  project: string,
  instance: Instance,
  labels: Record<string, string>,
): Promise<Operation> {
  return api.post<Operation>('/compute/v1/projects/{project}/zones/{zone}/instances/{instance}/setLabels', {
    params: instanceParams(project, instance),
    body: { labels, labelFingerprint: instance.labelFingerprint },
  });
}

export function setInstanceTags(project: string, instance: Instance, tags: string[]): Promise<Operation> {
  return api.post<Operation>('/compute/v1/projects/{project}/zones/{zone}/instances/{instance}/setTags', {
    params: instanceParams(project, instance),
    body: { items: tags, fingerprint: instance.tags?.fingerprint },
  });
}

export function setInstanceMetadata(project: string, instance: Instance, items: MetadataItem[]): Promise<Operation> {
  return api.post<Operation>('/compute/v1/projects/{project}/zones/{zone}/instances/{instance}/setMetadata', {
    params: instanceParams(project, instance),
    body: { items, fingerprint: instance.metadata?.fingerprint },
  });
}

export interface SerialPortOutput {
  contents?: string;
  next?: string;
}

export function readSerialPort(project: string, instance: InstanceRef, start: string): Promise<SerialPortOutput> {
  return api.get<SerialPortOutput>('/compute/v1/projects/{project}/zones/{zone}/instances/{instance}/serialPort', {
    params: instanceParams(project, instance),
    query: { start },
  });
}
