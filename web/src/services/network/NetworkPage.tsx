import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { type ReactNode, useState } from 'react';
import { Link as RouterLink, useParams } from 'react-router';
import { ApiError } from '../../api/errors';
import { useOperation } from '../../api/operations';
import { projectSearch } from '../../app/project';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { type Column, DataTable } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { PageHeader } from '../../components/PageHeader';
import type { Subnetwork } from '../compute/locations';
import { nameOf } from '../compute/names';
import { AddSubnetworkDialog } from './AddSubnetworkDialog';
import { DeleteNetworkDialog } from './DeleteNetworkDialog';
import { actionOf, directionLabel, type Firewall, peersLabel, protocolsLabel, targetsLabel, useFirewalls } from './firewalls';
import {
  deleteSubnetwork,
  isAutoCreated,
  type Network,
  networksKey,
  subnetMode,
  subnetworksKey,
  subnetworksOf,
  useAllSubnetworks,
  useNetwork,
} from './networks';

type OpenDialog = { kind: 'add' | 'delete' } | { kind: 'delete-subnetwork'; subnetwork: Subnetwork };

const subnetworkKey = (subnetwork: Subnetwork) => `${nameOf(subnetwork.region)}/${subnetwork.name}`;
const capitalized = (text = '') => text.charAt(0) + text.slice(1).toLowerCase();

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <TableRow>
      <TableCell component="th" scope="row" sx={{ width: '25%' }}>
        {label}
      </TableCell>
      <TableCell>{children}</TableCell>
    </TableRow>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Stack spacing={1} sx={{ mb: 3 }}>
      <Typography variant="h6" component="h2">
        {title}
      </Typography>
      {children}
    </Stack>
  );
}

export function NetworkPage({ project }: { project: string }) {
  const { name = '' } = useParams();
  const network = useNetwork(project, name);
  const back = { pathname: '/networking/networks', search: projectSearch(project) };

  if (network.isPending) return <LinearProgress />;
  if (network.error instanceof ApiError && network.error.code === 404) {
    return (
      <>
        <PageHeader title={name} />
        <Alert severity="warning">
          The network {name} was not found in project {project}. It may have been deleted.{' '}
          <Link component={RouterLink} to={back}>
            Back to the VPC networks
          </Link>
        </Alert>
      </>
    );
  }
  if (network.error) return <ErrorState error={network.error} />;
  return <NetworkDetails project={project} network={network.data} />;
}

function NetworkDetails({ project, network }: { project: string; network: Network }) {
  const subnetworks = useAllSubnetworks(project);
  const firewalls = useFirewalls(project);
  const [dialog, setDialog] = useState<OpenDialog>();
  const follow = useOperation();
  const close = () => setDialog(undefined);
  const rules = (firewalls.data ?? []).filter((rule) => nameOf(rule.network) === network.name);

  const removeSubnetwork = async (subnetwork: Subnetwork) => {
    const operation = await deleteSubnetwork(project, subnetwork);
    void follow(operation, {
      description: `Deleting subnetwork ${subnetwork.name}`,
      invalidate: [subnetworksKey(project), networksKey(project)],
    });
  };

  const subnetworkColumns: Column<Subnetwork>[] = [
    { header: 'Name', render: (subnetwork) => subnetwork.name },
    { header: 'Region', render: (subnetwork) => nameOf(subnetwork.region) },
    { header: 'IP range', render: (subnetwork) => subnetwork.ipCidrRange },
    { header: 'Gateway', render: (subnetwork) => subnetwork.gatewayAddress },
    {
      header: 'Actions',
      render: (subnetwork) =>
        isAutoCreated(network, subnetwork) ? (
          'Deleted with the network'
        ) : (
          <IconButton aria-label={`Delete ${subnetwork.name}`} onClick={() => setDialog({ kind: 'delete-subnetwork', subnetwork })}>
            <DeleteIcon />
          </IconButton>
        ),
    },
  ];

  const ruleColumns: Column<Firewall>[] = [
    {
      header: 'Name',
      render: (rule) => (
        <Link component={RouterLink} to={{ pathname: '/networking/firewalls', search: projectSearch(project) }}>
          {rule.name}
        </Link>
      ),
    },
    { header: 'Direction', render: directionLabel },
    { header: 'Priority', render: (rule) => rule.priority },
    { header: 'Action', render: actionOf },
    { header: 'Targets', render: targetsLabel },
    { header: 'Sources or destinations', render: peersLabel },
    { header: 'Protocols and ports', render: protocolsLabel },
  ];

  return (
    <>
      <PageHeader
        title={network.name}
        actions={
          <Stack direction="row" spacing={1}>
            <Button variant="outlined" onClick={() => setDialog({ kind: 'add' })}>
              Add subnetwork
            </Button>
            <Button color="error" onClick={() => setDialog({ kind: 'delete' })}>
              Delete network
            </Button>
          </Stack>
        }
      />
      <TableContainer component={Paper} variant="outlined" sx={{ mb: 3 }}>
        <Table size="small" aria-label="Network details">
          <TableBody>
            <Detail label="Subnet mode">{subnetMode(network)}</Detail>
            <Detail label="Routing mode">{capitalized(network.routingConfig?.routingMode)}</Detail>
            <Detail label="MTU">{network.mtu}</Detail>
            <Detail label="Description">{network.description || 'None'}</Detail>
            <Detail label="Created">{network.creationTimestamp}</Detail>
          </TableBody>
        </Table>
      </TableContainer>
      <Section title="Subnetworks">
        {subnetworks.isPending && <LinearProgress />}
        {subnetworks.error && <ErrorState error={subnetworks.error} />}
        {subnetworks.data && (
          <DataTable
            label="Subnetworks"
            columns={subnetworkColumns}
            rows={subnetworksOf(network.name, subnetworks.data)}
            rowKey={subnetworkKey}
            empty="This network has no subnetwork yet. Add one to attach VM instances to it."
          />
        )}
      </Section>
      <Section title="Firewall rules">
        {firewalls.isPending && <LinearProgress />}
        {firewalls.error && <ErrorState error={firewalls.error} />}
        {firewalls.data && (
          <DataTable
            label="Firewall rules"
            columns={ruleColumns}
            rows={rules}
            rowKey={(rule) => rule.name}
            empty="No firewall rule belongs to this network."
          />
        )}
      </Section>
      {dialog?.kind === 'add' && <AddSubnetworkDialog project={project} network={network.name} onClose={close} />}
      {dialog?.kind === 'delete' && <DeleteNetworkDialog project={project} network={network.name} onClose={close} />}
      {dialog?.kind === 'delete-subnetwork' && (
        <ConfirmDialog
          title={`Delete subnetwork ${dialog.subnetwork.name}`}
          confirmLabel="Delete"
          onConfirm={() => removeSubnetwork(dialog.subnetwork)}
          onClose={close}
        >
          The subnetwork {dialog.subnetwork.name} in region {nameOf(dialog.subnetwork.region)} is deleted. This cannot be
          undone.
        </ConfirmDialog>
      )}
    </>
  );
}
