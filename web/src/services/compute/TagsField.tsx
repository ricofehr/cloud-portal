import TextField from '@mui/material/TextField';
import { areValidTags, parseTags } from './tags';

interface TagsFieldProps {
  value: string;
  onChange: (value: string) => void;
}

export function TagsField({ value, onChange }: TagsFieldProps) {
  const valid = areValidTags(parseTags(value));
  return (
    <TextField
      label="Network tags"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      error={!valid}
      helperText={
        valid
          ? 'Separated by commas. Firewall rules select instances by tag.'
          : 'A tag starts with a lowercase letter and holds lowercase letters, digits and hyphens (63 characters at most).'
      }
      fullWidth
    />
  );
}
