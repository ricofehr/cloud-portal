import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { address, apiError, type Backend, instance, LINK, project, startBackend } from '../../test/backend';
import { renderConsole } from '../../test/render';

const PAGE = '/networking/addresses?project=my-project';
const AGGREGATED = '/api/compute/v1/projects/my-project/aggregated/addresses';
const ADDRESSES = '/api/compute/v1/projects/my-project/regions/us-central1/addresses';
const instanceLink = (name: string) => `${LINK}/projects/my-project/zones/us-central1-a/instances/${name}`;

function startWithAddresses(): Backend {
  const backend = startBackend();
  backend.projects = [project('my-project'), project('other-project')];
  backend.addresses['my-project'] = [address('my-project', 'us-central1', 'web-ip', { labels: { env: 'dev' } })];
  return backend;
}

const rowOf = async (name: string) => within((await screen.findByRole('cell', { name })).closest('tr')!);

async function choose(label: RegExp, option: string) {
  await userEvent.click(screen.getByRole('combobox', { name: label }));
  await userEvent.click(await screen.findByRole('option', { name: option }));
}

async function openReserveDialog() {
  await userEvent.click(await screen.findByRole('button', { name: 'Reserve external static IP address' }));
  return within(await screen.findByRole('dialog'));
}

test('addresses of every region are listed across result pages with their fields', async () => {
  const backend = startWithAddresses();
  backend.pageSize = 1;
  backend.addresses['my-project'] = [
    address('my-project', 'us-central1', 'web-ip', { labels: { env: 'dev' } }),
    address('my-project', 'us-central1', 'pending-ip', { address: undefined, status: 'RESERVING' }),
    address('my-project', 'europe-west1', 'eu-ip', { address: '203.0.113.20' }),
  ];
  renderConsole(PAGE);

  const web = await rowOf('web-ip');
  expect(web.getByText('203.0.113.10')).toBeInTheDocument();
  expect(web.getByText('us-central1')).toBeInTheDocument();
  expect(web.getByText('Reserved')).toBeInTheDocument();
  expect(web.getByText('env: dev')).toBeInTheDocument();
  const pending = await rowOf('pending-ip');
  expect(pending.getAllByText('Reserving')).toHaveLength(2);
  const european = await rowOf('eu-ip');
  expect(european.getByText('203.0.113.20')).toBeInTheDocument();
  expect(european.getByText('europe-west1')).toBeInTheDocument();
  expect(backend.sent('GET', AGGREGATED).length).toBeGreaterThanOrEqual(2);
});

test('an address in use is listed as in use and links to its instance', async () => {
  const backend = startWithAddresses();
  backend.addresses['my-project'] = [
    address('my-project', 'us-central1', 'web-ip', { status: 'IN_USE', users: [instanceLink('web-1')] }),
  ];
  renderConsole(PAGE);

  const row = await rowOf('web-ip');
  expect(row.getByText('In use')).toBeInTheDocument();
  expect(row.getByRole('link', { name: 'web-1' })).toHaveAttribute(
    'href',
    '/compute/instances/us-central1-a/web-1?project=my-project',
  );
});

test('a project without address says so and offers to reserve one', async () => {
  const backend = startWithAddresses();
  backend.addresses['my-project'] = [];
  renderConsole(PAGE);

  expect(await screen.findByText(/No static IP address in this project yet. Reserve one/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Reserve external static IP address' })).toBeEnabled();
});

test('a project whose addresses cannot be listed shows the platform message', async () => {
  startBackend().projects = [project('my-project')];
  renderConsole(PAGE);

  expect(await screen.findByText('You do not have permission to view this page')).toBeInTheDocument();
});

test('switching project lists the addresses of the new project', async () => {
  const backend = startWithAddresses();
  backend.addresses['other-project'] = [address('other-project', 'europe-west1', 'other-ip')];
  renderConsole(PAGE);
  await rowOf('web-ip');

  await userEvent.click(screen.getByRole('button', { name: 'Current project: my-project' }));
  await userEvent.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: /other-project/ }));

  await rowOf('other-ip');
  expect(screen.queryByRole('cell', { name: 'web-ip' })).not.toBeInTheDocument();
});

test('an address is reserved with its region, description and labels and listed with its IP', async () => {
  const backend = startWithAddresses();
  renderConsole(PAGE);

  const dialog = await openReserveDialog();
  await userEvent.type(dialog.getByLabelText(/^Name/), 'api-ip');
  await choose(/^Region/, 'us-central1');
  await userEvent.type(dialog.getByLabelText(/^Description/), 'Front door');
  await userEvent.click(dialog.getByRole('button', { name: 'Add label' }));
  await userEvent.type(dialog.getByLabelText('Label 1 key'), 'env');
  await userEvent.type(dialog.getByLabelText('Label 1 value'), 'prod');
  await userEvent.click(dialog.getByRole('button', { name: 'Reserve' }));

  expect(await screen.findByText('Reserving address api-ip succeeded')).toBeInTheDocument();
  const row = await rowOf('api-ip');
  expect(row.getByText(/^203\.0\.113\.\d+$/)).toBeInTheDocument();
  expect(row.getByText('env: prod')).toBeInTheDocument();
  expect(backend.sent('POST', ADDRESSES)[0]?.body).toEqual({
    name: 'api-ip',
    description: 'Front door',
    labels: { env: 'prod' },
  });
});

test('a name that breaks the rules is explained and not submitted', async () => {
  const backend = startWithAddresses();
  renderConsole(PAGE);

  const dialog = await openReserveDialog();
  await userEvent.type(dialog.getByLabelText(/^Name/), 'Bad_Name-');
  await choose(/^Region/, 'us-central1');

  expect(dialog.getByLabelText(/^Name/)).toBeInvalid();
  expect(dialog.getByText(/lowercase letters, digits and hyphens, starting with a letter/)).toBeInTheDocument();
  expect(dialog.getByRole('button', { name: 'Reserve' })).toBeDisabled();
  expect(backend.sent('POST', ADDRESSES)).toHaveLength(0);
});

test('a refused reservation keeps the form open with the input and the platform message', async () => {
  const backend = startWithAddresses();
  backend.failNext('POST', ADDRESSES, apiError(403, 'QUOTA_EXCEEDED', "Quota 'STATIC_ADDRESSES' exceeded. Limit: 1.0"));
  renderConsole(PAGE);

  const dialog = await openReserveDialog();
  await userEvent.type(dialog.getByLabelText(/^Name/), 'api-ip');
  await choose(/^Region/, 'us-central1');
  await userEvent.type(dialog.getByLabelText(/^Description/), 'Front door');
  await userEvent.click(dialog.getByRole('button', { name: 'Reserve' }));

  expect(await dialog.findByText("Quota 'STATIC_ADDRESSES' exceeded. Limit: 1.0")).toBeInTheDocument();
  expect(dialog.getByLabelText(/^Name/)).toHaveValue('api-ip');
  expect(dialog.getByRole('combobox', { name: /^Region/ })).toHaveTextContent('us-central1');
  expect(dialog.getByLabelText(/^Description/)).toHaveValue('Front door');
});

test('labels are saved with the fingerprint that was read and listed', async () => {
  const backend = startWithAddresses();
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Edit labels of web-ip' }));
  const dialog = within(await screen.findByRole('dialog'));
  await userEvent.clear(dialog.getByLabelText('Label 1 value'));
  await userEvent.type(dialog.getByLabelText('Label 1 value'), 'prod');
  await userEvent.click(dialog.getByRole('button', { name: 'Save' }));

  expect(await screen.findByText('Updating labels of address web-ip succeeded')).toBeInTheDocument();
  expect((await rowOf('web-ip')).getByText('env: prod')).toBeInTheDocument();
  expect(backend.sent('POST', `${ADDRESSES}/web-ip/setLabels`)[0]?.body).toEqual({
    labels: { env: 'prod' },
    labelFingerprint: 'address-fp-0',
  });
});

test('labels saved over a concurrent change keep the edit, reload the address and can be saved again', async () => {
  const backend = startWithAddresses();
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Edit labels of web-ip' }));
  const dialog = within(await screen.findByRole('dialog'));
  Object.assign(backend.addresses['my-project']![0]!, { labels: { env: 'dev', owner: 'ada' }, labelFingerprint: 'address-fp-9' });
  await userEvent.clear(dialog.getByLabelText('Label 1 value'));
  await userEvent.type(dialog.getByLabelText('Label 1 value'), 'prod');
  await userEvent.click(dialog.getByRole('button', { name: 'Save' }));

  expect(await dialog.findByText(/The address web-ip changed meanwhile/)).toBeInTheDocument();
  expect(dialog.getByLabelText('Label 1 value')).toHaveValue('prod');
  await waitFor(() => expect(backend.sent('GET', AGGREGATED).length).toBeGreaterThan(1));

  await userEvent.click(dialog.getByRole('button', { name: 'Save' }));

  expect(await screen.findByText('Updating labels of address web-ip succeeded')).toBeInTheDocument();
  expect(backend.sent('POST', `${ADDRESSES}/web-ip/setLabels`)[1]?.body).toEqual({
    labels: { env: 'prod' },
    labelFingerprint: 'address-fp-9',
  });
});

test('an unused address is released after confirmation and leaves the list', async () => {
  const backend = startWithAddresses();
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Release web-ip' }));
  expect(backend.sent('DELETE', `${ADDRESSES}/web-ip`)).toHaveLength(0);
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Release' }));

  expect(await screen.findByText('Releasing address web-ip succeeded')).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole('cell', { name: 'web-ip' })).not.toBeInTheDocument());
  expect(backend.sent('DELETE', `${ADDRESSES}/web-ip`)).toHaveLength(1);
});

test('releasing an address in use shows the platform refusal and the address stays listed', async () => {
  const backend = startWithAddresses();
  backend.instances['my-project'] = [instance('my-project', 'us-central1-a', 'web-1')];
  backend.addresses['my-project'] = [
    address('my-project', 'us-central1', 'web-ip', { status: 'IN_USE', users: [instanceLink('web-1')] }),
  ];
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Release web-ip' }));
  const dialog = within(await screen.findByRole('dialog'));
  await userEvent.click(dialog.getByRole('button', { name: 'Release' }));

  expect(await dialog.findByText(/The address resource 'web-ip' is already being used by 'web-1'/)).toBeInTheDocument();
  await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
  expect((await rowOf('web-ip')).getByText('In use')).toBeInTheDocument();
  expect(backend.addresses['my-project']).toHaveLength(1);
});
