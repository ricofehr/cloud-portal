import { expect, test } from 'vitest';
import { type AggregatedPage, listAggregated } from './aggregated';

test('every scope of every page is flattened, scopes without items included', async () => {
  const pages: Record<string, AggregatedPage<string>> = {
    first: {
      items: { 'zones/a': { disks: ['one', 'two'] }, 'zones/b': {} },
      nextPageToken: 'second',
    },
    second: { items: { 'zones/c': { disks: ['three'] } } },
  };

  const disks = await listAggregated<string>('disks', (token) => Promise.resolve(pages[token ?? 'first']!));

  expect(disks).toEqual(['one', 'two', 'three']);
});
