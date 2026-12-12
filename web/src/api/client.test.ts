import { http, HttpResponse } from 'msw';
import { expect, test } from 'vitest';
import { startBackend } from '../test/backend';
import { server } from '../test/server';
import { api, listAll } from './client';
import { ApiError, isPermissionDenied, missingPermission } from './errors';
import { redirectTo } from './navigation';

test('a platform error becomes an ApiError carrying its code, status and message', async () => {
  startBackend();

  const failure = await api
    .post('/cloudresourcemanager/v1/projects/{project}:getIamPolicy', { params: { project: 'my-project' }, body: {} })
    .catch((error: unknown) => error);

  expect(failure).toBeInstanceOf(ApiError);
  expect(failure).toMatchObject({
    code: 403,
    status: 'PERMISSION_DENIED',
    message: 'permission "resourcemanager.projects.getIamPolicy" denied on project "my-project"',
  });
  expect(isPermissionDenied(failure)).toBe(true);
  expect(missingPermission(failure as ApiError)).toBe('resourcemanager.projects.getIamPolicy');
});

test('an error without a platform body still reports the HTTP status', async () => {
  server.use(http.get('*/api/iam/v1/roles', () => new HttpResponse('bad gateway', { status: 502 })));

  await expect(api.get('/iam/v1/roles')).rejects.toMatchObject({ code: 502, status: 'UNKNOWN' });
});

test('only requests that change something carry the cross-site header', async () => {
  const backend = startBackend();

  await api.get('/iam/v1/roles');
  await api.post('/cloudresourcemanager/v1/projects', { body: { projectId: 'my-project' } });

  expect(backend.sent('GET', '/api/iam/v1/roles')[0]?.headers.has('X-Requested-With')).toBe(false);
  expect(backend.sent('POST', '/api/cloudresourcemanager/v1/projects')[0]?.headers.get('X-Requested-With')).toBe(
    'portal',
  );
});

test('path parameters are escaped and query parameters appended', async () => {
  const seen: string[] = [];
  server.use(
    http.get('*/api/iam/v1/projects/:project/serviceAccounts/:account', ({ request }) => {
      seen.push(new URL(request.url).pathname + new URL(request.url).search);
      return HttpResponse.json({});
    }),
  );

  await api.get('/iam/v1/projects/{project}/serviceAccounts/{account}', {
    params: { project: 'my-project', account: 'a/b@example.com' },
    query: { view: 'FULL', pageToken: undefined },
  });

  expect(seen).toEqual(['/api/iam/v1/projects/my-project/serviceAccounts/a%2Fb%40example.com?view=FULL']);
});

test('an authentication error redirects to sign-in with the current address', async () => {
  server.use(
    http.get(
      '*/api/iam/v1/roles',
      () => new HttpResponse(null, { status: 401, headers: { 'X-Portal-Sign-In': 'required' } }),
    ),
  );
  window.history.pushState({}, '', '/iam-admin/iam?project=my-project');

  await expect(api.get('/iam/v1/roles')).rejects.toMatchObject({ code: 401 });

  expect(redirectTo).toHaveBeenCalledWith('/auth/login?return_to=%2Fiam-admin%2Fiam%3Fproject%3Dmy-project');
});

test('an authentication error of the platform is reported and does not redirect to sign-in', async () => {
  server.use(
    http.get('*/api/iam/v1/roles', () =>
      HttpResponse.json(
        { error: { code: 401, status: 'UNAUTHENTICATED', message: 'the token was not accepted' } },
        { status: 401 },
      ),
    ),
  );

  await expect(api.get('/iam/v1/roles')).rejects.toMatchObject({
    code: 401,
    message: 'the token was not accepted',
  });

  expect(redirectTo).not.toHaveBeenCalled();
});

test('listAll follows nextPageToken to the last page', async () => {
  const pages: Record<string, { items: number[]; nextPageToken?: string }> = {
    first: { items: [1, 2], nextPageToken: 'second' },
    second: { items: [3], nextPageToken: 'third' },
    third: { items: [4] },
  };

  await expect(listAll((token) => Promise.resolve(pages[token ?? 'first']!))).resolves.toEqual([1, 2, 3, 4]);
});
