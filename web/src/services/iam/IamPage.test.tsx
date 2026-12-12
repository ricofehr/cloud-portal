import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { apiError, type Backend, project, startBackend } from '../../test/backend';
import { renderConsole } from '../../test/render';

const ADA = 'principal://iam.googleapis.com/locations/global/workforcePools/staff/subject/ada';
const ADMINS = 'principalSet://iam.googleapis.com/locations/global/workforcePools/staff/group/admins';
const BUILDER = 'serviceAccount:builder@my-project.iam.gserviceaccount.com';
const GUEST = 'user:guest@example.com';
const SET_POLICY = '/api/cloudresourcemanager/v1/projects/my-project:setIamPolicy';

function startWithPolicy(): Backend {
  const backend = startBackend();
  backend.projects = [project('my-project')];
  backend.policies['my-project'] = {
    version: 1,
    etag: 'v1',
    bindings: [
      { role: 'roles/owner', members: [ADA, ADMINS] },
      { role: 'roles/viewer', members: [BUILDER, GUEST, ADA] },
    ],
  };
  return backend;
}

const conflict = () => apiError(409, 'ABORTED', 'the policy changed since it was read');

const rowOf = async (table: string, text: string) =>
  within((await within(await screen.findByRole('table', { name: table })).findByText(text)).closest('tr')!);

test('the access view lists every principal with its kind and roles', async () => {
  startWithPolicy();
  renderConsole('/iam-admin/iam?project=my-project');

  const ada = await rowOf('Access by principal', ADA);
  expect(ada.getByText('Federated identity')).toBeInTheDocument();
  expect(await ada.findByText('Owner')).toBeInTheDocument();
  expect(ada.getByText('Viewer')).toBeInTheDocument();
  expect((await rowOf('Access by principal', ADMINS)).getByText('Federated group')).toBeInTheDocument();
  expect((await rowOf('Access by principal', BUILDER)).getByText('Service account')).toBeInTheDocument();
  expect((await rowOf('Access by principal', GUEST)).getByText('Other')).toBeInTheDocument();
});

test('the access view by role lists every role with its principals', async () => {
  startWithPolicy();
  renderConsole('/iam-admin/iam?project=my-project');

  await userEvent.click(await screen.findByRole('tab', { name: 'View by roles' }));

  const owner = await rowOf('Access by role', 'roles/owner');
  expect(await owner.findByText('Owner')).toBeInTheDocument();
  expect(owner.getByText(ADA)).toBeInTheDocument();
  expect(owner.getByText(ADMINS)).toBeInTheDocument();
  expect(owner.queryByText(BUILDER)).not.toBeInTheDocument();
  const viewer = await rowOf('Access by role', 'roles/viewer');
  expect(viewer.getByText(BUILDER)).toBeInTheDocument();
  expect(viewer.getByText(GUEST)).toBeInTheDocument();
});

test('granting roles to a principal saves the bindings and keeps the others', async () => {
  const backend = startWithPolicy();
  renderConsole('/iam-admin/iam?project=my-project');
  const newcomer = 'serviceAccount:deployer@my-project.iam.gserviceaccount.com';

  await userEvent.click(await screen.findByRole('button', { name: 'Grant access' }));
  await userEvent.type(screen.getByLabelText(/Principal/), newcomer);
  for (const title of ['Owner', 'Service Account Admin']) {
    await userEvent.click(screen.getByLabelText('Roles'));
    await userEvent.click(await screen.findByRole('option', { name: title }));
  }
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));

  const row = await rowOf('Access by principal', newcomer);
  expect(row.getByText('Owner')).toBeInTheDocument();
  expect(row.getByText('Service Account Admin')).toBeInTheDocument();
  expect(backend.policies['my-project']?.bindings).toEqual([
    { role: 'roles/owner', members: [ADA, ADMINS, newcomer] },
    { role: 'roles/viewer', members: [BUILDER, GUEST, ADA] },
    { role: 'roles/iam.serviceAccountAdmin', members: [newcomer] },
  ]);
});

test('a malformed principal is explained and not submitted', async () => {
  const backend = startWithPolicy();
  renderConsole('/iam-admin/iam?project=my-project');

  await userEvent.click(await screen.findByRole('button', { name: 'Grant access' }));
  const field = screen.getByLabelText(/Principal/);
  await userEvent.type(field, 'ada@example.com');
  await userEvent.click(screen.getByLabelText('Roles'));
  await userEvent.click(await screen.findByRole('option', { name: 'Viewer' }));

  expect(field).toBeInvalid();
  expect(screen.getByText(/Use serviceAccount:<email>, user:<email>, group:<email>, domain:<domain>/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  await userEvent.type(field, '{Enter}');
  expect(backend.sent('POST', SET_POLICY)).toHaveLength(0);
});

test('revoking the only role of a principal removes it from the view', async () => {
  const backend = startWithPolicy();
  renderConsole('/iam-admin/iam?project=my-project');

  await userEvent.click(await screen.findByRole('button', { name: `Remove roles/viewer from ${GUEST}` }));
  expect(await screen.findByText(/Remove the role/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Remove' }));

  await waitFor(() => expect(screen.queryByText(GUEST)).not.toBeInTheDocument());
  expect(backend.policies['my-project']?.bindings).toEqual([
    { role: 'roles/owner', members: [ADA, ADMINS] },
    { role: 'roles/viewer', members: [BUILDER, ADA] },
  ]);
});

test('a change made by someone else in the meantime is kept when saving', async () => {
  const backend = startWithPolicy();
  renderConsole('/iam-admin/iam?project=my-project');
  await screen.findByRole('button', { name: `Remove roles/viewer from ${GUEST}` });
  backend.failNext('POST', SET_POLICY, conflict());
  const original = backend.policies['my-project']!;
  const someoneElse = 'group:auditors@example.com';

  await userEvent.click(screen.getByRole('button', { name: `Remove roles/viewer from ${GUEST}` }));
  backend.policies['my-project'] = {
    ...original,
    etag: 'v2',
    bindings: [...original.bindings!, { role: 'roles/iam.serviceAccountAdmin', members: [someoneElse] }],
  };
  await userEvent.click(await screen.findByRole('button', { name: 'Remove' }));

  expect(await screen.findByText(someoneElse)).toBeInTheDocument();
  expect(screen.queryByText(GUEST)).not.toBeInTheDocument();
  expect(backend.sent('POST', SET_POLICY)).toHaveLength(2);
});

test('a conflict that cannot be resolved is reported and nothing is overwritten', async () => {
  const backend = startWithPolicy();
  renderConsole('/iam-admin/iam?project=my-project');
  backend.failNext('POST', SET_POLICY, conflict());
  backend.failNext('POST', SET_POLICY, conflict());

  await userEvent.click(await screen.findByRole('button', { name: `Remove roles/viewer from ${GUEST}` }));
  await userEvent.click(await screen.findByRole('button', { name: 'Remove' }));

  expect(await screen.findByText('the policy changed since it was read')).toBeInTheDocument();
  expect(backend.policies['my-project']?.etag).toBe('v1');
});

test('a person without access to the policy sees which permission is missing', async () => {
  const backend = startBackend();
  backend.projects = [project('my-project')];
  renderConsole('/iam-admin/iam?project=my-project');

  expect(await screen.findByText('You do not have permission to view this page')).toBeInTheDocument();
  expect(screen.getByText('resourcemanager.projects.getIamPolicy')).toBeInTheDocument();
});
