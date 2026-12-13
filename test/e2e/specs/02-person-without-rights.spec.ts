import { expect, test } from '@playwright/test';
import { navigationLink, signIn } from './session';

/** The platform's own project: it always exists, and nobody of the realm holds a role on it. */
const SYSTEM_PROJECT = 'platform-system';

test('a person without rights is told so and can still use the console', async ({ page }) => {
  await test.step('sign in and open a project page', async () => {
    await signIn(page, `/iam-admin/iam?project=${SYSTEM_PROJECT}`, 'carol');
    await expect(page.getByText('Carol Example')).toBeVisible();
    await expect(page.getByRole('button', { name: `Current project: ${SYSTEM_PROJECT}` })).toBeVisible();
  });

  await test.step('the page shows the permission-denied state', async () => {
    await expect(page.getByText('You do not have permission to view this page')).toBeVisible();
    await expect(page.getByRole('table', { name: 'Access by principal' })).toHaveCount(0);
  });

  await test.step('the navigation still works', async () => {
    await navigationLink(page, 'Manage Resources').click();
    await expect(page.getByRole('heading', { name: 'Manage resources' })).toBeVisible();
    await expect(page.getByRole('table', { name: 'Projects' })).toContainText('No project yet. Create one to get started.');

    await navigationLink(page, 'IAM').click();
    await expect(page.getByText('You do not have permission to view this page')).toBeVisible();
  });
});
