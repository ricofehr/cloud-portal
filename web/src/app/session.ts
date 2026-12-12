import { useQuery } from '@tanstack/react-query';
import { send } from '../api/client';
import { redirectTo } from '../api/navigation';

export interface Identity {
  subject: string;
  name: string;
  email: string;
}

export function useIdentity() {
  return useQuery({ queryKey: ['identity'], queryFn: () => send<Identity>('/auth/me'), staleTime: Infinity });
}

export async function signOut(): Promise<void> {
  const { redirectTo: url } = await send<{ redirectTo: string }>('/auth/logout', 'POST');
  redirectTo(url);
}
