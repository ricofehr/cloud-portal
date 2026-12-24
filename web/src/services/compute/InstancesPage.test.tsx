import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { type Backend, instance, project, startBackend } from '../../test/backend';
import { renderConsole } from '../../test/render';

const PAGE = '/compute/instances?project=my-project';
const address = () => screen.getByTestId('address').textContent;

function startWithInstances(): Backend {
  const backend = startBackend();
  backend.projects = [project('my-project'), project('other-project')];
  backend.instances['my-project'] = [
    instance('my-project', 'us-central1-a', 'web-1', {
      labels: { env: 'dev' },
      networkInterfaces: [{ networkIP: '10.128.0.2', accessConfigs: [{ name: 'External NAT', natIP: '203.0.113.7' }] }],
    }),
    instance('my-project', 'europe-west1-b', 'eu-1', {
      status: 'TERMINATED',
      machineType: 'https://gateway.example.com/compute/v1/projects/my-project/zones/europe-west1-b/machineTypes/e2-standard-4',
      networkInterfaces: [{ networkIP: '10.132.0.5' }],
    }),
  ];
  backend.instances['other-project'] = [instance('other-project', 'us-central1-a', 'other-1')];
  return backend;
}

const rowOf = async (name: string) => within((await screen.findByRole('link', { name })).closest('tr')!);

test('instances of every zone are listed across result pages with their fields', async () => {
  const backend = startWithInstances();
  backend.pageSize = 1;
  renderConsole(PAGE);

  const web = await rowOf('web-1');
  expect(web.getByText('us-central1-a')).toBeInTheDocument();
  expect(web.getByText('RUNNING')).toBeInTheDocument();
  expect(web.getByText('e2-small')).toBeInTheDocument();
  expect(web.getByText('10.128.0.2')).toBeInTheDocument();
  expect(web.getByText('203.0.113.7')).toBeInTheDocument();
  expect(web.getByText('env: dev')).toBeInTheDocument();
  const eu = await rowOf('eu-1');
  expect(eu.getByText('europe-west1-b')).toBeInTheDocument();
  expect(eu.getByText('TERMINATED')).toBeInTheDocument();
  expect(eu.getByText('e2-standard-4')).toBeInTheDocument();
  expect(eu.getByText('10.132.0.5')).toBeInTheDocument();
  expect(eu.queryByText(/^203\.0\.113\./)).not.toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'External IP' })).toBeInTheDocument();
  expect(backend.sent('GET', '/api/compute/v1/projects/my-project/aggregated/instances').length).toBeGreaterThanOrEqual(2);
});

test('a project without instance says so and offers to create one', async () => {
  const backend = startWithInstances();
  backend.instances['my-project'] = [];
  renderConsole(PAGE);

  expect(await screen.findByText(/This project has no VM instance/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Create instance' })).toBeEnabled();
});

test('selecting an instance opens its page, which keeps the project in the address', async () => {
  startWithInstances();
  renderConsole(PAGE);

  await userEvent.click(await screen.findByRole('link', { name: 'eu-1' }));

  await waitFor(() => expect(address()).toBe('/compute/instances/europe-west1-b/eu-1?project=my-project'));
});

test('switching project lists the instances of the new project', async () => {
  startWithInstances();
  renderConsole(PAGE);
  expect(await screen.findByRole('link', { name: 'web-1' })).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Current project: my-project' }));
  await userEvent.click(await screen.findByRole('button', { name: /other-project/ }));

  expect(await screen.findByRole('link', { name: 'other-1' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'web-1' })).not.toBeInTheDocument();
  expect(address()).toBe('/compute/instances?project=other-project');
});
