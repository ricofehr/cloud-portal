import { useQueries } from '@tanstack/react-query';
import { api, listAll } from '../../api/client';

export interface Image {
  name: string;
  family?: string;
  description?: string;
  architecture?: string;
  diskSizeGb?: string;
  status?: string;
}

/** The images of one image project, or why they could not be listed. */
export interface ImageProjectListing {
  project: string;
  images?: Image[];
  error?: unknown;
  isPending: boolean;
}

export function isReady(image: Image): boolean {
  return image.status === 'READY';
}

/** What a new disk is made from: an image, or the newest image of a family. */
export type ImageSource = { project: string; image: string } | { project: string; family: string };

/** Whether an image or a family is chosen, not only the image project. */
export function isChosen(source: ImageSource | undefined): source is ImageSource {
  return source !== undefined && ('image' in source ? source.image !== '' : source.family !== '');
}

export function sourceImageOf(source: ImageSource): string {
  return 'image' in source
    ? `projects/${source.project}/global/images/${source.image}`
    : `projects/${source.project}/global/images/family/${source.family}`;
}

/** The smallest disk the source fits on: the size of the image, or of the largest one of the family. */
export function minimumSizeGb(source: ImageSource, listings: ImageProjectListing[]): number {
  const images = listings.find(({ project }) => project === source.project)?.images ?? [];
  const matching = images.filter((image) =>
    'image' in source ? image.name === source.image : image.family === source.family && isReady(image),
  );
  return Math.max(1, ...matching.map((image) => Number(image.diskSizeGb ?? 0)));
}

export function useImageCatalogue(projects: string[]): ImageProjectListing[] {
  return useQueries({
    queries: projects.map((project) => ({
      queryKey: ['compute', 'images', project],
      queryFn: () =>
        listAll<Image>((pageToken) =>
          api.get<{ items?: Image[]; nextPageToken?: string }>('/compute/v1/projects/{project}/global/images', {
            params: { project },
            query: { pageToken },
          }),
        ),
    })),
    combine: (results) =>
      results.map((result, index) => ({
        project: projects[index]!,
        images: result.data,
        error: result.error ?? undefined,
        isPending: result.isPending,
      })),
  });
}
