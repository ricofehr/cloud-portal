import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { apiError, type Backend, project, serviceAccount, startBackend } from '../../test/backend';
import { renderConsole } from '../../test/render';

const BUILDER = 'builder@my-project.iam.gserviceaccount.com';
const ACCOUNTS = '/api/iam/v1/projects/my-project/serviceAccounts';

function startWithAccounts(): Backend {
  const backend = startBackend();
  backend.projects = [project('my-project')];
  backend.accounts['my-project'] = [serviceAccount('builder', 'my-project')];
  return backend;
}

const rowOf = async (email: string) => within((await screen.findByRole('link', { name: email })).closest('tr')!);

test('service accounts are listed across result pages', async () => {
  const backend = startWithAccounts();
  backend.pageSize = 1;
  backend.accounts['my-project']!.push(serviceAccount('deployer', 'my-project'));
  renderConsole('/iam-admin/serviceaccounts?project=my-project');

  expect(await screen.findByRole('link', { name: BUILDER })).toBeInTheDocument();
  expect(await screen.findByRole('link', { name: 'deployer@my-project.iam.gserviceaccount.com' })).toBeInTheDocument();
});

test('a created service account appears in the list with its email', async () => {
  const backend = startWithAccounts();
  renderConsole('/iam-admin/serviceaccounts?project=my-project');

  await userEvent.click(await screen.findByRole('button', { name: 'Create service account' }));
  await userEvent.type(screen.getByLabelText(/Service account ID/), 'deployer');
  await userEvent.type(screen.getByLabelText('Display name'), 'Deployer');
  await userEvent.type(screen.getByLabelText('Description'), 'Ships releases');
  await userEvent.click(screen.getByRole('button', { name: 'Create' }));

  const row = await rowOf('deployer@my-project.iam.gserviceaccount.com');
  expect(row.getByText('Deployer')).toBeInTheDocument();
  expect(row.getByText('Ships releases')).toBeInTheDocument();
  expect(backend.sent('POST', ACCOUNTS)[0]?.body).toEqual({
    accountId: 'deployer',
    serviceAccount: { displayName: 'Deployer', description: 'Ships releases' },
  });
});

test('an invalid account id is explained and not submitted', async () => {
  const backend = startWithAccounts();
  renderConsole('/iam-admin/serviceaccounts?project=my-project');

  await userEvent.click(await screen.findByRole('button', { name: 'Create service account' }));
  await userEvent.type(screen.getByLabelText(/Service account ID/), 'Bad');

  expect(screen.getByLabelText(/Service account ID/)).toBeInvalid();
  expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled();
  expect(backend.sent('POST', ACCOUNTS)).toHaveLength(0);
});

test('the display name and description of a service account can be changed', async () => {
  const backend = startWithAccounts();
  renderConsole('/iam-admin/serviceaccounts?project=my-project');

  await userEvent.click(await screen.findByRole('button', { name: `Edit ${BUILDER}` }));
  await userEvent.clear(screen.getByLabelText('Display name'));
  await userEvent.type(screen.getByLabelText('Display name'), 'Build robot');
  await userEvent.type(screen.getByLabelText('Description'), 'Runs builds');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));

  const row = await rowOf(BUILDER);
  expect(await row.findByText('Build robot')).toBeInTheDocument();
  expect(row.getByText('Runs builds')).toBeInTheDocument();
  expect(backend.sent('PATCH', `${ACCOUNTS}/${BUILDER}`)[0]?.body).toEqual({
    serviceAccount: { displayName: 'Build robot', description: 'Runs builds' },
    updateMask: 'displayName,description',
  });
});

test('a disabled service account is shown as disabled and can be enabled again', async () => {
  startWithAccounts();
  renderConsole('/iam-admin/serviceaccounts?project=my-project');

  await userEvent.click(await (await rowOf(BUILDER)).findByRole('button', { name: 'Disable' }));

  const row = await rowOf(BUILDER);
  expect(await row.findByText('Disabled')).toBeInTheDocument();
  await userEvent.click(row.getByRole('button', { name: 'Enable' }));
  expect(await row.findByText('Enabled')).toBeInTheDocument();
  expect(row.getByRole('button', { name: 'Disable' })).toBeInTheDocument();
});

test('a refused change of state shows the platform message', async () => {
  const backend = startWithAccounts();
  backend.failNext(
    'POST',
    `${ACCOUNTS}/${BUILDER}:disable`,
    apiError(403, 'PERMISSION_DENIED', 'permission "iam.serviceAccounts.disable" denied on project "my-project"'),
  );
  renderConsole('/iam-admin/serviceaccounts?project=my-project');

  await userEvent.click(await (await rowOf(BUILDER)).findByRole('button', { name: 'Disable' }));

  expect(await screen.findByText(/permission "iam.serviceAccounts.disable" denied/)).toBeInTheDocument();
});

test('a service account is deleted after a confirmation warning about its keys', async () => {
  startWithAccounts();
  renderConsole('/iam-admin/serviceaccounts?project=my-project');

  await userEvent.click(await screen.findByRole('button', { name: `Delete ${BUILDER}` }));
  expect(screen.getByText(/The keys of this service account stop working at once/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Delete' }));

  await waitFor(() => expect(screen.queryByRole('link', { name: BUILDER })).not.toBeInTheDocument());
  expect(await screen.findByText('This project has no service account.')).toBeInTheDocument();
});
