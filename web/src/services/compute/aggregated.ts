import { listAll } from '../../api/client';

/** An aggregated list page: one entry per scope (`zones/<zone>`), each holding the scope's items. */
export interface AggregatedPage<Item> {
  items?: Record<string, Partial<Record<string, Item[]>>>;
  nextPageToken?: string;
}

/** Fetches every page of an aggregated list and flattens the items of every scope. */
export function listAggregated<Item>(
  field: string,
  fetchPage: (pageToken: string | undefined) => Promise<AggregatedPage<Item>>,
): Promise<Item[]> {
  return listAll<Item>(async (pageToken) => {
    const page = await fetchPage(pageToken);
    const items = Object.values(page.items ?? {}).flatMap((scope) => scope[field] ?? []);
    return { items, nextPageToken: page.nextPageToken };
  });
}
