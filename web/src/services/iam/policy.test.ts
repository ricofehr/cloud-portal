import { expect, test } from 'vitest';
import { apiError, startBackend } from '../../test/backend';
import {
  byPrincipal,
  grantRoles,
  isValidPrincipal,
  modifyPolicy,
  type Policy,
  principalKind,
  revokeRole,
} from './policy';

const ADA = 'principal://iam.googleapis.com/locations/global/workforcePools/staff/subject/ada';
const BUILDER = 'serviceAccount:builder@my-project.iam.gserviceaccount.com';
const POLICY_PATH = '/api/cloudresourcemanager/v1/projects/my-project:setIamPolicy';

const policy = (): Policy => ({
  version: 1,
  etag: 'v1',
  bindings: [
    { role: 'roles/owner', members: [ADA] },
    { role: 'roles/viewer', members: [BUILDER] },
  ],
});

test('granting roles adds the bindings and leaves every other binding unchanged', async () => {
  const backend = startBackend();
  backend.policies['my-project'] = policy();

  const saved = await modifyPolicy('my-project', grantRoles(BUILDER, ['roles/owner', 'roles/iam.serviceAccountAdmin']));

  expect(saved.bindings).toEqual([
    { role: 'roles/owner', members: [ADA, BUILDER] },
    { role: 'roles/viewer', members: [BUILDER] },
    { role: 'roles/iam.serviceAccountAdmin', members: [BUILDER] },
  ]);
  expect(backend.sent('POST', POLICY_PATH)[0]?.body).toMatchObject({ policy: { etag: 'v1' } });
});

test('granting a role the principal already holds changes nothing', () => {
  expect(grantRoles(ADA, ['roles/owner'])(policy())).toEqual(policy());
});

test('revoking the last role of a principal removes it from the policy', async () => {
  const backend = startBackend();
  backend.policies['my-project'] = policy();

  const saved = await modifyPolicy('my-project', revokeRole(BUILDER, 'roles/viewer'));

  expect(saved.bindings).toEqual([{ role: 'roles/owner', members: [ADA] }]);
  expect(byPrincipal(saved).map(({ member }) => member)).toEqual([ADA]);
});

test('a concurrent change is reloaded and the change applied on top of it', async () => {
  const backend = startBackend();
  backend.policies['my-project'] = policy();
  const someoneElse = 'serviceAccount:deployer@my-project.iam.gserviceaccount.com';
  let reads = 0;
  const change = (current: Policy) => {
    reads += 1;
    if (reads === 1) {
      backend.policies['my-project'] = {
        ...policy(),
        etag: 'v2',
        bindings: [...policy().bindings!, { role: 'roles/iam.serviceAccountAdmin', members: [someoneElse] }],
      };
    }
    return grantRoles(BUILDER, ['roles/owner'])(current);
  };

  const saved = await modifyPolicy('my-project', change);

  expect(saved.bindings).toEqual([
    { role: 'roles/owner', members: [ADA, BUILDER] },
    { role: 'roles/viewer', members: [BUILDER] },
    { role: 'roles/iam.serviceAccountAdmin', members: [someoneElse] },
  ]);
  expect(backend.sent('POST', POLICY_PATH).map(({ body }) => (body as { policy: Policy }).policy.etag)).toEqual(['v1', 'v2']);
});

test('a conflict that persists after one retry is reported', async () => {
  const backend = startBackend();
  backend.policies['my-project'] = policy();
  const conflict = () => apiError(409, 'ABORTED', 'the policy of project "my-project" changed since it was read');
  backend.failNext('POST', POLICY_PATH, conflict());
  backend.failNext('POST', POLICY_PATH, conflict());

  await expect(modifyPolicy('my-project', grantRoles(BUILDER, ['roles/owner']))).rejects.toMatchObject({
    code: 409,
    message: 'the policy of project "my-project" changed since it was read',
  });
  expect(backend.sent('POST', POLICY_PATH)).toHaveLength(2);
  expect(backend.policies['my-project']).toEqual(policy());
});

test('a failure that is not a conflict is not retried', async () => {
  const backend = startBackend();
  backend.policies['my-project'] = policy();
  backend.failNext('POST', POLICY_PATH, apiError(400, 'INVALID_ARGUMENT', 'invalid member'));

  await expect(modifyPolicy('my-project', grantRoles(BUILDER, ['roles/owner']))).rejects.toMatchObject({ code: 400 });
  expect(backend.sent('POST', POLICY_PATH)).toHaveLength(1);
});

test.each([
  'serviceAccount:builder@my-project.iam.gserviceaccount.com',
  'user:ada@example.com',
  'group:admins@example.com',
  'domain:example.com',
  'principal://iam.googleapis.com/locations/global/workforcePools/staff/subject/ada',
  'principalSet://iam.googleapis.com/locations/global/workforcePools/staff/group/admins',
  'principalSet://iam.googleapis.com/locations/global/workforcePools/staff/*',
])('%s is an accepted principal', (member) => {
  expect(isValidPrincipal(member)).toBe(true);
});

test.each([
  '',
  'ada@example.com',
  'user:ada',
  'serviceAccount:',
  'domain:example',
  'principal://iam.googleapis.com/locations/global/workforcePools/staff/group/admins',
  'principalSet://iam.googleapis.com/locations/global/workforcePools/staff/subject/ada',
  'principal://example.com/locations/global/workforcePools/staff/subject/ada',
  'robot:r2d2@example.com',
])('"%s" is not an accepted principal', (member) => {
  expect(isValidPrincipal(member)).toBe(false);
});

test('principals are classified by kind', () => {
  expect(principalKind(BUILDER)).toBe('Service account');
  expect(principalKind(ADA)).toBe('Federated identity');
  expect(principalKind('principalSet://iam.googleapis.com/locations/global/workforcePools/staff/group/admins')).toBe(
    'Federated group',
  );
  expect(principalKind('user:ada@example.com')).toBe('Other');
});
