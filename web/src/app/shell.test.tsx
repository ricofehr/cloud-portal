import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { redirectTo } from '../api/navigation';
import { apiError, project, serviceAccount, signInRequired, startBackend } from '../test/backend';
import { renderConsole, renderInShell } from '../test/render';
import { ErrorBoundary } from './ErrorBoundary';

const address = () => screen.getByTestId('address').textContent;

test('the navigation menu shows the registered service areas and nothing else', async () => {
  startBackend();
  renderConsole('/');

  await userEvent.click(screen.getByRole('button', { name: 'Navigation menu' }));

  const navigation = await screen.findByRole('navigation', { name: 'Services' });
  expect(within(navigation).getByText('IAM & Admin')).toBeInTheDocument();
  expect(within(navigation).getByText('Compute Engine')).toBeInTheDocument();
  expect(within(navigation).getByText('VPC network')).toBeInTheDocument();
  expect(within(navigation).getAllByRole('link').map((link) => link.textContent)).toEqual([
    'IAM',
    'Service Accounts',
    'Roles',
    'Manage Resources',
    'VM instances',
    'Disks',
    'Images',
    'VPC networks',
    'Firewall',
    'Cloud NAT',
    'IP addresses',
  ]);
});

test('the top bar shows who is signed in and signs them out', async () => {
  const backend = startBackend();
  renderConsole('/');

  expect(await screen.findByText('Ada Lovelace')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));

  await waitFor(() => expect(redirectTo).toHaveBeenCalledWith('https://idp.example.com/logout'));
  expect(backend.sent('POST', '/auth/logout')[0]?.headers.get('X-Requested-With')).toBe('portal');
});

test('selecting another project reloads the page for it', async () => {
  const backend = startBackend();
  backend.projects = [project('first-project'), project('second-project')];
  backend.accounts = {
    'first-project': [serviceAccount('builder', 'first-project')],
    'second-project': [serviceAccount('deployer', 'second-project')],
  };
  renderConsole('/iam-admin/serviceaccounts?project=first-project');
  expect(await screen.findByText('builder@first-project.iam.gserviceaccount.com')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Current project: first-project' }));
  await userEvent.click(await screen.findByRole('button', { name: /second-project/ }));

  expect(await screen.findByText('deployer@second-project.iam.gserviceaccount.com')).toBeInTheDocument();
  expect(screen.queryByText('builder@first-project.iam.gserviceaccount.com')).not.toBeInTheDocument();
  expect(address()).toBe('/iam-admin/serviceaccounts?project=second-project');
  expect(await screen.findByRole('button', { name: 'Current project: second-project' })).toBeInTheDocument();
});

test('an address naming a project makes it the current one', async () => {
  const backend = startBackend();
  backend.projects = [project('first-project'), project('shared-project')];
  backend.accounts = { 'shared-project': [serviceAccount('runner', 'shared-project')] };
  localStorage.setItem('cloud-portal.project', 'first-project');

  renderConsole('/iam-admin/serviceaccounts?project=shared-project');

  expect(await screen.findByText('runner@shared-project.iam.gserviceaccount.com')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Current project: shared-project' })).toBeInTheDocument();
});

test('the last selected project is restored when the address names none', async () => {
  const backend = startBackend();
  backend.projects = [project('first-project')];
  backend.accounts = { 'first-project': [serviceAccount('builder', 'first-project')] };
  localStorage.setItem('cloud-portal.project', 'first-project');

  renderConsole('/iam-admin/serviceaccounts');

  expect(await screen.findByText('builder@first-project.iam.gserviceaccount.com')).toBeInTheDocument();
  expect(address()).toBe('/iam-admin/serviceaccounts?project=first-project');
});

test('a project-level page asks for a project when the person has none', async () => {
  startBackend();
  renderConsole('/iam-admin/iam');

  expect(await screen.findByText('Select a project', { selector: '.MuiAlertTitle-root' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'create a project' })).toHaveAttribute('href', '/cloud-resource-manager');
  expect(screen.queryByRole('alert', { name: /permission/i })).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Select a project' }));
  expect(await screen.findByText('You have no project yet. Create one to get started.')).toBeInTheDocument();
});

test('a denied listing names the missing permission and leaves the console usable', async () => {
  const backend = startBackend();
  backend.projects = [project('locked-project')];
  renderConsole('/iam-admin/serviceaccounts?project=locked-project');

  expect(await screen.findByText('You do not have permission to view this page')).toBeInTheDocument();
  expect(screen.getByText('iam.serviceAccounts.list')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Navigation menu' }));
  await userEvent.click(await screen.findByRole('link', { name: 'Roles' }));
  expect(await screen.findByRole('link', { name: 'Owner' })).toBeInTheDocument();
});

test('a failure that is not a permission error shows the platform message', async () => {
  const backend = startBackend();
  backend.failNext('GET', '/api/iam/v1/roles', apiError(503, 'UNAVAILABLE', 'the platform is restarting'));
  renderConsole('/iam-admin/roles');

  expect(await screen.findByText('the platform is restarting')).toBeInTheDocument();
  expect(screen.queryByText('You do not have permission to view this page')).not.toBeInTheDocument();
});

test('a request answered with an authentication error sends the person to sign-in and back', async () => {
  const backend = startBackend();
  backend.failNext('GET', '/api/iam/v1/roles', signInRequired());
  window.history.pushState({}, '', '/iam-admin/roles?project=my-project');

  renderConsole('/iam-admin/roles?project=my-project');

  await waitFor(() =>
    expect(redirectTo).toHaveBeenCalledWith('/auth/login?return_to=%2Fiam-admin%2Froles%3Fproject%3Dmy-project'),
  );
});

test('a page that fails to display is contained by the error boundary', () => {
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const Broken = () => {
    throw new Error('the page broke');
  };

  renderInShell(
    <>
      <p>the shell</p>
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>
    </>,
  );

  expect(screen.getByText('This page failed to display')).toBeInTheDocument();
  expect(screen.getByText('the page broke')).toBeInTheDocument();
  expect(screen.getByText('the shell')).toBeInTheDocument();
  consoleError.mockRestore();
});

test.each(['..', '../other', 'Not_A_Project', 'a'])('an address naming "%s" as project has no current project', async (named) => {
  const backend = startBackend();
  renderConsole(`/iam-admin/iam?project=${encodeURIComponent(named)}`);

  expect(await screen.findByText('Select a project', { selector: '.MuiAlertTitle-root' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Select a project' })).toBeInTheDocument();
  await screen.findByText('Ada Lovelace');
  expect(backend.requests.filter(({ path }) => path.includes(':getIamPolicy'))).toHaveLength(0);
});
