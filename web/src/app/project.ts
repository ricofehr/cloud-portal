import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import { isValidProjectId } from '../services/resource-manager/projects';

const PROJECT_PARAM = 'project';
const STORAGE_KEY = 'cloud-portal.project';

export function rememberedProject(): string | undefined {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

function remember(project: string | undefined): void {
  try {
    if (project) localStorage.setItem(STORAGE_KEY, project);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage is a convenience: the address still carries the project.
  }
}

export function useCurrentProject(): string | undefined {
  const [params] = useSearchParams();
  const named = params.get(PROJECT_PARAM);
  return named && isValidProjectId(named) ? named : undefined;
}

export function projectSearch(project: string | undefined): string {
  return project ? `?${new URLSearchParams({ [PROJECT_PARAM]: project }).toString()}` : '';
}

export function useSelectProject(): (project: string | undefined) => void {
  const [, setParams] = useSearchParams();
  return useCallback(
    (project) => {
      remember(project);
      setParams((current) => {
        const next = new URLSearchParams(current);
        if (project) next.set(PROJECT_PARAM, project);
        else next.delete(PROJECT_PARAM);
        return next;
      });
    },
    [setParams],
  );
}
