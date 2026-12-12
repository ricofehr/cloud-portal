import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { type Column, DataTable } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import {
  createAndDownloadKey,
  deleteKey,
  keyId,
  keysKey,
  type ServiceAccountKey,
  useKeys,
} from './serviceAccounts';

const formatDate = (time?: string) => (time ? new Date(time).toLocaleDateString() : '');

export function KeysPanel({ project, email }: { project: string; email: string }) {
  const keys = useKeys(project, email);
  const queryClient = useQueryClient();
  const [deleting, setDeleting] = useState<string>();
  const refresh = () => queryClient.invalidateQueries({ queryKey: keysKey(project, email) });
  const creation = useMutation({
    mutationFn: () => createAndDownloadKey(project, email),
    gcTime: 0,
    onSettled: refresh,
  });

  const columns: Column<ServiceAccountKey>[] = [
    { header: 'Key ID', render: keyId },
    { header: 'Created', render: (key) => formatDate(key.validAfterTime) },
    { header: 'Expires', render: (key) => formatDate(key.validBeforeTime) },
    {
      header: 'Actions',
      render: (key) => (
        <IconButton aria-label={`Delete key ${keyId(key)}`} onClick={() => setDeleting(keyId(key))}>
          <DeleteIcon />
        </IconButton>
      ),
    },
  ];

  return (
    <Stack spacing={2}>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
        <Typography variant="h6" component="h2">
          Keys
        </Typography>
        <Button variant="outlined" disabled={creation.isPending} onClick={() => creation.mutate()}>
          Create key
        </Button>
      </Stack>
      {creation.isSuccess && (
        <Alert severity="warning">
          The key file of key {creation.data} was saved to your computer. It cannot be downloaded again: store it
          securely, and delete the key if the file is lost.
        </Alert>
      )}
      {creation.error && <ErrorState error={creation.error} />}
      {keys.isPending && <LinearProgress />}
      {keys.error && <ErrorState error={keys.error} />}
      {keys.data && (
        <DataTable
          label="Keys"
          columns={columns}
          rows={keys.data}
          rowKey={(key) => key.name}
          empty="This service account has no key."
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={`Delete key ${deleting}`}
          confirmLabel="Delete"
          onConfirm={() => deleteKey(project, email, deleting).then(refresh)}
          onClose={() => setDeleting(undefined)}
        >
          Anything that authenticates with this key stops working at once.
        </ConfirmDialog>
      )}
    </Stack>
  );
}
