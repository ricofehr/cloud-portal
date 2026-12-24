import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { apiError, type Backend, nat, network, project, router, startBackend, subnetwork } from '../../test/backend';
import { renderConsole } from '../../test/render';
import { RESOURCE_NAME_RULE } from '../compute/names';
import type { Nat } from './routers';

const PAGE = '/networking/nats?project=my-project';
const US_ROUTERS = '/api/compute/v1/projects/my-project/regions/us-central1/routers';
const EU_ROUTERS = '/api/compute/v1/projects/my-project/regions/europe-west1/routers';

function startWithNetworks(): Backend {
  const backend = startBackend();
  backend.projects = [project('my-project'), project('other-project')];
  backend.networks['my-project'] = [network('net-a'), network('net-b')];
  backend.subnetworks['my-project'] = [
    subnetwork('my-project', 'us-central1', 'sub-a', 'net-a'),
    subnetwork('my-project', 'us-central1', 'sub-b', 'net-a'),
    subnetwork('my-project', 'europe-west1', 'sub-eu', 'net-a'),
    subnetwork('my-project', 'us-central1', 'sub-other', 'net-b'),
  ];
  backend.routers['my-project'] = [];
  return backend;
}

type Scope = Awaited<ReturnType<typeof openCreateDialog>>;

const rowOf = async (name: string) => within((await screen.findByRole('cell', { name })).closest('tr')!);

async function choose(dialog: Scope, label: RegExp, option: string) {
  await userEvent.click(dialog.getByRole('combobox', { name: label }));
  await userEvent.click(await screen.findByRole('option', { name: option }));
}

async function openCreateDialog() {
  await userEvent.click(await screen.findByRole('button', { name: 'Create Cloud NAT' }));
  return within(await screen.findByRole('dialog'));
}

async function fillNat(dialog: Scope, name = 'nat-a', networkName = 'net-a', region = 'us-central1') {
  await userEvent.type(dialog.getByLabelText(/^Name/), name);
  await choose(dialog, /^Network/, networkName);
  await choose(dialog, /^Region/, region);
}

test('NATs of every region are listed across result pages, routers without NAT are not', async () => {
  const backend = startWithNetworks();
  backend.pageSize = 1;
  backend.routers['my-project'] = [
    router('my-project', 'us-central1', 'router-us', 'net-a', { nats: [nat('nat-us')] }),
    router('my-project', 'us-central1', 'router-bare', 'net-b'),
    router('my-project', 'europe-west1', 'router-eu', 'net-b', {
      nats: [nat('nat-eu', { sourceSubnetworkIpRangesToNat: 'LIST_OF_SUBNETWORKS', subnetworks: [{ name: 'projects/my-project/regions/europe-west1/subnetworks/sub-x' }] })],
    }),
  ];
  backend.natAddresses['my-project/router-us'] = '203.0.113.5';
  backend.natAddresses['my-project/router-eu'] = '203.0.113.6';
  renderConsole(PAGE);

  const us = await rowOf('nat-us');
  expect(us.getByText('net-a')).toBeInTheDocument();
  expect(us.getByText('us-central1')).toBeInTheDocument();
  expect(us.getByText('router-us')).toBeInTheDocument();
  expect(us.getByText('All subnetworks')).toBeInTheDocument();
  expect(await us.findByText('203.0.113.5')).toBeInTheDocument();
  const eu = await rowOf('nat-eu');
  expect(eu.getByText('net-b')).toBeInTheDocument();
  expect(eu.getByText('europe-west1')).toBeInTheDocument();
  expect(eu.getByText('router-eu')).toBeInTheDocument();
  expect(eu.getByText('sub-x')).toBeInTheDocument();
  expect(await eu.findByText('203.0.113.6')).toBeInTheDocument();
  expect(screen.queryByText('router-bare')).not.toBeInTheDocument();
  expect(backend.sent('GET', US_ROUTERS).length).toBeGreaterThanOrEqual(2);
  expect(backend.sent('GET', EU_ROUTERS)).toHaveLength(1);
});

test('a NAT whose address is not allocated yet shows it as allocating', async () => {
  const backend = startWithNetworks();
  backend.routers['my-project'] = [router('my-project', 'us-central1', 'router-a', 'net-a', { nats: [nat('nat-a')] })];
  renderConsole(PAGE);

  expect(await (await rowOf('nat-a')).findByText('Allocating')).toBeInTheDocument();
});

test('a project without NAT explains what instances without an external IP miss and offers to create one', async () => {
  startWithNetworks();
  renderConsole(PAGE);

  expect(await screen.findByText(/Instances without an external IP reach no outside address until a NAT covers their subnetwork/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Create Cloud NAT' })).toBeEnabled();
});

test('a project the person cannot read routers from shows the missing permission', async () => {
  const backend = startWithNetworks();
  backend.failNext('GET', US_ROUTERS, apiError(403, 'PERMISSION_DENIED', 'permission "compute.routers.list" denied on project "my-project"'));
  renderConsole(PAGE);

  expect(await screen.findByText(/compute\.routers\.list/)).toBeInTheDocument();
});

test('switching project lists the NATs of the new project', async () => {
  const backend = startWithNetworks();
  backend.routers['my-project'] = [router('my-project', 'us-central1', 'router-a', 'net-a', { nats: [nat('nat-a')] })];
  backend.routers['other-project'] = [router('other-project', 'europe-west1', 'router-o', 'default', { nats: [nat('other-nat')] })];
  renderConsole(PAGE);
  await rowOf('nat-a');

  await userEvent.click(screen.getByRole('button', { name: 'Current project: my-project' }));
  await userEvent.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: /other-project/ }));

  await rowOf('other-nat');
  expect(screen.queryByRole('cell', { name: 'nat-a' })).not.toBeInTheDocument();
});

test('a NAT on a new router covering all subnetworks is created and listed with its router', async () => {
  const backend = startWithNetworks();
  renderConsole(PAGE);

  const dialog = await openCreateDialog();
  expect(dialog.getByText(/allocated automatically/)).toBeInTheDocument();
  await fillNat(dialog);
  const routerName = dialog.getByLabelText(/^Router name/);
  expect(routerName).toHaveValue('nat-a-router');
  await userEvent.clear(routerName);
  await userEvent.type(routerName, 'router-a');
  await userEvent.click(dialog.getByRole('button', { name: 'Create' }));

  expect(await screen.findByText('Creating Cloud NAT nat-a succeeded')).toBeInTheDocument();
  expect((await rowOf('nat-a')).getByText('router-a')).toBeInTheDocument();
  expect(backend.sent('POST', US_ROUTERS)[0]?.body).toEqual({
    name: 'router-a',
    network: 'projects/my-project/global/networks/net-a',
    nats: [{ name: 'nat-a', natIpAllocateOption: 'AUTO_ONLY', sourceSubnetworkIpRangesToNat: 'ALL_SUBNETWORKS_ALL_IP_RANGES', subnetworks: [] }],
  });
});

test('a NAT on an existing router without NAT is added to it, leaving its other settings', async () => {
  const backend = startWithNetworks();
  const bgp = { asn: 64514 };
  backend.routers['my-project'] = [
    router('my-project', 'us-central1', 'router-b', 'net-a', { bgp }),
    router('my-project', 'europe-west1', 'router-eu', 'net-a'),
    router('my-project', 'us-central1', 'router-net-b', 'net-b'),
  ];
  renderConsole(PAGE);

  const dialog = await openCreateDialog();
  await fillNat(dialog);
  await userEvent.click(dialog.getByRole('combobox', { name: /^Router$/ }));
  const options = within(await screen.findByRole('listbox'));
  expect(options.getAllByRole('option').map((option) => option.textContent)).toEqual(['New router', 'router-b']);
  await userEvent.click(options.getByRole('option', { name: 'router-b' }));
  expect(dialog.queryByLabelText(/^Router name/)).not.toBeInTheDocument();
  await userEvent.click(dialog.getByRole('button', { name: 'Create' }));

  expect(await screen.findByText('Creating Cloud NAT nat-a succeeded')).toBeInTheDocument();
  expect((await rowOf('nat-a')).getByText('router-b')).toBeInTheDocument();
  expect(backend.sent('PATCH', `${US_ROUTERS}/router-b`)[0]?.body).toEqual({
    nats: [{ name: 'nat-a', natIpAllocateOption: 'AUTO_ONLY', sourceSubnetworkIpRangesToNat: 'ALL_SUBNETWORKS_ALL_IP_RANGES', subnetworks: [] }],
  });
  expect(backend.routers['my-project'][0]!.bgp).toEqual(bgp);
  expect(backend.sent('POST', US_ROUTERS)).toHaveLength(0);
});

test('chosen subnetworks offer only those of the network in the region, need one, and are the only ones covered', async () => {
  const backend = startWithNetworks();
  renderConsole(PAGE);

  const dialog = await openCreateDialog();
  await fillNat(dialog);
  await userEvent.click(dialog.getByRole('radio', { name: 'Chosen subnetworks' }));
  const offered = within(dialog.getByRole('group', { name: 'Subnetworks' }));
  await waitFor(() => expect(offered.getAllByRole('checkbox')).toHaveLength(2));
  expect(offered.getByRole('checkbox', { name: 'sub-a' })).toBeInTheDocument();
  expect(offered.getByRole('checkbox', { name: 'sub-b' })).toBeInTheDocument();
  expect(dialog.getByRole('button', { name: 'Create' })).toBeDisabled();

  await userEvent.click(offered.getByRole('checkbox', { name: 'sub-a' }));
  await userEvent.click(dialog.getByRole('button', { name: 'Create' }));

  expect(await screen.findByText('Creating Cloud NAT nat-a succeeded')).toBeInTheDocument();
  expect((await rowOf('nat-a')).getByText('sub-a')).toBeInTheDocument();
  expect(backend.sent('POST', US_ROUTERS)[0]?.body).toMatchObject({
    nats: [
      {
        sourceSubnetworkIpRangesToNat: 'LIST_OF_SUBNETWORKS',
        subnetworks: [{ name: 'projects/my-project/regions/us-central1/subnetworks/sub-a', sourceIpRangesToNat: ['ALL_IP_RANGES'] }],
      },
    ],
  });
});

test('a NAT refused because the network already has one keeps the form open with the input and the message', async () => {
  const backend = startWithNetworks();
  backend.routers['my-project'] = [router('my-project', 'europe-west1', 'router-eu', 'net-a', { nats: [nat('nat-eu')] })];
  renderConsole(PAGE);
  await rowOf('nat-eu');

  const dialog = await openCreateDialog();
  await fillNat(dialog, 'nat-second');
  await userEvent.click(dialog.getByRole('button', { name: 'Create' }));

  expect(await dialog.findByText(/already has NAT "nat-eu"/)).toBeInTheDocument();
  expect(dialog.getByLabelText(/^Name/)).toHaveValue('nat-second');
  expect(dialog.getByLabelText(/^Router name/)).toHaveValue('nat-second-router');
  expect(screen.queryByRole('cell', { name: 'nat-second' })).not.toBeInTheDocument();
});

test('an invalid NAT name is explained and not submitted', async () => {
  const backend = startWithNetworks();
  renderConsole(PAGE);

  const dialog = await openCreateDialog();
  await fillNat(dialog, 'Bad_Name');
  await userEvent.clear(dialog.getByLabelText(/^Router name/));
  await userEvent.type(dialog.getByLabelText(/^Router name/), 'router-a');

  expect(dialog.getByLabelText(/^Name/)).toHaveAttribute('aria-invalid', 'true');
  expect(dialog.getAllByText(RESOURCE_NAME_RULE).length).toBeGreaterThan(0);
  expect(dialog.getByRole('button', { name: 'Create' })).toBeDisabled();
  expect(backend.sent('POST', US_ROUTERS)).toHaveLength(0);
});

test('an invalid new router name is explained and not submitted', async () => {
  const backend = startWithNetworks();
  renderConsole(PAGE);

  const dialog = await openCreateDialog();
  await fillNat(dialog);
  await userEvent.clear(dialog.getByLabelText(/^Router name/));
  await userEvent.type(dialog.getByLabelText(/^Router name/), '-router');

  expect(dialog.getByLabelText(/^Router name/)).toHaveAttribute('aria-invalid', 'true');
  expect(dialog.getByRole('button', { name: 'Create' })).toBeDisabled();
  expect(backend.sent('POST', US_ROUTERS)).toHaveLength(0);
});

test('changing a NAT from all subnetworks to sub-a keeps its other settings and lists it covering sub-a', async () => {
  const backend = startWithNetworks();
  backend.routers['my-project'] = [router('my-project', 'us-central1', 'router-a', 'net-a', { nats: [{ ...nat('nat-a'), minPortsPerVm: 128 } as Nat] })];
  renderConsole(PAGE);

  await userEvent.click((await rowOf('nat-a')).getByRole('button', { name: 'Edit coverage of nat-a' }));
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByRole('radio', { name: 'All subnetworks of the region' })).toBeChecked();
  await userEvent.click(dialog.getByRole('radio', { name: 'Chosen subnetworks' }));
  expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled();
  await userEvent.click(await dialog.findByRole('checkbox', { name: 'sub-a' }));
  await userEvent.click(dialog.getByRole('button', { name: 'Save' }));

  expect(await screen.findByText('Updating Cloud NAT nat-a succeeded')).toBeInTheDocument();
  expect(await (await rowOf('nat-a')).findByText('sub-a')).toBeInTheDocument();
  expect(backend.sent('PATCH', `${US_ROUTERS}/router-a`)[0]?.body).toEqual({
    nats: [
      {
        name: 'nat-a',
        natIpAllocateOption: 'AUTO_ONLY',
        minPortsPerVm: 128,
        sourceSubnetworkIpRangesToNat: 'LIST_OF_SUBNETWORKS',
        subnetworks: [{ name: 'projects/my-project/regions/us-central1/subnetworks/sub-a', sourceIpRangesToNat: ['ALL_IP_RANGES'] }],
      },
    ],
  });
});

test('the coverage form starts from the subnetworks the NAT covers', async () => {
  const backend = startWithNetworks();
  backend.routers['my-project'] = [
    router('my-project', 'us-central1', 'router-a', 'net-a', {
      nats: [nat('nat-a', { sourceSubnetworkIpRangesToNat: 'LIST_OF_SUBNETWORKS', subnetworks: [{ name: 'projects/my-project/regions/us-central1/subnetworks/sub-b' }] })],
    }),
  ];
  renderConsole(PAGE);

  await userEvent.click((await rowOf('nat-a')).getByRole('button', { name: 'Edit coverage of nat-a' }));
  const dialog = within(await screen.findByRole('dialog'));

  expect(dialog.getByRole('radio', { name: 'Chosen subnetworks' })).toBeChecked();
  expect(await dialog.findByRole('checkbox', { name: 'sub-a' })).not.toBeChecked();
  expect(dialog.getByRole('checkbox', { name: 'sub-b' })).toBeChecked();
});

test('deleting a NAT whose router holds nothing else deletes the router', async () => {
  const backend = startWithNetworks();
  backend.routers['my-project'] = [router('my-project', 'us-central1', 'router-a', 'net-a', { nats: [nat('nat-a')] })];
  renderConsole(PAGE);

  await userEvent.click((await rowOf('nat-a')).getByRole('button', { name: 'Delete nat-a' }));
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByText(/The router router-a holds nothing else and is deleted with it/)).toBeInTheDocument();
  await userEvent.click(dialog.getByRole('button', { name: 'Delete' }));

  expect(await screen.findByText('Deleting Cloud NAT nat-a succeeded')).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole('cell', { name: 'nat-a' })).not.toBeInTheDocument());
  expect(backend.sent('DELETE', `${US_ROUTERS}/router-a`)).toHaveLength(1);
  expect(backend.routers['my-project']).toEqual([]);
});

test('deleting a NAT whose router also holds BGP settings removes only the NAT', async () => {
  const backend = startWithNetworks();
  const bgp = { asn: 64514 };
  backend.routers['my-project'] = [router('my-project', 'us-central1', 'router-a', 'net-a', { nats: [nat('nat-a')], bgp })];
  renderConsole(PAGE);

  await userEvent.click((await rowOf('nat-a')).getByRole('button', { name: 'Delete nat-a' }));
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByText(/The router router-a keeps its other settings; only the NAT is removed/)).toBeInTheDocument();
  await userEvent.click(dialog.getByRole('button', { name: 'Delete' }));

  expect(await screen.findByText('Deleting Cloud NAT nat-a succeeded')).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole('cell', { name: 'nat-a' })).not.toBeInTheDocument());
  expect(backend.sent('PATCH', `${US_ROUTERS}/router-a`)[0]?.body).toEqual({ nats: [] });
  expect(backend.sent('DELETE', `${US_ROUTERS}/router-a`)).toHaveLength(0);
  expect(backend.routers['my-project'][0]!.bgp).toEqual(bgp);
});

test('a NAT router that is given a NAT by someone else meanwhile is not overwritten', async () => {
  const backend = startWithNetworks();
  backend.routers['my-project'] = [router('my-project', 'us-central1', 'router-b', 'net-a')];
  renderConsole(PAGE);

  const dialog = await openCreateDialog();
  await fillNat(dialog);
  await choose(dialog, /^Router$/, 'router-b');
  backend.routers['my-project'][0]!.nats = [nat('nat-other')];
  await userEvent.click(dialog.getByRole('button', { name: 'Create' }));

  expect(await dialog.findByText(/Router router-b already has NAT nat-other/)).toBeInTheDocument();
  expect(backend.sent('PATCH', `${US_ROUTERS}/router-b`)).toHaveLength(0);
  expect(backend.routers['my-project'][0]!.nats).toEqual([nat('nat-other')]);
});

test('a coverage edit keeps the NAT settings the platform holds now, not those the page loaded', async () => {
  const backend = startWithNetworks();
  backend.routers['my-project'] = [router('my-project', 'us-central1', 'router-a', 'net-a', { nats: [nat('nat-a')] })];
  renderConsole(PAGE);

  await userEvent.click((await rowOf('nat-a')).getByRole('button', { name: 'Edit coverage of nat-a' }));
  const dialog = within(await screen.findByRole('dialog'));
  backend.routers['my-project'][0]!.nats = [{ ...nat('nat-a'), minPortsPerVm: 256 } as Nat];
  await userEvent.click(dialog.getByRole('radio', { name: 'Chosen subnetworks' }));
  await userEvent.click(await dialog.findByRole('checkbox', { name: 'sub-a' }));
  await userEvent.click(dialog.getByRole('button', { name: 'Save' }));

  expect(await screen.findByText('Updating Cloud NAT nat-a succeeded')).toBeInTheDocument();
  expect(backend.sent('PATCH', `${US_ROUTERS}/router-a`)[0]?.body).toMatchObject({ nats: [{ name: 'nat-a', minPortsPerVm: 256 }] });
});

test('a coverage edit of a NAT removed meanwhile is refused instead of bringing it back', async () => {
  const backend = startWithNetworks();
  backend.routers['my-project'] = [router('my-project', 'us-central1', 'router-a', 'net-a', { nats: [nat('nat-a')] })];
  renderConsole(PAGE);

  await userEvent.click((await rowOf('nat-a')).getByRole('button', { name: 'Edit coverage of nat-a' }));
  const dialog = within(await screen.findByRole('dialog'));
  backend.routers['my-project'][0]!.nats = [];
  await userEvent.click(dialog.getByRole('button', { name: 'Save' }));

  expect(await dialog.findByText(/NAT nat-a is no longer on router router-a/)).toBeInTheDocument();
  expect(backend.sent('PATCH', `${US_ROUTERS}/router-a`)).toHaveLength(0);
});

test('deleting a NAT whose router was given BGP settings meanwhile keeps the router', async () => {
  const backend = startWithNetworks();
  backend.routers['my-project'] = [router('my-project', 'us-central1', 'router-a', 'net-a', { nats: [nat('nat-a')] })];
  renderConsole(PAGE);

  await userEvent.click((await rowOf('nat-a')).getByRole('button', { name: 'Delete nat-a' }));
  const dialog = within(await screen.findByRole('dialog'));
  backend.routers['my-project'][0]!.bgp = { asn: 64514 };
  await userEvent.click(dialog.getByRole('button', { name: 'Delete' }));

  expect(await screen.findByText('Deleting Cloud NAT nat-a succeeded')).toBeInTheDocument();
  expect(backend.sent('DELETE', `${US_ROUTERS}/router-a`)).toHaveLength(0);
  expect(backend.sent('PATCH', `${US_ROUTERS}/router-a`)[0]?.body).toEqual({ nats: [] });
  expect(backend.routers['my-project'][0]!.bgp).toEqual({ asn: 64514 });
});

test('a NAT IP that cannot be read is explained', async () => {
  const backend = startWithNetworks();
  backend.routers['my-project'] = [router('my-project', 'us-central1', 'router-a', 'net-a', { nats: [nat('nat-a')] })];
  backend.failNext(
    'GET',
    `${US_ROUTERS}/router-a/getRouterStatus`,
    apiError(403, 'PERMISSION_DENIED', 'permission "compute.routers.get" denied on project "my-project"'),
  );
  renderConsole(PAGE);

  expect(await screen.findByText(/The NAT IPs could not be read: .*compute\.routers\.get/)).toBeInTheDocument();
});
