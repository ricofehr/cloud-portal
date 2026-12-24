import { type QueryKey, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { isStale } from '../api/errors';
import { type Operation, useOperation } from '../api/operations';
import { FormDialog } from './FormDialog';
import { areValidLabels, fromLabels, LabelsEditor, toLabels } from './LabelsEditor';

interface FingerprintedLabelsDialogProps<Resource> {
  /** What the labels belong to, as a phrase such as `disk data-1`. */
  subject: string;
  /** The resource as its list shows it now: it moves on whenever the list reloads. */
  resource: Resource;
  labelsOf: (resource: Resource) => Record<string, string> | undefined;
  /** Saves the labels with the fingerprint of the copy given. */
  save: (resource: Resource, labels: Record<string, string>) => Promise<Operation>;
  /** The queries that read the resource: reloaded once the labels are saved or found stale. */
  invalidate: QueryKey[];
  onClose: () => void;
}

/**
 * Saves the labels with the fingerprint of the copy the dialog opened with, so a reload of the list
 * meanwhile cannot hide someone else's change. After the platform reports that copy stale, the
 * reloaded resource is the one the next save is made from.
 */
export function FingerprintedLabelsDialog<Resource>({
  subject,
  resource,
  labelsOf,
  save,
  invalidate,
  onClose,
}: FingerprintedLabelsDialogProps<Resource>) {
  const [opened, setOpened] = useState<Resource | undefined>(resource);
  const [labels, setLabels] = useState(toLabels(labelsOf(resource)));
  const follow = useOperation();
  const queryClient = useQueryClient();

  const submit = async () => {
    try {
      const operation = await save(opened ?? resource, fromLabels(labels));
      void follow(operation, { description: `Updating labels of ${subject}`, invalidate });
    } catch (error) {
      if (!isStale(error)) throw error;
      setOpened(undefined);
      await Promise.all(invalidate.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
      throw new Error(
        `The ${subject} changed meanwhile. Its latest version is loaded: check your edit, then save again.`,
        { cause: error },
      );
    }
  };

  return (
    <FormDialog
      title={`Labels of ${subject}`}
      submitLabel="Save"
      canSubmit={areValidLabels(labels)}
      onSubmit={submit}
      onClose={onClose}
    >
      <LabelsEditor labels={labels} onChange={setLabels} />
    </FormDialog>
  );
}
