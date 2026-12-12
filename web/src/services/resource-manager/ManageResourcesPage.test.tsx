import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { project, startBackend } from '../../test/backend';
import { renderConsole } from '../../test/render';
import { policyKey } from '../iam/policy';

const address = () => screen.getByTestId('address').textContent;
const projectRow = async (projectId: string) =>
  (await within(await screen.findByRole('table', { name: 'Projects' })).findAllByText(projectId))[0]!.closest('tr')!;

test('every project is listed across result pages with its fields', async () => {
  const backend = startBackend();
  backend.pageSize = 2;
  backend.projects = [
    project('alpha-project', { name: 'Alpha', projectNumber: '4242', labels: { env: 'dev' } }),
    project('beta-project'),
    project('gamma-project', { lifecycleState: 'DELETE_REQUESTED' }),
  ];
  renderConsole('/cloud-resource-manager');

  const alpha = within(await projectRow('alpha-project'));
  expect(alpha.getByText('Alpha')).toBeInTheDocument();
  expect(alpha.getByText('4242')).toBeInTheDocument();
  expect(alpha.getByText('env: dev')).toBeInTheDocument();
  expect(alpha.getByText('ACTIVE')).toBeInTheDocument();
  expect(await projectRow('beta-project')).toBeInTheDocument();
  expect(within(await projectRow('gamma-project')).getByText('DELETE_REQUESTED')).toBeInTheDocument();
  expect(backend.sent('GET', '/api/cloudresourcemanager/v1/projects').length).toBeGreaterThanOrEqual(2);
});

test('a created project appears in the list and in the project picker', async () => {
  const backend = startBackend();
  backend.operations['operations/create-new-project'] = { name: 'operations/create-new-project', done: true };
  renderConsole('/cloud-resource-manager');

  await userEvent.click(await screen.findByRole('button', { name: 'Create project' }));
  await userEvent.type(screen.getByLabelText(/Project ID/), 'new-project');
  await userEvent.type(screen.getByLabelText('Project name'), 'New project');
  await userEvent.click(screen.getByRole('button', { name: 'Add label' }));
  await userEvent.type(screen.getByLabelText('Label 1 key'), 'env');
  await userEvent.type(screen.getByLabelText('Label 1 value'), 'dev');
  await userEvent.click(screen.getByRole('button', { name: 'Create' }));

  expect(await screen.findByText('Creating project new-project succeeded')).toBeInTheDocument();
  expect(await projectRow('new-project')).toBeInTheDocument();
  expect(backend.sent('POST', '/api/cloudresourcemanager/v1/projects')[0]?.body).toEqual({
    projectId: 'new-project',
    name: 'New project',
    labels: { env: 'dev' },
  });

  await userEvent.click(screen.getByRole('button', { name: 'Select a project' }));
  await userEvent.click(await screen.findByRole('button', { name: /new-project/ }));
  await waitFor(() => expect(address()).toBe('/cloud-resource-manager?project=new-project'));
});

test('an id that breaks the rules is explained and not submitted', async () => {
  const backend = startBackend();
  renderConsole('/cloud-resource-manager');

  await userEvent.click(await screen.findByRole('button', { name: 'Create project' }));
  const field = screen.getByLabelText(/Project ID/);
  await userEvent.type(field, 'Bad_Id-');

  expect(field).toBeInvalid();
  expect(screen.getByText(/6 to 30 characters: lowercase letters, digits and hyphens/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled();
  await userEvent.type(field, '{Enter}');
  expect(backend.sent('POST', '/api/cloudresourcemanager/v1/projects')).toHaveLength(0);
});

test('an id already taken keeps the form open with the input and the platform message', async () => {
  const backend = startBackend();
  backend.projects = [project('taken-project')];
  renderConsole('/cloud-resource-manager');

  await userEvent.click(await screen.findByRole('button', { name: 'Create project' }));
  await userEvent.type(screen.getByLabelText(/Project ID/), 'taken-project');
  await userEvent.type(screen.getByLabelText('Project name'), 'Second try');
  await userEvent.click(screen.getByRole('button', { name: 'Create' }));

  expect(await screen.findByText('project "taken-project" already exists')).toBeInTheDocument();
  expect(screen.getByLabelText(/Project ID/)).toHaveValue('taken-project');
  expect(screen.getByLabelText('Project name')).toHaveValue('Second try');
});

test('changing labels saves them and leaves the other fields unchanged', async () => {
  const backend = startBackend();
  backend.projects = [project('alpha-project', { name: 'Alpha', labels: { env: 'dev', team: 'core' } })];
  renderConsole('/cloud-resource-manager');

  await userEvent.click(await screen.findByRole('button', { name: 'Edit alpha-project' }));
  expect(screen.getByLabelText(/Project ID/)).toBeDisabled();
  await userEvent.clear(screen.getByLabelText('Label 1 value'));
  await userEvent.type(screen.getByLabelText('Label 1 value'), 'prod');
  await userEvent.click(screen.getByRole('button', { name: 'Remove label 2' }));
  await userEvent.click(screen.getByRole('button', { name: 'Add label' }));
  await userEvent.type(screen.getByLabelText('Label 2 key'), 'owner');
  await userEvent.type(screen.getByLabelText('Label 2 value'), 'ada');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));

  const row = within(await projectRow('alpha-project'));
  expect(await row.findByText('env: prod')).toBeInTheDocument();
  expect(row.getByText('owner: ada')).toBeInTheDocument();
  expect(row.queryByText('team: core')).not.toBeInTheDocument();
  expect(row.getByText('Alpha')).toBeInTheDocument();
  expect(backend.sent('PUT', '/api/cloudresourcemanager/v1/projects/alpha-project')[0]?.body).toEqual({
    projectId: 'alpha-project',
    name: 'Alpha',
    labels: { env: 'prod', owner: 'ada' },
  });
});

test('a project is deleted once its id is typed, and leaves the list and the picker', async () => {
  const backend = startBackend();
  backend.projects = [project('alpha-project'), project('doomed-project')];
  renderConsole('/cloud-resource-manager?project=alpha-project');

  await userEvent.click(await screen.findByRole('button', { name: 'Delete doomed-project' }));
  expect(screen.getByText(/Everything the project owns is deleted with it/)).toBeInTheDocument();
  const confirm = screen.getByRole('button', { name: 'Delete' });
  expect(confirm).toBeDisabled();

  await userEvent.type(screen.getByLabelText('Type doomed-project to confirm'), 'doomed-projec');
  expect(confirm).toBeDisabled();
  expect(backend.sent('DELETE', '/api/cloudresourcemanager/v1/projects/doomed-project')).toHaveLength(0);

  await userEvent.type(screen.getByLabelText('Type doomed-project to confirm'), 't');
  await userEvent.click(confirm);

  await waitFor(() => expect(screen.queryByText('doomed-project')).not.toBeInTheDocument());
  expect(address()).toBe('/cloud-resource-manager?project=alpha-project');
  await userEvent.click(await screen.findByRole('button', { name: 'Current project: alpha-project' }));
  const picker = within(await screen.findByRole('dialog'));
  expect(picker.getByRole('button', { name: /alpha-project/ })).toBeInTheDocument();
  expect(picker.queryByRole('button', { name: /doomed-project/ })).not.toBeInTheDocument();
});

test('deleting the current project leaves the console without a current project', async () => {
  const backend = startBackend();
  backend.projects = [project('alpha-project'), project('doomed-project')];
  backend.policies = { 'doomed-project': { etag: 'v1' } };
  localStorage.setItem('cloud-portal.project', 'doomed-project');
  renderConsole('/cloud-resource-manager?project=doomed-project');

  await userEvent.click(await screen.findByRole('button', { name: 'Delete doomed-project' }));
  await userEvent.type(screen.getByLabelText('Type doomed-project to confirm'), 'doomed-project');
  await userEvent.click(screen.getByRole('button', { name: 'Delete' }));

  await waitFor(() => expect(address()).toBe('/cloud-resource-manager'));
  expect(await screen.findByRole('button', { name: 'Select a project' })).toBeInTheDocument();
  expect(localStorage.getItem('cloud-portal.project')).toBeNull();

  await userEvent.click(screen.getByRole('button', { name: 'Navigation menu' }));
  await userEvent.click(await screen.findByRole('link', { name: 'IAM' }));
  expect(await screen.findByText('Select a project', { selector: '.MuiAlertTitle-root' })).toBeInTheDocument();
});

test('a project being deleted cannot be edited, deleted or selected', async () => {
  const backend = startBackend();
  backend.projects = [project('leaving-project', { lifecycleState: 'DELETE_REQUESTED' })];
  renderConsole('/cloud-resource-manager');

  expect(await screen.findByRole('button', { name: 'Edit leaving-project' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Delete leaving-project' })).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: 'Select a project' }));
  expect(within(await screen.findByRole('dialog')).queryByRole('button', { name: /leaving-project/ })).not.toBeInTheDocument();
});

test('editing a project does not refetch the queries of a visited project', async () => {
  const backend = startBackend();
  backend.projects = [project('alpha-project', { name: 'Alpha' })];
  backend.policies['alpha-project'] = { etag: 'v1', bindings: [{ role: 'roles/owner', members: ['user:ada@example.com'] }] };
  const { queryClient } = renderConsole('/iam-admin/iam?project=alpha-project');
  expect(await screen.findByText('user:ada@example.com')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Navigation menu' }));
  await userEvent.click(await screen.findByRole('link', { name: 'Manage Resources' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Edit alpha-project' }));
  await userEvent.type(screen.getByLabelText('Project name'), ' renamed');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText('Alpha renamed')).toBeInTheDocument();

  expect(queryClient.getQueryState(policyKey('alpha-project'))?.isInvalidated).toBe(false);
  expect(backend.sent('POST', '/api/cloudresourcemanager/v1/projects/alpha-project:getIamPolicy')).toHaveLength(1);
});
