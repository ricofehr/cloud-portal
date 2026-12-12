import TextField from '@mui/material/TextField';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useOperation } from '../../api/operations';
import { FormDialog } from '../../components/FormDialog';
import { areValidLabels, fromLabels, LabelsEditor, toLabels } from '../../components/LabelsEditor';
import {
  createProject,
  isValidProjectId,
  type Project,
  PROJECT_ID_RULE,
  projectsKey,
  updateProject,
} from './projects';

interface ProjectDialogProps {
  /** The project to edit; absent to create one. */
  project?: Project;
  onClose: () => void;
}

export function ProjectDialog({ project, onClose }: ProjectDialogProps) {
  const [projectId, setProjectId] = useState(project?.projectId ?? '');
  const [name, setName] = useState(project?.name ?? '');
  const [labels, setLabels] = useState(toLabels(project?.labels));
  const follow = useOperation();
  const queryClient = useQueryClient();
  const idIsValid = isValidProjectId(projectId);

  const submit = async () => {
    const input = { projectId, name, labels: fromLabels(labels) };
    if (project) {
      await updateProject(input);
      await queryClient.invalidateQueries({ queryKey: projectsKey });
      return;
    }
    const operation = await createProject(input);
    void follow(operation, { description: `Creating project ${projectId}`, invalidate: [projectsKey] });
  };

  return (
    <FormDialog
      title={project ? `Edit project ${project.projectId}` : 'New project'}
      submitLabel={project ? 'Save' : 'Create'}
      canSubmit={(project !== undefined || idIsValid) && areValidLabels(labels)}
      onSubmit={submit}
      onClose={onClose}
    >
      <TextField
        label="Project ID"
        value={projectId}
        onChange={(event) => setProjectId(event.target.value)}
        disabled={project !== undefined}
        error={projectId !== '' && !idIsValid}
        helperText={project ? 'The ID of a project cannot be changed.' : PROJECT_ID_RULE}
        required
        autoFocus={!project}
        fullWidth
      />
      <TextField label="Project name" value={name} onChange={(event) => setName(event.target.value)} fullWidth />
      <LabelsEditor labels={labels} onChange={setLabels} />
    </FormDialog>
  );
}
