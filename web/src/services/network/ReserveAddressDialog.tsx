import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import { useState } from 'react';
import { useOperation } from '../../api/operations';
import { FormDialog } from '../../components/FormDialog';
import { areValidLabels, fromLabels, type Label, LabelsEditor } from '../../components/LabelsEditor';
import { useRegions } from '../compute/locations';
import { isValidResourceName, RESOURCE_NAME_RULE } from '../compute/names';
import { addressesKey, reserveAddress } from './addresses';

export function ReserveAddressDialog({ project, onClose }: { project: string; onClose: () => void }) {
  const [name, setName] = useState('');
  const [region, setRegion] = useState('');
  const [description, setDescription] = useState('');
  const [labels, setLabels] = useState<Label[]>([]);
  const follow = useOperation();
  const regions = useRegions(project);
  const canSubmit = isValidResourceName(name) && region !== '' && areValidLabels(labels);

  const submit = async () => {
    const operation = await reserveAddress(project, { name, region, description, labels: fromLabels(labels) });
    void follow(operation, { description: `Reserving address ${name}`, invalidate: [addressesKey(project)] });
  };

  return (
    <FormDialog
      title="Reserve external static IP address"
      submitLabel="Reserve"
      canSubmit={canSubmit}
      onSubmit={submit}
      onClose={onClose}
    >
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
      <TextField select label="Region" value={region} onChange={(event) => setRegion(event.target.value)} required fullWidth>
        {(regions.data ?? []).map((candidate) => (
          <MenuItem key={candidate.name} value={candidate.name}>
            {candidate.name}
          </MenuItem>
        ))}
      </TextField>
      <TextField
        label="Description"
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        fullWidth
      />
      <LabelsEditor labels={labels} onChange={setLabels} />
    </FormDialog>
  );
}
