import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import LinearProgress from '@mui/material/LinearProgress';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import { useState } from 'react';
import { Link as RouterLink } from 'react-router';
import { projectSearch } from '../../app/project';
import { type Column, DataTable } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { PageHeader } from '../../components/PageHeader';
import { CreateInstanceDialog } from './CreateInstanceDialog';
import { accessConfigOf, type Instance, internalIP, useInstances } from './instances';
import { nameOf } from './names';

export function InstancesPage({ project }: { project: string }) {
  const instances = useInstances(project);
  const [creating, setCreating] = useState(false);

  const columns: Column<Instance>[] = [
    {
      header: 'Name',
      render: (instance) => (
        <Link
          component={RouterLink}
          to={{
            pathname: `/compute/instances/${nameOf(instance.zone)}/${instance.name}`,
            search: projectSearch(project),
          }}
        >
          {instance.name}
        </Link>
      ),
    },
    { header: 'Zone', render: (instance) => nameOf(instance.zone) },
    { header: 'Status', render: (instance) => instance.status },
    { header: 'Machine type', render: (instance) => nameOf(instance.machineType) },
    { header: 'Internal IP', render: internalIP },
    { header: 'External IP', render: (instance) => accessConfigOf(instance)?.natIP },
    {
      header: 'Labels',
      render: (instance) => (
        <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
          {Object.entries(instance.labels ?? {}).map(([key, value]) => (
            <Chip key={key} size="small" label={`${key}: ${value}`} />
          ))}
        </Stack>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="VM instances"
        actions={
          <Button variant="contained" onClick={() => setCreating(true)}>
            Create instance
          </Button>
        }
      />
      {instances.isPending && <LinearProgress />}
      {instances.error && <ErrorState error={instances.error} />}
      {instances.data && (
        <DataTable
          label="VM instances"
          columns={columns}
          rows={instances.data}
          rowKey={(instance) => `${nameOf(instance.zone)}/${instance.name}`}
          empty="This project has no VM instance. Create one to run a workload."
        />
      )}
      {creating && <CreateInstanceDialog project={project} onClose={() => setCreating(false)} />}
    </>
  );
}
