import { useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { api, listAll } from '../../api/client';
import type { Operation } from '../../api/operations';

export interface Project {
  projectId: string;
  projectNumber?: string;
  name?: string;
  labels?: Record<string, string>;
  lifecycleState?: string;
}

export interface ProjectInput {
  projectId: string;
  name: string;
  labels: Record<string, string>;
}

/** Not a prefix of the per-project query keys, so refreshing the list leaves them alone. */
export const projectsKey = ['projects', 'list'] as const;

const DELETION_FIRST_POLL_MS = 3000;
const DELETION_MAX_POLL_MS = 30_000;
const DELETION_POLL_LIMIT_MS = 5 * 60_000;

/** The delay before looking again for a deletion first seen `elapsedMs` ago, or false to stop. */
export function deletionPollDelay(elapsedMs: number): number | false {
  if (elapsedMs >= DELETION_POLL_LIMIT_MS) return false;
  return Math.min(DELETION_MAX_POLL_MS, Math.max(DELETION_FIRST_POLL_MS, elapsedMs));
}

export function useProjects() {
  const deletion = useRef<{ projects: string; seenAt: number }>(undefined);

  return useQuery({
    queryKey: projectsKey,
    queryFn: () =>
      listAll<Project>(async (pageToken) => {
        const page = await api.get<{ projects?: Project[]; nextPageToken?: string }>('/cloudresourcemanager/v1/projects',
          { query: { pageToken } },
        );
        return { items: page.projects, nextPageToken: page.nextPageToken };
      }),
    refetchInterval: ({ state }) => {
      const deleting = (state.data ?? [])
        .filter((project) => project.lifecycleState === 'DELETE_REQUESTED')
        .map((project) => project.projectId)
        .join(' ');
      if (!deleting) return false;
      if (deletion.current?.projects !== deleting) deletion.current = { projects: deleting, seenAt: Date.now() };
      return deletionPollDelay(Date.now() - deletion.current.seenAt);
    },
  });
}

export function isActive(project: Project): boolean {
  return project.lifecycleState === 'ACTIVE';
}

export const PROJECT_ID_RULE =
  '6 to 30 characters: lowercase letters, digits and hyphens, starting with a letter and not ending with a hyphen.';

export function isValidProjectId(id: string): boolean {
  return /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(id);
}

export function createProject(input: ProjectInput): Promise<Operation> {
  return api.post<Operation>('/cloudresourcemanager/v1/projects', { body: input });
}

export function updateProject(input: ProjectInput): Promise<Project> {
  return api.put<Project>('/cloudresourcemanager/v1/projects/{project}', {
    params: { project: input.projectId },
    body: input,
  });
}

export function deleteProject(projectId: string): Promise<unknown> {
  return api.delete('/cloudresourcemanager/v1/projects/{project}', { params: { project: projectId } });
}
