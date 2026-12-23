import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { apiError, type Backend, disk, image, LINK, project, startBackend } from '../../test/backend';
import { renderConsole } from '../../test/render';
import { disksKey } from './disks';

const PAGE = '/compute/disks?project=my-project';
const DISKS = '/api/compute/v1/projects/my-project/zones/us-central1-a/disks';
const instanceLink = (name: string) => `${LINK}/projects/my-project/zones/us-central1-a/instances/${name}`;

function startWithDisks(): Backend {
  const backend = startBackend();
  backend.projects = [project('my-project'), project('other-project')];
  backend.disks['my-project'] = [disk('my-project', 'us-central1-a', 'data-1', { labels: { env: 'dev' } })];
  return backend;
}

const rowOf = async (name: string) => within((await screen.findByRole('cell', { name })).closest('tr')!);

async function choose(label: RegExp, option: string) {
  await userEvent.click(screen.getByRole('combobox', { name: label }));
  await userEvent.click(await screen.findByRole('option', { name: option }));
}

async function openCreateDialog() {
  await userEvent.click(await screen.findByRole('button', { name: 'Create disk' }));
  return within(await screen.findByRole('dialog'));
}

test('disks of every zone are listed across result pages with their fields', async () => {
  const backend = startWithDisks();
  backend.pageSize = 2;
  backend.disks['my-project'] = [
    disk('my-project', 'us-central1-a', 'boot-1', {
      sizeGb: '20',
      sourceImage: 'projects/debian-cloud/global/images/family/debian-12',
      users: [instanceLink('web-1'), instanceLink('web-2')],
    }),
    disk('my-project', 'us-central1-a', 'data-1', { labels: { env: 'dev' } }),
    disk('my-project', 'europe-west1-b', 'eu-data', {
      type: `${LINK}/projects/my-project/zones/europe-west1-b/diskTypes/pd-ssd`,
    }),
  ];
  renderConsole(PAGE);

  const boot = await rowOf('boot-1');
  expect(boot.getByText('us-central1-a')).toBeInTheDocument();
  expect(boot.getByText('20 GB')).toBeInTheDocument();
  expect(boot.getByText('pd-standard')).toBeInTheDocument();
  expect(boot.getByText('READY')).toBeInTheDocument();
  expect(boot.getByText('debian-12')).toBeInTheDocument();
  expect(boot.getByText('web-1, web-2')).toBeInTheDocument();
  expect((await rowOf('data-1')).getByText('env: dev')).toBeInTheDocument();
  const european = await rowOf('eu-data');
  expect(european.getByText('europe-west1-b')).toBeInTheDocument();
  expect(european.getByText('pd-ssd')).toBeInTheDocument();
  expect(backend.sent('GET', '/api/compute/v1/projects/my-project/aggregated/disks').length).toBeGreaterThanOrEqual(2);
});

test('a project without disk says so and offers to create one', async () => {
  const backend = startWithDisks();
  backend.disks['my-project'] = [];
  renderConsole(PAGE);

  expect(await screen.findByText('No disk in this project yet. Create one to get started.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Create disk' })).toBeEnabled();
});

test('switching project lists the disks of the new project', async () => {
  const backend = startWithDisks();
  backend.disks['other-project'] = [disk('other-project', 'us-central1-b', 'other-data')];
  renderConsole(PAGE);
  await rowOf('data-1');

  await userEvent.click(screen.getByRole('button', { name: 'Current project: my-project' }));
  await userEvent.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: /other-project/ }));

  await rowOf('other-data');
  expect(screen.queryByRole('cell', { name: 'data-1' })).not.toBeInTheDocument();
});

test('a blank disk is created with its zone, type, size and labels and listed', async () => {
  const backend = startWithDisks();
  renderConsole(PAGE);

  const dialog = await openCreateDialog();
  await userEvent.type(dialog.getByLabelText(/^Name/), 'scratch');
  await choose(/^Zone/, 'us-central1-a');
  await choose(/^Disk type/, 'pd-ssd');
  await userEvent.clear(dialog.getByLabelText(/^Size/));
  await userEvent.type(dialog.getByLabelText(/^Size/), '50');
  await userEvent.click(dialog.getByRole('button', { name: 'Add label' }));
  await userEvent.type(dialog.getByLabelText('Label 1 key'), 'env');
  await userEvent.type(dialog.getByLabelText('Label 1 value'), 'dev');
  await userEvent.click(dialog.getByRole('button', { name: 'Create' }));

  expect(await screen.findByText('Creating disk scratch succeeded')).toBeInTheDocument();
  const row = await rowOf('scratch');
  expect(row.getByText('50 GB')).toBeInTheDocument();
  expect(row.getByText('pd-ssd')).toBeInTheDocument();
  expect(row.getByText('env: dev')).toBeInTheDocument();
  expect(backend.sent('POST', DISKS)[0]?.body).toEqual({
    name: 'scratch',
    type: 'zones/us-central1-a/diskTypes/pd-ssd',
    sizeGb: '50',
    labels: { env: 'dev' },
  });
});

test('a name that breaks the rules is explained and not submitted', async () => {
  const backend = startWithDisks();
  renderConsole(PAGE);

  const dialog = await openCreateDialog();
  await userEvent.type(dialog.getByLabelText(/^Name/), 'Bad_Name-');
  await choose(/^Zone/, 'us-central1-a');
  await choose(/^Disk type/, 'pd-ssd');

  expect(dialog.getByLabelText(/^Name/)).toBeInvalid();
  expect(dialog.getByText(/lowercase letters, digits and hyphens, starting with a letter/)).toBeInTheDocument();
  expect(dialog.getByRole('button', { name: 'Create' })).toBeDisabled();
  expect(backend.sent('POST', DISKS)).toHaveLength(0);
});

test('a disk from an image needs at least the size of the image and offers ready images only', async () => {
  const backend = startWithDisks();
  backend.images['debian-cloud'] = [
    image('debian-12-v1', 'debian-12', { diskSizeGb: '20' }),
    image('debian-13-v1', 'debian-13', { status: 'PENDING' }),
  ];
  backend.images['ubuntu-os-cloud'] = [];
  renderConsole(PAGE);

  const dialog = await openCreateDialog();
  await userEvent.type(dialog.getByLabelText(/^Name/), 'from-image');
  await choose(/^Zone/, 'us-central1-a');
  await choose(/^Disk type/, 'pd-standard');
  await choose(/^Source/, 'Image or image family');
  await choose(/^Image project/, 'debian-cloud');
  await userEvent.click(await dialog.findByRole('combobox', { name: /^Image$/ }));
  expect(screen.queryByRole('option', { name: 'debian-13-v1' })).not.toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'debian-13 (family)' })).not.toBeInTheDocument();
  await userEvent.click(await screen.findByRole('option', { name: 'debian-12-v1' }));

  expect(dialog.getByText(/At least 20 GB/)).toBeInTheDocument();
  expect(dialog.getByLabelText(/^Size/)).toBeInvalid();
  expect(dialog.getByRole('button', { name: 'Create' })).toBeDisabled();
  expect(backend.sent('POST', DISKS)).toHaveLength(0);

  await userEvent.clear(dialog.getByLabelText(/^Size/));
  await userEvent.type(dialog.getByLabelText(/^Size/), '20');
  await userEvent.click(dialog.getByRole('button', { name: 'Create' }));

  expect(await screen.findByText('Creating disk from-image succeeded')).toBeInTheDocument();
  expect(backend.sent('POST', DISKS)[0]?.body).toMatchObject({
    sizeGb: '20',
    sourceImage: 'projects/debian-cloud/global/images/debian-12-v1',
  });
});

test('an image family is sent as a family link and an image project alone is not enough', async () => {
  const backend = startWithDisks();
  backend.images['debian-cloud'] = [image('debian-12-v1', 'debian-12')];
  backend.images['ubuntu-os-cloud'] = [];
  renderConsole(PAGE);

  const dialog = await openCreateDialog();
  await userEvent.type(dialog.getByLabelText(/^Name/), 'from-family');
  await choose(/^Zone/, 'us-central1-a');
  await choose(/^Disk type/, 'pd-standard');
  await choose(/^Source/, 'Image or image family');
  await choose(/^Image project/, 'debian-cloud');
  expect(dialog.getByRole('button', { name: 'Create' })).toBeDisabled();

  await userEvent.click(await dialog.findByRole('combobox', { name: /^Image$/ }));
  await userEvent.click(await screen.findByRole('option', { name: 'debian-12 (family)' }));
  await userEvent.click(dialog.getByRole('button', { name: 'Create' }));

  expect(await screen.findByText('Creating disk from-family succeeded')).toBeInTheDocument();
  expect(backend.sent('POST', DISKS)[0]?.body).toMatchObject({
    sourceImage: 'projects/debian-cloud/global/images/family/debian-12',
  });
});

test('a platform error keeps the creation form open with the input', async () => {
  const backend = startWithDisks();
  renderConsole(PAGE);

  const dialog = await openCreateDialog();
  await userEvent.type(dialog.getByLabelText(/^Name/), 'data-1');
  await choose(/^Zone/, 'us-central1-a');
  await choose(/^Disk type/, 'pd-ssd');
  await userEvent.click(dialog.getByRole('button', { name: 'Create' }));

  expect(await dialog.findByText("The resource 'data-1' already exists")).toBeInTheDocument();
  expect(dialog.getByLabelText(/^Name/)).toHaveValue('data-1');
  expect(dialog.getByRole('combobox', { name: /^Zone/ })).toHaveTextContent('us-central1-a');
  expect(backend.sent('POST', DISKS)).toHaveLength(1);
});

test('a disk grows and shows its new size once the operation is done', async () => {
  const backend = startWithDisks();
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Resize data-1' }));
  const dialog = within(await screen.findByRole('dialog'));
  await userEvent.clear(dialog.getByLabelText(/^New size/));
  await userEvent.type(dialog.getByLabelText(/^New size/), '20');
  await userEvent.click(dialog.getByRole('button', { name: 'Resize' }));

  expect(await screen.findByText('Resizing disk data-1 succeeded')).toBeInTheDocument();
  expect((await rowOf('data-1')).getByText('20 GB')).toBeInTheDocument();
  expect(backend.sent('POST', `${DISKS}/data-1/resize`)[0]?.body).toEqual({ sizeGb: '20' });
});

test('a size that is not larger than the current one is explained and not submitted', async () => {
  const backend = startWithDisks();
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Resize data-1' }));
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByText(/Disks can only grow/)).toBeInTheDocument();
  expect(dialog.getByRole('button', { name: 'Resize' })).toBeDisabled();

  await userEvent.clear(dialog.getByLabelText(/^New size/));
  await userEvent.type(dialog.getByLabelText(/^New size/), '5');
  expect(dialog.getByLabelText(/^New size/)).toBeInvalid();
  expect(dialog.getByRole('button', { name: 'Resize' })).toBeDisabled();
  await userEvent.type(dialog.getByLabelText(/^New size/), '{Enter}');
  expect(backend.sent('POST', `${DISKS}/data-1/resize`)).toHaveLength(0);
});

test('labels are saved with the fingerprint that was read', async () => {
  const backend = startWithDisks();
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Edit labels of data-1' }));
  const dialog = within(await screen.findByRole('dialog'));
  await userEvent.clear(dialog.getByLabelText('Label 1 value'));
  await userEvent.type(dialog.getByLabelText('Label 1 value'), 'prod');
  await userEvent.click(dialog.getByRole('button', { name: 'Save' }));

  expect(await screen.findByText('Updating labels of disk data-1 succeeded')).toBeInTheDocument();
  expect((await rowOf('data-1')).getByText('env: prod')).toBeInTheDocument();
  expect(backend.sent('POST', `${DISKS}/data-1/setLabels`)[0]?.body).toEqual({
    labels: { env: 'prod' },
    labelFingerprint: 'disk-fp-0',
  });
});

test('labels saved over a concurrent change keep the edit, reload the disk and can be saved again', async () => {
  const backend = startWithDisks();
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Edit labels of data-1' }));
  const dialog = within(await screen.findByRole('dialog'));
  Object.assign(backend.disks['my-project']![0]!, { labels: { env: 'dev', owner: 'ada' }, labelFingerprint: 'disk-fp-9' });
  await userEvent.clear(dialog.getByLabelText('Label 1 value'));
  await userEvent.type(dialog.getByLabelText('Label 1 value'), 'prod');
  await userEvent.click(dialog.getByRole('button', { name: 'Save' }));

  expect(await dialog.findByText(/The disk data-1 changed meanwhile/)).toBeInTheDocument();
  expect(dialog.getByLabelText('Label 1 value')).toHaveValue('prod');
  await waitFor(() => expect(backend.sent('GET', '/api/compute/v1/projects/my-project/aggregated/disks').length).toBeGreaterThan(1));

  await userEvent.click(dialog.getByRole('button', { name: 'Save' }));

  expect(await screen.findByText('Updating labels of disk data-1 succeeded')).toBeInTheDocument();
  expect(backend.sent('POST', `${DISKS}/data-1/setLabels`)[1]?.body).toEqual({
    labels: { env: 'prod' },
    labelFingerprint: 'disk-fp-9',
  });
});

test('a reload of the list while the labels are edited does not hide a concurrent change', async () => {
  const backend = startWithDisks();
  const { queryClient } = renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Edit labels of data-1' }));
  const dialog = within(await screen.findByRole('dialog'));
  Object.assign(backend.disks['my-project']![0]!, { labels: { team: 'x' }, labelFingerprint: 'disk-fp-9' });
  await act(() => queryClient.invalidateQueries({ queryKey: disksKey('my-project') }));
  await userEvent.click(dialog.getByRole('button', { name: 'Save' }));

  expect(await dialog.findByText(/The disk data-1 changed meanwhile/)).toBeInTheDocument();
  expect(backend.sent('POST', `${DISKS}/data-1/setLabels`)[0]?.body).toMatchObject({ labelFingerprint: 'disk-fp-0' });
  expect(backend.disks['my-project']![0]!.labels).toEqual({ team: 'x' });
});

test('a disk in use cannot be deleted and names the instance using it', async () => {
  const backend = startWithDisks();
  backend.disks['my-project'] = [disk('my-project', 'us-central1-a', 'boot-1', { users: [instanceLink('web-1')] })];
  renderConsole(PAGE);

  const button = await screen.findByRole('button', { name: 'Delete boot-1 (in use by web-1)' });
  expect(button).toBeDisabled();
  expect(button.parentElement).toHaveAttribute('title', 'In use by web-1');
  expect(backend.sent('DELETE', `${DISKS}/boot-1`)).toHaveLength(0);
});

test('an unused disk is deleted after confirmation and leaves the list', async () => {
  const backend = startWithDisks();
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Delete data-1' }));
  expect(backend.sent('DELETE', `${DISKS}/data-1`)).toHaveLength(0);
  const dialog = within(await screen.findByRole('dialog'));
  await userEvent.click(dialog.getByRole('button', { name: 'Delete' }));

  expect(await screen.findByText('Deleting disk data-1 succeeded')).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole('cell', { name: 'data-1' })).not.toBeInTheDocument());
  expect(backend.sent('DELETE', `${DISKS}/data-1`)).toHaveLength(1);
});

test('a refused deletion keeps the confirmation open with the platform message', async () => {
  const backend = startWithDisks();
  backend.failNext('DELETE', `${DISKS}/data-1`, apiError(400, 'FAILED_PRECONDITION', 'The disk is being used'));
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Delete data-1' }));
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));

  expect(await screen.findByText('The disk is being used')).toBeInTheDocument();
  expect(screen.getByRole('dialog')).toBeInTheDocument();
});

test('a project whose disks cannot be listed shows the platform message', async () => {
  startBackend().projects = [project('my-project')];
  renderConsole(PAGE);

  expect(await screen.findByText('You do not have permission to view this page')).toBeInTheDocument();
});
