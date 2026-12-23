import { useQuery } from '@tanstack/react-query';
import { api, listAll } from '../../api/client';
import type { Operation } from '../../api/operations';
import { isValidResourceName, nameOf, RESOURCE_NAME_RULE } from '../compute/names';
import { FIREWALL_RANGE_RULE, isFirewallRange, isPortSpec, PORT_RULE } from './ranges';

export type Direction = 'INGRESS' | 'EGRESS';

export interface ProtocolRule {
  IPProtocol: string;
  ports?: string[];
}

export interface Firewall {
  name: string;
  description?: string;
  /** Link to the rule's network. */
  network: string;
  direction?: Direction;
  priority?: number;
  allowed?: ProtocolRule[];
  denied?: ProtocolRule[];
  sourceRanges?: string[];
  sourceTags?: string[];
  destinationRanges?: string[];
  targetTags?: string[];
  disabled?: boolean;
  creationTimestamp?: string;
}

/** What the rule form holds, as the person typed it. */
export interface FirewallForm {
  name: string;
  description: string;
  network: string;
  direction: Direction;
  priority: string;
  action: 'allow' | 'deny';
  allProtocols: boolean;
  /** One `protocol[:port,port]` entry per line, such as `tcp:22,8000-8080`. */
  protocols: string;
  targetTags: string[];
  /** Ranges separated by commas, spaces or new lines. */
  sourceRanges: string;
  sourceTags: string[];
  destinationRanges: string;
  disabled: boolean;
}

export type FirewallFormErrors = Partial<Record<'name' | 'network' | 'priority' | 'protocols' | 'tags' | 'ranges', string>>;

export const DEFAULT_PRIORITY = 1000;
export const PROTOCOLS = ['tcp', 'udp', 'icmp', 'all'];
const PORTED_PROTOCOLS = ['tcp', 'udp'];

export const PROTOCOLS_RULE =
  'One entry per line: tcp, udp, icmp or all, followed for tcp and udp by optional ports, as in tcp:22,80.';
export const PORTS_ONLY_ON_TCP_UDP = 'Ports apply to tcp and udp only.';

export const emptyFirewallForm = (network = ''): FirewallForm => ({
  name: '',
  description: '',
  network,
  direction: 'INGRESS',
  priority: String(DEFAULT_PRIORITY),
  action: 'allow',
  allProtocols: false,
  protocols: '',
  targetTags: [],
  sourceRanges: '',
  sourceTags: [],
  destinationRanges: '',
  disabled: false,
});

const splitList = (text: string) => text.split(/[\s,]+/).filter(Boolean);
const lines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

function parseProtocolLine(line: string): ProtocolRule {
  const colon = line.indexOf(':');
  const protocol = colon < 0 ? line : line.slice(0, colon);
  const portList = colon < 0 ? [] : splitList(line.slice(colon + 1));
  return { IPProtocol: protocol.trim().toLowerCase(), ...(portList.length > 0 ? { ports: portList } : {}) };
}

function protocolsError(form: FirewallForm): string | undefined {
  if (form.allProtocols) return undefined;
  const rules = lines(form.protocols).map(parseProtocolLine);
  if (rules.length === 0) return 'Name at least one protocol, or choose all protocols.';
  for (const rule of rules) {
    if (!PROTOCOLS.includes(rule.IPProtocol)) return PROTOCOLS_RULE;
    if (rule.ports && !PORTED_PROTOCOLS.includes(rule.IPProtocol)) return PORTS_ONLY_ON_TCP_UDP;
    if (rule.ports?.some((port) => !isPortSpec(port))) return PORT_RULE;
  }
  return undefined;
}

function priorityError(text: string): string | undefined {
  return /^(0|[1-9][0-9]{0,4})$/.test(text.trim()) && Number(text) <= 65535 ? undefined : 'A priority is a whole number from 0 to 65535.';
}

/** The rules the form breaks, by field; empty when it can be submitted. */
export function firewallFormErrors(form: FirewallForm): FirewallFormErrors {
  const errors: FirewallFormErrors = {};
  if (!isValidResourceName(form.name)) errors.name = RESOURCE_NAME_RULE;
  if (form.network === '') errors.network = 'Choose a network.';
  const priority = priorityError(form.priority);
  if (priority) errors.priority = priority;
  const protocols = protocolsError(form);
  if (protocols) errors.protocols = protocols;
  const tags = form.direction === 'INGRESS' ? [...form.targetTags, ...form.sourceTags] : form.targetTags;
  if (tags.some((tag) => !isValidResourceName(tag))) errors.tags = `Network tags: ${RESOURCE_NAME_RULE}`;
  const ranges = splitList(form.direction === 'INGRESS' ? form.sourceRanges : form.destinationRanges);
  if (ranges.some((range) => !isFirewallRange(range))) errors.ranges = FIREWALL_RANGE_RULE;
  return errors;
}

/** The rule to send for a valid form: only the fields of its direction, every list present so a replace clears it. */
export function toFirewall(project: string, form: FirewallForm): Firewall {
  const rules = form.allProtocols ? [{ IPProtocol: 'all' }] : lines(form.protocols).map(parseProtocolLine);
  const direction = form.direction === 'INGRESS' ? { sourceRanges: splitList(form.sourceRanges), sourceTags: form.sourceTags } : { destinationRanges: splitList(form.destinationRanges) };
  return {
    name: form.name,
    description: form.description,
    network: `projects/${project}/global/networks/${form.network}`,
    direction: form.direction,
    priority: Number(form.priority),
    [form.action === 'allow' ? 'allowed' : 'denied']: rules,
    targetTags: form.targetTags,
    ...direction,
    disabled: form.disabled,
  };
}

const protocolLine = (rule: ProtocolRule) => (rule.ports?.length ? `${rule.IPProtocol}:${rule.ports.join(',')}` : rule.IPProtocol);

export function fromFirewall(rule: Firewall): FirewallForm {
  const rules = rule.allowed ?? rule.denied ?? [];
  const allProtocols = rules.some((entry) => entry.IPProtocol === 'all');
  return {
    name: rule.name,
    description: rule.description ?? '',
    network: nameOf(rule.network),
    direction: rule.direction ?? 'INGRESS',
    priority: String(rule.priority ?? DEFAULT_PRIORITY),
    action: rule.denied ? 'deny' : 'allow',
    allProtocols,
    protocols: allProtocols ? '' : rules.map(protocolLine).join('\n'),
    targetTags: rule.targetTags ?? [],
    sourceRanges: (rule.sourceRanges ?? []).join(', '),
    sourceTags: rule.sourceTags ?? [],
    destinationRanges: (rule.destinationRanges ?? []).join(', '),
    disabled: rule.disabled ?? false,
  };
}

export const directionLabel = (rule: Firewall) => (rule.direction === 'EGRESS' ? 'Egress' : 'Ingress');
export const actionOf = (rule: Firewall) => (rule.denied ? 'Deny' : 'Allow');
export const protocolsLabel = (rule: Firewall) => (rule.allowed ?? rule.denied ?? []).map(protocolLine).join('; ');
export const targetsLabel = (rule: Firewall) => (rule.targetTags?.length ? rule.targetTags.join(', ') : 'all instances');

/** The sources of an ingress rule or the destinations of an egress one. */
export function peersLabel(rule: Firewall): string {
  if (rule.direction === 'EGRESS') return (rule.destinationRanges ?? []).join(', ') || '0.0.0.0/0';
  const peers = [...(rule.sourceRanges ?? []), ...(rule.sourceTags ?? []).map((tag) => `tag ${tag}`)];
  return peers.join(', ') || '0.0.0.0/0';
}

type Page<Item> = { items?: Item[]; nextPageToken?: string };

export const firewallsKey = (project: string) => ['compute', project, 'firewalls'] as const;

export function useFirewalls(project: string) {
  return useQuery({
    queryKey: firewallsKey(project),
    queryFn: () =>
      listAll<Firewall>((pageToken) =>
        api.get<Page<Firewall>>('/compute/v1/projects/{project}/global/firewalls', { params: { project }, query: { pageToken } }),
      ),
  });
}

export function getFirewall(project: string, name: string): Promise<Firewall> {
  return api.get<Firewall>('/compute/v1/projects/{project}/global/firewalls/{firewall}', { params: { project, firewall: name } });
}

export function createFirewall(project: string, rule: Firewall): Promise<Operation> {
  return api.post<Operation>('/compute/v1/projects/{project}/global/firewalls', { params: { project }, body: rule });
}

export function replaceFirewall(project: string, rule: Firewall): Promise<Operation> {
  return api.put<Operation>('/compute/v1/projects/{project}/global/firewalls/{firewall}', {
    params: { project, firewall: rule.name },
    body: rule,
  });
}

export function setFirewallDisabled(project: string, name: string, disabled: boolean): Promise<Operation> {
  return api.patch<Operation>('/compute/v1/projects/{project}/global/firewalls/{firewall}', {
    params: { project, firewall: name },
    body: { disabled },
  });
}

export function deleteFirewall(project: string, name: string): Promise<Operation> {
  return api.delete<Operation>('/compute/v1/projects/{project}/global/firewalls/{firewall}', { params: { project, firewall: name } });
}
