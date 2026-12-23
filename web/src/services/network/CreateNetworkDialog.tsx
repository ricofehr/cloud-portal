import Alert from '@mui/material/Alert';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormLabel from '@mui/material/FormLabel';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import TextField from '@mui/material/TextField';
import { useState } from 'react';
import { useOperation } from '../../api/operations';
import { FormDialog } from '../../components/FormDialog';
import { isValidResourceName, RESOURCE_NAME_RULE } from '../compute/names';
import { createNetwork, networksKey, subnetworksKey } from './networks';

type Mode = 'auto' | 'custom';

export function CreateNetworkDialog({ project, onClose }: { project: string; onClose: () => void }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [mode, setMode] = useState<Mode>('auto');
  const follow = useOperation();

  const submit = async () => {
    const operation = await createNetwork(project, { name, description, autoMode: mode === 'auto' });
    void follow(operation, {
      description: `Creating network ${name}`,
      invalidate: [networksKey(project), subnetworksKey(project)],
    });
  };

  return (
    <FormDialog
      title="Create VPC network"
      submitLabel="Create"
      canSubmit={isValidResourceName(name)}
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
      <TextField
        label="Description"
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        fullWidth
      />
      <FormControl>
        <FormLabel id="subnet-mode">Subnet mode</FormLabel>
        <RadioGroup aria-labelledby="subnet-mode" value={mode} onChange={(event) => setMode(event.target.value as Mode)}>
          <FormControlLabel value="auto" control={<Radio />} label="Automatic: one subnetwork in every region" />
          <FormControlLabel value="custom" control={<Radio />} label="Custom: you choose the subnetworks" />
        </RadioGroup>
      </FormControl>
      {mode === 'custom' && (
        <Alert severity="info">
          The network is created without subnetworks: add them on the network&apos;s page once it exists.
        </Alert>
      )}
    </FormDialog>
  );
}
