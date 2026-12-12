import { useQuery } from '@tanstack/react-query';
import { api, listAll } from '../../api/client';

export interface Role {
  name: string;
  title: string;
  description: string;
  includedPermissions?: string[];
}

export function useRoles() {
  return useQuery({
    queryKey: ['roles'],
    queryFn: () =>
      listAll<Role>(async (pageToken) => {
        const page = await api.get<{ roles?: Role[]; nextPageToken?: string }>('/iam/v1/roles', {
          query: { pageToken },
        });
        return { items: page.roles, nextPageToken: page.nextPageToken };
      }),
    staleTime: Infinity,
  });
}

export function roleId(name: string): string {
  return name.replace(/^roles\//, '');
}

export function useRole(id: string) {
  return useQuery({
    queryKey: ['roles', id],
    queryFn: () => api.get<Role>('/iam/v1/roles/{role}', { params: { role: id } }),
    staleTime: Infinity,
  });
}
