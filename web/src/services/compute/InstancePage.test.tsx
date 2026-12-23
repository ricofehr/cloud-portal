import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { type Backend, instance, project, startBackend } from '../../test/backend';
import { renderConsole } from '../../test/render';

const PAGE = '/compute/instances/us-central1-a/web-1?project=my-project';
const INSTANCE = '/api/compute/v1/projects/my-project/zones/us-central1-a/instances/web-1';
const address = () => screen.getByTestId('address').textContent;

function startWithInstance(overrides: Parameters<typeof instance>[3] = {}): Backend {
  const backend = startBackend();
  backend.projects = [project('my-project')];
  backend.instances['my-project'] = [instance('my-project', 'us-central1-a', 'web-1', overrides)];
  backend.disks['my-project'] = [];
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
