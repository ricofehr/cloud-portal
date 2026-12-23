import { http, HttpResponse, type JsonBodyType } from 'msw';
import type { Operation } from '../api/operations';
import type { Disk } from '../services/compute/disks';
import type { Image } from '../services/compute/images';
import type { AttachedDisk, Instance, MetadataItem } from '../services/compute/instances';
import type { DiskType, MachineType, Subnetwork, Zone } from '../services/compute/locations';
import type { Firewall } from '../services/network/firewalls';
import type { Network } from '../services/network/networks';
import type { Policy } from '../services/iam/policy';
import type { Role } from '../services/iam/roles';
import type { ServiceAccount, ServiceAccountKey } from '../services/iam/serviceAccounts';
import type { Project } from '../services/resource-manager/projects';
import { server } from './server';

export const KEY_FILE = JSON.stringify({ type: 'service_account', private_key: 'PRIVATE-KEY-MATERIAL' });

export const ROLES: Role[] = [
  {
    name: 'roles/owner',
    title: 'Owner',
    description: 'Full access to all resources.',
    includedPermissions: ['resourcemanager.projects.get', 'resourcemanager.projects.delete'],
  },
  {
    name: 'roles/viewer',
    title: 'Viewer',
    description: 'Read access to all resources.',
    includedPermissions: ['resourcemanager.projects.get'],
  },
  {
    name: 'roles/iam.serviceAccountAdmin',
    title: 'Service Account Admin',
    description: 'Create and manage service accounts.',
    includedPermissions: ['iam.serviceAccounts.create', 'iam.serviceAccounts.delete'],
  },
];

export function apiError(code: number, status: string, message: string) {
  return HttpResponse.json({ error: { code, status, message } }, { status: code });
}

/** The portal's own answer when the session is gone. */
export function signInRequired() {
  return HttpResponse.json(
    { error: { code: 401, status: 'UNAUTHENTICATED', message: 'Sign in to continue.' } },
    { status: 401, headers: { 'X-Portal-Sign-In': 'required' } },
  );
}

export function project(projectId: string, overrides: Partial<Project> = {}): Project {
  return { projectId, name: projectId, projectNumber: '1000', lifecycleState: 'ACTIVE', ...overrides };
}

export function serviceAccount(accountId: string, projectId: string): ServiceAccount {
  const email = `${accountId}@${projectId}.iam.gserviceaccount.com`;
  return { name: `projects/${projectId}/serviceAccounts/${email}`, email, displayName: accountId };
}

export const LINK = 'https://gateway.example.com/compute/v1';

const zone = (name: string): Zone => ({ name, region: `${LINK}/projects/any/regions/${name.slice(0, name.lastIndexOf('-'))}`, status: 'UP' });

export const ZONES: Zone[] = [zone('us-central1-a'), zone('us-central1-b'), zone('europe-west1-b')];

/** The regions of `ZONES`, with the range an auto mode network gets in each. */
export const REGIONS = [
  { name: 'us-central1', autoRange: '10.128.0.0/20' },
  { name: 'europe-west1', autoRange: '10.132.0.0/20' },
];

export const MACHINE_TYPES: MachineType[] = [
  { name: 'e2-small', description: '2 vCPUs, 2 GB RAM', guestCpus: 2, memoryMb: 2048 },
  { name: 'e2-standard-4', description: '4 vCPUs, 16 GB RAM', guestCpus: 4, memoryMb: 16384 },
];

export const DISK_TYPES: DiskType[] = [
  { name: 'pd-standard', description: 'Standard persistent disk', defaultDiskSizeGb: '10' },
  { name: 'pd-ssd', description: 'SSD persistent disk', defaultDiskSizeGb: '10' },
];

export function image(name: string, family: string, overrides: Partial<Image> = {}): Image {
  return { name, family, description: `${family} image`, architecture: 'X86_64', diskSizeGb: '10', status: 'READY', ...overrides };
}

export function subnetwork(projectId: string, region: string, name: string, network = 'default'): Subnetwork {
  return {
    name,
    network: `${LINK}/projects/${projectId}/global/networks/${network}`,
    region: `${LINK}/projects/${projectId}/regions/${region}`,
    ipCidrRange: '10.128.0.0/20',
  };
}

export function network(name: string, overrides: Partial<Network> = {}): Network {
  return {
    name,
    autoCreateSubnetworks: false,
    routingConfig: { routingMode: 'REGIONAL' },
    mtu: 1460,
    creationTimestamp: '2026-12-01T09:00:00Z',
    ...overrides,
  };
}

export function firewall(projectId: string, name: string, networkName: string, overrides: Partial<Firewall> = {}): Firewall {
  return {
    name,
    network: `${LINK}/projects/${projectId}/global/networks/${networkName}`,
    direction: 'INGRESS',
    priority: 1000,
    allowed: [{ IPProtocol: 'tcp', ports: ['22'] }],
    sourceRanges: ['0.0.0.0/0'],
    disabled: false,
    creationTimestamp: '2026-12-01T09:30:00Z',
    ...overrides,
  };
}

/** The first usable address of a CIDR block: its network address plus one. */
function gatewayOf(range: string): string {
  const parts = range.split('/')[0]!.split('.').map(Number);
  parts[3] = parts[3]! + 1;
  return parts.join('.');
}

export function disk(projectId: string, zoneName: string, name: string, overrides: Partial<Disk> = {}): Disk {
  return {
    name,
    zone: `${LINK}/projects/${projectId}/zones/${zoneName}`,
    sizeGb: '10',
    type: `${LINK}/projects/${projectId}/zones/${zoneName}/diskTypes/pd-standard`,
    status: 'READY',
    labels: {},
    labelFingerprint: 'disk-fp-0',
    users: [],
    ...overrides,
  };
}

export function instance(projectId: string, zoneName: string, name: string, overrides: Partial<Instance> = {}): Instance {
  const zoneLink = `${LINK}/projects/${projectId}/zones/${zoneName}`;
  return {
    name,
    zone: zoneLink,
    status: 'RUNNING',
    machineType: `${zoneLink}/machineTypes/e2-small`,
    creationTimestamp: '2026-12-01T10:00:00Z',
    networkInterfaces: [
      {
        network: `${LINK}/projects/${projectId}/global/networks/default`,
        subnetwork: `${LINK}/projects/${projectId}/regions/us-central1/subnetworks/default`,
        networkIP: '10.128.0.2',
      },
    ],
    disks: [{ deviceName: name, source: `${zoneLink}/disks/${name}`, boot: true, autoDelete: true }],
    tags: { items: [], fingerprint: 'tags-fp-0' },
    labels: {},
    labelFingerprint: 'labels-fp-0',
    metadata: { items: [], fingerprint: 'metadata-fp-0' },
    ...overrides,
  };
}

const stale = () => apiError(412, 'FAILED_PRECONDITION', 'Supplied fingerprint does not match current fingerprint.');

interface Recorded {
  method: string;
  path: string;
  body: unknown;
  headers: Headers;
}

/** An in-memory stand-in for the portal backend, answering in the platform's wire format. */
export class Backend {
  identity = { subject: 'subject-1', name: 'Ada Lovelace', email: 'ada@example.com' };
  projects: Project[] = [];
  pageSize = 100;
  policies: Record<string, Policy> = {};
  accounts: Record<string, ServiceAccount[]> = {};
  keys: Record<string, ServiceAccountKey[]> = {};
  operations: Record<string, Operation> = {};
  imageProjects = ['debian-cloud', 'ubuntu-os-cloud'];
  images: Record<string, Image[]> = {};
  subnetworks: Record<string, Subnetwork[]> = {};
  networks: Record<string, Network[]> = {};
  firewalls: Record<string, Firewall[]> = {};
  disks: Record<string, Disk[]> = {};
  instances: Record<string, Instance[]> = {};
  /** What each instance (`project/zone/name`) wrote to its serial port. */
  serialOutput: Record<string, string> = {};
  /** Compute operations finish at once unless the test marks them running here, by name prefix. */
  runningOperations: string[] = [];
  private fingerprints = 0;
  /** Answers queued for the next calls of `METHOD path`, ahead of the default behaviour. */
  overrides: Record<string, Response[]> = {};
  requests: Recorded[] = [];

  failNext(method: string, path: string, response: Response) {
    (this.overrides[`${method} ${path}`] ??= []).push(response);
  }

  sent(method: string, path: string): Recorded[] {
    return this.requests.filter((request) => request.method === method && request.path === path);
  }

  private route(
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    pattern: string,
    answer: (params: Record<string, string>, body: never, url: URL) => JsonBodyType | Response,
  ) {
    return http[method](`*${pattern}`, async ({ request, params }) => {
      const url = new URL(request.url);
      const body: unknown = await request.json().catch(() => undefined);
      const verb = request.method;
      const path = decodeURIComponent(url.pathname);
      this.requests.push({ method: verb, path, body, headers: request.headers });
      const override = this.overrides[`${verb} ${path}`]?.shift();
      if (override) return override;
      const result = answer(params as Record<string, string>, body as never, url);
      return result instanceof Response ? result : HttpResponse.json(result);
    });
  }

  private paged<Item>(field: string, items: Item[], url: URL) {
    const offset = Number(url.searchParams.get('pageToken') ?? 0);
    const end = offset + this.pageSize;
    return { [field]: items.slice(offset, end), nextPageToken: end < items.length ? String(end) : undefined };
  }

  private nextFingerprint(kind: string) {
    this.fingerprints += 1;
    return `${kind}-fp-${this.fingerprints}`;
  }

  /** Records a zonal operation on `target` and answers it. */
  private zonalOperation(projectId: string, zoneName: string, verb: string, target: string): Operation {
    const name = `operation-${verb}-${target}`;
    const zoneLink = `${LINK}/projects/${projectId}/zones/${zoneName}`;
    const running = this.runningOperations.some((prefix) => name.startsWith(prefix));
    const operation: Operation = {
      kind: 'compute#operation',
      name,
      zone: zoneLink,
      selfLink: `${zoneLink}/operations/${name}`,
      status: running ? 'RUNNING' : 'DONE',
    };
    this.operations[name] = operation;
    return operation;
  }

  /** Records a global or regional operation on `target` and answers it. */
  private scopedOperation(projectId: string, region: string | undefined, verb: string, target: string): Operation {
    const name = `operation-${verb}-${target}`;
    const scopeLink = `${LINK}/projects/${projectId}/${region ? `regions/${region}` : 'global'}`;
    const running = this.runningOperations.some((prefix) => name.startsWith(prefix));
    const operation: Operation = {
      kind: 'compute#operation',
      name,
      ...(region ? { region: scopeLink } : {}),
      selfLink: `${scopeLink}/operations/${name}`,
      status: running ? 'RUNNING' : 'DONE',
    };
    this.operations[name] = operation;
    return operation;
  }

  private aggregated<Item extends { zone: string } | { region: string }>(field: string, items: Item[], url: URL) {
    const page = this.paged(field, items, url) as { nextPageToken?: string } & Record<string, Item[]>;
    const grouped: Record<string, Record<string, Item[]>> = {};
    for (const item of page[field]!) {
      const link = 'zone' in item ? `zones/${item.zone}` : `regions/${item.region}`;
      const scope = `${link.slice(0, link.indexOf('/'))}/${link.slice(link.lastIndexOf('/') + 1)}`;
      ((grouped[scope] ??= {})[field] ??= []).push(item);
    }
    return { items: grouped, nextPageToken: page.nextPageToken };
  }

  private networkHandlers() {
    const compute = '/api/compute/v1/projects/:project';
    const notFound = (what: string) => apiError(404, 'NOT_FOUND', `The resource '${what}' was not found`);
    const denied = (permission: string, projectId: string) =>
      apiError(403, 'PERMISSION_DENIED', `permission "${permission}" denied on project "${projectId}"`);
    const inUse = (message: string) =>
      HttpResponse.json(
        { error: { code: 400, status: 'FAILED_PRECONDITION', message, errors: [{ reason: 'resourceInUseByAnotherResource', message }] } },
        { status: 400 },
      );
    const exists = (name: string) => apiError(409, 'ALREADY_EXISTS', `The resource '${name}' already exists`);
    const findNetwork = (projectId: string, name: string) => this.networks[projectId]?.find((found) => found.name === name);
    const findFirewall = (params: Record<string, string>) =>
      this.firewalls[params.project!]?.find((found) => found.name === params.firewall);
    const findSubnetwork = (params: Record<string, string>) =>
      this.subnetworks[params.project!]?.find((found) => found.name === params.subnetwork && found.region.endsWith(`/${params.region}`));
    const addSubnetwork = (projectId: string, region: string, name: string, networkName: string, range: string) => {
      const created = { ...subnetwork(projectId, region, name, networkName), ipCidrRange: range, gatewayAddress: gatewayOf(range) };
      (this.subnetworks[projectId] ??= []).push(created);
      return created;
    };

    return [
      this.route('get', `${compute}/regions`, (_, __, url) => this.paged('items', REGIONS.map(({ name }) => ({ name, status: 'UP' })), url)),

      this.route('get', `${compute}/global/networks`, ({ project: projectId }, __, url) => {
        const networks = this.networks[projectId!];
        return networks ? this.paged('items', networks, url) : denied('compute.networks.list', projectId!);
      }),
      this.route('get', `${compute}/global/networks/:network`, ({ project: projectId, network: name }) => findNetwork(projectId!, name!) ?? notFound(name!)),
      this.route('post', `${compute}/global/networks`, ({ project: projectId }, body: Network) => {
        const networks = (this.networks[projectId!] ??= []);
        if (networks.some((found) => found.name === body.name)) return exists(body.name);
        const auto = body.autoCreateSubnetworks !== false;
        networks.push(network(body.name, { description: body.description, autoCreateSubnetworks: auto, creationTimestamp: '2026-12-02T09:00:00Z' }));
        if (auto) REGIONS.forEach(({ name, autoRange }) => addSubnetwork(projectId!, name, body.name, body.name, autoRange));
        return this.scopedOperation(projectId!, undefined, 'insert', body.name);
      }),
      this.route('delete', `${compute}/global/networks/:network`, ({ project: projectId, network: name }) => {
        const found = findNetwork(projectId!, name!);
        if (!found) return notFound(name!);
        const belongs = (link: string) => link.endsWith(`/global/networks/${found.name}`);
        const owned = (candidate: Subnetwork) => found.autoCreateSubnetworks !== false && candidate.name === found.name;
        if ((this.firewalls[projectId!] ?? []).some((rule) => belongs(rule.network))) {
          return inUse(`The network resource '${found.name}' is already being used by a firewall rule`);
        }
        if ((this.subnetworks[projectId!] ?? []).some((candidate) => belongs(candidate.network) && !owned(candidate))) {
          return inUse(`The network resource '${found.name}' is already being used by a subnetwork`);
        }
        this.subnetworks[projectId!] = (this.subnetworks[projectId!] ?? []).filter((candidate) => !belongs(candidate.network));
        this.networks[projectId!] = this.networks[projectId!]!.filter((other) => other !== found);
        return this.scopedOperation(projectId!, undefined, 'delete', found.name);
      }),

      this.route('get', `${compute}/aggregated/subnetworks`, ({ project: projectId }, __, url) =>
        this.aggregated('subnetworks', this.subnetworks[projectId!] ?? [], url),
      ),
      this.route('get', `${compute}/regions/:region/subnetworks/:subnetwork`, (params) => findSubnetwork(params) ?? notFound(params.subnetwork!)),
      this.route('post', `${compute}/regions/:region/subnetworks`, ({ project: projectId, region }, body: Subnetwork) => {
        const networkName = body.network.slice(body.network.lastIndexOf('/') + 1);
        if (!findNetwork(projectId!, networkName)) return notFound(networkName);
        if ((this.subnetworks[projectId!] ?? []).some((found) => found.name === body.name && found.region.endsWith(`/${region}`))) {
          return exists(body.name);
        }
        addSubnetwork(projectId!, region!, body.name, networkName, body.ipCidrRange!);
        return this.scopedOperation(projectId!, region, 'insert', body.name);
      }),
      this.route('delete', `${compute}/regions/:region/subnetworks/:subnetwork`, (params) => {
        const found = findSubnetwork(params);
        if (!found) return notFound(params.subnetwork!);
        const owner = findNetwork(params.project!, found.network.slice(found.network.lastIndexOf('/') + 1));
        if (owner && owner.autoCreateSubnetworks !== false && owner.name === found.name) {
          return apiError(400, 'INVALID_ARGUMENT', `The subnetwork '${found.name}' belongs to auto mode network '${owner.name}' and is deleted with it`);
        }
        const link = `/regions/${params.region}/subnetworks/${found.name}`;
        if ((this.instances[params.project!] ?? []).some((vm) => vm.networkInterfaces?.some((nic) => nic.subnetwork?.endsWith(link)))) {
          return inUse(`The subnetwork resource '${found.name}' is already being used by an instance`);
        }
        this.subnetworks[params.project!] = this.subnetworks[params.project!]!.filter((other) => other !== found);
        return this.scopedOperation(params.project!, params.region, 'delete', found.name);
      }),

      this.route('get', `${compute}/global/firewalls`, ({ project: projectId }, __, url) => {
        const firewalls = this.firewalls[projectId!];
        return firewalls ? this.paged('items', firewalls, url) : denied('compute.firewalls.list', projectId!);
      }),
      this.route('get', `${compute}/global/firewalls/:firewall`, (params) => findFirewall(params) ?? notFound(params.firewall!)),
      this.route('post', `${compute}/global/firewalls`, ({ project: projectId }, body: Firewall) => {
        const firewalls = (this.firewalls[projectId!] ??= []);
        if (firewalls.some((found) => found.name === body.name)) return exists(body.name);
        const networkName = body.network.slice(body.network.lastIndexOf('/') + 1);
        if (!findNetwork(projectId!, networkName)) return notFound(networkName);
        firewalls.push({ ...body, network: `${LINK}/projects/${projectId}/global/networks/${networkName}`, creationTimestamp: '2026-12-02T09:30:00Z' });
        return this.scopedOperation(projectId!, undefined, 'insert', body.name);
      }),
      this.route('put', `${compute}/global/firewalls/:firewall`, (params, body: Firewall) => {
        const found = findFirewall(params);
        if (!found) return notFound(params.firewall!);
        const replaced = { ...body, name: found.name, network: found.network, creationTimestamp: found.creationTimestamp };
        this.firewalls[params.project!] = this.firewalls[params.project!]!.map((other) => (other === found ? replaced : other));
        return this.scopedOperation(params.project!, undefined, 'update', found.name);
      }),
      this.route('patch', `${compute}/global/firewalls/:firewall`, (params, body: Partial<Firewall>) => {
        const found = findFirewall(params);
        if (!found) return notFound(params.firewall!);
        Object.assign(found, body);
        return this.scopedOperation(params.project!, undefined, 'patch', found.name);
      }),
      this.route('delete', `${compute}/global/firewalls/:firewall`, (params) => {
        const found = findFirewall(params);
        if (!found) return notFound(params.firewall!);
        this.firewalls[params.project!] = this.firewalls[params.project!]!.filter((other) => other !== found);
        return this.scopedOperation(params.project!, undefined, 'delete', found.name);
      }),
    ];
  }

  private computeHandlers() {
    const compute = '/api/compute/v1/projects/:project';
    const zonal = `${compute}/zones/:zone`;
    const findInstance = (params: Record<string, string>) =>
      this.instances[params.project!]?.find((found) => found.name === params.instance && found.zone.endsWith(`/${params.zone}`));
    const findDisk = (params: Record<string, string>) =>
      this.disks[params.project!]?.find((found) => found.name === params.disk && found.zone.endsWith(`/${params.zone}`));
    const notFound = (what: string) => apiError(404, 'NOT_FOUND', `The resource '${what}' was not found`);
    const denied = (permission: string, projectId: string) =>
      apiError(403, 'PERMISSION_DENIED', `permission "${permission}" denied on project "${projectId}"`);
    const instanceAction = (
      verb: string,
      act: (found: Instance, params: Record<string, string>, body: never, url: URL) => Response | undefined,
    ) =>
      this.route('post', `${zonal}/instances/:instance/${verb}`, (params, body, url) => {
        const found = findInstance(params);
        if (!found) return notFound(params.instance!);
        const refused = act(found, params, body, url);
        return refused ?? this.zonalOperation(params.project!, params.zone!, verb, found.name);
      });
    const diskLink = (projectId: string, zoneName: string, name: string) => `${LINK}/projects/${projectId}/zones/${zoneName}/disks/${name}`;
    const instanceLink = (found: Instance) => `${found.zone}/instances/${found.name}`;
    const useDisk = (projectId: string, source: string, user: string) => {
      const used = this.disks[projectId]?.find((candidate) => source.endsWith(`/disks/${candidate.name}`));
      used?.users?.push(user);
      return used;
    };

    return [
      this.route('get', '/portal/config', () => ({ imageProjects: this.imageProjects })),

      this.route('get', `${compute}/zones`, (_, __, url) => this.paged('items', ZONES, url)),
      this.route('get', `${zonal}/machineTypes`, (_, __, url) => this.paged('items', MACHINE_TYPES, url)),
      this.route('get', `${zonal}/diskTypes`, (_, __, url) => this.paged('items', DISK_TYPES, url)),
      this.route('get', `${compute}/regions/:region/subnetworks`, ({ project: projectId, region }, __, url) =>
        this.paged('items', (this.subnetworks[projectId!] ?? []).filter((found) => found.region.endsWith(`/${region}`)), url),
      ),
      this.route('get', `${compute}/global/images`, ({ project: projectId }, __, url) => {
        const images = this.images[projectId!];
        return images ? this.paged('items', images, url) : notFound(`projects/${projectId}`);
      }),
      this.route('get', `${zonal}/operations/:operation`, ({ operation }) => this.operations[operation!] ?? notFound(operation!)),
      this.route('get', `${compute}/regions/:region/operations/:operation`, ({ operation }) => this.operations[operation!] ?? notFound(operation!)),
      this.route('get', `${compute}/global/operations/:operation`, ({ operation }) => this.operations[operation!] ?? notFound(operation!)),

      this.route('get', `${compute}/aggregated/disks`, ({ project: projectId }, __, url) => {
        const disks = this.disks[projectId!];
        return disks ? this.aggregated('disks', disks, url) : denied('compute.disks.list', projectId!);
      }),
      this.route('post', `${zonal}/disks`, ({ project: projectId, zone: zoneName }, body: Disk & { type: string }) => {
        const disks = (this.disks[projectId!] ??= []);
        if (disks.some((found) => found.name === body.name)) {
          return apiError(409, 'ALREADY_EXISTS', `The resource '${body.name}' already exists`);
        }
        disks.push(
          disk(projectId!, zoneName!, body.name, {
            sizeGb: body.sizeGb ?? '10',
            type: `${LINK}/projects/${projectId}/${body.type}`,
            sourceImage: body.sourceImage,
            labels: body.labels ?? {},
          }),
        );
        return this.zonalOperation(projectId!, zoneName!, 'insert', body.name);
      }),
      this.route('post', `${zonal}/disks/:disk/resize`, (params, body: { sizeGb: string }) => {
        const found = findDisk(params);
        if (!found) return notFound(params.disk!);
        found.sizeGb = body.sizeGb;
        return this.zonalOperation(params.project!, params.zone!, 'resize', found.name);
      }),
      this.route('post', `${zonal}/disks/:disk/setLabels`, (params, body: { labels: Record<string, string>; labelFingerprint: string }) => {
        const found = findDisk(params);
        if (!found) return notFound(params.disk!);
        if (body.labelFingerprint !== found.labelFingerprint) return stale();
        Object.assign(found, { labels: body.labels, labelFingerprint: this.nextFingerprint('disk') });
        return this.zonalOperation(params.project!, params.zone!, 'setLabels', found.name);
      }),
      this.route('delete', `${zonal}/disks/:disk`, (params) => {
        const found = findDisk(params);
        if (!found) return notFound(params.disk!);
        if ((found.users ?? []).length > 0) {
          return apiError(400, 'FAILED_PRECONDITION', `The disk resource '${found.name}' is already being used`);
        }
        this.disks[params.project!] = this.disks[params.project!]!.filter((other) => other !== found);
        return this.zonalOperation(params.project!, params.zone!, 'delete', found.name);
      }),

      this.route('get', `${compute}/aggregated/instances`, ({ project: projectId }, __, url) => {
        const instances = this.instances[projectId!];
        return instances ? this.aggregated('instances', instances, url) : denied('compute.instances.list', projectId!);
      }),
      this.route('get', `${zonal}/instances/:instance`, (params) => findInstance(params) ?? notFound(params.instance!)),
      this.route(
        'post',
        `${zonal}/instances`,
        ({ project: projectId, zone: zoneName }, body: Instance & { disks: (AttachedDisk & { initializeParams?: { sourceImage: string; diskSizeGb: string; diskType: string } })[]; networkInterfaces: { subnetwork: string }[] }) => {
          const instances = (this.instances[projectId!] ??= []);
          if (instances.some((found) => found.name === body.name)) {
            return apiError(409, 'ALREADY_EXISTS', `The resource '${body.name}' already exists`);
          }
          const created = instance(projectId!, zoneName!, body.name, {
            machineType: `${LINK}/projects/${projectId}/${body.machineType}`,
            networkInterfaces: [{ subnetwork: `${LINK}/${body.networkInterfaces[0]!.subnetwork}`, networkIP: '10.128.0.9' }],
            tags: { items: body.tags?.items ?? [], fingerprint: 'tags-fp-0' },
            labels: body.labels ?? {},
            metadata: { items: body.metadata?.items ?? [], fingerprint: 'metadata-fp-0' },
          });
          const boot = body.disks[0]!;
          const bootName = boot.initializeParams ? body.name : boot.source!.slice(boot.source!.lastIndexOf('/') + 1);
          if (boot.initializeParams) {
            (this.disks[projectId!] ??= []).push(
              disk(projectId!, zoneName!, bootName, {
                sizeGb: boot.initializeParams.diskSizeGb,
                sourceImage: boot.initializeParams.sourceImage,
              }),
            );
          }
          created.disks = [
            { deviceName: bootName, source: diskLink(projectId!, zoneName!, bootName), boot: true, autoDelete: boot.autoDelete },
          ];
          useDisk(projectId!, diskLink(projectId!, zoneName!, bootName), instanceLink(created));
          instances.push(created);
          return this.zonalOperation(projectId!, zoneName!, 'insert', body.name);
        },
      ),
      this.route('delete', `${zonal}/instances/:instance`, (params) => {
        const found = findInstance(params);
        if (!found) return notFound(params.instance!);
        const link = instanceLink(found);
        for (const attached of found.disks ?? []) {
          const used = this.disks[params.project!]?.find((candidate) => attached.source?.endsWith(`/disks/${candidate.name}`));
          if (!used) continue;
          used.users = (used.users ?? []).filter((user) => user !== link);
          if (attached.autoDelete) this.disks[params.project!] = this.disks[params.project!]!.filter((other) => other !== used);
        }
        this.instances[params.project!] = this.instances[params.project!]!.filter((other) => other !== found);
        return this.zonalOperation(params.project!, params.zone!, 'delete', found.name);
      }),
      instanceAction('start', (found) => void (found.status = 'RUNNING')),
      instanceAction('stop', (found) => void (found.status = 'TERMINATED')),
      instanceAction('reset', () => undefined),
      instanceAction('attachDisk', (found, params, body: { source: string }) => {
        const used = useDisk(params.project!, body.source, instanceLink(found));
        if (!used) return notFound(body.source);
        found.disks = [...(found.disks ?? []), { deviceName: used.name, source: diskLink(params.project!, params.zone!, used.name), boot: false, autoDelete: false }];
        return undefined;
      }),
      instanceAction('detachDisk', (found, params, _, url) => {
        const deviceName = url.searchParams.get('deviceName');
        const attached = found.disks?.find((candidate) => candidate.deviceName === deviceName);
        if (!attached) return notFound(deviceName ?? '');
        found.disks = found.disks!.filter((other) => other !== attached);
        const used = this.disks[params.project!]?.find((candidate) => attached.source?.endsWith(`/disks/${candidate.name}`));
        if (used) used.users = (used.users ?? []).filter((user) => user !== instanceLink(found));
        return undefined;
      }),
      instanceAction('setLabels', (found, _, body: { labels: Record<string, string>; labelFingerprint: string }) => {
        if (body.labelFingerprint !== found.labelFingerprint) return stale();
        Object.assign(found, { labels: body.labels, labelFingerprint: this.nextFingerprint('labels') });
        return undefined;
      }),
      instanceAction('setTags', (found, _, body: { items: string[]; fingerprint: string }) => {
        if (body.fingerprint !== found.tags?.fingerprint) return stale();
        found.tags = { items: body.items, fingerprint: this.nextFingerprint('tags') };
        return undefined;
      }),
      instanceAction('setMetadata', (found, _, body: { items: MetadataItem[]; fingerprint: string }) => {
        if (body.fingerprint !== found.metadata?.fingerprint) return stale();
        found.metadata = { items: body.items, fingerprint: this.nextFingerprint('metadata') };
        return undefined;
      }),
      this.route('get', `${zonal}/instances/:instance/serialPort`, (params, __, url) => {
        const output = this.serialOutput[`${params.project}/${params.zone}/${params.instance}`] ?? '';
        const start = Number(url.searchParams.get('start') ?? 0);
        return { contents: output.slice(start), start: String(start), next: String(output.length) };
      }),
    ];
  }

  handlers() {
    const crm = '/api/cloudresourcemanager/v1';
    const accountsPath = '/api/iam/v1/projects/:project/serviceAccounts';
    const findAccount = (params: Record<string, string>) =>
      this.accounts[params.project!]?.find((account) => account.email === params.account);

    return [
      this.route('get', '/auth/me', () => this.identity),
      this.route('post', '/auth/logout', () => ({ redirectTo: 'https://idp.example.com/logout' })),

      this.route('get', `${crm}/projects`, (_, __, url) => this.paged('projects', this.projects, url)),
      this.route('post', `${crm}/projects`, (_, body: Project) => {
        if (this.projects.some((existing) => existing.projectId === body.projectId)) {
          return apiError(409, 'ALREADY_EXISTS', `project "${body.projectId}" already exists`);
        }
        this.projects.push(project(body.projectId, body));
        const operation = { name: `operations/create-${body.projectId}` };
        this.operations[operation.name] ??= { ...operation, done: true };
        return operation;
      }),
      this.route('get', `${crm}/operations/:operation`, ({ operation }) => this.operations[`operations/${operation}`]),
      this.route('put', `${crm}/projects/:project`, (params, body: Project) => {
        const index = this.projects.findIndex((existing) => existing.projectId === params.project);
        this.projects[index] = { ...this.projects[index]!, name: body.name, labels: body.labels };
        return this.projects[index];
      }),
      this.route('delete', `${crm}/projects/:project`, (params) => {
        this.projects = this.projects.filter((existing) => existing.projectId !== params.project);
        return {};
      }),
      this.route('post', `${crm}/projects/:action`, ({ action }, body: { policy?: Policy }) => {
        const [projectId = '', verb] = action!.split(':');
        const stored = this.policies[projectId];
        if (!stored) {
          return apiError(403, 'PERMISSION_DENIED', `permission "resourcemanager.projects.${verb}" denied on project "${projectId}"`);
        }
        if (verb === 'getIamPolicy') return stored;
        if (body.policy?.etag !== stored.etag) {
          return apiError(409, 'ABORTED', `the policy of project "${projectId}" changed since it was read`);
        }
        this.policies[projectId] = { ...body.policy, etag: `${stored.etag}+` };
        return this.policies[projectId];
      }),

      this.route('get', '/api/iam/v1/roles', (_, __, url) =>
        this.paged('roles', ROLES.map(({ name, title, description }) => ({ name, title, description })), url),
      ),
      this.route('get', '/api/iam/v1/roles/:role', ({ role }) =>
        ROLES.find(({ name }) => name === `roles/${role}`) ?? apiError(404, 'NOT_FOUND', `role "roles/${role}" not found`),
      ),

      this.route('get', accountsPath, ({ project: projectId }, _, url) => {
        const accounts = this.accounts[projectId!];
        return accounts
          ? this.paged('accounts', accounts, url)
          : apiError(403, 'PERMISSION_DENIED', `permission "iam.serviceAccounts.list" denied on project "${projectId}"`);
      }),
      this.route('post', accountsPath, ({ project: projectId }, body: { accountId: string; serviceAccount: Partial<ServiceAccount> }) => {
        const created = { ...serviceAccount(body.accountId, projectId!), ...body.serviceAccount };
        (this.accounts[projectId!] ??= []).push(created);
        return created;
      }),
      this.route('get', `${accountsPath}/:account`, (params) => findAccount(params) ?? apiError(404, 'NOT_FOUND', 'not found')),
      this.route('patch', `${accountsPath}/:account`, (params, body: { serviceAccount: Partial<ServiceAccount> }) =>
        Object.assign(findAccount(params)!, body.serviceAccount),
      ),
      this.route('post', `${accountsPath}/:action`, (params) => {
        const [email, verb] = params.action!.split(':');
        const account = this.accounts[params.project!]!.find((candidate) => candidate.email === email)!;
        account.disabled = verb === 'disable';
        return {};
      }),
      this.route('delete', `${accountsPath}/:account`, (params) => {
        this.accounts[params.project!] = this.accounts[params.project!]!.filter(({ email }) => email !== params.account);
        return {};
      }),
      this.route('get', `${accountsPath}/:account/keys`, ({ account }) => ({ keys: this.keys[account!] ?? [] })),
      this.route('post', `${accountsPath}/:account/keys`, ({ project: projectId, account }) => {
        const key = {
          name: `projects/${projectId}/serviceAccounts/${account}/keys/key-${(this.keys[account!]?.length ?? 0) + 1}`,
          keyType: 'USER_MANAGED',
          validAfterTime: '2026-01-01T00:00:00Z',
          validBeforeTime: '9999-12-31T23:59:59Z',
        };
        (this.keys[account!] ??= []).push(key);
        return { ...key, privateKeyType: 'TYPE_GOOGLE_CREDENTIALS_FILE', privateKeyData: btoa(KEY_FILE) };
      }),
      this.route('delete', `${accountsPath}/:account/keys/:key`, ({ account, key }) => {
        this.keys[account!] = this.keys[account!]!.filter(({ name }) => !name.endsWith(`/keys/${key}`));
        return {};
      }),
      ...this.computeHandlers(),
      ...this.networkHandlers(),
    ];
  }
}

export function startBackend(): Backend {
  const backend = new Backend();
  server.use(...backend.handlers());
  return backend;
}
