import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Link from '@mui/material/Link';
import type { ComponentType } from 'react';
import { Link as RouterLink } from 'react-router';
import { useCurrentProject } from './project';

export function RequireProject({ Page }: { Page: ComponentType<{ project: string }> }) {
  const project = useCurrentProject();
  if (project) return <Page key={project} project={project} />;
  return (
    <Alert severity="info">
      <AlertTitle>Select a project</AlertTitle>
      This page shows the resources of one project. Select a project in the top bar, or{' '}
      <Link component={RouterLink} to="/cloud-resource-manager">
        create a project
      </Link>
      .
    </Alert>
  );
}
