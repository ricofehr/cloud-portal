import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { isStale } from '../../api/errors';
import { useOperation } from '../../api/operations';
import { FormDialog } from '../../components/FormDialog';
import { areValidLabels, fromLabels, LabelsEditor, toLabels } from '../../components/LabelsEditor';
import { type Disk, disksKey, setDiskLabels } from './disks';

interface DiskLabelsDialogProps {
  project: string;
  /** The disk as the list shows it now: it moves on whenever the list reloads. */
  disk: Disk;
  onClose: () => void;
}

/**
 * Saves the labels with the fingerprint of the copy the dialog opened with, so a reload of the list
 * meanwhile cannot hide someone else's change. After the platform reports that copy stale, the
 * reloaded disk is the one the next save is made from.
 */
export function DiskLabelsDialog({ project, disk, onClose }: DiskLabelsDialogProps) {
  const [opened, setOpened] = useState<Disk | undefined>(disk);
  const [labels, setLabels] = useState(toLabels(disk.labels));
  const follow = useOperation();
  const queryClient = useQueryClient();

  const submit = async () => {
    try {
      const operation = await setDiskLabels(project, opened ?? disk, fromLabels(labels));
      void follow(operation, { description: `Updating labels of disk ${disk.name}`, invalidate: [disksKey(project)] });
    } catch (error) {
      if (!isStale(error)) throw error;
      setOpened(undefined);
      await queryClient.invalidateQueries({ queryKey: disksKey(project) });
      throw new Error(
        `The disk ${disk.name} changed meanwhile. Its latest version is loaded: check your edit, then save again.`,
        { cause: error },
      );
    }
  };

  return (
    <FormDialog
      title={`Labels of disk ${disk.name}`}
      submitLabel="Save"
      canSubmit={areValidLabels(labels)}
      onSubmit={submit}
      onClose={onClose}
    >
      <LabelsEditor labels={labels} onChange={setLabels} />
    </FormDialog>
  );
}
