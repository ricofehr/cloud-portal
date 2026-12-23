import TextField from '@mui/material/TextField';
import type { GuestMetadata } from './instances';

interface GuestConfigFieldsProps {
  value: GuestMetadata;
  onChange: (value: GuestMetadata) => void;
}

/** The three metadata keys the guest reads, as text. An empty field is not sent. */
export function GuestConfigFields({ value, onChange }: GuestConfigFieldsProps) {
  const field = (key: keyof GuestMetadata, label: string, helperText: string) => (
    <TextField
      label={label}
      value={value[key] ?? ''}
      onChange={(event) => onChange({ ...value, [key]: event.target.value })}
      helperText={helperText}
      multiline
      minRows={2}
      fullWidth
      slotProps={{ htmlInput: { spellCheck: false } }}
    />
  );

  return (
    <>
      {field('ssh-keys', 'SSH keys', 'One per line, as user:key.')}
      {field('startup-script', 'Startup script', 'Runs at every boot of the guest.')}
      {field('user-data', 'Cloud-init user data', 'Read by cloud-init at the first boot.')}
    </>
  );
}
