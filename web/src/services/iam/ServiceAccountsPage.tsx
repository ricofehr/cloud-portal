import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import EditIcon from '@mui/icons-material/EditOutlined';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import Link from '@mui/material/Link';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link as RouterLink } from 'react-router';
import { errorMessage } from '../../api/errors';
import { useNotify } from '../../app/notifications';
import { projectSearch } from '../../app/project';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { type Column, DataTable } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { PageHeader } from '../../components/PageHeader';
import { ServiceAccountDialog } from './ServiceAccountDialog';
import {
  deleteServiceAccount,
  type ServiceAccount,
  serviceAccountsKey,
  setServiceAccountDisabled,
  useServiceAccounts,
} from './serviceAccounts';

type OpenDialog = { kind: 'create' } | { kind: 'edit' | 'delete'; account: ServiceAccount };

export function ServiceAccountsPage({ project }: { project: string }) {
  const accounts = useServiceAccounts(project);
  const [dialog, setDialog] = useState<OpenDialog>();
  const queryClient = useQueryClient();
  const notify = useNotify();
  const close = () => setDialog(undefined);
  const refresh = () => queryClient.invalidateQueries({ queryKey: serviceAccountsKey(project) });

  const setDisabled = (account: ServiceAccount, disabled: boolean) => {
    setServiceAccountDisabled(project, account.email, disabled)
      .then(refresh)
      .catch((error: unknown) =>
        notify({ id: account.email, severity: 'error', message: `${account.email}: ${errorMessage(error)}` }),
      );
  };

  const columns: Column<ServiceAccount>[] = [
    {
      header: 'Email',
      render: (account) => (
        <Link
          component={RouterLink}
          to={{
            pathname: `/iam-admin/serviceaccounts/${encodeURIComponent(account.email)}`,
            search: projectSearch(project),
          }}
        >
          {account.email}
        </Link>
      ),
    },
    { header: 'Name', render: (account) => account.displayName },
    { header: 'Description', render: (account) => account.description },
    { header: 'Status', render: (account) => (account.disabled ? 'Disabled' : 'Enabled') },
    {
      header: 'Actions',
      render: (account) => (
        <>
          <Button onClick={() => setDisabled(account, !account.disabled)}>
            {account.disabled ? 'Enable' : 'Disable'}
          </Button>
          <IconButton aria-label={`Edit ${account.email}`} onClick={() => setDialog({ kind: 'edit', account })}>
            <EditIcon />
          </IconButton>
          <IconButton aria-label={`Delete ${account.email}`} onClick={() => setDialog({ kind: 'delete', account })}>
            <DeleteIcon />
          </IconButton>
        </>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Service accounts"
        actions={
          <Button variant="contained" onClick={() => setDialog({ kind: 'create' })}>
            Create service account
          </Button>
        }
      />
      {accounts.isPending && <LinearProgress />}
      {accounts.error && <ErrorState error={accounts.error} />}
      {accounts.data && (
        <DataTable
          label="Service accounts"
          columns={columns}
          rows={accounts.data}
          rowKey={(account) => account.email}
          empty="This project has no service account."
        />
      )}
      {dialog?.kind === 'create' && <ServiceAccountDialog project={project} onClose={close} />}
      {dialog?.kind === 'edit' && <ServiceAccountDialog project={project} account={dialog.account} onClose={close} />}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          title={`Delete ${dialog.account.email}`}
          confirmLabel="Delete"
          onConfirm={() => deleteServiceAccount(project, dialog.account.email).then(refresh)}
          onClose={close}
        >
          <Alert severity="warning">
            The keys of this service account stop working at once, and it loses every role it holds. Deletion is
            final: an account created again under the same email starts with no access.
          </Alert>
        </ConfirmDialog>
      )}
    </>
  );
}
