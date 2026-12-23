import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormLabel from '@mui/material/FormLabel';
import MenuItem from '@mui/material/MenuItem';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import TextField from '@mui/material/TextField';
import { type BootDiskForm, chosenDiskType, chosenSizeGb } from './bootDisk';
import type { Disk } from './disks';
import { ImageSourcePicker } from './ImageSourcePicker';
import type { ImageProjectListing } from './images';
import type { DiskType } from './locations';

interface BootDiskFieldsProps {
  value: BootDiskForm;
  onChange: (value: BootDiskForm) => void;
  listings: ImageProjectListing[];
  diskTypes: DiskType[];
  /** The disks that can serve as boot disk. */
  existingDisks: Disk[];
  /** The smallest size the chosen image allows. */
  minimumGb: number;
}

export function BootDiskFields({ value, onChange, listings, diskTypes, existingDisks, minimumGb }: BootDiskFieldsProps) {
  const sizeGb = chosenSizeGb(value, minimumGb);
  const sizeIsValid = sizeGb !== undefined && sizeGb >= minimumGb;

  return (
    <>
      <FormControl>
        <FormLabel id="boot-disk-kind">Boot disk</FormLabel>
        <RadioGroup
          aria-labelledby="boot-disk-kind"
          value={value.kind}
          onChange={(event) => onChange({ ...value, kind: event.target.value === 'existing' ? 'existing' : 'image' })}
        >
          <FormControlLabel value="image" control={<Radio />} label="New disk from an image" />
          <FormControlLabel value="existing" control={<Radio />} label="Existing disk" />
        </RadioGroup>
      </FormControl>
      {value.kind === 'image' ? (
        <>
          <ImageSourcePicker listings={listings} value={value.source} onChange={(source) => onChange({ ...value, source })} />
          <TextField
            label="Boot disk size (GB)"
            value={value.size ?? String(minimumGb)}
            onChange={(event) => onChange({ ...value, size: event.target.value })}
            error={!sizeIsValid}
            helperText={`At least ${minimumGb} GB, the size of the image.`}
            slotProps={{ htmlInput: { inputMode: 'numeric' } }}
            required
            fullWidth
          />
          <TextField
            select
            label="Boot disk type"
            value={chosenDiskType(value, diskTypes)}
            onChange={(event) => onChange({ ...value, diskType: event.target.value })}
            required
            fullWidth
          >
            {diskTypes.map((type) => (
              <MenuItem key={type.name} value={type.name}>
                {type.name}
              </MenuItem>
            ))}
          </TextField>
        </>
      ) : (
        <TextField
          select
          label="Existing disk"
          value={value.existing}
          onChange={(event) => onChange({ ...value, existing: event.target.value })}
          helperText={
            existingDisks.length === 0
              ? 'This zone has no unattached disk that is ready.'
              : 'The instance boots from this disk and keeps it when deleted.'
          }
          required
          fullWidth
        >
          {existingDisks.map((disk) => (
            <MenuItem key={disk.name} value={disk.name}>
              {disk.name}
            </MenuItem>
          ))}
        </TextField>
      )}
    </>
  );
}
