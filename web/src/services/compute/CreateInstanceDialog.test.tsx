import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { address, apiError, type Backend, disk, image, LINK, project, startBackend, subnetwork } from '../../test/backend';
import { renderConsole } from '../../test/render';
import { RESOURCE_NAME_RULE } from './names';

const PAGE = '/compute/instances?project=my-project';
const INSERT = '/api/compute/v1/projects/my-project/zones/us-central1-a/instances';

function startWithProject(): Backend {
  const backend = startBackend();
  backend.projects = [project('my-project')];
  backend.instances['my-project'] = [];
  backend.subnetworks['my-project'] = [
    subnetwork('my-project', 'us-central1', 'default'),
    subnetwork('my-project', 'europe-west1', 'eu-sub', 'eu-net'),
  ];
  backend.images['debian-cloud'] = [image('debian-12-v1', 'debian-12', { diskSizeGb: '10' })];
  backend.images['ubuntu-os-cloud'] = [image('ubuntu-2404-v1', 'ubuntu-2404-lts', { diskSizeGb: '12' })];
  backend.disks['my-project'] = [
    disk('my-project', 'us-central1-a', 'root-1'),
    disk('my-project', 'us-central1-a', 'busy-1', { users: [`${LINK}/projects/my-project/zones/us-central1-a/instances/x`] }),
    disk('my-project', 'us-central1-a', 'creating-1', { status: 'CREATING' }),
    disk('my-project', 'europe-west1-b', 'eu-root'),
  ];
  backend.addresses['my-project'] = [
    address('my-project', 'us-central1', 'web-ip', { address: '203.0.113.10' }),
    address('my-project', 'us-central1', 'busy-ip', {
      address: '203.0.113.11',
      status: 'IN_USE',
      users: [`${LINK}/projects/my-project/zones/us-central1-a/instances/x`],
    }),
    address('my-project', 'europe-west1', 'eu-ip', { address: '203.0.113.12' }),
  ];
  return backend;
}

async function choose(label: RegExp, option: string) {
  await userEvent.click(screen.getByRole('combobox', { name: label }));
  await userEvent.click(await screen.findByRole('option', { name: option }));
}

async function openDialog() {
  await userEvent.click(await screen.findByRole('button', { name: 'Create instance' }));
  return within(await screen.findByRole('dialog'));
}

async function fillBasics(name: string, zone = 'us-central1-a') {
  await userEvent.type(screen.getByLabelText(/^Name/), name);
  await choose(/^Zone/, zone);
}

test('an instance is created from an image family, with tags and labels, and appears in the list', async () => {
  const backend = startWithProject();
  renderConsole(PAGE);
  await openDialog();

  await fillBasics('web-1');
  await choose(/^Machine type/, 'e2-standard-4 (4 vCPUs, 16 GB RAM)');
  await choose(/^Image project/, 'debian-cloud');
  await choose(/^Image$/, 'debian-12 (family)');
  await userEvent.clear(screen.getByLabelText(/^Boot disk size/));
  await userEvent.type(screen.getByLabelText(/^Boot disk size/), '20');
  await userEvent.type(screen.getByLabelText('Network tags'), 'http, https');
  await userEvent.click(screen.getByRole('button', { name: 'Add label' }));
  await userEvent.type(screen.getByLabelText('Label 1 key'), 'env');
  await userEvent.type(screen.getByLabelText('Label 1 value'), 'dev');
  await userEvent.click(screen.getByRole('button', { name: 'Create' }));

  expect(await screen.findByText('Creating instance web-1 succeeded')).toBeInTheDocument();
  expect(await screen.findByRole('link', { name: 'web-1' })).toBeInTheDocument();
  expect(backend.sent('POST', INSERT)[0]?.body).toEqual({
    name: 'web-1',
    machineType: 'zones/us-central1-a/machineTypes/e2-standard-4',
    disks: [
      {
        boot: true,
        autoDelete: true,
        initializeParams: {
          sourceImage: 'projects/debian-cloud/global/images/family/debian-12',
          diskSizeGb: '20',
          diskType: 'zones/us-central1-a/diskTypes/pd-standard',
        },
      },
    ],
    networkInterfaces: [{ subnetwork: 'projects/my-project/regions/us-central1/subnetworks/default' }],
    tags: { items: ['http', 'https'] },
    labels: { env: 'dev' },
  });
});

test('an instance boots from an existing unattached disk of the zone without creating a disk', async () => {
  const backend = startWithProject();
  renderConsole(PAGE);
  await openDialog();

  await fillBasics('web-2');
  await userEvent.click(screen.getByRole('radio', { name: 'Existing disk' }));
  await userEvent.click(screen.getByRole('combobox', { name: /^Existing disk/ }));
  expect(screen.getByRole('option', { name: 'root-1' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'busy-1' })).not.toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'creating-1' })).not.toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'eu-root' })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('option', { name: 'root-1' }));
  await userEvent.click(screen.getByRole('button', { name: 'Create' }));

  expect(await screen.findByText('Creating instance web-2 succeeded')).toBeInTheDocument();
  const [boot, ...others] = (backend.sent('POST', INSERT)[0]?.body as { disks: unknown[] }).disks;
  expect(boot).toEqual({
    boot: true,
    autoDelete: false,
    source: 'projects/my-project/zones/us-central1-a/disks/root-1',
  });
  expect(others).toEqual([]);
  expect(backend.disks['my-project']).toHaveLength(4);
});

test('the machine types, disk types, disks and network offered follow the zone', async () => {
  const backend = startWithProject();
  renderConsole(PAGE);
  await openDialog();

  await choose(/^Zone/, 'us-central1-a');
  await userEvent.click(screen.getByRole('combobox', { name: /^Network/ }));
  expect(await screen.findByRole('option', { name: 'default / default' })).toBeInTheDocument();
  await userEvent.keyboard('{Escape}');

  await choose(/^Zone/, 'europe-west1-b');
  await userEvent.click(screen.getByRole('combobox', { name: /^Network/ }));
  expect(await screen.findByRole('option', { name: 'eu-net / eu-sub' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'default / default' })).not.toBeInTheDocument();
  await userEvent.keyboard('{Escape}');

  await userEvent.click(screen.getByRole('radio', { name: 'Existing disk' }));
  await userEvent.click(screen.getByRole('combobox', { name: /^Existing disk/ }));
  expect(await screen.findByRole('option', { name: 'eu-root' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'root-1' })).not.toBeInTheDocument();
  expect(backend.sent('GET', '/api/compute/v1/projects/my-project/zones/europe-west1-b/machineTypes')).toHaveLength(1);
  expect(backend.sent('GET', '/api/compute/v1/projects/my-project/zones/europe-west1-b/diskTypes')).toHaveLength(1);
  expect(backend.sent('GET', '/api/compute/v1/projects/my-project/regions/europe-west1/subnetworks')).toHaveLength(1);
});

test('a zone whose region has no subnetwork is explained and the form does not submit', async () => {
  const backend = startWithProject();
  backend.subnetworks['my-project'] = [subnetwork('my-project', 'us-central1', 'default')];
  renderConsole(PAGE);
  await openDialog();

  await fillBasics('web-3', 'europe-west1-b');
  await choose(/^Image project/, 'debian-cloud');
  await choose(/^Image$/, 'debian-12 (family)');

  expect(await screen.findByText(/The region europe-west1 has no subnetwork/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Create one on the VPC networks page' })).toHaveAttribute(
    'href',
    '/networking/networks?project=my-project',
  );
  expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled();
  expect(backend.sent('POST', '/api/compute/v1/projects/my-project/zones/europe-west1-b/instances')).toHaveLength(0);
});

test('a name that breaks the rules is explained and not submitted', async () => {
  const backend = startWithProject();
  renderConsole(PAGE);
  await openDialog();

  await userEvent.type(screen.getByLabelText(/^Name/), 'Bad_Name');

  expect(screen.getByLabelText(/^Name/)).toBeInvalid();
  expect(screen.getByText(RESOURCE_NAME_RULE)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled();
  expect(backend.sent('POST', INSERT)).toHaveLength(0);
});

test('a disk smaller than the image is explained and not submitted', async () => {
  startWithProject();
  renderConsole(PAGE);
  await openDialog();

  await fillBasics('web-4');
  await choose(/^Image project/, 'ubuntu-os-cloud');
  await choose(/^Image$/, 'ubuntu-2404-lts (family)');
  expect(screen.getByLabelText(/^Boot disk size/)).toHaveValue('12');
  await userEvent.clear(screen.getByLabelText(/^Boot disk size/));
  await userEvent.type(screen.getByLabelText(/^Boot disk size/), '8');

  expect(screen.getByText('At least 12 GB, the size of the image.')).toBeInTheDocument();
  expect(screen.getByLabelText(/^Boot disk size/)).toBeInvalid();
  expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled();
});

test('a refusal of the platform keeps the form open with the input and shows its message', async () => {
  const backend = startWithProject();
  backend.failNext('POST', INSERT, apiError(403, 'PERMISSION_DENIED', 'permission "compute.instances.create" denied'));
  renderConsole(PAGE);
  const dialog = await openDialog();

  await fillBasics('web-5');
  await choose(/^Image project/, 'debian-cloud');
  await choose(/^Image$/, 'debian-12 (family)');
  await userEvent.click(dialog.getByRole('button', { name: 'Create' }));

  expect(await dialog.findByText('permission "compute.instances.create" denied')).toBeInTheDocument();
  expect(dialog.getByLabelText(/^Name/)).toHaveValue('web-5');
  expect(dialog.getByRole('button', { name: 'Create' })).toBeEnabled();
});

test('the startup script is sent as metadata and the empty guest fields are not', async () => {
  const backend = startWithProject();
  renderConsole(PAGE);
  await openDialog();

  await fillBasics('web-6');
  await choose(/^Image project/, 'debian-cloud');
  await choose(/^Image$/, 'debian-12 (family)');
  await userEvent.type(screen.getByLabelText('Startup script'), 'echo hello');
  await userEvent.click(screen.getByRole('button', { name: 'Create' }));

  await waitFor(() => expect(backend.sent('POST', INSERT)).toHaveLength(1));
  expect((backend.sent('POST', INSERT)[0]?.body as { metadata: unknown }).metadata).toEqual({
    items: [{ key: 'startup-script', value: 'echo hello' }],
  });
});

test('ssh keys and cloud-init user data are sent under their metadata keys', async () => {
  const backend = startWithProject();
  renderConsole(PAGE);
  await openDialog();

  await fillBasics('web-7');
  await choose(/^Image project/, 'debian-cloud');
  await choose(/^Image$/, 'debian-12 (family)');
  await userEvent.type(screen.getByLabelText('SSH keys'), 'ada:ssh-ed25519 AAAA');
  await userEvent.type(screen.getByLabelText('Cloud-init user data'), 'package_update: true');
  await userEvent.click(screen.getByRole('button', { name: 'Create' }));

  await waitFor(() => expect(backend.sent('POST', INSERT)).toHaveLength(1));
  expect((backend.sent('POST', INSERT)[0]?.body as { metadata: unknown }).metadata).toEqual({
    items: [
      { key: 'ssh-keys', value: 'ada:ssh-ed25519 AAAA' },
      { key: 'user-data', value: 'package_update: true' },
    ],
  });
});

async function fillImage() {
  await choose(/^Image project/, 'debian-cloud');
  await choose(/^Image$/, 'debian-12 (family)');
}

const networkInterface = (backend: Backend) =>
  (backend.sent('POST', INSERT)[0]?.body as { networkInterfaces: Record<string, unknown>[] }).networkInterfaces[0];

test('an instance is created without external IP when the choice is left as it is', async () => {
  const backend = startWithProject();
  renderConsole(PAGE);
  await openDialog();

  await fillBasics('web-8');
  await fillImage();
  expect(screen.getByRole('combobox', { name: /^External IP/ })).toHaveTextContent('None');
  await userEvent.click(screen.getByRole('button', { name: 'Create' }));

  await waitFor(() => expect(backend.sent('POST', INSERT)).toHaveLength(1));
  expect(networkInterface(backend)).not.toHaveProperty('accessConfigs');
});

test('an instance created with an ephemeral external IP gets one access configuration naming no address', async () => {
  const backend = startWithProject();
  renderConsole(PAGE);
  await openDialog();

  await fillBasics('web-9');
  await fillImage();
  await choose(/^External IP/, 'Ephemeral');
  await userEvent.click(screen.getByRole('button', { name: 'Create' }));

  expect(await screen.findByText('Creating instance web-9 succeeded')).toBeInTheDocument();
  expect(networkInterface(backend)?.accessConfigs).toEqual([{ name: 'External NAT', type: 'ONE_TO_ONE_NAT' }]);
  const created = backend.instances['my-project']!.find((found) => found.name === 'web-9');
  expect(created?.networkInterfaces?.[0]?.accessConfigs?.[0]?.natIP).toMatch(/^203\.0\.113\./);
});

test('only the reserved addresses of the zone region are offered, and the chosen one is given to the instance', async () => {
  const backend = startWithProject();
  renderConsole(PAGE);
  await openDialog();

  await fillBasics('web-10');
  await fillImage();
  await userEvent.click(screen.getByRole('combobox', { name: /^External IP/ }));
  expect(await screen.findByRole('option', { name: 'web-ip (203.0.113.10)' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: /busy-ip/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('option', { name: /eu-ip/ })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('option', { name: 'web-ip (203.0.113.10)' }));
  await userEvent.click(screen.getByRole('button', { name: 'Create' }));

  expect(await screen.findByText('Creating instance web-10 succeeded')).toBeInTheDocument();
  expect(networkInterface(backend)?.accessConfigs).toEqual([
    { name: 'External NAT', type: 'ONE_TO_ONE_NAT', natIP: '203.0.113.10' },
  ]);
  const used = backend.addresses['my-project']!.find((found) => found.name === 'web-ip');
  expect(used?.status).toBe('IN_USE');
  expect(used?.users).toEqual([`${LINK}/projects/my-project/zones/us-central1-a/instances/web-10`]);
});

test('a zone of another region resets a static external IP and offers that region addresses', async () => {
  startWithProject();
  renderConsole(PAGE);
  await openDialog();

  await fillBasics('web-11');
  await choose(/^External IP/, 'web-ip (203.0.113.10)');
  await choose(/^Zone/, 'us-central1-b');
  expect(screen.getByRole('combobox', { name: /^External IP/ })).toHaveTextContent('web-ip (203.0.113.10)');

  await choose(/^Zone/, 'europe-west1-b');
  expect(screen.getByRole('combobox', { name: /^External IP/ })).toHaveTextContent('None');
  await userEvent.click(screen.getByRole('combobox', { name: /^External IP/ }));
  expect(await screen.findByRole('option', { name: 'eu-ip (203.0.113.12)' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: /web-ip/ })).not.toBeInTheDocument();
});
