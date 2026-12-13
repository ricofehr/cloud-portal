import { expect, type Page } from '@playwright/test';

const issuerHost = process.env.E2E_ISSUER_HOST ?? 'idp.e2e.svc.cluster.local';

/** Addresses of the identity provider's realm: its sign-in and logout pages live under it. */
export const identityProvider = new RegExp(`^https://${issuerHost.replaceAll('.', '\\.')}/realms/cloud/`);

/** The password run.sh generated for a person of the realm. */
export function passwordOf(person: 'alice' | 'carol'): string {
  const name = `E2E_${person.toUpperCase()}_PASSWORD`;
  const password = process.env[name];
  if (!password) throw new Error(`${name} is not set: run the suite with test/e2e/run.sh`);
  return password;
}

/**
 * Opens a console page without a session and signs in at the identity provider, which the
 * console redirects to. Keycloak's sign-in form is addressed by the ids its themes keep.
 */
export async function signIn(page: Page, path: string, person: 'alice' | 'carol'): Promise<void> {
  await page.goto(path);
  await expect(page).toHaveURL(identityProvider);
  await page.locator('#username').fill(person);
  await page.locator('#password').fill(passwordOf(person));
  await page.locator('#kc-login').click();
  await expect(page).toHaveURL(new RegExp(`^${escapeForRegExp(new URL(path, baseURL()).origin)}/`));
}

function baseURL(): string {
  return process.env.E2E_PORTAL_URL ?? 'http://localhost:18080';
}

function escapeForRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The entry of the navigation drawer leading to a service area. */
export function navigationLink(page: Page, title: string) {
  return page.getByRole('navigation', { name: 'Services' }).getByRole('link', { name: title, exact: true });
}
