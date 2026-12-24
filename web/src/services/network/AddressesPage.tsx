import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import LabelIcon from '@mui/icons-material/LabelOutlined';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import { useState } from 'react';
import { Link as RouterLink } from 'react-router';
import { useOperation } from '../../api/operations';
import { projectSearch } from '../../app/project';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { type Column, DataTable } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { FingerprintedLabelsDialog } from '../../components/FingerprintedLabelsDialog';
import { PageHeader } from '../../components/PageHeader';
import { nameOf } from '../compute/names';
import { type Address, addressesKey, releaseAddress, setAddressLabels, useAddresses } from './addresses';
import { ReserveAddressDialog } from './ReserveAddressDialog';

type OpenDialog = { kind: 'reserve' } | { kind: 'labels' | 'release'; addressKey: string };

const STATUS_TEXT: Record<NonNullable<Address['status']>, string> = {
  RESERVING: 'Reserving',
  RESERVED: 'Reserved',
  IN_USE: 'In use',
};

const keyOf = (address: Address) => `${nameOf(address.region)}/${address.name}`;

/** The zone and name of an instance, read from its link `…/zones/<zone>/instances/<name>`. */
function instanceOf(link: string): { zone: string; name: string } {
  const [, zone = '', name = ''] = /\/zones\/([^/]+)\/instances\/([^/]+)$/.exec(link) ?? [];
  return { zone, name };
}

function UsedBy({ project, address }: { project: string; address: Address }) {
  return (
    <Stack direction="row" spacing={1}>
      {(address.users ?? []).map((link) => {
        const { zone, name } = instanceOf(link);
        return (
          <Link
            key={link}
            component={RouterLink}
            to={{ pathname: `/compute/instances/${zone}/${name}`, search: projectSearch(project) }}
          >
            {name}
          </Link>
        );
      })}
    </Stack>
  );
}

export function AddressesPage({ project }: { project: string }) {
  const addresses = useAddresses(project);
  const [dialog, setDialog] = useState<OpenDialog>();
  const follow = useOperation();
  const close = () => setDialog(undefined);
  const dialogAddress =
    dialog && dialog.kind !== 'reserve' ? addresses.data?.find((address) => keyOf(address) === dialog.addressKey) : undefined;

  const release = async (address: Address) => {
    const operation = await releaseAddress(project, address);
    void follow(operation, { description: `Releasing address ${address.name}`, invalidate: [addressesKey(project)] });
  };

  const columns: Column<Address>[] = [
    { header: 'Name', render: (address) => address.name },
    { header: 'Address', render: (address) => address.address ?? 'Reserving' },
    { header: 'Region', render: (address) => nameOf(address.region) },
    { header: 'Status', render: (address) => (address.status ? STATUS_TEXT[address.status] : '') },
    { header: 'Used by', render: (address) => <UsedBy project={project} address={address} /> },
    {
      header: 'Labels',
      render: (address) => (
        <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
          {Object.entries(address.labels ?? {}).map(([key, value]) => (
            <Chip key={key} variant="outlined" label={`${key}: ${value}`} />
          ))}
        </Stack>
      ),
    },
    {
      header: 'Actions',
      render: (address) => (
        <>
          <IconButton
            aria-label={`Edit labels of ${address.name}`}
            onClick={() => setDialog({ kind: 'labels', addressKey: keyOf(address) })}
          >
            <LabelIcon />
          </IconButton>
          <IconButton
            aria-label={`Release ${address.name}`}
            onClick={() => setDialog({ kind: 'release', addressKey: keyOf(address) })}
          >
            <DeleteIcon />
          </IconButton>
        </>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="IP addresses"
        actions={
          <Button variant="contained" onClick={() => setDialog({ kind: 'reserve' })}>
            Reserve external static IP address
          </Button>
        }
      />
      {addresses.isPending && <LinearProgress />}
      {addresses.error && <ErrorState error={addresses.error} />}
      {addresses.data && (
        <DataTable
          label="IP addresses"
          columns={columns}
          rows={addresses.data}
          rowKey={keyOf}
          empty="No static IP address in this project yet. Reserve one to give an instance a fixed external address."
        />
      )}
      {dialog?.kind === 'reserve' && <ReserveAddressDialog project={project} onClose={close} />}
      {dialog?.kind === 'labels' && dialogAddress && (
        <FingerprintedLabelsDialog
          subject={`address ${dialogAddress.name}`}
          resource={dialogAddress}
          labelsOf={(address) => address.labels}
          save={(address, labels) => setAddressLabels(project, address, labels)}
          invalidate={[addressesKey(project)]}
          onClose={close}
        />
      )}
      {dialog?.kind === 'release' && dialogAddress && (
        <ConfirmDialog
          title={`Release address ${dialogAddress.name}`}
          confirmLabel="Release"
          onConfirm={() => release(dialogAddress)}
          onClose={close}
        >
          The address {dialogAddress.address ?? dialogAddress.name} goes back to the platform. This cannot be undone.
        </ConfirmDialog>
      )}
    </>
  );
}
