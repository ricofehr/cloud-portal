import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { startBackend } from '../../test/backend';
import { renderConsole } from '../../test/render';

const roleLinks = () => within(screen.getByRole('table', { name: 'Roles' })).getAllByRole('link').map((link) => link.textContent);

test('the roles of the platform are listed across result pages without a project', async () => {
  const backend = startBackend();
  backend.pageSize = 2;
  renderConsole('/iam-admin/roles');

  expect(await screen.findByRole('link', { name: 'Service Account Admin' })).toBeInTheDocument();
  expect(roleLinks()).toEqual(['Owner', 'Viewer', 'Service Account Admin']);
});

test('roles are searchable by title and by name', async () => {
  startBackend();
  renderConsole('/iam-admin/roles');
  await screen.findByRole('link', { name: 'Owner' });
  const search = screen.getByLabelText('Search by title or name');

  await userEvent.type(search, 'account adm');
  expect(roleLinks()).toEqual(['Service Account Admin']);

  await userEvent.clear(search);
  await userEvent.type(search, 'roles/view');
  expect(roleLinks()).toEqual(['Viewer']);

  await userEvent.clear(search);
  await userEvent.type(search, 'nothing-like-this');
  expect(screen.getByText('No role matches the search.')).toBeInTheDocument();
});

test('opening a role shows its title, name, description and permissions', async () => {
  startBackend();
  renderConsole('/iam-admin/roles?project=my-project');

  await userEvent.click(await screen.findByRole('link', { name: 'Service Account Admin' }));

  expect(await screen.findByRole('heading', { name: 'Service Account Admin' })).toBeInTheDocument();
  expect(screen.getByText('roles/iam.serviceAccountAdmin')).toBeInTheDocument();
  expect(screen.getByText('Create and manage service accounts.')).toBeInTheDocument();
  expect(screen.getByText('2 assigned permissions')).toBeInTheDocument();
  const permissions = within(screen.getByRole('list', { name: 'Permissions' })).getAllByRole('listitem');
  expect(permissions.map((item) => item.textContent)).toEqual(['iam.serviceAccounts.create', 'iam.serviceAccounts.delete']);
  expect(screen.getByTestId('address')).toHaveTextContent('/iam-admin/roles/iam.serviceAccountAdmin?project=my-project');
});

test('a role the platform does not define shows the platform message', async () => {
  startBackend();
  renderConsole('/iam-admin/roles/missing');

  expect(await screen.findByText('role "roles/missing" not found')).toBeInTheDocument();
});
