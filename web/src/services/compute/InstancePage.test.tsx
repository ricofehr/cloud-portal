import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { address as staticAddress, apiError, type Backend, instance, LINK, project, startBackend } from '../../test/backend';
import { renderConsole } from '../../test/render';

const PAGE = '/compute/instances/us-central1-a/web-1?project=my-project';
const INSTANCE = '/api/compute/v1/projects/my-project/zones/us-central1-a/instances/web-1';
const address = () => screen.getByTestId('address').textContent;

function startWithInstance(overrides: Parameters<typeof instance>[3] = {}): Backend {
  const backend = startBackend();
  backend.projects = [project('my-project')];
  backend.instances['my-project'] = [instance('my-project', 'us-central1-a', 'web-1', overrides)];
  backend.disks['my-project'] = [];
  backend.addresses['my-project'] = [];
  return backend;
}

const detailsOf = async () => within(await screen.findByRole('table', { name: 'Instance details' }));
const status = async () => (await detailsOf()).getByRole('row', { name: /^Status/ });

test('the details of an instance are shown', async () => {
  startWithInstance({
    tags: { items: ['http'], fingerprint: 'tags-fp-0' },
    labels: { env: 'dev' },
    metadata: {
      items: [
        { key: 'startup-script', value: 'secret-looking-value' },
        { key: 'custom', value: 'x' },
      ],
      fingerprint: 'metadata-fp-0',
    },
  });
  renderConsole(PAGE);

  const details = await detailsOf();
  expect(screen.getByRole('heading', { name: 'web-1' })).toBeInTheDocument();
  expect(details.getByRole('row', { name: /^Status RUNNING/ })).toBeInTheDocument();
  expect(details.getByRole('row', { name: /^Zone us-central1-a/ })).toBeInTheDocument();
  expect(details.getByRole('row', { name: /^Machine type e2-small/ })).toBeInTheDocument();
  expect(details.getByRole('row', { name: /^Internal IP 10\.128\.0\.2/ })).toBeInTheDocument();
  expect(details.getByRole('row', { name: /^External IP None/ })).toBeInTheDocument();
  expect(details.getByRole('row', { name: /^Network default/ })).toBeInTheDocument();
  expect(details.getByRole('link', { name: 'default' })).toHaveAttribute('href', '/networking/networks/default?project=my-project');
  expect(details.getByRole('row', { name: /^Subnetwork default/ })).toBeInTheDocument();
  expect(details.getByRole('row', { name: /^Network tags http/ })).toBeInTheDocument();
  expect(details.getByRole('row', { name: /^Labels env: dev/ })).toBeInTheDocument();
  expect(details.getByRole('row', { name: /^Metadata keys startup-script custom/ })).toBeInTheDocument();
  expect(details.getByRole('row', { name: /^Created 2026-12-01T10:00:00Z/ })).toBeInTheDocument();
  expect(screen.queryByText('secret-looking-value')).not.toBeInTheDocument();
  expect(await screen.findByRole('table', { name: 'Disks of the instance' })).toBeInTheDocument();
});

test('an instance that no longer exists is reported as not found', async () => {
  startWithInstance();
  renderConsole('/compute/instances/us-central1-a/gone?project=my-project');

  expect(await screen.findByText(/The instance gone was not found in zone us-central1-a/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Back to the VM instances' })).toHaveAttribute(
    'href',
    '/compute/instances?project=my-project',
  );
});

test('only the power actions that apply to the status are offered', async () => {
  startWithInstance({ status: 'TERMINATED' });
  renderConsole(PAGE);

  expect(await screen.findByRole('button', { name: 'Start' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Reset' })).not.toBeInTheDocument();
});

test('a stopped instance is started and shows its new status', async () => {
  const backend = startWithInstance({ status: 'TERMINATED' });
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Start' }));

  expect(await screen.findByText('Starting instance web-1 succeeded')).toBeInTheDocument();
  await waitFor(async () => expect(await status()).toHaveTextContent('RUNNING'));
  expect(backend.sent('POST', `${INSTANCE}/start`)).toHaveLength(1);
});

test('stopping an instance asks for confirmation, follows the operation and shows TERMINATED', async () => {
  const backend = startWithInstance();
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Stop' }));
  expect(backend.sent('POST', `${INSTANCE}/stop`)).toHaveLength(0);
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Stop' }));

  expect(await screen.findByText('Stopping instance web-1 succeeded')).toBeInTheDocument();
  await waitFor(async () => expect(await status()).toHaveTextContent('TERMINATED'));
  expect(await screen.findByRole('button', { name: 'Start' })).toBeInTheDocument();
});

test('resetting asks for confirmation and warns that the guest restarts without shutting down', async () => {
  const backend = startWithInstance();
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Reset' }));
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByText(/restarts without shutting down/)).toBeInTheDocument();
  await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
  expect(backend.sent('POST', `${INSTANCE}/reset`)).toHaveLength(0);

  await userEvent.click(screen.getByRole('button', { name: 'Reset' }));
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Reset' }));
  expect(await screen.findByText('Resetting instance web-1 succeeded')).toBeInTheDocument();
  expect(backend.sent('POST', `${INSTANCE}/reset`)).toHaveLength(1);
});

test('deleting needs the name typed, follows the operation and returns to the list without the instance', async () => {
  const backend = startWithInstance();
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByRole('button', { name: 'Delete' })).toBeDisabled();
  await userEvent.type(dialog.getByLabelText('Type web-1 to confirm'), 'web-1');
  await userEvent.click(dialog.getByRole('button', { name: 'Delete' }));

  await waitFor(() => expect(address()).toBe('/compute/instances?project=my-project'));
  expect(await screen.findByText('Deleting instance web-1 succeeded')).toBeInTheDocument();
  expect(await screen.findByText(/This project has no VM instance/)).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'web-1' })).not.toBeInTheDocument();
  expect(backend.sent('DELETE', INSTANCE)).toHaveLength(1);
});

test('a network tag is added and shown once the operation is done', async () => {
  const backend = startWithInstance();
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Edit tags' }));
  await userEvent.type(screen.getByLabelText('Network tags'), 'http');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));

  expect(await screen.findByText('Updating the network tags of web-1 succeeded')).toBeInTheDocument();
  expect(await (await detailsOf()).findByRole('row', { name: /^Network tags http/ })).toBeInTheDocument();
  expect(backend.sent('POST', `${INSTANCE}/setTags`)[0]?.body).toEqual({ items: ['http'], fingerprint: 'tags-fp-0' });
});

test('labels are replaced with the fingerprint the page read', async () => {
  const backend = startWithInstance({ labels: { env: 'dev' } });
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Edit labels' }));
  await userEvent.click(screen.getByRole('button', { name: 'Add label' }));
  await userEvent.type(screen.getByLabelText('Label 2 key'), 'team');
  await userEvent.type(screen.getByLabelText('Label 2 value'), 'web');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));

  expect(await (await detailsOf()).findByRole('row', { name: /^Labels env: dev team: web/ })).toBeInTheDocument();
  expect(backend.sent('POST', `${INSTANCE}/setLabels`)[0]?.body).toEqual({
    labels: { env: 'dev', team: 'web' },
    labelFingerprint: 'labels-fp-0',
  });
});

test('an instance changed meanwhile is reloaded, the edit stays open and the next save replaces the new value', async () => {
  const backend = startWithInstance({ labels: { env: 'dev' } });
  renderConsole(PAGE);
  await userEvent.click(await screen.findByRole('button', { name: 'Edit labels' }));
  await userEvent.click(screen.getByRole('button', { name: 'Add label' }));
  await userEvent.type(screen.getByLabelText('Label 2 key'), 'team');
  await userEvent.type(screen.getByLabelText('Label 2 value'), 'web');
  Object.assign(backend.instances['my-project']![0]!, { labels: { owner: 'bob' }, labelFingerprint: 'labels-fp-other' });

  await userEvent.click(screen.getByRole('button', { name: 'Save' }));

  const dialog = within(await screen.findByRole('dialog'));
  expect(await dialog.findByText(/This instance changed meanwhile and has been reloaded/)).toBeInTheDocument();
  expect(dialog.getByLabelText('Label 2 key')).toHaveValue('team');
  await waitFor(() => expect(backend.sent('GET', INSTANCE)).toHaveLength(2));
  const behind = within(await screen.findByRole('table', { name: 'Instance details', hidden: true }));
  expect(await behind.findByRole('row', { name: /^Labels owner: bob/, hidden: true })).toBeInTheDocument();

  await userEvent.click(dialog.getByRole('button', { name: 'Save' }));

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(backend.sent('POST', `${INSTANCE}/setLabels`)).toHaveLength(2);
  expect(backend.sent('POST', `${INSTANCE}/setLabels`)[1]?.body).toEqual({
    labels: { env: 'dev', team: 'web' },
    labelFingerprint: 'labels-fp-other',
  });
});

test('the metadata dialog states that changes apply at the next boot and keeps the other keys', async () => {
  const backend = startWithInstance({
    metadata: { items: [{ key: 'custom', value: 'x' }], fingerprint: 'metadata-fp-0' },
  });
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Edit metadata' }));
  expect(screen.getByText(/apply at the next boot/)).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText('Startup script'), 'echo hi');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));

  expect(await screen.findByText(/Updating the metadata of web-1; it applies at the next boot succeeded/)).toBeInTheDocument();
  expect(backend.sent('POST', `${INSTANCE}/setMetadata`)[0]?.body).toEqual({
    items: [
      { key: 'custom', value: 'x' },
      { key: 'startup-script', value: 'echo hi' },
    ],
    fingerprint: 'metadata-fp-0',
  });
});

const INSTANCE_LINK = `${LINK}/projects/my-project/zones/us-central1-a/instances/web-1`;
const externalIp = async () => (await detailsOf()).getByRole('row', { name: /^External IP/ });
const withAccess = (natIP?: string) => ({
  networkInterfaces: [
    {
      network: `${LINK}/projects/my-project/global/networks/default`,
      subnetwork: `${LINK}/projects/my-project/regions/us-central1/subnetworks/default`,
      networkIP: '10.128.0.2',
      accessConfigs: [{ name: 'External NAT', type: 'ONE_TO_ONE_NAT', natIP }],
    },
  ],
});

test('the external IP row shows the address of the access configuration and offers to remove it', async () => {
  startWithInstance(withAccess('203.0.113.7'));
  renderConsole(PAGE);

  expect(await externalIp()).toHaveTextContent('203.0.113.7');
  expect(screen.getByRole('button', { name: 'Remove the external IP' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Add an external IP' })).not.toBeInTheDocument();
});

test('the external IP row reads Allocating while the platform has not given an address yet', async () => {
  startWithInstance(withAccess());
  renderConsole(PAGE);

  expect(await externalIp()).toHaveTextContent('Allocating');
});

test('the external IP row says an ephemeral address comes at start when the instance is not running', async () => {
  startWithInstance({ ...withAccess(), status: 'TERMINATED' });
  renderConsole(PAGE);

  expect(await externalIp()).toHaveTextContent('Ephemeral, assigned at start');
});

test('an ephemeral external IP is added and the allocated address shown once the operation is done', async () => {
  const backend = startWithInstance();
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Add an external IP' }));
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByRole('combobox', { name: /^External IP/ })).toHaveTextContent('Ephemeral');
  await userEvent.click(dialog.getByRole('button', { name: 'Add' }));

  expect(await screen.findByText('Adding an external IP to instance web-1 succeeded')).toBeInTheDocument();
  await waitFor(async () => expect(await externalIp()).toHaveTextContent(/203\.0\.113\.\d+/));
  expect(backend.sent('POST', `${INSTANCE}/addAccessConfig`)[0]?.body).toEqual({ name: 'External NAT', type: 'ONE_TO_ONE_NAT' });
  expect(screen.getByRole('button', { name: 'Remove the external IP' })).toBeInTheDocument();
});

test('a reserved address of the instance region is added and is then in use by the instance', async () => {
  const backend = startWithInstance();
  backend.addresses['my-project'] = [
    staticAddress('my-project', 'us-central1', 'web-ip', { address: '203.0.113.10' }),
    staticAddress('my-project', 'europe-west1', 'eu-ip', { address: '203.0.113.12' }),
  ];
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Add an external IP' }));
  const dialog = within(await screen.findByRole('dialog'));
  await userEvent.click(dialog.getByRole('combobox', { name: /^External IP/ }));
  expect(await screen.findByRole('option', { name: 'web-ip (203.0.113.10)' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: /eu-ip/ })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('option', { name: 'web-ip (203.0.113.10)' }));
  await userEvent.click(dialog.getByRole('button', { name: 'Add' }));

  expect(await screen.findByText('Adding an external IP to instance web-1 succeeded')).toBeInTheDocument();
  await waitFor(async () => expect(await externalIp()).toHaveTextContent('203.0.113.10'));
  expect(backend.sent('POST', `${INSTANCE}/addAccessConfig`)[0]?.body).toEqual({
    name: 'External NAT',
    type: 'ONE_TO_ONE_NAT',
    natIP: '203.0.113.10',
  });
  const used = backend.addresses['my-project'][0];
  expect(used?.status).toBe('IN_USE');
  expect(used?.users).toEqual([INSTANCE_LINK]);
});

test('removing the external IP asks for confirmation, then shows none and frees the static address', async () => {
  const backend = startWithInstance(withAccess('203.0.113.10'));
  backend.addresses['my-project'] = [
    staticAddress('my-project', 'us-central1', 'web-ip', { address: '203.0.113.10', status: 'IN_USE', users: [INSTANCE_LINK] }),
  ];
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Remove the external IP' }));
  expect(backend.sent('POST', `${INSTANCE}/deleteAccessConfig`)).toHaveLength(0);
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' }));

  expect(await screen.findByText('Removing the external IP of instance web-1 succeeded')).toBeInTheDocument();
  await waitFor(async () => expect(await externalIp()).toHaveTextContent('None'));
  expect(backend.sent('POST', `${INSTANCE}/deleteAccessConfig`)).toHaveLength(1);
  expect(backend.addresses['my-project']?.[0]).toMatchObject({ status: 'RESERVED', users: [] });
  expect(screen.getByRole('button', { name: 'Add an external IP' })).toBeInTheDocument();
});

test('reserved addresses that cannot be listed are explained in the external IP field', async () => {
  const backend = startWithInstance();
  delete backend.addresses['my-project'];
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Add an external IP' }));
  const dialog = within(await screen.findByRole('dialog'));
  expect(await dialog.findByText(/Reserved addresses could not be listed: .*compute\.addresses\.list/)).toBeInTheDocument();
});

test('a refusal of the platform is shown and the instance keeps no external IP', async () => {
  const backend = startWithInstance();
  backend.failNext(
    'POST',
    `${INSTANCE}/addAccessConfig`,
    apiError(403, 'QUOTA_EXCEEDED', 'Quota "IN_USE_ADDRESSES" exceeded. Limit: 1.0 in region us-central1.'),
  );
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Add an external IP' }));
  const dialog = within(await screen.findByRole('dialog'));
  await userEvent.click(dialog.getByRole('button', { name: 'Add' }));

  expect(await dialog.findByText(/Quota "IN_USE_ADDRESSES" exceeded/)).toBeInTheDocument();
  await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(await externalIp()).toHaveTextContent('None');
  expect(backend.instances['my-project']![0]!.networkInterfaces![0]!.accessConfigs).toBeUndefined();
});
