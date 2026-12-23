import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { apiError, type Backend, firewall, network, project, startBackend } from '../../test/backend';
import { renderConsole } from '../../test/render';
import { PORTS_ONLY_ON_TCP_UDP } from './firewalls';
import { FIREWALL_RANGE_RULE, PORT_RULE } from './ranges';

const PAGE = '/networking/firewalls?project=my-project';
const FIREWALLS = '/api/compute/v1/projects/my-project/global/firewalls';

function startWithRules(): Backend {
  const backend = startBackend();
  backend.projects = [project('my-project'), project('other-project')];
  backend.networks['my-project'] = [network('net-a'), network('net-b')];
  backend.firewalls['my-project'] = [
    firewall('my-project', 'allow-web', 'net-a', { allowed: [{ IPProtocol: 'tcp', ports: ['80', '443'] }], targetTags: ['web'] }),
  ];
  return backend;
}

type Scope = Awaited<ReturnType<typeof openCreateDialog>>;

const rowOf = async (name: string) => within((await screen.findByRole('cell', { name })).closest('tr')!);

async function choose(dialog: Scope, label: RegExp, option: string) {
  await userEvent.click(dialog.getByRole('combobox', { name: label }));
  await userEvent.click(await screen.findByRole('option', { name: option }));
}

async function openCreateDialog() {
  await userEvent.click(await screen.findByRole('button', { name: 'Create firewall rule' }));
  return within(await screen.findByRole('dialog'));
}

async function fillValidRule(dialog: Scope, name = 'allow-ssh') {
  await userEvent.type(dialog.getByLabelText(/^Name/), name);
  await choose(dialog, /^Network/, 'net-a');
  await userEvent.type(dialog.getByLabelText(/^Protocols and ports/), 'tcp:22');
}

test('every rule is listed across result pages, with all instances for a rule without target tags', async () => {
  const backend = startWithRules();
  backend.pageSize = 1;
  backend.firewalls['my-project']!.push(
    firewall('my-project', 'allow-icmp', 'net-b', { allowed: [{ IPProtocol: 'icmp' }], sourceRanges: ['203.0.113.0/24'], priority: 900 }),
    firewall('my-project', 'deny-out', 'net-a', {
      direction: 'EGRESS',
      allowed: undefined,
      denied: [{ IPProtocol: 'all' }],
      sourceRanges: undefined,
      destinationRanges: ['203.0.113.0/24'],
      disabled: true,
    }),
  );
  renderConsole(PAGE);

  const web = await rowOf('allow-web');
  expect(web.getByText('net-a')).toBeInTheDocument();
  expect(web.getByText('Ingress')).toBeInTheDocument();
  expect(web.getByText('1000')).toBeInTheDocument();
  expect(web.getByText('Allow')).toBeInTheDocument();
  expect(web.getByText('web')).toBeInTheDocument();
  expect(web.getByText('0.0.0.0/0')).toBeInTheDocument();
  expect(web.getByText('tcp:80,443')).toBeInTheDocument();
  expect(web.getByRole('switch', { name: 'Enabled allow-web' })).toBeChecked();
  const icmp = await rowOf('allow-icmp');
  expect(icmp.getByText('all instances')).toBeInTheDocument();
  expect(icmp.getByText('203.0.113.0/24')).toBeInTheDocument();
  expect(icmp.getByText('icmp')).toBeInTheDocument();
  const out = await rowOf('deny-out');
  expect(out.getByText('Egress')).toBeInTheDocument();
  expect(out.getByText('Deny')).toBeInTheDocument();
  expect(out.getByText('203.0.113.0/24')).toBeInTheDocument();
  expect(out.getByRole('switch', { name: 'Enabled deny-out' })).not.toBeChecked();
  expect(backend.sent('GET', FIREWALLS).length).toBeGreaterThanOrEqual(3);
});

test('a project the person cannot read rules from shows the missing permission', async () => {
  const backend = startWithRules();
  delete backend.firewalls['my-project'];
  renderConsole(PAGE);

  expect(await screen.findByText('compute.firewalls.list')).toBeInTheDocument();
});

test('switching project lists the rules of the new project', async () => {
  const backend = startWithRules();
  backend.firewalls['other-project'] = [firewall('other-project', 'other-rule', 'default')];
  renderConsole(PAGE);
  await rowOf('allow-web');

  await userEvent.click(screen.getByRole('button', { name: 'Current project: my-project' }));
  await userEvent.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: /other-project/ }));

  await rowOf('other-rule');
  expect(screen.queryByRole('cell', { name: 'allow-web' })).not.toBeInTheDocument();
});

test('the creation form defaults to ingress, priority 1000 and allow, and explains empty sources', async () => {
  startWithRules();
  renderConsole(PAGE);

  const dialog = await openCreateDialog();

  expect(dialog.getByRole('combobox', { name: /^Direction/ })).toHaveTextContent('Ingress');
  expect(dialog.getByLabelText(/^Priority/)).toHaveValue('1000');
  expect(dialog.getByRole('combobox', { name: /^Action/ })).toHaveTextContent('Allow');
  expect(dialog.getByText(/matches every address/)).toBeInTheDocument();
  expect(dialog.getByRole('button', { name: 'Create' })).toBeDisabled();
});

test('an ingress rule allowing tcp:22 from a range to a target tag is created and listed', async () => {
  const backend = startWithRules();
  renderConsole(PAGE);

  const dialog = await openCreateDialog();
  await fillValidRule(dialog);
  await userEvent.type(dialog.getByLabelText(/^Target tags/), 'ssh');
  await userEvent.type(dialog.getByLabelText(/^Source IPv4 ranges/), '10.30.0.0/24');
  await userEvent.click(dialog.getByRole('button', { name: 'Create' }));

  expect(await screen.findByText('Creating firewall rule allow-ssh succeeded')).toBeInTheDocument();
  const row = await rowOf('allow-ssh');
  expect(row.getByText('net-a')).toBeInTheDocument();
  expect(row.getByText('ssh')).toBeInTheDocument();
  expect(row.getByText('10.30.0.0/24')).toBeInTheDocument();
  expect(row.getByText('tcp:22')).toBeInTheDocument();
  expect(backend.sent('POST', FIREWALLS)[0]?.body).toEqual({
    name: 'allow-ssh',
    description: '',
    network: 'projects/my-project/global/networks/net-a',
    direction: 'INGRESS',
    priority: 1000,
    allowed: [{ IPProtocol: 'tcp', ports: ['22'] }],
    targetTags: ['ssh'],
    sourceRanges: ['10.30.0.0/24'],
    sourceTags: [],
    disabled: false,
  });
});

test.each(['icmp:22', 'all:80'])('ports on %s are explained as tcp and udp only and not submitted', async (protocols) => {
  const backend = startWithRules();
  renderConsole(PAGE);

  const dialog = await openCreateDialog();
  await userEvent.type(dialog.getByLabelText(/^Name/), 'bad-ports');
  await choose(dialog, /^Network/, 'net-a');
  await userEvent.type(dialog.getByLabelText(/^Protocols and ports/), protocols);

  expect(dialog.getByText(PORTS_ONLY_ON_TCP_UDP)).toBeInTheDocument();
  expect(dialog.getByRole('button', { name: 'Create' })).toBeDisabled();
  expect(backend.sent('POST', FIREWALLS)).toHaveLength(0);
});

test('an invalid priority, range, port or tag is explained and not submitted', async () => {
  const backend = startWithRules();
  renderConsole(PAGE);

  const dialog = await openCreateDialog();
  await fillValidRule(dialog);
  const create = dialog.getByRole('button', { name: 'Create' });
  expect(create).toBeEnabled();

  await userEvent.clear(dialog.getByLabelText(/^Priority/));
  await userEvent.type(dialog.getByLabelText(/^Priority/), '70000');
  expect(dialog.getByText('A priority is a whole number from 0 to 65535.')).toBeInTheDocument();
  expect(create).toBeDisabled();
  await userEvent.clear(dialog.getByLabelText(/^Priority/));
  await userEvent.type(dialog.getByLabelText(/^Priority/), '1000');

  await userEvent.type(dialog.getByLabelText(/^Source IPv4 ranges/), '10.30.0.1/24');
  expect(dialog.getByText(FIREWALL_RANGE_RULE)).toBeInTheDocument();
  expect(create).toBeDisabled();
  await userEvent.clear(dialog.getByLabelText(/^Source IPv4 ranges/));

  await userEvent.clear(dialog.getByLabelText(/^Protocols and ports/));
  await userEvent.type(dialog.getByLabelText(/^Protocols and ports/), 'tcp:ssh');
  expect(dialog.getByText(PORT_RULE)).toBeInTheDocument();
  expect(create).toBeDisabled();
  await userEvent.clear(dialog.getByLabelText(/^Protocols and ports/));
  await userEvent.type(dialog.getByLabelText(/^Protocols and ports/), 'tcp:22');

  await userEvent.type(dialog.getByLabelText(/^Target tags/), 'Bad_Tag');
  expect(dialog.getByText(/^Network tags:/)).toBeInTheDocument();
  expect(dialog.getByLabelText(/^Target tags/)).toBeInvalid();
  expect(create).toBeDisabled();

  await userEvent.type(dialog.getByLabelText(/^Priority/), '{Enter}');
  expect(backend.sent('POST', FIREWALLS)).toHaveLength(0);
});

test('switching the direction to egress replaces the source fields with destination ranges', async () => {
  const backend = startWithRules();
  renderConsole(PAGE);

  const dialog = await openCreateDialog();
  await fillValidRule(dialog, 'deny-egress');
  await choose(dialog, /^Direction/, 'Egress');
  await choose(dialog, /^Action/, 'Deny');

  expect(dialog.queryByLabelText(/^Source IPv4 ranges/)).not.toBeInTheDocument();
  expect(dialog.queryByLabelText(/^Source tags/)).not.toBeInTheDocument();
  await userEvent.type(dialog.getByLabelText(/^Destination IPv4 ranges/), '203.0.113.0/24');
  await userEvent.click(dialog.getByRole('button', { name: 'Create' }));

  expect(await screen.findByText('Creating firewall rule deny-egress succeeded')).toBeInTheDocument();
  expect(backend.sent('POST', FIREWALLS)[0]?.body).toMatchObject({
    direction: 'EGRESS',
    denied: [{ IPProtocol: 'tcp', ports: ['22'] }],
    destinationRanges: ['203.0.113.0/24'],
  });
  expect(backend.sent('POST', FIREWALLS)[0]?.body).not.toHaveProperty('sourceRanges');
});

test('a platform refusal keeps the creation form open with the input', async () => {
  const backend = startWithRules();
  renderConsole(PAGE);

  const dialog = await openCreateDialog();
  await fillValidRule(dialog, 'allow-web');
  await userEvent.click(dialog.getByRole('button', { name: 'Create' }));

  expect(await dialog.findByText("The resource 'allow-web' already exists")).toBeInTheDocument();
  expect(dialog.getByLabelText(/^Name/)).toHaveValue('allow-web');
  expect(dialog.getByLabelText(/^Protocols and ports/)).toHaveValue('tcp:22');
  expect(backend.sent('POST', FIREWALLS)).toHaveLength(1);
});

test('removing the only target tag replaces the rule, which then applies to all instances', async () => {
  const backend = startWithRules();
  renderConsole(PAGE);

  await userEvent.click((await rowOf('allow-web')).getByRole('button', { name: 'Edit allow-web' }));
  const dialog = within(await screen.findByRole('dialog'));
  const tags = await dialog.findByLabelText(/^Target tags/);
  expect(tags).toHaveValue('web');
  expect(dialog.getByLabelText(/^Name/)).toBeDisabled();
  expect(dialog.getByRole('combobox', { name: /^Network/ })).toHaveAttribute('aria-disabled', 'true');
  expect(dialog.getByRole('combobox', { name: /^Direction/ })).toHaveAttribute('aria-disabled', 'true');
  expect(backend.sent('GET', `${FIREWALLS}/allow-web`)).toHaveLength(1);

  await userEvent.clear(tags);
  await userEvent.click(dialog.getByRole('button', { name: 'Save' }));

  expect(await screen.findByText('Updating firewall rule allow-web succeeded')).toBeInTheDocument();
  expect(await (await rowOf('allow-web')).findByText('all instances')).toBeInTheDocument();
  expect(backend.sent('PUT', `${FIREWALLS}/allow-web`)[0]?.body).toMatchObject({
    name: 'allow-web',
    allowed: [{ IPProtocol: 'tcp', ports: ['80', '443'] }],
    targetTags: [],
    sourceRanges: ['0.0.0.0/0'],
  });
});

test('the editor reloads the rule from the platform when it opens', async () => {
  const backend = startWithRules();
  renderConsole(PAGE);
  await rowOf('allow-web');
  backend.firewalls['my-project']![0]!.targetTags = ['web', 'api'];

  await userEvent.click(screen.getByRole('button', { name: 'Edit allow-web' }));
  const dialog = within(await screen.findByRole('dialog'));

  expect(await dialog.findByLabelText(/^Target tags/)).toHaveValue('web, api');
});

test('disabling a rule sends only the disabled flag and leaves its other fields unchanged', async () => {
  const backend = startWithRules();
  renderConsole(PAGE);

  await userEvent.click((await rowOf('allow-web')).getByRole('switch', { name: 'Enabled allow-web' }));

  expect(await screen.findByText('Disabling firewall rule allow-web succeeded')).toBeInTheDocument();
  expect(backend.sent('PATCH', `${FIREWALLS}/allow-web`).map((request) => request.body)).toEqual([{ disabled: true }]);
  const row = await rowOf('allow-web');
  expect(row.getByRole('switch', { name: 'Enabled allow-web' })).not.toBeChecked();
  expect(row.getByText('web')).toBeInTheDocument();
  expect(row.getByText('tcp:80,443')).toBeInTheDocument();
  expect(backend.firewalls['my-project']![0]).toMatchObject({ disabled: true, targetTags: ['web'], priority: 1000 });
});

test('a refused change of the enabled flag is reported and the rule keeps its state', async () => {
  const backend = startWithRules();
  backend.failNext('PATCH', `${FIREWALLS}/allow-web`, apiError(403, 'PERMISSION_DENIED', 'permission "compute.firewalls.update" denied on project "my-project"'));
  renderConsole(PAGE);

  await userEvent.click((await rowOf('allow-web')).getByRole('switch', { name: 'Enabled allow-web' }));

  expect(await screen.findByText(/Disabling firewall rule allow-web failed: .*compute\.firewalls\.update/)).toBeInTheDocument();
  expect((await rowOf('allow-web')).getByRole('switch', { name: 'Enabled allow-web' })).toBeChecked();
});

test('a network list that cannot be read is explained in the rule form', async () => {
  const backend = startWithRules();
  backend.failNext('GET', '/api/compute/v1/projects/my-project/global/networks', apiError(403, 'PERMISSION_DENIED', 'permission "compute.networks.list" denied on project "my-project"'));
  renderConsole(PAGE);

  const dialog = await openCreateDialog();

  expect(await dialog.findByText(/The networks could not be listed: .*compute\.networks\.list/)).toBeInTheDocument();
  expect(dialog.getByText('Choose a network.')).toBeInTheDocument();
});

test('a rule is deleted after confirmation and no longer listed', async () => {
  const backend = startWithRules();
  renderConsole(PAGE);

  await userEvent.click((await rowOf('allow-web')).getByRole('button', { name: 'Delete allow-web' }));
  const dialog = within(await screen.findByRole('dialog'));
  expect(backend.sent('DELETE', `${FIREWALLS}/allow-web`)).toHaveLength(0);
  await userEvent.click(dialog.getByRole('button', { name: 'Delete' }));

  expect(await screen.findByText('Deleting firewall rule allow-web succeeded')).toBeInTheDocument();
  expect(await screen.findByText('No firewall rule in this project yet.')).toBeInTheDocument();
  expect(backend.sent('DELETE', `${FIREWALLS}/allow-web`)).toHaveLength(1);
});
