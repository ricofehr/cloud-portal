import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import EditIcon from '@mui/icons-material/EditOutlined';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useCurrentProject, useSelectProject } from '../../app/project';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { type Column, DataTable } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { PageHeader } from '../../components/PageHeader';
import { ProjectDialog } from './ProjectDialog';
import { deleteProject, isActive, type Project, projectsKey, useProjects } from './projects';

type OpenDialog = { kind: 'create' } | { kind: 'edit' | 'delete'; project: Project };

export function ManageResourcesPage() {
  const projects = useProjects();
  const [dialog, setDialog] = useState<OpenDialog>();
  const queryClient = useQueryClient();
  const currentProject = useCurrentProject();
  const selectProject = useSelectProject();
  const close = () => setDialog(undefined);

  const remove = async (projectId: string) => {
    await deleteProject(projectId);
    if (projectId === currentProject) selectProject(undefined);
    await queryClient.invalidateQueries({ queryKey: projectsKey });
  };

  const columns: Column<Project>[] = [
    { header: 'Name', render: (project) => project.name },
    { header: 'ID', render: (project) => project.projectId },
    { header: 'Number', render: (project) => project.projectNumber },
    {
      header: 'Labels',
      render: (project) => (
        <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
          {Object.entries(project.labels ?? {}).map(([key, value]) => (
            <Chip key={key} variant="outlined" label={`${key}: ${value}`} />
          ))}
        </Stack>
      ),
    },
    { header: 'State', render: (project) => project.lifecycleState },
    {
      header: 'Actions',
      render: (project) => (
        <>
          <IconButton
            aria-label={`Edit ${project.projectId}`}
            disabled={!isActive(project)}
            onClick={() => setDialog({ kind: 'edit', project })}
          >
            <EditIcon />
          </IconButton>
          <IconButton
            aria-label={`Delete ${project.projectId}`}
            disabled={!isActive(project)}
            onClick={() => setDialog({ kind: 'delete', project })}
          >
            <DeleteIcon />
          </IconButton>
        </>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Manage resources"
        actions={
          <Button variant="contained" onClick={() => setDialog({ kind: 'create' })}>
            Create project
          </Button>
        }
      />
      {projects.isPending && <LinearProgress />}
      {projects.error && <ErrorState error={projects.error} />}
      {projects.data && (
        <DataTable
          label="Projects"
          columns={columns}
          rows={projects.data}
          rowKey={(project) => project.projectId}
          empty="No project yet. Create one to get started."
        />
      )}
      {dialog?.kind === 'create' && <ProjectDialog onClose={close} />}
      {dialog?.kind === 'edit' && <ProjectDialog project={dialog.project} onClose={close} />}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          title={`Delete project ${dialog.project.projectId}`}
          confirmLabel="Delete"
          typeToConfirm={dialog.project.projectId}
          onConfirm={() => remove(dialog.project.projectId)}
          onClose={close}
        >
          <Alert severity="warning">
            Everything the project owns is deleted with it: its service accounts, their keys and every other
            resource. This cannot be undone. The project stays listed as being deleted until the platform has
            removed it.
          </Alert>
        </ConfirmDialog>
      )}
    </>
  );
}
