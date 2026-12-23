export const RESOURCE_NAME_RULE =
  'Up to 63 characters: lowercase letters, digits and hyphens, starting with a letter and not ending with a hyphen.';

export function isValidResourceName(name: string): boolean {
  return /^[a-z]([-a-z0-9]{0,61}[a-z0-9])?$/.test(name);
}

/** The last segment of a resource link, which is the resource's name. */
export function nameOf(link = ''): string {
  return link.slice(link.lastIndexOf('/') + 1);
}
