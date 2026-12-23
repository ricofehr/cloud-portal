import Alert from '@mui/material/Alert';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import { useState } from 'react';
import { errorMessage } from '../../api/errors';
import { useOperation } from '../../api/operations';
import { FormDialog } from '../../components/FormDialog';
import { useRegions } from '../compute/locations';
import { isValidResourceName, RESOURCE_NAME_RULE } from '../compute/names';
import { createSubnetwork, networksKey, subnetworksKey } from './networks';
import { isSubnetworkRange, SUBNETWORK_RANGE_RULE } from './ranges';

interface AddSubnetworkDialogProps {
  project: string;
  network: string;
  onClose: () => void;
}

export function AddSubnetworkDialog({ project, network, onClose }: AddSubnetworkDialogProps) {
  const [name, setName] = useState('');
  const [region, setRegion] = useState('');
  const [range, setRange] = useState('');
  const follow = useOperation();
  const regions = useRegions(project);
  const canSubmit = isValidResourceName(name) && region !== '' && isSubnetworkRange(range);

  const submit = async () => {
    const operation = await createSubnetwork(project, network, { name, region, ipCidrRange: range });
    void follow(operation, {
      description: `Adding subnetwork ${name}`,
      invalidate: [subnetworksKey(project), networksKey(project)],
    });
  };

  return (
    <FormDialog title={`Add a subnetwork to ${network}`} submitLabel="Add" canSubmit={canSubmit} onSubmit={submit} onClose={onClose}>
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
      {regions.error && <Alert severity="error">The regions could not be listed: {errorMessage(regions.error)}</Alert>}
      <TextField select label="Region" value={region} onChange={(event) => setRegion(event.target.value)} required fullWidth>
        {(regions.data ?? []).map((candidate) => (
          <MenuItem key={candidate.name} value={candidate.name}>
            {candidate.name}
          </MenuItem>
        ))}
      </TextField>
      <TextField
        label="IPv4 range"
        value={range}
        onChange={(event) => setRange(event.target.value)}
        error={range !== '' && !isSubnetworkRange(range)}
        helperText={SUBNETWORK_RANGE_RULE}
        required
        fullWidth
      />
    </FormDialog>
  );
}
