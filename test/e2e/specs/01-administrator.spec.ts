import { expect, test } from '@playwright/test';
import { identityProvider, navigationLink, signIn } from './session';

const DEVELOPERS = 'principalSet://iam.googleapis.com/locations/global/workforcePools/people/group/dev';

test('a platform administrator works through the console', async ({ page }) => {
  const projectId = `e2e-${Date.now().toString(36)}`;
  const accountId = 'e2e-builder';
  const accountEmail = `${accountId}@${projectId}.iam.gserviceaccount.com`;

  await test.step('sign in at the identity provider', async () => {
    await signIn(page, '/', 'alice');
    await expect(page.getByRole('heading', { name: 'Manage resources' })).toBeVisible();
    await expect(page.getByText('Alice Example')).toBeVisible();
  });

  await test.step('create a project and wait for its operation', async () => {
    await page.getByRole('button', { name: 'Create project' }).click();
    const dialog = page.getByRole('dialog', { name: 'New project' });
    await dialog.getByLabel('Project ID').fill(projectId);
    await dialog.getByLabel('Project name').fill('End to end');
    await dialog.getByRole('button', { name: 'Create', exact: true }).click();

    await expect(page.getByRole('alert').filter({ hasText: `Creating project ${projectId} succeeded` })).toBeVisible({
      timeout: 120_000,
    });
    const row = page.getByRole('table', { name: 'Projects' }).getByRole('row').filter({ hasText: projectId });
    await expect(row).toContainText('ACTIVE');
  });

  await test.step('select the project', async () => {
    await page.getByRole('button', { name: 'Select a project' }).click();
    await page
      .getByRole('dialog', { name: 'Select a project' })
      .getByRole('button', { name: new RegExp(projectId) })
      .click();
    await expect(page.getByRole('button', { name: `Current project: ${projectId}` })).toBeVisible();
  });

  await test.step('grant a role to a group', async () => {
    await navigationLink(page, 'IAM').click();
    await expect(page.getByRole('heading', { name: 'IAM', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Grant access' }).click();
    const dialog = page.getByRole('dialog', { name: `Grant access to ${projectId}` });
    await dialog.getByLabel('Principal').fill(DEVELOPERS);
    await dialog.getByRole('combobox', { name: 'Roles' }).fill('Viewer');
    await page.getByRole('option', { name: 'Viewer', exact: true }).click();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();

    const granted = page.getByRole('table', { name: 'Access by principal' }).getByRole('row').filter({ hasText: DEVELOPERS });
    await expect(granted).toContainText('Federated group');
    await expect(granted).toContainText('Viewer');
  });

  await test.step('create a service account', async () => {
    await navigationLink(page, 'Service Accounts').click();
    await page.getByRole('button', { name: 'Create service account' }).click();
    const dialog = page.getByRole('dialog', { name: 'Create service account' });
    await dialog.getByLabel('Service account ID').fill(accountId);
    await dialog.getByLabel('Display name').fill('Builder');
    await dialog.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(page.getByRole('table', { name: 'Service accounts' }).getByRole('link', { name: accountEmail })).toBeVisible();
  });

  await test.step('create a key, which the browser downloads', async () => {
    await page.getByRole('link', { name: accountEmail }).click();
    await expect(page.getByRole('heading', { name: 'Builder' })).toBeVisible();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Create key' }).click();
    expect((await download).suggestedFilename()).toMatch(new RegExp(`^${projectId}-.+\\.json$`));
    await expect(page.getByText(/It cannot be downloaded again/)).toBeVisible();
    await expect(page.getByRole('table', { name: 'Keys' }).getByRole('button', { name: /^Delete key / })).toHaveCount(1);
  });

  await test.step('delete the project by typing its id', async () => {
    await navigationLink(page, 'Manage Resources').click();
    await page.getByRole('button', { name: `Delete ${projectId}` }).click();
    const dialog = page.getByRole('dialog', { name: `Delete project ${projectId}` });
    const confirm = dialog.getByRole('button', { name: 'Delete', exact: true });
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel(`Type ${projectId} to confirm`).fill(projectId);
    await confirm.click();
    await expect(dialog).toBeHidden();

    // The project is listed as being deleted, then disappears: either way it can no longer be deleted.
    await expect(page.getByRole('button', { name: `Delete ${projectId}`, disabled: false })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Select a project' })).toBeVisible();
  });

  await test.step('sign out, at the identity provider too', async () => {
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(identityProvider);
    await expect(page).toHaveURL(/\/protocol\/openid-connect\/logout/);
    // The portal names its client instead of sending the ID token, so Keycloak asks to confirm.
    await page.locator('#kc-logout').click();
    // Back on the console without a session, which sends to the sign-in page again.
    await expect(page.locator('#username')).toBeVisible();
    await expect(page).toHaveURL(identityProvider);
  });
});
