import Alert from '@mui/material/Alert';
import ListSubheader from '@mui/material/ListSubheader';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import { errorMessage } from '../../api/errors';
import { type ImageProjectListing, type ImageSource, isChosen, isReady } from './images';

interface ImageSourcePickerProps {
  listings: ImageProjectListing[];
  value: ImageSource | undefined;
  onChange: (source: ImageSource | undefined) => void;
}

const FAMILY = 'family:';
const IMAGE = 'image:';

function encode(source: ImageSource | undefined): string {
  if (!isChosen(source)) return '';
  return 'image' in source ? IMAGE + source.image : FAMILY + source.family;
}

function decode(project: string, value: string): ImageSource | undefined {
  if (value.startsWith(FAMILY)) return { project, family: value.slice(FAMILY.length) };
  if (value.startsWith(IMAGE)) return { project, image: value.slice(IMAGE.length) };
  return undefined;
}

/**
 * Picks an image project, then one of its ready images or image families. Picking a project alone
 * reports a source that `isChosen` rejects, so the form knows the project but cannot submit yet.
 */
export function ImageSourcePicker({ listings, value, onChange }: ImageSourcePickerProps) {
  const project = value?.project ?? '';
  const listing = listings.find((candidate) => candidate.project === project);
  const ready = (listing?.images ?? []).filter(isReady);
  const families = [...new Set(ready.map((image) => image.family).filter((family) => family !== undefined))].sort();

  return (
    <>
      <TextField
        select
        label="Image project"
        value={project}
        onChange={(event) => onChange({ project: event.target.value, family: '' })}
        required
        fullWidth
      >
        {listings.map((candidate) => (
          <MenuItem key={candidate.project} value={candidate.project}>
            {candidate.project}
          </MenuItem>
        ))}
      </TextField>
      {listing?.error !== undefined && (
        <Alert severity="error">
          The images of {listing.project} could not be listed: {errorMessage(listing.error)}
        </Alert>
      )}
      {listing?.images && (
        <TextField
          select
          label="Image"
          value={encode(value)}
          onChange={(event) => onChange(decode(project, event.target.value))}
          helperText="A family always resolves to its newest ready image."
          required
          fullWidth
        >
          {families.length > 0 && <ListSubheader>Image families</ListSubheader>}
          {families.map((family) => (
            <MenuItem key={FAMILY + family} value={FAMILY + family}>
              {family} (family)
            </MenuItem>
          ))}
          {ready.length > 0 && <ListSubheader>Images</ListSubheader>}
          {ready.map((image) => (
            <MenuItem key={IMAGE + image.name} value={IMAGE + image.name}>
              {image.name}
            </MenuItem>
          ))}
        </TextField>
      )}
    </>
  );
}
