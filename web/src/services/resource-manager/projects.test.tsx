import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { deletionPollDelay, type Project, projectsKey, useProjects } from './projects';

let listed: Project[];
let listings: number;

beforeEach(() => {
  listings = 0;
  vi.useFakeTimers();
  vi.stubGlobal(
    'fetch',
    vi.fn(() => {
      listings += 1;
      return Promise.resolve(Response.json({ projects: listed }));
    }),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const minutes = (count: number) => act(() => vi.advanceTimersByTimeAsync(count * 60_000));

function watchProjects() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  renderHook(() => useProjects(), { wrapper });
  return queryClient;
}

test('the delay between looks at a deletion grows from 3 s to 30 s and ends after 5 minutes', () => {
  expect(deletionPollDelay(0)).toBe(3000);
  expect(deletionPollDelay(6000)).toBe(6000);
  expect(deletionPollDelay(60_000)).toBe(30_000);
  expect(deletionPollDelay(5 * 60_000 - 1)).toBe(30_000);
  expect(deletionPollDelay(5 * 60_000)).toBe(false);
});

test('a project that stays in deletion stops being polled, and a refresh still refetches', async () => {
  listed = [{ projectId: 'stuck-project', lifecycleState: 'DELETE_REQUESTED' }];
  const queryClient = watchProjects();

  await minutes(6);
  const polled = listings;
  expect(polled).toBeGreaterThan(5);
  expect(polled).toBeLessThan(25);

  await minutes(30);
  expect(listings).toBe(polled);

  await act(() => queryClient.invalidateQueries({ queryKey: projectsKey }));
  expect(listings).toBe(polled + 1);
  await minutes(30);
  expect(listings).toBe(polled + 1);
});

test('polling ends as soon as the project is gone, and no polling happens without a deletion', async () => {
  listed = [{ projectId: 'leaving-project', lifecycleState: 'DELETE_REQUESTED' }];
  watchProjects();
  await act(() => vi.advanceTimersByTimeAsync(4000));
  expect(listings).toBe(2);

  listed = [{ projectId: 'other-project', lifecycleState: 'ACTIVE' }];
  await minutes(10);

  expect(listings).toBe(3);
});
