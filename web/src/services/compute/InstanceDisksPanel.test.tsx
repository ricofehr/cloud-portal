import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { type Backend, disk, instance, LINK, project, startBackend } from '../../test/backend';
import { renderConsole } from '../../test/render';

const PAGE = '/compute/instances/us-central1-a/web-1?project=my-project';
const INSTANCE = '/api/compute/v1/projects/my-project/zones/us-central1-a/instances/web-1';
const INSTANCE_LINK = `${LINK}/projects/my-project/zones/us-central1-a/instances/web-1`;

function startWithDisks(): Backend {
  const backend = startBackend();
  backend.projects = [project('my-project')];
  backend.instances['my-project'] = [instance('my-project', 'us-central1-a', 'web-1')];
  backend.disks['my-project'] = [
    disk('my-project', 'us-central1-a', 'web-1', { users: [INSTANCE_LINK] }),
    disk('my-project', 'us-central1-a', 'data-1'),
    disk('my-project', 'us-central1-a', 'busy-1', { users: [`${LINK}/projects/my-project/zones/us-central1-a/instances/other`] }),
    disk('my-project', 'europe-west1-b', 'eu-data'),
  ];
  return backend;
}

const disksTable = async () => within(await screen.findByRole('table', { name: 'Disks of the instance' }));

async function attach(name: string) {
  await userEvent.click(await screen.findByRole('button', { name: 'Attach disk' }));
  const dialog = within(await screen.findByRole('dialog'));
  await userEvent.click(dialog.getByRole('combobox', { name: /^Disk/ }));
  await userEvent.click(await screen.findByRole('option', { name }));
  await userEvent.click(dialog.getByRole('button', { name: 'Attach' }));
}

test('an unattached disk of the zone is attached and listed with the instance among its users', async () => {
  const backend = startWithDisks();
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('button', { name: 'Attach disk' }));
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('combobox', { name: /^Disk/ }));
  expect(screen.getByRole('option', { name: 'data-1' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'busy-1' })).not.toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'eu-data' })).not.toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'web-1' })).not.toBeInTheDocument();
  await userEvent.keyboard('{Escape}');
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

  await attach('data-1');

  expect(await screen.findByText('Attaching disk data-1 to web-1 succeeded')).toBeInTheDocument();
  expect(await (await disksTable()).findByRole('row', { name: /^data-1 Data/ })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Attach disk' }));
  expect(
    await within(await screen.findByRole('dialog')).findByText('Zone us-central1-a has no unattached disk that is ready.'),
  ).toBeInTheDocument();
  expect(backend.sent('POST', `${INSTANCE}/attachDisk`)[0]?.body).toEqual({
    source: 'projects/my-project/zones/us-central1-a/disks/data-1',
  });
});

test('the boot disk has no detach action and a data disk is detached after confirmation', async () => {
  const backend = startWithDisks();
  renderConsole(PAGE);
  await attach('data-1');
  const table = await disksTable();
  expect(await table.findByRole('button', { name: 'Detach data-1' })).toBeInTheDocument();

  const boot = table.getByRole('row', { name: /^web-1 Boot/ });
  expect(within(boot).queryByRole('button')).not.toBeInTheDocument();
  expect(table.getAllByRole('button', { name: /^Detach/ })).toHaveLength(1);

  await userEvent.click(table.getByRole('button', { name: 'Detach data-1' }));
  expect(backend.sent('POST', `${INSTANCE}/detachDisk`)).toHaveLength(0);
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Detach' }));

  expect(await screen.findByText('Detaching disk data-1 from web-1 succeeded')).toBeInTheDocument();
  await waitFor(() => expect(table.queryByRole('row', { name: /^data-1/ })).not.toBeInTheDocument());
  expect(backend.disks['my-project']![1]!.users).toEqual([]);
});
