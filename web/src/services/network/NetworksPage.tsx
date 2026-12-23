import Button from '@mui/material/Button';
import LinearProgress from '@mui/material/LinearProgress';
import Link from '@mui/material/Link';
import { useState } from 'react';
import { Link as RouterLink } from 'react-router';
import { projectSearch } from '../../app/project';
import { type Column, DataTable } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { PageHeader } from '../../components/PageHeader';
import type { Subnetwork } from '../compute/locations';
import { CreateNetworkDialog } from './CreateNetworkDialog';
import { type Network, regionsOf, subnetMode, subnetworksOf, useAllSubnetworks, useNetworks } from './networks';

export function NetworksPage({ project }: { project: string }) {
  const networks = useNetworks(project);
  const subnetworks = useAllSubnetworks(project);
  const [creating, setCreating] = useState(false);
  const known = subnetworks.data;
  const subnetworksOfRow = (network: Network): Subnetwork[] => subnetworksOf(network.name, known ?? []);

  const columns: Column<Network>[] = [
    {
      header: 'Name',
      render: (network) => (
        <Link component={RouterLink} to={{ pathname: `/networking/networks/${network.name}`, search: projectSearch(project) }}>
          {network.name}
        </Link>
      ),
    },
    { header: 'Subnet mode', render: subnetMode },
    { header: 'Subnetworks', render: (network) => (known ? subnetworksOfRow(network).length : '') },
    { header: 'Regions', render: (network) => (known ? regionsOf(subnetworksOfRow(network)).join(', ') : '') },
    { header: 'Created', render: (network) => network.creationTimestamp },
  ];

  return (
    <>
      <PageHeader
        title="VPC networks"
        actions={
          <Button variant="contained" onClick={() => setCreating(true)}>
            Create VPC network
          </Button>
        }
      />
      {(networks.isPending || subnetworks.isPending) && <LinearProgress />}
      {networks.error && <ErrorState error={networks.error} />}
      {!networks.error && subnetworks.error && <ErrorState error={subnetworks.error} />}
      {networks.data && (
        <DataTable
          label="VPC networks"
          columns={columns}
          rows={networks.data}
          rowKey={(network) => network.name}
          empty="This project has no VPC network yet. VM instances need one: create a network to attach them to."
        />
      )}
      {creating && <CreateNetworkDialog project={project} onClose={() => setCreating(false)} />}
    </>
  );
}
