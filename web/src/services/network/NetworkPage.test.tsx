import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { apiError, type Backend, firewall, instance, network, project, startBackend, subnetwork } from '../../test/backend';
import { renderConsole } from '../../test/render';

const PAGE = '/networking/networks/net-a?project=my-project';
const NETWORK = '/api/compute/v1/projects/my-project/global/networks/net-a';
const SUBNETWORKS = '/api/compute/v1/projects/my-project/regions/us-central1/subnetworks';
const address = () => screen.getByTestId('address').textContent;

function startWithNetwork(): Backend {
  const backend = startBackend();
  backend.projects = [project('my-project'), project('other-project')];
  backend.networks['my-project'] = [network('net-a', { description: 'Application network' }), network('default', { autoCreateSubnetworks: true })];
  backend.subnetworks['my-project'] = [
    { ...subnetwork('my-project', 'us-central1', 'sub-b', 'net-a'), ipCidrRange: '10.30.1.0/24', gatewayAddress: '10.30.1.1' },
    subnetwork('my-project', 'us-central1', 'default'),
  ];
  backend.firewalls['my-project'] = [];
  return backend;
}

const subnetworksTable = async () => within(await screen.findByRole('table', { name: 'Subnetworks' }));
const subnetworkRow = async (name: string) => within((await (await subnetworksTable()).findByRole('cell', { name })).closest('tr')!);

async function choose(label: RegExp, option: string) {
  await userEvent.click(screen.getByRole('combobox', { name: label }));
  await userEvent.click(await screen.findByRole('option', { name: option }));
}

async function openAddDialog() {
  await userEvent.click(await screen.findByRole('button', { name: 'Add subnetwork' }));
  return within(await screen.findByRole('dialog'));
}

test('opening a network from the list shows its details, subnetworks and firewall rules', async () => {
  const backend = startWithNetwork();
  backend.firewalls['my-project'] = [
    firewall('my-project', 'allow-ssh', 'net-a', { sourceRanges: ['203.0.113.0/24'], targetTags: ['ssh'] }),
    firewall('my-project', 'deny-out', 'net-a', {
      direction: 'EGRESS',
      priority: 900,
      allowed: undefined,
      denied: [{ IPProtocol: 'all' }],
      sourceRanges: undefined,
      destinationRanges: ['203.0.113.0/24'],
    }),
    firewall('my-project', 'other-rule', 'default'),
  ];
  renderConsole('/networking/networks?project=my-project');

  await userEvent.click(await screen.findByRole('link', { name: 'net-a' }));

  expect(address()).toBe(PAGE);
  expect(await screen.findByRole('heading', { name: 'net-a' })).toBeInTheDocument();
  const details = within(screen.getByRole('table', { name: 'Network details' }));
  expect(details.getByRole('row', { name: /^Subnet mode Custom/ })).toBeInTheDocument();
  expect(details.getByRole('row', { name: /^Routing mode Regional/ })).toBeInTheDocument();
  expect(details.getByRole('row', { name: /^MTU 1460/ })).toBeInTheDocument();
  expect(details.getByRole('row', { name: /^Description Application network/ })).toBeInTheDocument();
  expect(details.getByRole('row', { name: /^Created 2026-12-01T09:00:00Z/ })).toBeInTheDocument();

  const sub = await subnetworkRow('sub-b');
  expect(sub.getByText('us-central1')).toBeInTheDocument();
  expect(sub.getByText('10.30.1.0/24')).toBeInTheDocument();
  expect(sub.getByText('10.30.1.1')).toBeInTheDocument();
  expect((await subnetworksTable()).queryByRole('cell', { name: 'default' })).not.toBeInTheDocument();

  const rules = within(await screen.findByRole('table', { name: 'Firewall rules' }));
  const ssh = within(rules.getByRole('link', { name: 'allow-ssh' }).closest('tr')!);
  expect(rules.getByRole('link', { name: 'allow-ssh' })).toHaveAttribute('href', '/networking/firewalls?project=my-project');
  expect(ssh.getByText('Ingress')).toBeInTheDocument();
  expect(ssh.getByText('1000')).toBeInTheDocument();
  expect(ssh.getByText('Allow')).toBeInTheDocument();
  expect(ssh.getByText('ssh')).toBeInTheDocument();
  expect(ssh.getByText('203.0.113.0/24')).toBeInTheDocument();
  expect(ssh.getByText('tcp:22')).toBeInTheDocument();
  const egress = within(rules.getByRole('link', { name: 'deny-out' }).closest('tr')!);
  expect(egress.getByText('Egress')).toBeInTheDocument();
  expect(egress.getByText('Deny')).toBeInTheDocument();
  expect(egress.getByText('all instances')).toBeInTheDocument();
  expect(egress.getByText('203.0.113.0/24')).toBeInTheDocument();
  expect(egress.getByText('all')).toBeInTheDocument();
  expect(rules.queryByRole('link', { name: 'other-rule' })).not.toBeInTheDocument();
});

test('a network that no longer exists is reported as not found', async () => {
  startWithNetwork();
  renderConsole('/networking/networks/gone?project=my-project');

  expect(await screen.findByText(/The network gone was not found in project my-project/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Back to the VPC networks' })).toHaveAttribute('href', '/networking/networks?project=my-project');
});

test('switching project reloads the network of the new project', async () => {
  const backend = startWithNetwork();
  backend.networks['other-project'] = [network('net-a', { mtu: 1500 })];
  backend.subnetworks['other-project'] = [];
  backend.firewalls['other-project'] = [];
  renderConsole(PAGE);
  await subnetworkRow('sub-b');

  await userEvent.click(screen.getByRole('button', { name: 'Current project: my-project' }));
  await userEvent.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: /other-project/ }));

  expect(await screen.findByRole('row', { name: /^MTU 1500/ })).toBeInTheDocument();
  expect(await screen.findByText(/This network has no subnetwork yet/)).toBeInTheDocument();
});

test('a subnetwork is added and listed with its gateway once the operation is done', async () => {
  const backend = startWithNetwork();
  renderConsole(PAGE);

  const dialog = await openAddDialog();
  await userEvent.type(dialog.getByLabelText(/^Name/), 'sub-a');
  await choose(/^Region/, 'us-central1');
  await userEvent.type(dialog.getByLabelText(/^IPv4 range/), '10.30.0.0/24');
  await userEvent.click(dialog.getByRole('button', { name: 'Add' }));

  expect(await screen.findByText('Adding subnetwork sub-a succeeded')).toBeInTheDocument();
  const row = await subnetworkRow('sub-a');
  expect(row.getByText('10.30.0.0/24')).toBeInTheDocument();
  expect(row.getByText('10.30.0.1')).toBeInTheDocument();
  expect(backend.sent('POST', SUBNETWORKS)[0]?.body).toEqual({
    name: 'sub-a',
    network: 'projects/my-project/global/networks/net-a',
    ipCidrRange: '10.30.0.0/24',
  });
});

test.each(['10.30.0.1/24', '10.30.0.0/30', 'fd00::/64'])('the malformed range %s is explained and not submitted', async (range) => {
  const backend = startWithNetwork();
  renderConsole(PAGE);

  const dialog = await openAddDialog();
  await userEvent.type(dialog.getByLabelText(/^Name/), 'sub-a');
  await choose(/^Region/, 'us-central1');
  await userEvent.type(dialog.getByLabelText(/^IPv4 range/), range);

  expect(dialog.getByLabelText(/^IPv4 range/)).toBeInvalid();
  expect(dialog.getByText(/An IPv4 range in CIDR notation from \/8 to \/29, written at its network address/)).toBeInTheDocument();
  expect(dialog.getByRole('button', { name: 'Add' })).toBeDisabled();
  await userEvent.type(dialog.getByLabelText(/^IPv4 range/), '{Enter}');
  expect(backend.sent('POST', SUBNETWORKS)).toHaveLength(0);
});

test('an overlapping range keeps the form open with the input and the platform message', async () => {
  const backend = startWithNetwork();
  backend.failNext(
    'POST',
    SUBNETWORKS,
    apiError(400, 'INVALID_ARGUMENT', "Invalid IPCidrRange: 10.30.1.0/24 conflicts with existing subnetwork 'sub-b'"),
  );
  renderConsole(PAGE);

  const dialog = await openAddDialog();
  await userEvent.type(dialog.getByLabelText(/^Name/), 'sub-c');
  await choose(/^Region/, 'us-central1');
  await userEvent.type(dialog.getByLabelText(/^IPv4 range/), '10.30.1.0/24');
  await userEvent.click(dialog.getByRole('button', { name: 'Add' }));

  expect(await dialog.findByText(/conflicts with existing subnetwork 'sub-b'/)).toBeInTheDocument();
  expect(dialog.getByLabelText(/^Name/)).toHaveValue('sub-c');
  expect(dialog.getByRole('combobox', { name: /^Region/ })).toHaveTextContent('us-central1');
  expect(dialog.getByLabelText(/^IPv4 range/)).toHaveValue('10.30.1.0/24');
});

test('an unused subnetwork is deleted after confirmation and leaves the list', async () => {
  const backend = startWithNetwork();
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Delete sub-b' }));
  expect(backend.sent('DELETE', `${SUBNETWORKS}/sub-b`)).toHaveLength(0);
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));

  expect(await screen.findByText('Deleting subnetwork sub-b succeeded')).toBeInTheDocument();
  await waitFor(async () => expect((await subnetworksTable()).queryByRole('cell', { name: 'sub-b' })).not.toBeInTheDocument());
  expect(backend.sent('DELETE', `${SUBNETWORKS}/sub-b`)).toHaveLength(1);
});

test('a subnetwork an auto mode network created is not offered for deletion', async () => {
  startWithNetwork();
  renderConsole('/networking/networks/default?project=my-project');

  const row = await subnetworkRow('default');
  expect(row.getByText('Deleted with the network')).toBeInTheDocument();
  expect(row.queryByRole('button', { name: 'Delete default' })).not.toBeInTheDocument();
});

test('a region list that cannot be read is explained in the subnetwork form', async () => {
  const backend = startWithNetwork();
  backend.failNext('GET', '/api/compute/v1/projects/my-project/regions', apiError(403, 'PERMISSION_DENIED', 'permission "compute.regions.list" denied on project "my-project"'));
  renderConsole(PAGE);

  const dialog = await openAddDialog();

  expect(await dialog.findByText(/The regions could not be listed: .*compute\.regions\.list/)).toBeInTheDocument();
});

test('a subnetwork in use shows the platform message and stays listed', async () => {
  const backend = startWithNetwork();
  backend.instances['my-project'] = [
    instance('my-project', 'us-central1-a', 'web-1', {
      networkInterfaces: [
        {
          network: 'projects/my-project/global/networks/net-a',
          subnetwork: 'projects/my-project/regions/us-central1/subnetworks/sub-b',
          networkIP: '10.30.1.2',
        },
      ],
    }),
  ];
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Delete sub-b' }));
  const dialog = within(await screen.findByRole('dialog'));
  await userEvent.click(dialog.getByRole('button', { name: 'Delete' }));

  expect(await dialog.findByText("The subnetwork resource 'sub-b' is already being used by an instance")).toBeInTheDocument();
  await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
  expect(await subnetworkRow('sub-b')).toBeDefined();
});

test('deleting a network needs its name typed, then returns to the list without it', async () => {
  const backend = startWithNetwork();
  backend.subnetworks['my-project'] = [subnetwork('my-project', 'us-central1', 'default')];
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Delete network' }));
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByRole('button', { name: 'Delete' })).toBeDisabled();
  await userEvent.type(dialog.getByLabelText('Type net-a to confirm'), 'net-');
  expect(dialog.getByRole('button', { name: 'Delete' })).toBeDisabled();
  await userEvent.type(dialog.getByLabelText('Type net-a to confirm'), 'a');
  await userEvent.click(dialog.getByRole('button', { name: 'Delete' }));

  expect(await screen.findByText('Deleting network net-a succeeded')).toBeInTheDocument();
  await waitFor(() => expect(address()).toBe('/networking/networks?project=my-project'));
  expect(await screen.findByRole('link', { name: 'default' })).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole('link', { name: 'net-a' })).not.toBeInTheDocument());
  expect(screen.queryByText(/was not found/)).not.toBeInTheDocument();
  expect(backend.sent('DELETE', NETWORK)).toHaveLength(1);
});

test('closing the confirmation while the deletion runs does not move the person once it ends', async () => {
  const backend = startWithNetwork();
  backend.subnetworks['my-project'] = [];
  backend.runningOperations = ['operation-delete-net-a'];
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Delete network' }));
  const dialog = within(await screen.findByRole('dialog'));
  await userEvent.type(dialog.getByLabelText('Type net-a to confirm'), 'net-a');
  await userEvent.click(dialog.getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(backend.sent('DELETE', NETWORK)).toHaveLength(1));
  await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

  backend.operations['operation-delete-net-a']!.status = 'DONE';
  expect(await screen.findByText('Deleting network net-a succeeded', {}, { timeout: 5000 })).toBeInTheDocument();
  await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
  expect(address()).toBe('/networking/networks/net-a?project=my-project');
});

test('a network still used by a firewall rule keeps the confirmation open with the platform message', async () => {
  const backend = startWithNetwork();
  backend.subnetworks['my-project'] = [];
  backend.firewalls['my-project'] = [firewall('my-project', 'allow-ssh', 'net-a')];
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Delete network' }));
  const dialog = within(await screen.findByRole('dialog'));
  await userEvent.type(dialog.getByLabelText('Type net-a to confirm'), 'net-a');
  await userEvent.click(dialog.getByRole('button', { name: 'Delete' }));

  expect(await dialog.findByText("The network resource 'net-a' is already being used by a firewall rule")).toBeInTheDocument();
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(address()).toBe(PAGE);
  expect(backend.networks['my-project']!.map(({ name }) => name)).toContain('net-a');
});
