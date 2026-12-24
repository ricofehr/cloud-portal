import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import LabelIcon from '@mui/icons-material/LabelOutlined';
import ResizeIcon from '@mui/icons-material/OpenInFull';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import { useState } from 'react';
import { useOperation } from '../../api/operations';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { type Column, DataTable } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { FingerprintedLabelsDialog } from '../../components/FingerprintedLabelsDialog';
import { PageHeader } from '../../components/PageHeader';
import { CreateDiskDialog } from './CreateDiskDialog';
import { type Disk, deleteDisk, disksKey, isUnused, setDiskLabels, useDisks } from './disks';
import { nameOf } from './names';
import { ResizeDiskDialog } from './ResizeDiskDialog';

type OpenDialog = { kind: 'create' } | { kind: 'resize' | 'labels' | 'delete'; diskKey: string };

const keyOf = (disk: Disk) => `${nameOf(disk.zone)}/${disk.name}`;
const usersOf = (disk: Disk) => (disk.users ?? []).map(nameOf);

function DiskActions({ disk, open }: { disk: Disk; open: (kind: 'resize' | 'labels' | 'delete') => void }) {
  const users = usersOf(disk);
  const inUse = !isUnused(disk);
  const deleteLabel = inUse ? `Delete ${disk.name} (in use by ${users.join(', ')})` : `Delete ${disk.name}`;

  return (
    <>
      <IconButton aria-label={`Resize ${disk.name}`} onClick={() => open('resize')}>
        <ResizeIcon />
      </IconButton>
      <IconButton aria-label={`Edit labels of ${disk.name}`} onClick={() => open('labels')}>
        <LabelIcon />
      </IconButton>
      <span title={inUse ? `In use by ${users.join(', ')}` : undefined}>
        <IconButton aria-label={deleteLabel} disabled={inUse} onClick={() => open('delete')}>
          <DeleteIcon />
        </IconButton>
      </span>
    </>
  );
}

export function DisksPage({ project }: { project: string }) {
  const disks = useDisks(project);
  const [dialog, setDialog] = useState<OpenDialog>();
  const follow = useOperation();
  const close = () => setDialog(undefined);
  const dialogDisk = dialog && dialog.kind !== 'create' ? disks.data?.find((disk) => keyOf(disk) === dialog.diskKey) : undefined;

  const remove = async (disk: Disk) => {
    const operation = await deleteDisk(project, disk);
    void follow(operation, { description: `Deleting disk ${disk.name}`, invalidate: [disksKey(project)] });
  };

  const columns: Column<Disk>[] = [
    { header: 'Name', render: (disk) => disk.name },
    { header: 'Zone', render: (disk) => nameOf(disk.zone) },
    { header: 'Size', render: (disk) => `${disk.sizeGb} GB` },
    { header: 'Type', render: (disk) => nameOf(disk.type) },
    { header: 'Status', render: (disk) => disk.status },
    { header: 'Source image', render: (disk) => (disk.sourceImage ? nameOf(disk.sourceImage) : '') },
    {
      header: 'Labels',
      render: (disk) => (
        <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
          {Object.entries(disk.labels ?? {}).map(([key, value]) => (
            <Chip key={key} variant="outlined" label={`${key}: ${value}`} />
          ))}
        </Stack>
      ),
    },
    { header: 'In use by', render: (disk) => usersOf(disk).join(', ') },
    {
      header: 'Actions',
      render: (disk) => <DiskActions disk={disk} open={(kind) => setDialog({ kind, diskKey: keyOf(disk) })} />,
    },
  ];

  return (
    <>
      <PageHeader
        title="Disks"
        actions={
          <Button variant="contained" onClick={() => setDialog({ kind: 'create' })}>
            Create disk
          </Button>
        }
      />
      {disks.isPending && <LinearProgress />}
      {disks.error && <ErrorState error={disks.error} />}
      {disks.data && (
        <DataTable
          label="Disks"
          columns={columns}
          rows={disks.data}
          rowKey={keyOf}
          empty="No disk in this project yet. Create one to get started."
        />
      )}
      {dialog?.kind === 'create' && <CreateDiskDialog project={project} onClose={close} />}
      {dialog?.kind === 'resize' && dialogDisk && <ResizeDiskDialog project={project} disk={dialogDisk} onClose={close} />}
      {dialog?.kind === 'labels' && dialogDisk && (
        <FingerprintedLabelsDialog
          subject={`disk ${dialogDisk.name}`}
          resource={dialogDisk}
          labelsOf={(disk) => disk.labels}
          save={(disk, labels) => setDiskLabels(project, disk, labels)}
          invalidate={[disksKey(project)]}
          onClose={close}
        />
      )}
      {dialog?.kind === 'delete' && dialogDisk && (
        <ConfirmDialog
          title={`Delete disk ${dialogDisk.name}`}
          confirmLabel="Delete"
          onConfirm={() => remove(dialogDisk)}
          onClose={close}
        >
          The disk {dialogDisk.name} and its data are deleted. This cannot be undone.
        </ConfirmDialog>
      )}
    </>
  );
}
