import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, test } from 'vitest';
import { apiError, type Backend, instance, project, startBackend } from '../../test/backend';
import { server } from '../../test/server';
import { renderConsole } from '../../test/render';

const PAGE = '/compute/instances/us-central1-a/web-1?project=my-project';
const SERIAL_PORT = '/api/compute/v1/projects/my-project/zones/us-central1-a/instances/web-1/serialPort';

function startWithInstance(): Backend {
  const backend = startBackend();
  backend.projects = [project('my-project')];
  backend.instances['my-project'] = [instance('my-project', 'us-central1-a', 'web-1')];
  backend.disks['my-project'] = [];
  return backend;
}

const output = () => screen.getByRole('region', { name: 'Serial port text' });

test('the output is read when the page opens and refreshing appends only what was written since', async () => {
  const starts: (string | null)[] = [];
  const chunks = [
    { contents: 'booting\n', next: '8' },
    { contents: 'login:\n', next: '15' },
  ];
  startWithInstance();
  server.use(
    http.get(`*${SERIAL_PORT}`, ({ request }) => {
      starts.push(new URL(request.url).searchParams.get('start'));
      return HttpResponse.json(chunks.shift());
    }),
  );
  renderConsole(PAGE);

  await waitFor(() => expect(output()).toHaveTextContent('booting'));
  await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));

  await waitFor(() => expect(output().textContent).toBe('booting\nlogin:\n'));
  expect(starts).toEqual(['0', '8']);
});

test('too many reads ask to retry shortly, keep the text and allow a new read', async () => {
  const backend = startWithInstance();
  backend.serialOutput['my-project/us-central1-a/web-1'] = 'booting\n';
  renderConsole(PAGE);
  await waitFor(() => expect(output()).toHaveTextContent('booting'));
  backend.failNext('GET', SERIAL_PORT, apiError(429, 'RESOURCE_EXHAUSTED', 'too many reads'));

  await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));

  expect(await screen.findByText(/Too many reads of the serial port are in progress. Retry in a few seconds/)).toBeInTheDocument();
  expect(output()).toHaveTextContent('booting');

  backend.serialOutput['my-project/us-central1-a/web-1'] = 'booting\nready\n';
  await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  await waitFor(() => expect(output().textContent).toBe('booting\nready\n'));
  expect(screen.queryByText(/Too many reads/)).not.toBeInTheDocument();
});

test('an instance that wrote nothing says so', async () => {
  startWithInstance();
  renderConsole(PAGE);

  expect(await screen.findByText('Nothing was written to the serial port yet.')).toBeInTheDocument();
});
