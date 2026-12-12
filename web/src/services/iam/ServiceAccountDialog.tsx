import TextField from '@mui/material/TextField';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormDialog } from '../../components/FormDialog';
import {
  ACCOUNT_ID_RULE,
  createServiceAccount,
  isValidAccountId,
  type ServiceAccount,
  serviceAccountsKey,
  updateServiceAccount,
} from './serviceAccounts';

interface ServiceAccountDialogProps {
  project: string;
  /** The service account to edit; absent to create one. */
  account?: ServiceAccount;
  onClose: () => void;
}

export function ServiceAccountDialog({ project, account, onClose }: ServiceAccountDialogProps) {
  const [accountId, setAccountId] = useState('');
  const [displayName, setDisplayName] = useState(account?.displayName ?? '');
  const [description, setDescription] = useState(account?.description ?? '');
  const queryClient = useQueryClient();
  const idIsValid = isValidAccountId(accountId);

  const submit = async () => {
    const details = { displayName, description };
    if (account) await updateServiceAccount(project, account.email, details);
    else await createServiceAccount(project, accountId, details);
    await queryClient.invalidateQueries({ queryKey: serviceAccountsKey(project) });
  };

  return (
    <FormDialog
      title={account ? `Edit ${account.email}` : 'Create service account'}
      submitLabel={account ? 'Save' : 'Create'}
      canSubmit={account !== undefined || idIsValid}
      onSubmit={submit}
      onClose={onClose}
    >
      {!account && (
        <TextField
          label="Service account ID"
          value={accountId}
          onChange={(event) => setAccountId(event.target.value)}
          error={accountId !== '' && !idIsValid}
          helperText={ACCOUNT_ID_RULE}
          required
          autoFocus
          fullWidth
        />
      )}
      <TextField
        label="Display name"
        value={displayName}
        onChange={(event) => setDisplayName(event.target.value)}
        fullWidth
      />
      <TextField
        label="Description"
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        multiline
        minRows={2}
        fullWidth
      />
    </FormDialog>
  );
}
