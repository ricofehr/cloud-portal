import { isValidResourceName } from './names';

/** Network tags typed as text: separated by commas or white space. */
export function parseTags(text: string): string[] {
  return [...new Set(text.split(/[\s,]+/).filter((tag) => tag !== ''))];
}

export function areValidTags(tags: string[]): boolean {
  return tags.every(isValidResourceName);
}
