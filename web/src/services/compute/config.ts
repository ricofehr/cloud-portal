import { useQuery } from '@tanstack/react-query';
import { send } from '../../api/client';

export interface ConsoleConfig {
  imageProjects: string[];
}

export const consoleConfigKey = ['portal', 'config'] as const;

/** What the portal knows about the installation; it does not change during a session. */
export function useConsoleConfig() {
  return useQuery({
    queryKey: consoleConfigKey,
    queryFn: () => send<ConsoleConfig>('/portal/config'),
    staleTime: Infinity,
  });
}
