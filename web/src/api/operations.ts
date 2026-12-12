import { type QueryKey, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useNotify } from '../app/notifications';
import { api } from './client';
import { errorMessage } from './errors';

export interface Operation {
  name: string;
  done?: boolean;
  error?: { code: number; message: string };
}

interface FollowOptions {
  description: string;
  invalidate: QueryKey[];
}

const FIRST_POLL_DELAY_MS = 200;
const MAX_POLL_DELAY_MS = 5000;
const GIVE_UP_AFTER_MS = 10 * 60_000;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Resolves with the finished operation, or with nothing when it is still running at the bound. */
async function pollUntilDone(operation: Operation): Promise<Operation | undefined> {
  const deadline = Date.now() + GIVE_UP_AFTER_MS;
  let current = operation;
  for (let delay = FIRST_POLL_DELAY_MS; !current.done; delay = Math.min(delay * 2, MAX_POLL_DELAY_MS)) {
    if (Date.now() >= deadline) return undefined;
    await wait(delay);
    current = await api.get<Operation>('/cloudresourcemanager/v1/operations/{operation}', {
      params: { operation: operation.name.replace(/^operations\//, '') },
    });
  }
  return current;
}

export function useOperation(): (operation: Operation, options: FollowOptions) => Promise<void> {
  const notify = useNotify();
  const queryClient = useQueryClient();

  return useCallback(
    async (operation, { description, invalidate }) => {
      const id = operation.name;
      notify({ id, severity: 'info', message: `${description}…` });
      try {
        const finished = await pollUntilDone(operation);
        if (!finished) {
          notify({
            id,
            severity: 'warning',
            message: `${description} is still running on the platform and its outcome is unknown. Check again later.`,
          });
          return;
        }
        if (finished.error) {
          notify({ id, severity: 'error', message: `${description} failed: ${finished.error.message}` });
          return;
        }
        notify({ id, severity: 'success', message: `${description} succeeded` });
        await Promise.all(invalidate.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
      } catch (error) {
        notify({ id, severity: 'error', message: `${description} failed: ${errorMessage(error)}` });
      }
    },
    [notify, queryClient],
  );
}
