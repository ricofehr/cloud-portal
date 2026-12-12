import { ApiError } from './errors';
import { redirectTo } from './navigation';
import type { paths } from './schema';

type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';

type PathFor<M extends HttpMethod> = {
  [P in keyof paths]: paths[P][M] extends { responses: unknown } ? P : never;
}[keyof paths];

interface RequestOptions {
  params?: Record<string, string>;
  query?: Record<string, string | undefined>;
  body?: unknown;
}

const CSRF_HEADER = { 'X-Requested-With': 'portal' };

function expand(path: string, params: Record<string, string> = {}): string {
  return path.replace(/\{(\w+)\}/g, (_, name: string) => encodeURIComponent(params[name] ?? ''));
}

function queryString(query: Record<string, string | undefined> = {}): string {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined) search.set(name, value);
  }
  return search.size > 0 ? `?${search.toString()}` : '';
}

function redirectToSignIn(): void {
  const here = window.location.pathname + window.location.search;
  redirectTo('/auth/login?return_to=' + encodeURIComponent(here));
}

/** Set by the portal on its own "no session" answer; a 401 of the platform does not carry it. */
const SIGN_IN_HEADER = 'X-Portal-Sign-In';

async function toApiError(response: Response): Promise<ApiError> {
  const body = (await response.json().catch(() => undefined)) as
    | { error?: { code?: number; message?: string; status?: string } }
    | undefined;
  return new ApiError(
    body?.error?.code ?? response.status,
    body?.error?.status ?? 'UNKNOWN',
    body?.error?.message ?? `The request failed (${response.status} ${response.statusText})`.trim(),
  );
}

export async function send<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const headers: Record<string, string> = method === 'GET' ? {} : { ...CSRF_HEADER };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status === 401 && response.headers.get(SIGN_IN_HEADER) === 'required') {
    redirectToSignIn();
    throw new ApiError(401, 'UNAUTHENTICATED', 'Your session has ended. Redirecting to sign-in.');
  }
  if (!response.ok) throw await toApiError(response);
  return (await response.json()) as T;
}

/**
 * Builds the caller for one HTTP method, limited to the paths the API description serves with
 * it. The description leaves bodies untyped, so callers state the answer they expect.
 */
function caller<M extends HttpMethod>(method: M) {
  return <T = unknown>(path: PathFor<M>, { params, query, body }: RequestOptions = {}): Promise<T> =>
    send<T>('/api' + expand(path, params) + queryString(query), method.toUpperCase(), body);
}

export const api = {
  get: caller('get'),
  post: caller('post'),
  put: caller('put'),
  patch: caller('patch'),
  delete: caller('delete'),
};

export async function listAll<Item>(
  fetchPage: (pageToken: string | undefined) => Promise<{ items?: Item[]; nextPageToken?: string }>,
): Promise<Item[]> {
  const items: Item[] = [];
  let pageToken: string | undefined;
  do {
    const page = await fetchPage(pageToken);
    items.push(...(page.items ?? []));
    pageToken = page.nextPageToken || undefined;
  } while (pageToken);
  return items;
}
