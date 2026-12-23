import Alert from '@mui/material/Alert';
import Typography from '@mui/material/Typography';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { isStale } from '../../api/errors';
import { type Operation, useOperation } from '../../api/operations';
import { FormDialog } from '../../components/FormDialog';
import { areValidLabels, fromLabels, LabelsEditor, toLabels } from '../../components/LabelsEditor';
import { GuestConfigFields } from './GuestConfigFields';
import {
  GUEST_METADATA_KEYS,
  type GuestMetadata,
  type Instance,
  instanceKey,
  instancesKey,
  type MetadataItem,
  metadataItems,
  setInstanceLabels,
  setInstanceMetadata,
  setInstanceTags,
} from './instances';
import { nameOf } from './names';
import { areValidTags, parseTags } from './tags';
import { TagsField } from './TagsField';

interface SettingsDialogProps {
  title: string;
  description: string;
  project: string;
  /** The instance as the page shows it now. */
  instance: Instance;
  canSubmit: boolean;
  /** Replaces the setting on the copy of the instance whose fingerprint it sends. */
  apply: (copy: Instance) => Promise<Operation>;
  children: ReactNode;
  onClose: () => void;
}

/**
 * Saves a fingerprinted setting from the copy of the instance the dialog opened with. When the
 * platform says that copy is stale, the instance is reloaded, the edit stays and the next save
 * sends the new fingerprint.
 */
function SettingsDialog({ title, description, project, instance, canSubmit, apply, children, onClose }: SettingsDialogProps) {
  const [opened, setOpened] = useState<Instance | undefined>(instance);
  const follow = useOperation();
  const queryClient = useQueryClient();
  const zone = nameOf(instance.zone);

  const save = async () => {
    try {
      const operation = await apply(opened ?? instance);
      void follow(operation, {
        description,
        invalidate: [instanceKey(project, zone, instance.name), instancesKey(project)],
      });
    } catch (error) {
      if (!isStale(error)) throw error;
      setOpened(undefined);
      await queryClient.invalidateQueries({ queryKey: instanceKey(project, zone, instance.name) });
      throw new Error(
        'This instance changed meanwhile and has been reloaded. Review your edit, then save again to replace the current value.',
        { cause: error },
      );
    }
  };

  return (
    <FormDialog title={title} submitLabel="Save" canSubmit={canSubmit} onSubmit={save} onClose={onClose}>
      {children}
    </FormDialog>
  );
}

interface InstanceDialogProps {
  project: string;
  instance: Instance;
  onClose: () => void;
}

export function LabelsDialog({ project, instance, onClose }: InstanceDialogProps) {
  const [labels, setLabels] = useState(toLabels(instance.labels));

  return (
    <SettingsDialog
      title={`Labels of ${instance.name}`}
      description={`Updating the labels of ${instance.name}`}
      project={project}
      instance={instance}
      canSubmit={areValidLabels(labels)}
      apply={(copy) => setInstanceLabels(project, copy, fromLabels(labels))}
      onClose={onClose}
    >
      <LabelsEditor labels={labels} onChange={setLabels} />
    </SettingsDialog>
  );
}

export function TagsDialog({ project, instance, onClose }: InstanceDialogProps) {
  const [tags, setTags] = useState((instance.tags?.items ?? []).join(', '));
  const parsed = parseTags(tags);

  return (
    <SettingsDialog
      title={`Network tags of ${instance.name}`}
      description={`Updating the network tags of ${instance.name}`}
      project={project}
      instance={instance}
      canSubmit={areValidTags(parsed)}
      apply={(copy) => setInstanceTags(project, copy, parsed)}
      onClose={onClose}
    >
      <TagsField value={tags} onChange={setTags} />
    </SettingsDialog>
  );
}

const isGuestKey = (key: string) => (GUEST_METADATA_KEYS as readonly string[]).includes(key);

function guestMetadataOf(items: MetadataItem[]): GuestMetadata {
  return Object.fromEntries(items.filter(({ key }) => isGuestKey(key)).map(({ key, value }) => [key, value ?? '']));
}

export function MetadataDialog({ project, instance, onClose }: InstanceDialogProps) {
  const items = instance.metadata?.items ?? [];
  const [guest, setGuest] = useState(guestMetadataOf(items));
  const otherItems = items.filter(({ key }) => !isGuestKey(key));

  return (
    <SettingsDialog
      title={`Metadata of ${instance.name}`}
      description={`Updating the metadata of ${instance.name}; it applies at the next boot`}
      project={project}
      instance={instance}
      canSubmit
      apply={(copy) => setInstanceMetadata(project, copy, [...otherItems, ...metadataItems(guest)])}
      onClose={onClose}
    >
      <Alert severity="info">Changes to the metadata apply at the next boot of the instance.</Alert>
      <GuestConfigFields value={guest} onChange={setGuest} />
      {otherItems.length > 0 && (
        <Typography variant="body2" color="text.secondary">
          Other keys, kept as they are: {otherItems.map(({ key }) => key).join(', ')}.
        </Typography>
      )}
    </SettingsDialog>
  );
}
