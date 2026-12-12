import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import LinearProgress from '@mui/material/LinearProgress';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Typography from '@mui/material/Typography';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ErrorState } from '../components/ErrorState';
import { isActive, useProjects } from '../services/resource-manager/projects';
import { rememberedProject, useCurrentProject, useSelectProject } from './project';

export function ProjectPicker() {
  const [open, setOpen] = useState(false);
  const current = useCurrentProject();
  const selectProject = useSelectProject();
  const projects = useProjects();
  const selectable = useMemo(() => projects.data?.filter(isActive), [projects.data]);

  useEffect(() => {
    const remembered = rememberedProject();
    if (!current && remembered && selectable?.some((project) => project.projectId === remembered)) {
      selectProject(remembered);
    }
  }, [current, selectable, selectProject]);

  const choose = (projectId: string) => {
    selectProject(projectId);
    setOpen(false);
  };

  return (
    <>
      <Button
        variant="outlined"
        endIcon={<ArrowDropDownIcon />}
        onClick={() => setOpen(true)}
        aria-label={current ? `Current project: ${current}` : 'Select a project'}
      >
        {current ?? 'Select a project'}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Select a project</DialogTitle>
        <DialogContent dividers>
          {projects.isPending && <LinearProgress />}
          {projects.error && <ErrorState error={projects.error} />}
          {selectable?.length === 0 && (
            <Typography color="text.secondary">You have no project yet. Create one to get started.</Typography>
          )}
          <List dense disablePadding>
            {selectable?.map((project) => (
              <ListItemButton
                key={project.projectId}
                selected={project.projectId === current}
                onClick={() => choose(project.projectId)}
              >
                <ListItemText primary={project.name || project.projectId} secondary={project.projectId} />
              </ListItemButton>
            ))}
          </List>
        </DialogContent>
        <DialogActions>
          <Button component={Link} to="/cloud-resource-manager" onClick={() => setOpen(false)}>
            Manage projects
          </Button>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
