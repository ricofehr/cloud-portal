import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { apiError, type Backend, network, project, startBackend, subnetwork } from '../../test/backend';
import { renderConsole } from '../../test/render';

const PAGE = '/networking/networks?project=my-project';
const NETWORKS = '/api/compute/v1/projects/my-project/global/networks';

function startWithNetworks(): Backend {
  const backend = startBackend();
  backend.projects = [project('my-project'), project('other-project')];
  backend.networks['my-project'] = [network('default', { autoCreateSubnetworks: true }), network('net-b')];
  backend.subnetworks['my-project'] = [
    subnetwork('my-project', 'us-central1', 'default'),
    { ...subnetwork('my-project', 'europe-west1', 'default'), ipCidrRange: '10.132.0.0/20' },
  ];
  return backend;
}

const rowOf = async (name: string) => within((await screen.findByRole('link', { name })).closest('tr')!);

async function openCreateDialog() {
  await userEvent.click(await screen.findByRole('button', { name: 'Create VPC network' }));
  return within(await screen.findByRole('dialog'));
}

test('the networks are listed across result pages with their mode, subnetworks and regions', async () => {
  const backend = startWithNetworks();
  backend.pageSize = 1;
  renderConsole(PAGE);

  const auto = await rowOf('default');
  expect(auto.getByRole('link', { name: 'default' })).toHaveAttribute('href', '/networking/networks/default?project=my-project');
  expect(auto.getByText('Auto')).toBeInTheDocument();
  expect(await auto.findByText('europe-west1, us-central1')).toBeInTheDocument();
  expect(auto.getByRole('cell', { name: '2' })).toBeInTheDocument();
  const custom = await rowOf('net-b');
  expect(custom.getByText('Custom')).toBeInTheDocument();
  expect(custom.getByRole('cell', { name: '0' })).toBeInTheDocument();
  expect(custom.getByText('2026-12-01T09:00:00Z')).toBeInTheDocument();
  expect(backend.sent('GET', NETWORKS).length).toBeGreaterThanOrEqual(2);
  expect(backend.sent('GET', '/api/compute/v1/projects/my-project/aggregated/subnetworks').length).toBeGreaterThanOrEqual(2);
});

test('a project without network says that VM instances need one and offers to create it', async () => {
  const backend = startWithNetworks();
  backend.networks['my-project'] = [];
  backend.subnetworks['my-project'] = [];
  renderConsole(PAGE);

  expect(await screen.findByText(/This project has no VPC network yet\. VM instances need one/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Create VPC network' })).toBeEnabled();
});

test('switching project lists the networks of the new project', async () => {
  const backend = startWithNetworks();
  backend.networks['other-project'] = [network('other-net')];
  renderConsole(PAGE);
  await rowOf('net-b');

  await userEvent.click(screen.getByRole('button', { name: 'Current project: my-project' }));
  await userEvent.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: /other-project/ }));

  await rowOf('other-net');
  expect(screen.queryByRole('link', { name: 'net-b' })).not.toBeInTheDocument();
});

test('an auto mode network is listed with one subnetwork per region once created', async () => {
  const backend = startWithNetworks();
  renderConsole(PAGE);

  const dialog = await openCreateDialog();
  expect(dialog.getByRole('radio', { name: /^Automatic/ })).toBeChecked();
  await userEvent.type(dialog.getByLabelText(/^Name/), 'net-auto');
  await userEvent.type(dialog.getByLabelText(/^Description/), 'Shared network');
  await userEvent.click(dialog.getByRole('button', { name: 'Create' }));

  expect(await screen.findByText('Creating network net-auto succeeded')).toBeInTheDocument();
  const row = await rowOf('net-auto');
  expect(row.getByText('Auto')).toBeInTheDocument();
  expect(await row.findByText('europe-west1, us-central1')).toBeInTheDocument();
  expect(row.getByRole('cell', { name: '2' })).toBeInTheDocument();
  expect(backend.sent('POST', NETWORKS)[0]?.body).toEqual({
    name: 'net-auto',
    description: 'Shared network',
    autoCreateSubnetworks: true,
  });
});

test('a custom mode network is listed without subnetwork, which are added on its page', async () => {
  const backend = startWithNetworks();
  renderConsole(PAGE);

  const dialog = await openCreateDialog();
  await userEvent.type(dialog.getByLabelText(/^Name/), 'net-a');
  expect(dialog.queryByText(/add them on the network's page/)).not.toBeInTheDocument();
  await userEvent.click(dialog.getByRole('radio', { name: /^Custom/ }));
  expect(dialog.getByText(/created without subnetworks: add them on the network's page/)).toBeInTheDocument();
  await userEvent.click(dialog.getByRole('button', { name: 'Create' }));

  expect(await screen.findByText('Creating network net-a succeeded')).toBeInTheDocument();
  const row = await rowOf('net-a');
  expect(row.getByText('Custom')).toBeInTheDocument();
  expect(row.getByRole('cell', { name: '0' })).toBeInTheDocument();
  expect(backend.sent('POST', NETWORKS)[0]?.body).toEqual({ name: 'net-a', autoCreateSubnetworks: false });
});

test('a name that breaks the rules is explained and not submitted', async () => {
  const backend = startWithNetworks();
  renderConsole(PAGE);

  const dialog = await openCreateDialog();
  await userEvent.type(dialog.getByLabelText(/^Name/), 'Bad_Name-');

  expect(dialog.getByLabelText(/^Name/)).toBeInvalid();
  expect(dialog.getByText(/lowercase letters, digits and hyphens, starting with a letter/)).toBeInTheDocument();
  expect(dialog.getByRole('button', { name: 'Create' })).toBeDisabled();
  await userEvent.type(dialog.getByLabelText(/^Name/), '{Enter}');
  expect(backend.sent('POST', NETWORKS)).toHaveLength(0);
});

test('a refused creation keeps the form open with the input and the platform message', async () => {
  const backend = startWithNetworks();
  backend.failNext('POST', NETWORKS, apiError(403, 'QUOTA_EXCEEDED', 'Quota NETWORKS exceeded'));
  renderConsole(PAGE);

  const dialog = await openCreateDialog();
  await userEvent.type(dialog.getByLabelText(/^Name/), 'net-c');
  await userEvent.click(dialog.getByRole('radio', { name: /^Custom/ }));
  await userEvent.click(dialog.getByRole('button', { name: 'Create' }));

  expect(await dialog.findByText('Quota NETWORKS exceeded')).toBeInTheDocument();
  expect(dialog.getByLabelText(/^Name/)).toHaveValue('net-c');
  expect(dialog.getByRole('radio', { name: /^Custom/ })).toBeChecked();
  expect(backend.sent('POST', NETWORKS)).toHaveLength(1);
});

test('subnetworks that cannot be listed leave their columns blank rather than empty', async () => {
  const backend = startWithNetworks();
  backend.failNext('GET', '/api/compute/v1/projects/my-project/aggregated/subnetworks', apiError(403, 'PERMISSION_DENIED', 'permission "compute.subnetworks.list" denied on project "my-project"'));
  renderConsole(PAGE);

  expect(await screen.findByText(/compute\.subnetworks\.list/)).toBeInTheDocument();
  const row = await rowOf('default');
  expect(row.queryByText('0')).not.toBeInTheDocument();
  expect(row.queryByText('us-central1, europe-west1')).not.toBeInTheDocument();
});

test('a project whose networks cannot be listed shows the platform message', async () => {
  const backend = startBackend();
  backend.projects = [project('my-project')];
  renderConsole(PAGE);

  expect(await screen.findByText('You do not have permission to view this page')).toBeInTheDocument();
});
