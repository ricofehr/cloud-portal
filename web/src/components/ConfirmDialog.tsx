import TextField from '@mui/material/TextField';
import { type ReactNode, useState } from 'react';
import { FormDialog } from './FormDialog';

interface ConfirmDialogProps {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  /** When set, the action stays disabled until the person types exactly this text. */
  typeToConfirm?: string;
  onConfirm: () => Promise<unknown>;
  onClose: () => void;
}

export function ConfirmDialog({ title, children, confirmLabel, typeToConfirm, onConfirm, onClose }: ConfirmDialogProps) {
  const [typed, setTyped] = useState('');

  return (
    <FormDialog
      title={title}
      submitLabel={confirmLabel}
      canSubmit={typeToConfirm === undefined || typed === typeToConfirm}
      destructive
      onSubmit={onConfirm}
      onClose={onClose}
    >
      <div>{children}</div>
      {typeToConfirm !== undefined && (
        <TextField
          label={`Type ${typeToConfirm} to confirm`}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          autoComplete="off"
          autoFocus
          fullWidth
        />
      )}
    </FormDialog>
  );
}
