import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useState } from 'react';
import { useOperation } from '../../api/operations';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { type Column, DataTable } from '../../components/DataTable';
import { FormDialog } from '../../components/FormDialog';
import { disksKey, useDisks } from './disks';
import {
  type AttachedDisk,
  attachDisk,
  detachDisk,
  type Instance,
  instanceKey,
  instancesKey,
  unattachedDisks,
} from './instances';
import { nameOf } from './names';

interface InstanceDisksPanelProps {
  project: string;
  instance: Instance;
}

const diskName = (disk: AttachedDisk) => disk.deviceName ?? nameOf(disk.source);

export function InstanceDisksPanel({ project, instance }: InstanceDisksPanelProps) {
  const [dialog, setDialog] = useState<{ kind: 'attach' } | { kind: 'detach'; disk: AttachedDisk }>();
  const follow = useOperation();
  const zone = nameOf(instance.zone);
  const close = () => setDialog(undefined);
  const invalidate = [instanceKey(project, zone, instance.name), instancesKey(project), disksKey(project)];

  const columns: Column<AttachedDisk>[] = [
    { header: 'Name', render: diskName },
    { header: 'Role', render: (disk) => (disk.boot ? 'Boot' : 'Data') },
    { header: 'Deleted with the instance', render: (disk) => (disk.autoDelete ? 'Yes' : 'No') },
    {
      header: 'Actions',
      render: (disk) =>
        disk.boot ? null : (
          <Button onClick={() => setDialog({ kind: 'detach', disk })} aria-label={`Detach ${diskName(disk)}`}>
            Detach
          </Button>
        ),
    },
  ];

  return (
    <>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center', mb: 1 }}>
        <Typography variant="h6" component="h2">
          Disks
        </Typography>
        <Button onClick={() => setDialog({ kind: 'attach' })}>Attach disk</Button>
      </Stack>
      <DataTable
        label="Disks of the instance"
        columns={columns}
        rows={instance.disks ?? []}
        rowKey={(disk) => disk.source ?? diskName(disk)}
        empty="This instance has no disk."
      />
      {dialog?.kind === 'attach' && (
        <AttachDiskDialog
          project={project}
          zone={zone}
          onAttach={async (disk) => {
            const operation = await attachDisk(project, instance, disk);
            void follow(operation, { description: `Attaching disk ${disk} to ${instance.name}`, invalidate });
          }}
          onClose={close}
        />
      )}
      {dialog?.kind === 'detach' && (
        <ConfirmDialog
          title={`Detach ${diskName(dialog.disk)}`}
          confirmLabel="Detach"
          onConfirm={async () => {
            const operation = await detachDisk(project, instance, diskName(dialog.disk));
            void follow(operation, {
              description: `Detaching disk ${diskName(dialog.disk)} from ${instance.name}`,
              invalidate,
            });
          }}
          onClose={close}
        >
          <Alert severity="warning">
            The disk keeps its data and can be attached again. Unmount it in the guest first, or the guest may lose
            writes.
          </Alert>
        </ConfirmDialog>
      )}
    </>
  );
}

interface AttachDiskDialogProps {
  project: string;
  zone: string;
  onAttach: (disk: string) => Promise<void>;
  onClose: () => void;
}

function AttachDiskDialog({ project, zone, onAttach, onClose }: AttachDiskDialogProps) {
  const [disk, setDisk] = useState('');
  const available = unattachedDisks(useDisks(project).data ?? [], zone);

  return (
    <FormDialog
      title="Attach disk"
      submitLabel="Attach"
      canSubmit={disk !== ''}
      onSubmit={() => onAttach(disk)}
      onClose={onClose}
    >
      <TextField
        select
        label="Disk"
        value={disk}
        onChange={(event) => setDisk(event.target.value)}
        helperText={
          available.length === 0
            ? `Zone ${zone} has no unattached disk that is ready.`
            : `Unattached disks of zone ${zone}.`
        }
        required
        fullWidth
      >
        {available.map((candidate) => (
          <MenuItem key={candidate.name} value={candidate.name}>
            {candidate.name}
          </MenuItem>
        ))}
      </TextField>
    </FormDialog>
  );
}
