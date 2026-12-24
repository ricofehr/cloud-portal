import Alert from '@mui/material/Alert';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import { useState } from 'react';
import { errorMessage } from '../../api/errors';
import { useOperation } from '../../api/operations';
import { FormDialog } from '../../components/FormDialog';
import { useRegions } from '../compute/locations';
import { isValidResourceName, nameOf, RESOURCE_NAME_RULE } from '../compute/names';
import { coverageWithin, isCompleteCoverage, NatCoverageFields } from './NatCoverageFields';
import { subnetworksOf, useAllSubnetworks, useNetworks } from './networks';
import { createNat, type NatCoverage, type Router, routersKey, routersWithoutNat } from './routers';

const NEW_ROUTER = '';

interface CreateNatDialogProps {
  project: string;
  routers: Router[];
  onClose: () => void;
}

export function CreateNatDialog({ project, routers, onClose }: CreateNatDialogProps) {
  const [name, setName] = useState('');
  const [network, setNetwork] = useState('');
  const [region, setRegion] = useState('');
  const [coverage, setCoverage] = useState<NatCoverage>({ all: true });
  const [routerChoice, setRouterChoice] = useState(NEW_ROUTER);
  const [editedRouterName, setEditedRouterName] = useState<string>();
  const follow = useOperation();
  const networks = useNetworks(project);
  const regions = useRegions(project);
  const subnetworks = useAllSubnetworks(project);

  const offered = subnetworksOf(network, subnetworks.data ?? [])
    .filter((subnetwork) => nameOf(subnetwork.region) === region)
    .map((subnetwork) => subnetwork.name);
  const effectiveCoverage = coverageWithin(coverage, offered);
  const candidates = routersWithoutNat(routers, network, region);
  const existing = candidates.some((candidate) => candidate.name === routerChoice) ? routerChoice : NEW_ROUTER;
  const routerName = editedRouterName ?? (name === '' ? '' : `${name}-router`);
  const routerNameValid = existing !== NEW_ROUTER || isValidResourceName(routerName);
  const canSubmit =
    isValidResourceName(name) && network !== '' && region !== '' && isCompleteCoverage(effectiveCoverage) && routerNameValid;

  const submit = async () => {
    const router = existing === NEW_ROUTER ? { create: routerName } : { existing };
    const operation = await createNat(project, { name, network, region, coverage: effectiveCoverage, router });
    void follow(operation, { description: `Creating Cloud NAT ${name}`, invalidate: [routersKey(project)] });
  };

  return (
    <FormDialog title="Create Cloud NAT" submitLabel="Create" canSubmit={canSubmit} onSubmit={submit} onClose={onClose}>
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
      {networks.error && <Alert severity="error">The networks could not be listed: {errorMessage(networks.error)}</Alert>}
      <TextField select label="Network" value={network} onChange={(event) => setNetwork(event.target.value)} required fullWidth>
        {(networks.data ?? []).map((candidate) => (
          <MenuItem key={candidate.name} value={candidate.name}>
            {candidate.name}
          </MenuItem>
        ))}
      </TextField>
      {regions.error && <Alert severity="error">The regions could not be listed: {errorMessage(regions.error)}</Alert>}
      <TextField select label="Region" value={region} onChange={(event) => setRegion(event.target.value)} required fullWidth>
        {(regions.data ?? []).map((candidate) => (
          <MenuItem key={candidate.name} value={candidate.name}>
            {candidate.name}
          </MenuItem>
        ))}
      </TextField>
      {subnetworks.error && <Alert severity="error">The subnetworks could not be listed: {errorMessage(subnetworks.error)}</Alert>}
      <NatCoverageFields coverage={effectiveCoverage} offered={offered} onChange={setCoverage} />
      <TextField
        select
        label="Router"
        value={existing}
        onChange={(event) => setRouterChoice(event.target.value)}
        helperText="A new router, or a router of the network in the region that holds no NAT yet."
        fullWidth
        slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
      >
        <MenuItem value={NEW_ROUTER}>New router</MenuItem>
        {candidates.map((candidate) => (
          <MenuItem key={candidate.name} value={candidate.name}>
            {candidate.name}
          </MenuItem>
        ))}
      </TextField>
      {existing === NEW_ROUTER && (
        <TextField
          label="Router name"
          value={routerName}
          onChange={(event) => setEditedRouterName(event.target.value)}
          error={routerName !== '' && !isValidResourceName(routerName)}
          helperText={RESOURCE_NAME_RULE}
          required
          fullWidth
        />
      )}
      <Alert severity="info">The NAT&apos;s external addresses are allocated automatically.</Alert>
    </FormDialog>
  );
}
