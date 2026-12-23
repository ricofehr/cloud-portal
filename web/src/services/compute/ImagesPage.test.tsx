import { screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { image, startBackend } from '../../test/backend';
import { renderConsole } from '../../test/render';

const tableOf = async (project: string) => within(await screen.findByRole('table', { name: `Images of ${project}` }));

test('the images of every configured project are listed, grouped by project', async () => {
  const backend = startBackend();
  backend.images['debian-cloud'] = [image('debian-12-v1', 'debian-12', { diskSizeGb: '10', description: 'Debian 12' })];
  backend.images['ubuntu-os-cloud'] = [image('ubuntu-24-v1', 'ubuntu-24', { architecture: 'ARM64', diskSizeGb: '12' })];
  renderConsole('/compute/images');

  const debian = await tableOf('debian-cloud');
  const row = within(debian.getByText('debian-12-v1').closest('tr')!);
  expect(row.getByText('debian-cloud')).toBeInTheDocument();
  expect(row.getByText('debian-12')).toBeInTheDocument();
  expect(row.getByText('Debian 12')).toBeInTheDocument();
  expect(row.getByText('X86_64')).toBeInTheDocument();
  expect(row.getByText('10 GB')).toBeInTheDocument();
  expect(row.getByText('READY')).toBeInTheDocument();

  const ubuntu = await tableOf('ubuntu-os-cloud');
  expect(ubuntu.getByText('ubuntu-24-v1')).toBeInTheDocument();
  expect(ubuntu.getByText('ARM64')).toBeInTheDocument();
  expect(debian.queryByText('ubuntu-24-v1')).not.toBeInTheDocument();
});

test('a project that cannot be listed is named and the others are still shown', async () => {
  const backend = startBackend();
  backend.images['debian-cloud'] = [image('debian-12-v1', 'debian-12')];
  renderConsole('/compute/images');

  expect(await screen.findByText(/The images of ubuntu-os-cloud could not be listed/)).toBeInTheDocument();
  expect((await tableOf('debian-cloud')).getByText('debian-12-v1')).toBeInTheDocument();
});

test('an image that is not ready is listed with its status', async () => {
  const backend = startBackend();
  backend.images['debian-cloud'] = [image('debian-12-v2', 'debian-12', { status: 'PENDING' })];
  backend.images['ubuntu-os-cloud'] = [];
  renderConsole('/compute/images');

  const row = within((await (await tableOf('debian-cloud')).findByText('debian-12-v2')).closest('tr')!);
  expect(row.getByText('PENDING')).toBeInTheDocument();
});
