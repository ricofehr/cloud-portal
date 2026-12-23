import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { project, startBackend } from '../test/backend';
import { renderInShell } from '../test/render';
import { projectsKey, useProjects } from '../services/resource-manager/projects';
import { type Operation, useOperation } from './operations';

function Harness({ operation }: { operation: Operation }) {
  const projects = useProjects();
  const follow = useOperation();
  return (
    <>
      <button onClick={() => void follow(operation, { description: 'Creating project new-project', invalidate: [projectsKey] })}>
        Follow
      </button>
      <ul>{projects.data?.map(({ projectId }) => <li key={projectId}>{projectId}</li>)}</ul>
    </>
  );
}

test('an operation is shown in progress, then succeeded, and the list is refreshed', async () => {
  const backend = startBackend();
  backend.projects = [project('old-project')];
  backend.operations['operations/op-1'] = { name: 'operations/op-1', done: false };
  renderInShell(<Harness operation={{ name: 'operations/op-1' }} />);
  expect(await screen.findByText('old-project')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Follow' }));
  expect(await screen.findByText('Creating project new-project…')).toBeInTheDocument();
  await waitFor(() => expect(backend.sent('GET', '/api/cloudresourcemanager/v1/operations/op-1')).toHaveLength(1));
  expect(screen.queryByText('new-project')).not.toBeInTheDocument();

  backend.projects.push(project('new-project'));
  backend.operations['operations/op-1'] = { name: 'operations/op-1', done: true };

  expect(await screen.findByText('Creating project new-project succeeded', {}, { timeout: 3000 })).toBeInTheDocument();
  expect(await screen.findByText('new-project')).toBeInTheDocument();
  expect(backend.sent('GET', '/api/cloudresourcemanager/v1/operations/op-1')).toHaveLength(2);
});

test('a failed operation shows the platform message', async () => {
  const backend = startBackend();
  backend.operations['operations/op-2'] = {
    name: 'operations/op-2',
    done: true,
    error: { code: 9, message: 'namespace cloud-new-project already exists' },
  };
  renderInShell(<Harness operation={{ name: 'operations/op-2' }} />);

  await userEvent.click(screen.getByRole('button', { name: 'Follow' }));

  expect(
    await screen.findByText('Creating project new-project failed: namespace cloud-new-project already exists'),
  ).toBeInTheDocument();
});

test('a notification can be dismissed', async () => {
  const backend = startBackend();
  backend.operations['operations/op-3'] = { name: 'operations/op-3', done: true };
  renderInShell(<Harness operation={{ name: 'operations/op-3' }} />);
  await userEvent.click(screen.getByRole('button', { name: 'Follow' }));
  expect(await screen.findByText('Creating project new-project succeeded')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Close' }));

  expect(screen.queryByText('Creating project new-project succeeded')).not.toBeInTheDocument();
});

test('an operation that never finishes is given up on after ten minutes', async () => {
  vi.useFakeTimers();
  let polls = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url.includes('/operations/')) polls += 1;
      return Promise.resolve(Response.json(url.includes('/operations/') ? { name: 'operations/op-4', done: false } : {}));
    }),
  );
  try {
    renderInShell(<Harness operation={{ name: 'operations/op-4' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Follow' }));

    await act(() => vi.advanceTimersByTimeAsync(9 * 60_000));
    expect(screen.getByText('Creating project new-project…')).toBeInTheDocument();

    await act(() => vi.advanceTimersByTimeAsync(2 * 60_000));
    expect(
      screen.getByText(
        'Creating project new-project is still running on the platform and its outcome is unknown. Check again later.',
      ),
    ).toBeInTheDocument();
    const polled = polls;
    expect(polled).toBeGreaterThan(100);

    await act(() => vi.advanceTimersByTimeAsync(60 * 60_000));
    expect(polls).toBe(polled);
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

const COMPUTE = 'https://gateway.example.com/compute/v1/projects/my-project';

test.each([
  {
    scope: 'zonal',
    operation: { zone: `${COMPUTE}/zones/us-central1-a`, selfLink: `${COMPUTE}/zones/us-central1-a/operations/op-z` },
    path: '/api/compute/v1/projects/my-project/zones/us-central1-a/operations/op-z',
    name: 'op-z',
  },
  {
    scope: 'regional',
    operation: { region: `${COMPUTE}/regions/us-central1`, selfLink: `${COMPUTE}/regions/us-central1/operations/op-r` },
    path: '/api/compute/v1/projects/my-project/regions/us-central1/operations/op-r',
    name: 'op-r',
  },
  {
    scope: 'zonal (without selfLink)',
    operation: { zone: `${COMPUTE}/zones/us-central1-b` },
    path: '/api/compute/v1/projects/my-project/zones/us-central1-b/operations/op-zb',
    name: 'op-zb',
  },
  {
    scope: 'global',
    operation: { selfLink: `${COMPUTE}/global/operations/op-g` },
    path: '/api/compute/v1/projects/my-project/global/operations/op-g',
    name: 'op-g',
  },
])('a $scope Compute operation is followed where it was issued until DONE', async ({ operation, path, name }) => {
  const backend = startBackend();
  const running: Operation = { kind: 'compute#operation', name, status: 'RUNNING', ...operation };
  backend.operations[name] = running;
  renderInShell(<Harness operation={running} />);

  await userEvent.click(screen.getByRole('button', { name: 'Follow' }));
  await waitFor(() => expect(backend.sent('GET', path)).toHaveLength(1));
  backend.operations[name] = { ...running, status: 'DONE' };

  expect(await screen.findByText('Creating project new-project succeeded', {}, { timeout: 3000 })).toBeInTheDocument();
  expect(backend.sent('GET', '/api/cloudresourcemanager/v1/operations/' + name)).toHaveLength(0);
});

test('a failed Compute operation shows the messages of its errors', async () => {
  const backend = startBackend();
  const operation: Operation = {
    kind: 'compute#operation',
    name: 'op-fail',
    status: 'RUNNING',
    zone: `${COMPUTE}/zones/us-central1-a`,
    selfLink: `${COMPUTE}/zones/us-central1-a/operations/op-fail`,
  };
  backend.operations['op-fail'] = {
    ...operation,
    status: 'DONE',
    error: { errors: [{ message: 'disk "web-1" could not be provisioned' }] },
  };
  renderInShell(<Harness operation={operation} />);

  await userEvent.click(screen.getByRole('button', { name: 'Follow' }));

  expect(
    await screen.findByText('Creating project new-project failed: disk "web-1" could not be provisioned'),
  ).toBeInTheDocument();
});
