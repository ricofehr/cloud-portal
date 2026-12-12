import { http, HttpResponse, type JsonBodyType } from 'msw';
import type { Operation } from '../api/operations';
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
    ];
  }
}

export function startBackend(): Backend {
  const backend = new Backend();
  server.use(...backend.handlers());
  return backend;
}
