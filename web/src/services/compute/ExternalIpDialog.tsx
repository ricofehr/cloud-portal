import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import { useState } from 'react';
import { errorMessage } from '../../api/errors';
import { useOperation } from '../../api/operations';
import { FormDialog } from '../../components/FormDialog';
import { addressesKey, reservedAddresses, useAddresses } from '../network/addresses';
import { addAccessConfig, type ExternalIpChoice, type Instance, instanceKey, instancesKey } from './instances';
import { regionOf, useZones } from './locations';
import { nameOf } from './names';

/** The select value of a choice: its kind, or the IP of a static address. */
const valueOf = (choice: ExternalIpChoice) => (choice.kind === 'static' ? choice.address : choice.kind);

function choiceOf(value: string): ExternalIpChoice {
  if (value === 'none' || value === 'ephemeral') return { kind: value };
  return { kind: 'static', address: value };
}

interface ExternalIpFieldProps {
  project: string;
  /** The region whose reserved addresses are offered; none before a zone is chosen. */
  region: string;
  value: ExternalIpChoice;
  onChange: (choice: ExternalIpChoice) => void;
  /** Whether "None" is offered. */
  optional?: boolean;
}

/** Picks no external IP, an ephemeral one, or a reserved static address of the region. */
export function ExternalIpField({ project, region, value, onChange, optional = false }: ExternalIpFieldProps) {
  const addresses = useAddresses(project);
  const reserved = region === '' ? [] : reservedAddresses(addresses.data ?? [], region);

  return (
    <TextField
      select
      label="External IP"
      value={valueOf(value)}
      onChange={(event) => onChange(choiceOf(event.target.value))}
      helperText={addresses.error ? `Reserved addresses could not be listed: ${errorMessage(addresses.error)}` : undefined}
      fullWidth
    >
      {optional && <MenuItem value="none">None</MenuItem>}
      <MenuItem value="ephemeral">Ephemeral</MenuItem>
      {reserved.map((address) => (
        <MenuItem key={address.name} value={address.address}>
          {address.name} ({address.address})
        </MenuItem>
      ))}
    </TextField>
  );
}

interface AddExternalIpDialogProps {
  project: string;
  instance: Instance;
  onClose: () => void;
}

/** Gives an instance without external IP an ephemeral or a reserved static address of its region. */
export function AddExternalIpDialog({ project, instance, onClose }: AddExternalIpDialogProps) {
  const [choice, setChoice] = useState<ExternalIpChoice>({ kind: 'ephemeral' });
  const follow = useOperation();
  const zone = nameOf(instance.zone);
  const region = regionOf(useZones(project).data?.find((candidate) => candidate.name === zone));

  const submit = async () => {
    if (choice.kind === 'none') return;
    const operation = await addAccessConfig(project, instance, choice);
    void follow(operation, {
      description: `Adding an external IP to instance ${instance.name}`,
      invalidate: [instanceKey(project, zone, instance.name), instancesKey(project), addressesKey(project)],
    });
  };

  return (
    <FormDialog title={`Add an external IP to ${instance.name}`} submitLabel="Add" onSubmit={submit} onClose={onClose}>
      <ExternalIpField project={project} region={region} value={choice} onChange={setChoice} />
    </FormDialog>
  );
}
