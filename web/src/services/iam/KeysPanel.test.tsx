import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { HttpResponse } from 'msw';
import { KEY_FILE, project, serviceAccount, startBackend } from '../../test/backend';
import { renderConsole } from '../../test/render';

const BUILDER = 'builder@my-project.iam.gserviceaccount.com';
const ADDRESS = `/iam-admin/serviceaccounts/${encodeURIComponent(BUILDER)}?project=my-project`;

let downloads: { fileName: string; content: Blob }[];
const revokeObjectURL = vi.fn();
const pendingDownloads = new Map<string, Blob>();
const createObjectURL = vi.fn((content: Blob) => {
  const url = `blob:download-${pendingDownloads.size + 1}`;
  pendingDownloads.set(url, content);
  return url;
});

beforeEach(() => {
  downloads = [];
  revokeObjectURL.mockClear();
  pendingDownloads.clear();
  createObjectURL.mockClear();
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push({ fileName: this.download, content: pendingDownloads.get(this.href)! });
  });
});

afterEach(() => vi.restoreAllMocks());

function startWithAccount() {
  const backend = startBackend();
  backend.projects = [project('my-project')];
  backend.accounts['my-project'] = [serviceAccount('builder', 'my-project')];
  return backend;
}

test('a service account opened from the list shows its keys', async () => {
  const backend = startWithAccount();
  backend.keys[BUILDER] = [
    { name: `projects/my-project/serviceAccounts/${BUILDER}/keys/existing-key`, validAfterTime: '2026-01-01T00:00:00Z' },
  ];
  renderConsole('/iam-admin/serviceaccounts?project=my-project');

  await userEvent.click(await screen.findByRole('link', { name: BUILDER }));

  expect(await screen.findByText('existing-key')).toBeInTheDocument();
  expect(screen.getByTestId('address')).toHaveTextContent(ADDRESS);
});

test('creating a key downloads its file once and keeps no private material', async () => {
  startWithAccount();
  const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
  const { queryClient } = renderConsole(ADDRESS);

  await userEvent.click(await screen.findByRole('button', { name: 'Create key' }));

  expect(await screen.findByText(/It cannot be downloaded again/)).toBeInTheDocument();
  expect(await screen.findByText('key-1')).toBeInTheDocument();
  expect(downloads).toHaveLength(1);
  expect(downloads[0]!.fileName).toBe('my-project-key-1.json');
  expect(await downloads[0]!.content.text()).toBe(KEY_FILE);
  expect(revokeObjectURL).not.toHaveBeenCalled();
  const revocations = setTimeoutSpy.mock.calls.filter(([, delay]) => delay === 60_000);
  expect(revocations).toHaveLength(1);
  (revocations[0]![0] as () => void)();
  expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:download-1');

  await waitFor(() => expect(queryClient.isFetching()).toBe(0));
  const cached = JSON.stringify([
    queryClient.getQueryCache().getAll().map((query) => query.state),
    queryClient.getMutationCache().getAll().map((mutation) => mutation.state),
  ]);
  expect(cached).toContain('key-1');
  expect(cached).not.toContain('privateKeyData');
  expect(cached).not.toContain(btoa(KEY_FILE));
  expect(cached).not.toContain('PRIVATE-KEY-MATERIAL');
  expect(document.body.innerHTML).not.toContain('PRIVATE-KEY-MATERIAL');
});

test('a key is deleted after confirmation and leaves the list', async () => {
  const backend = startWithAccount();
  backend.keys[BUILDER] = [
    { name: `projects/my-project/serviceAccounts/${BUILDER}/keys/old-key`, validAfterTime: '2026-01-01T00:00:00Z' },
  ];
  renderConsole(ADDRESS);

  await userEvent.click(await screen.findByRole('button', { name: 'Delete key old-key' }));
  expect(screen.getByText(/stops working at once/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Delete' }));

  expect(await screen.findByText('This service account has no key.')).toBeInTheDocument();
  expect(screen.queryByText('old-key')).not.toBeInTheDocument();
});

test('an answer without a key file is reported and nothing is downloaded', async () => {
  const backend = startWithAccount();
  const key = { name: `projects/my-project/serviceAccounts/${BUILDER}/keys/empty-key`, validAfterTime: '2026-01-01T00:00:00Z' };
  backend.keys[BUILDER] = [key];
  backend.failNext('POST', `/api/iam/v1/projects/my-project/serviceAccounts/${BUILDER}/keys`, HttpResponse.json(key));
  renderConsole(ADDRESS);

  await userEvent.click(await screen.findByRole('button', { name: 'Create key' }));

  expect(
    await screen.findByText('The platform returned no key file for key empty-key; delete this key and create another.'),
  ).toBeInTheDocument();
  expect(downloads).toHaveLength(0);
  expect(createObjectURL).not.toHaveBeenCalled();
  expect(screen.queryByText(/It cannot be downloaded again/)).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Delete key empty-key' })).toBeInTheDocument();
});
