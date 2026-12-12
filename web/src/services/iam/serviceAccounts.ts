import { useQuery } from '@tanstack/react-query';
import { api, listAll } from '../../api/client';

export interface ServiceAccount {
  name: string;
  email: string;
  displayName?: string;
  description?: string;
  disabled?: boolean;
}

export interface ServiceAccountKey {
  name: string;
  keyType?: string;
  validAfterTime?: string;
  validBeforeTime?: string;
  privateKeyData?: string;
}

export interface ServiceAccountDetails {
  displayName: string;
  description: string;
}

export const serviceAccountsKey = (project: string) => ['projects', project, 'serviceAccounts'] as const;
export const keysKey = (project: string, email: string) => [...serviceAccountsKey(project), email, 'keys'] as const;

export const ACCOUNT_ID_RULE =
  '6 to 30 characters: lowercase letters, digits and hyphens, starting with a letter and not ending with a hyphen.';

export function isValidAccountId(id: string): boolean {
  return /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(id);
}

export function keyId(key: ServiceAccountKey): string {
  return key.name.slice(key.name.lastIndexOf('/') + 1);
}

export function useServiceAccounts(project: string) {
  return useQuery({
    queryKey: serviceAccountsKey(project),
    queryFn: () =>
      listAll<ServiceAccount>(async (pageToken) => {
        const page = await api.get<{ accounts?: ServiceAccount[]; nextPageToken?: string }>('/iam/v1/projects/{project}/serviceAccounts',
          { params: { project }, query: { pageToken } },
        );
        return { items: page.accounts, nextPageToken: page.nextPageToken };
      }),
  });
}

export function useServiceAccount(project: string, email: string) {
  return useQuery({
    queryKey: [...serviceAccountsKey(project), email],
    queryFn: () =>
      api.get<ServiceAccount>('/iam/v1/projects/{project}/serviceAccounts/{account}', {
        params: { project, account: email },
      }),
  });
}

export function createServiceAccount(project: string, accountId: string, details: ServiceAccountDetails) {
  return api.post<ServiceAccount>('/iam/v1/projects/{project}/serviceAccounts', {
    params: { project },
    body: { accountId, serviceAccount: details },
  });
}

export function updateServiceAccount(project: string, email: string, details: ServiceAccountDetails) {
  return api.patch<ServiceAccount>('/iam/v1/projects/{project}/serviceAccounts/{account}', {
    params: { project, account: email },
    body: { serviceAccount: details, updateMask: 'displayName,description' },
  });
}

export function setServiceAccountDisabled(project: string, email: string, disabled: boolean) {
  const path = disabled
    ? '/iam/v1/projects/{project}/serviceAccounts/{account}:disable'
    : '/iam/v1/projects/{project}/serviceAccounts/{account}:enable';
  return api.post(path, { params: { project, account: email }, body: {} });
}

export function deleteServiceAccount(project: string, email: string) {
  return api.delete('/iam/v1/projects/{project}/serviceAccounts/{account}', {
    params: { project, account: email },
  });
}

export function useKeys(project: string, email: string) {
  return useQuery({
    queryKey: keysKey(project, email),
    queryFn: async () => {
      const page = await api.get<{ keys?: ServiceAccountKey[] }>('/iam/v1/projects/{project}/serviceAccounts/{account}/keys',
        { params: { project, account: email } },
      );
      return page.keys ?? [];
    },
  });
}

/** Some browsers cancel a download whose address is revoked before it has started. */
const DOWNLOAD_URL_LIFETIME_MS = 60_000;

function download(fileName: string, content: Blob): void {
  const url = URL.createObjectURL(content);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_URL_LIFETIME_MS);
}

/** Creates a key and hands its file to the browser; the private material is never returned. */
export async function createAndDownloadKey(project: string, email: string): Promise<string> {
  const created = await api.post<ServiceAccountKey>('/iam/v1/projects/{project}/serviceAccounts/{account}/keys',
    { params: { project, account: email }, body: {} },
  );
  const id = keyId(created);
  if (!created.privateKeyData) {
    throw new Error(`The platform returned no key file for key ${id}; delete this key and create another.`);
  }
  const keyFile = Uint8Array.from(atob(created.privateKeyData), (char) => char.charCodeAt(0));
  download(`${project}-${id}.json`, new Blob([keyFile], { type: 'application/json' }));
  return id;
}

export function deleteKey(project: string, email: string, id: string) {
  return api.delete('/iam/v1/projects/{project}/serviceAccounts/{account}/keys/{key}', {
    params: { project, account: email, key: id },
  });
}
