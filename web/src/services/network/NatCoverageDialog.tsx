import Alert from '@mui/material/Alert';
import { useState } from 'react';
import { errorMessage } from '../../api/errors';
import { useOperation } from '../../api/operations';
import { FormDialog } from '../../components/FormDialog';
import { nameOf } from '../compute/names';
import { isCompleteCoverage, NatCoverageFields } from './NatCoverageFields';
import { subnetworksOf, useAllSubnetworks } from './networks';
import { coverageOf, type NatCoverage, type NatRow, routersKey, setNatCoverage } from './routers';

interface NatCoverageDialogProps {
  project: string;
  row: NatRow;
  onClose: () => void;
}

export function NatCoverageDialog({ project, row, onClose }: NatCoverageDialogProps) {
  const initial = coverageOf(row.nat);
  const [coverage, setCoverage] = useState<NatCoverage>(initial);
  const follow = useOperation();
  const subnetworks = useAllSubnetworks(project);
  const region = nameOf(row.router.region);
  const available = subnetworksOf(nameOf(row.router.network), subnetworks.data ?? [])
    .filter((subnetwork) => nameOf(subnetwork.region) === region)
    .map((subnetwork) => subnetwork.name);
  const offered = [...new Set([...available, ...(initial.all ? [] : initial.subnetworks)])];

  const submit = async () => {
    const operation = await setNatCoverage(project, row, coverage);
    void follow(operation, { description: `Updating Cloud NAT ${row.nat.name}`, invalidate: [routersKey(project)] });
  };

  return (
    <FormDialog
      title={`Edit coverage of ${row.nat.name}`}
      submitLabel="Save"
      canSubmit={isCompleteCoverage(coverage)}
      onSubmit={submit}
      onClose={onClose}
    >
      {subnetworks.error && <Alert severity="error">The subnetworks could not be listed: {errorMessage(subnetworks.error)}</Alert>}
      <NatCoverageFields coverage={coverage} offered={offered} onChange={setCoverage} />
    </FormDialog>
  );
}
