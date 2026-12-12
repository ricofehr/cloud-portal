import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';
import { isConflict } from '../../api/errors';

export interface Binding {
  role: string;
  members?: string[];
}

export interface Policy {
  version?: number;
  etag?: string;
  bindings?: Binding[];
}

export type PolicyChange = (policy: Policy) => Policy;

export const policyKey = (project: string) => ['projects', project, 'iamPolicy'] as const;

function getPolicy(project: string): Promise<Policy> {
  return api.post<Policy>('/cloudresourcemanager/v1/projects/{project}:getIamPolicy', {
    params: { project },
    body: {},
  });
}

function setPolicy(project: string, policy: Policy): Promise<Policy> {
  return api.post<Policy>('/cloudresourcemanager/v1/projects/{project}:setIamPolicy', {
    params: { project },
    body: { policy },
  });
}

export function usePolicy(project: string) {
  return useQuery({ queryKey: policyKey(project), queryFn: () => getPolicy(project) });
}

export async function modifyPolicy(project: string, change: PolicyChange): Promise<Policy> {
  try {
    return await setPolicy(project, change(await getPolicy(project)));
  } catch (error) {
    if (!isConflict(error)) throw error;
    return setPolicy(project, change(await getPolicy(project)));
  }
}

export function grantRoles(member: string, roles: string[]): PolicyChange {
  return (policy) => {
    const bindings = (policy.bindings ?? []).map((binding) =>
      roles.includes(binding.role) && !binding.members?.includes(member)
        ? { ...binding, members: [...(binding.members ?? []), member] }
        : binding,
    );
    const bound = new Set(bindings.map((binding) => binding.role));
    const added = roles.filter((role) => !bound.has(role)).map((role) => ({ role, members: [member] }));
    return { ...policy, bindings: [...bindings, ...added] };
  };
}

export function revokeRole(member: string, role: string): PolicyChange {
  return (policy) => ({
    ...policy,
    bindings: (policy.bindings ?? [])
      .map((binding) =>
        binding.role === role
          ? { ...binding, members: binding.members?.filter((bound) => bound !== member) }
          : binding,
      )
      .filter((binding) => binding.members?.length),
  });
}

export interface PrincipalAccess {
  member: string;
  roles: string[];
}

export function byPrincipal(policy: Policy): PrincipalAccess[] {
  const roles = new Map<string, string[]>();
  for (const binding of policy.bindings ?? []) {
    for (const member of binding.members ?? []) {
      roles.set(member, [...(roles.get(member) ?? []), binding.role]);
    }
  }
  return [...roles].map(([member, held]) => ({ member, roles: held }));
}

export type PrincipalKind = 'Service account' | 'Federated identity' | 'Federated group' | 'Other';

export function principalKind(member: string): PrincipalKind {
  if (member.startsWith('serviceAccount:')) return 'Service account';
  if (member.startsWith('principal://')) return 'Federated identity';
  if (member.startsWith('principalSet://')) return 'Federated group';
  return 'Other';
}

const EMAIL = String.raw`[^\s@:]+@[^\s@]+\.[^\s@]+`;
const WORKFORCE_POOL = String.raw`//iam\.googleapis\.com/locations/global/workforcePools/[a-z0-9-]+`;
const PRINCIPAL_FORMS = [
  new RegExp(`^(serviceAccount|user|group):${EMAIL}$`),
  /^domain:[a-z0-9-]+(\.[a-z0-9-]+)+$/i,
  new RegExp(String.raw`^principal:${WORKFORCE_POOL}/subject/\S+$`),
  new RegExp(String.raw`^principalSet:${WORKFORCE_POOL}/(group/\S+|\*)$`),
];

export const PRINCIPAL_RULE =
  'Use serviceAccount:<email>, user:<email>, group:<email>, domain:<domain>, ' +
  'principal://iam.googleapis.com/locations/global/workforcePools/<pool>/subject/<subject> or ' +
  'principalSet://iam.googleapis.com/locations/global/workforcePools/<pool>/group/<group> (or /* for the whole pool).';

export function isValidPrincipal(member: string): boolean {
  return PRINCIPAL_FORMS.some((form) => form.test(member));
}
