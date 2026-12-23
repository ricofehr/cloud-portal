import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import { useState } from 'react';
import { useOperation } from '../../api/operations';
import { FormDialog } from '../../components/FormDialog';
import { areValidLabels, fromLabels, type Label, LabelsEditor } from '../../components/LabelsEditor';
import { useConsoleConfig } from './config';
import { createDisk, disksKey, parseSizeGb } from './disks';
import { ImageSourcePicker } from './ImageSourcePicker';
import { type ImageSource, isChosen, minimumSizeGb, sourceImageOf, useImageCatalogue } from './images';
import { useDiskTypes, useZones } from './locations';
import { isValidResourceName, RESOURCE_NAME_RULE } from './names';

const BLANK = 'blank';
const FROM_IMAGE = 'image';

export function CreateDiskDialog({ project, onClose }: { project: string; onClose: () => void }) {
  const [name, setName] = useState('');
  const [zone, setZone] = useState('');
  const [diskType, setDiskType] = useState('');
  const [size, setSize] = useState('10');
  const [kind, setKind] = useState(BLANK);
  const [source, setSource] = useState<ImageSource>();
  const [labels, setLabels] = useState<Label[]>([]);
  const follow = useOperation();
  const zones = useZones(project);
  const diskTypes = useDiskTypes(project, zone);
  const config = useConsoleConfig();
  const fromImage = kind === FROM_IMAGE;
  const listings = useImageCatalogue(fromImage ? (config.data?.imageProjects ?? []) : []);

  const sizeGb = parseSizeGb(size);
  const chosenSource = fromImage && isChosen(source) ? source : undefined;
  const minimum = chosenSource ? minimumSizeGb(chosenSource, listings) : 1;
  const sizeIsValid = sizeGb !== undefined && sizeGb >= minimum;
  const sizeHelp = chosenSource
    ? `At least ${minimum} GB: the source image does not fit on a smaller disk.`
    : 'A whole number of GB.';
  const canSubmit =
    isValidResourceName(name) &&
    zone !== '' &&
    diskType !== '' &&
    sizeIsValid &&
    (!fromImage || chosenSource !== undefined) &&
    areValidLabels(labels);

  const submit = async () => {
    const operation = await createDisk(project, {
      name,
      zone,
      type: diskType,
      sizeGb: sizeGb ?? minimum,
      sourceImage: chosenSource && sourceImageOf(chosenSource),
      labels: fromLabels(labels),
    });
    void follow(operation, { description: `Creating disk ${name}`, invalidate: [disksKey(project)] });
  };

  return (
    <FormDialog title="Create disk" submitLabel="Create" canSubmit={canSubmit} onSubmit={submit} onClose={onClose}>
      <TextField
        label="Name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        error={name !== '' && !isValidResourceName(name)}
        helperText={RESOURCE_NAME_RULE}
        required
        autoFocus
        fullWidth
      />
      <TextField
        select
        label="Zone"
        value={zone}
        onChange={(event) => {
          setZone(event.target.value);
          setDiskType('');
        }}
        required
        fullWidth
      >
        {(zones.data ?? []).map((candidate) => (
          <MenuItem key={candidate.name} value={candidate.name}>
            {candidate.name}
          </MenuItem>
        ))}
      </TextField>
      <TextField
        select
        label="Disk type"
        value={diskType}
        onChange={(event) => setDiskType(event.target.value)}
        disabled={zone === ''}
        helperText={zone === '' ? 'Choose a zone first.' : undefined}
        required
        fullWidth
      >
        {(diskTypes.data ?? []).map((candidate) => (
          <MenuItem key={candidate.name} value={candidate.name}>
            {candidate.name}
          </MenuItem>
        ))}
      </TextField>
      <TextField
        select
        label="Source"
        value={kind}
        onChange={(event) => {
          setKind(event.target.value);
          setSource(undefined);
        }}
        fullWidth
      >
        <MenuItem value={BLANK}>Blank disk</MenuItem>
        <MenuItem value={FROM_IMAGE}>Image or image family</MenuItem>
      </TextField>
      {fromImage && <ImageSourcePicker listings={listings} value={source} onChange={setSource} />}
      <TextField
        label="Size (GB)"
        value={size}
        onChange={(event) => setSize(event.target.value)}
        error={!sizeIsValid}
        helperText={sizeHelp}
        slotProps={{ htmlInput: { inputMode: 'numeric' } }}
        required
        fullWidth
      />
      <LabelsEditor labels={labels} onChange={setLabels} />
    </FormDialog>
  );
}
