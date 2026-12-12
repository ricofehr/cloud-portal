import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

export interface Label {
  key: string;
  value: string;
}

export const LABEL_RULE =
  'Keys start with a lowercase letter; keys and values hold lowercase letters, digits, hyphens and underscores (63 characters at most). Keys are unique.';

export function toLabels(record: Record<string, string> = {}): Label[] {
  return Object.entries(record).map(([key, value]) => ({ key, value }));
}

export function fromLabels(labels: Label[]): Record<string, string> {
  return Object.fromEntries(labels.map(({ key, value }) => [key, value]));
}

export function areValidLabels(labels: Label[]): boolean {
  const keys = new Set(labels.map((label) => label.key));
  return (
    keys.size === labels.length &&
    labels.every(({ key, value }) => /^[a-z][a-z0-9_-]{0,62}$/.test(key) && /^[a-z0-9_-]{0,63}$/.test(value))
  );
}

interface LabelsEditorProps {
  labels: Label[];
  onChange: (labels: Label[]) => void;
}

export function LabelsEditor({ labels, onChange }: LabelsEditorProps) {
  const change = (index: number, patch: Partial<Label>) =>
    onChange(labels.map((label, position) => (position === index ? { ...label, ...patch } : label)));

  return (
    <Stack spacing={1}>
      <Typography variant="subtitle2">Labels</Typography>
      {labels.map((label, index) => (
        <Stack key={index} direction="row" spacing={1}>
          <TextField
            label={`Label ${index + 1} key`}
            value={label.key}
            onChange={(event) => change(index, { key: event.target.value })}
          />
          <TextField
            label={`Label ${index + 1} value`}
            value={label.value}
            onChange={(event) => change(index, { value: event.target.value })}
          />
          <IconButton
            aria-label={`Remove label ${index + 1}`}
            onClick={() => onChange(labels.filter((_, position) => position !== index))}
          >
            <DeleteIcon />
          </IconButton>
        </Stack>
      ))}
      {!areValidLabels(labels) && (
        <Typography variant="caption" color="error">
          {LABEL_RULE}
        </Typography>
      )}
      <Button
        startIcon={<AddIcon />}
        onClick={() => onChange([...labels, { key: '', value: '' }])}
        sx={{ alignSelf: 'flex-start' }}
      >
        Add label
      </Button>
    </Stack>
  );
}
