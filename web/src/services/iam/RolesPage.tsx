import LinearProgress from '@mui/material/LinearProgress';
import Link from '@mui/material/Link';
import TextField from '@mui/material/TextField';
import { useState } from 'react';
import { Link as RouterLink } from 'react-router';
import { projectSearch, useCurrentProject } from '../../app/project';
import { type Column, DataTable } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { PageHeader } from '../../components/PageHeader';
import { type Role, roleId, useRoles } from './roles';

export function RolesPage() {
  const roles = useRoles();
  const project = useCurrentProject();
  const [search, setSearch] = useState('');
  const wanted = search.trim().toLowerCase();
  const matching = roles.data?.filter(
    (role) => role.title.toLowerCase().includes(wanted) || role.name.toLowerCase().includes(wanted),
  );

  const columns: Column<Role>[] = [
    {
      header: 'Title',
      render: (role) => (
        <Link
          component={RouterLink}
          to={{ pathname: `/iam-admin/roles/${roleId(role.name)}`, search: projectSearch(project) }}
        >
          {role.title}
        </Link>
      ),
    },
    { header: 'Name', render: (role) => role.name },
    { header: 'Description', render: (role) => role.description },
  ];

  return (
    <>
      <PageHeader title="Roles" />
      <TextField
        label="Search by title or name"
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        sx={{ mb: 2, width: 320 }}
      />
      {roles.isPending && <LinearProgress />}
      {roles.error && <ErrorState error={roles.error} />}
      {matching && (
        <DataTable
          label="Roles"
          columns={columns}
          rows={matching}
          rowKey={(role) => role.name}
          empty="No role matches the search."
        />
      )}
    </>
  );
}
