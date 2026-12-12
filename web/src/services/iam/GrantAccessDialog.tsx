import Autocomplete from '@mui/material/Autocomplete';
import TextField from '@mui/material/TextField';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormDialog } from '../../components/FormDialog';
import { grantRoles, isValidPrincipal, modifyPolicy, policyKey, PRINCIPAL_RULE } from './policy';
import { type Role, useRoles } from './roles';

export function GrantAccessDialog({ project, onClose }: { project: string; onClose: () => void }) {
  const [principal, setPrincipal] = useState('');
  const [selected, setSelected] = useState<Role[]>([]);
  const roles = useRoles();
  const queryClient = useQueryClient();
  const member = principal.trim();
  const principalIsValid = isValidPrincipal(member);

  const grant = async () => {
    const granted = selected.map((role) => role.name);
    const policy = await modifyPolicy(project, grantRoles(member, granted));
    queryClient.setQueryData(policyKey(project), policy);
  };

  return (
    <FormDialog
      title={`Grant access to ${project}`}
      submitLabel="Save"
      canSubmit={principalIsValid && selected.length > 0}
      onSubmit={grant}
      onClose={onClose}
    >
      <TextField
        label="Principal"
        value={principal}
        onChange={(event) => setPrincipal(event.target.value)}
        error={member !== '' && !principalIsValid}
        helperText={PRINCIPAL_RULE}
        required
        autoFocus
        fullWidth
      />
      <Autocomplete
        multiple
        options={roles.data ?? []}
        loading={roles.isPending}
        value={selected}
        onChange={(_, value) => setSelected(value)}
        getOptionLabel={(role) => role.title}
        getOptionKey={(role) => role.name}
        isOptionEqualToValue={(option, value) => option.name === value.name}
        renderInput={(params) => (
          <TextField {...params} label="Roles" error={roles.isError} helperText={roles.error?.message} />
        )}
      />
    </FormDialog>
  );
}
