import CloseIcon from '@mui/icons-material/Close';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { type Column, DataTable } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { PageHeader } from '../../components/PageHeader';
import { GrantAccessDialog } from './GrantAccessDialog';
import {
  type Binding,
  byPrincipal,
  modifyPolicy,
  policyKey,
  type PrincipalAccess,
  principalKind,
  revokeRole,
  usePolicy,
} from './policy';
import { useRoles } from './roles';

interface Grant {
  member: string;
  role: string;
}

export function IamPage({ project }: { project: string }) {
  const policy = usePolicy(project);
  const roles = useRoles();
  const queryClient = useQueryClient();
  const [view, setView] = useState<'principals' | 'roles'>('principals');
  const [granting, setGranting] = useState(false);
  const [revoking, setRevoking] = useState<Grant>();

  const roleTitle = (name: string) => roles.data?.find((role) => role.name === name)?.title ?? name;

  const revoke = async ({ member, role }: Grant) => {
    const updated = await modifyPolicy(project, revokeRole(member, role));
    queryClient.setQueryData(policyKey(project), updated);
  };

  const grantChips = (grants: Grant[], label: (grant: Grant) => string) => (
    <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
      {grants.map((grant) => (
        <Stack key={`${grant.member} ${grant.role}`} direction="row" sx={{ alignItems: 'center' }}>
          <Chip variant="outlined" label={label(grant)} />
          <IconButton aria-label={`Remove ${grant.role} from ${grant.member}`} onClick={() => setRevoking(grant)}>
            <CloseIcon fontSize="inherit" />
          </IconButton>
        </Stack>
      ))}
    </Stack>
  );

  const principalColumns: Column<PrincipalAccess>[] = [
    { header: 'Principal', render: ({ member }) => member },
    { header: 'Type', render: ({ member }) => principalKind(member) },
    {
      header: 'Roles',
      render: ({ member, roles: held }) =>
        grantChips(
          held.map((role) => ({ member, role })),
          ({ role }) => roleTitle(role),
        ),
    },
  ];

  const roleColumns: Column<Binding>[] = [
    { header: 'Role', render: ({ role }) => roleTitle(role) },
    { header: 'Name', render: ({ role }) => role },
    {
      header: 'Principals',
      render: ({ role, members }) =>
        grantChips(
          (members ?? []).map((member) => ({ member, role })),
          ({ member }) => member,
        ),
    },
  ];

  return (
    <>
      <PageHeader
        title="IAM"
        actions={
          <Button variant="contained" onClick={() => setGranting(true)}>
            Grant access
          </Button>
        }
      />
      {policy.isPending && <LinearProgress />}
      {policy.error && <ErrorState error={policy.error} />}
      {policy.data && (
        <>
          <Tabs value={view} onChange={(_, selected: typeof view) => setView(selected)} sx={{ mb: 2 }}>
            <Tab value="principals" label="View by principals" />
            <Tab value="roles" label="View by roles" />
          </Tabs>
          {view === 'principals' ? (
            <DataTable
              label="Access by principal"
              columns={principalColumns}
              rows={byPrincipal(policy.data)}
              rowKey={({ member }) => member}
              empty="No principal has access to this project."
            />
          ) : (
            <DataTable
              label="Access by role"
              columns={roleColumns}
              rows={policy.data.bindings ?? []}
              rowKey={({ role }) => role}
              empty="No role is granted on this project."
            />
          )}
        </>
      )}
      {granting && <GrantAccessDialog project={project} onClose={() => setGranting(false)} />}
      {revoking && (
        <ConfirmDialog
          title="Remove access"
          confirmLabel="Remove"
          onConfirm={() => revoke(revoking)}
          onClose={() => setRevoking(undefined)}
        >
          Remove the role <strong>{roleTitle(revoking.role)}</strong> from <strong>{revoking.member}</strong> on
          project {project}?
        </ConfirmDialog>
      )}
    </>
  );
}
