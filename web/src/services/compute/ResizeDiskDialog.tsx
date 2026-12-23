import TextField from '@mui/material/TextField';
import { useState } from 'react';
import { useOperation } from '../../api/operations';
import { FormDialog } from '../../components/FormDialog';
import { type Disk, disksKey, parseSizeGb, resizeDisk } from './disks';

export function ResizeDiskDialog({ project, disk, onClose }: { project: string; disk: Disk; onClose: () => void }) {
  const [size, setSize] = useState(disk.sizeGb ?? '');
  const follow = useOperation();
  const current = Number(disk.sizeGb);
  const sizeGb = parseSizeGb(size);
  const grows = sizeGb !== undefined && sizeGb > current;

  const submit = async () => {
    const operation = await resizeDisk(project, disk, sizeGb ?? current);
    void follow(operation, { description: `Resizing disk ${disk.name}`, invalidate: [disksKey(project)] });
  };

  return (
    <FormDialog
      title={`Resize disk ${disk.name}`}
      submitLabel="Resize"
      canSubmit={grows}
      onSubmit={submit}
      onClose={onClose}
    >
      <TextField
        label="New size (GB)"
        value={size}
        onChange={(event) => setSize(event.target.value)}
        error={!grows}
        helperText={`Disks can only grow: enter a size larger than the current ${current} GB.`}
        slotProps={{ htmlInput: { inputMode: 'numeric' } }}
        required
        autoFocus
        fullWidth
      />
    </FormDialog>
  );
}
