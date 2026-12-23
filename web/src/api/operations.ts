import { type QueryKey, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useNotify } from '../app/notifications';
import { api } from './client';
import { errorMessage } from './errors';

export interface Operation {
  name: string;
  done?: boolean;
  /** Compute reports completion as `DONE` rather than with `done`. */
  status?: string;
  kind?: string;
  /** Compute's scope links: they name the gateway, so only their last segments are used. */
  zone?: string;
  region?: string;
  selfLink?: string;
  error?: { code?: number | string; message?: string; errors?: { message?: string }[] };
}

interface FollowOptions {
  description: string;
  invalidate: QueryKey[];
}

const FIRST_POLL_DELAY_MS = 200;
const MAX_POLL_DELAY_MS = 5000;
const GIVE_UP_AFTER_MS = 10 * 60_000;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const lastSegment = (link: string) => link.slice(link.lastIndexOf('/') + 1);

function isFinished(operation: Operation): boolean {
  return operation.done === true || operation.status === 'DONE';
}

/** The platform's message of a failed operation, whichever API returned it. */
export function operationFailure(operation: Operation): string | undefined {
  const { error } = operation;
  if (!error) return undefined;
  const messages = (error.errors ?? []).map(({ message }) => message).filter(Boolean);
  return error.message || messages.join('; ') || 'the platform reported an error without a message';
}

/** Gets the operation again where it was issued: a Compute scope or Resource Manager. */
function fetchOperation(operation: Operation): Promise<Operation> {
  const isCompute = operation.kind === 'compute#operation' || operation.selfLink?.includes('/compute/v1/');
  if (!isCompute) {
    return api.get<Operation>('/cloudresourcemanager/v1/operations/{operation}', {
      params: { operation: operation.name.replace(/^operations\//, '') },
    });
  }
  const links = [operation.selfLink, operation.zone, operation.region].join(' ');
  const project = /\/projects\/([^/]+)\//.exec(links)?.[1] ?? '';
  if (operation.zone) {
    return api.get<Operation>('/compute/v1/projects/{project}/zones/{zone}/operations/{operation}', {
      params: { project, zone: lastSegment(operation.zone), operation: operation.name },
    });
  }
  if (operation.region) {
    return api.get<Operation>('/compute/v1/projects/{project}/regions/{region}/operations/{operation}', {
      params: { project, region: lastSegment(operation.region), operation: operation.name },
    });
  }
  return api.get<Operation>('/compute/v1/projects/{project}/global/operations/{operation}', {
    params: { project, operation: operation.name },
  });
}

/** Resolves with the finished operation, or with nothing when it is still running at the bound. */
async function pollUntilDone(operation: Operation): Promise<Operation | undefined> {
  const deadline = Date.now() + GIVE_UP_AFTER_MS;
  let current = operation;
  for (let delay = FIRST_POLL_DELAY_MS; !isFinished(current); delay = Math.min(delay * 2, MAX_POLL_DELAY_MS)) {
    if (Date.now() >= deadline) return undefined;
    await wait(delay);
    current = { ...operation, ...(await fetchOperation(operation)) };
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
        const failure = operationFailure(finished);
        if (failure) {
          notify({ id, severity: 'error', message: `${description} failed: ${failure}` });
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
