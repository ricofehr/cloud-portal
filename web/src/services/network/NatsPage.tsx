import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import EditIcon from '@mui/icons-material/EditOutlined';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import { useQueries } from '@tanstack/react-query';
import { useState } from 'react';
import { errorMessage } from '../../api/errors';
import { useOperation } from '../../api/operations';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { type Column, DataTable } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { PageHeader } from '../../components/PageHeader';
import { nameOf } from '../compute/names';
import { CreateNatDialog } from './CreateNatDialog';
import { NatCoverageDialog } from './NatCoverageDialog';
import {
  coverageLabel,
  deleteNat,
  deletesRouter,
  natAddress,
  type NatRow,
  natRows,
  type Router,
  routersKey,
  routerStatusQuery,
  useRouters,
} from './routers';

type OpenDialog = { kind: 'create' } | { kind: 'coverage' | 'delete'; row: NatRow };

const routerId = (router: Router) => `${nameOf(router.region)}/${router.name}`;
const rowId = ({ nat, router }: NatRow) => `${routerId(router)}/${nat.name}`;

export function NatsPage({ project }: { project: string }) {
  const routers = useRouters(project);
  const [dialog, setDialog] = useState<OpenDialog>();
  const follow = useOperation();
  const close = () => setDialog(undefined);
  const rows = natRows(routers.data ?? []);
  const natRouters = [...new Map(rows.map(({ router }) => [routerId(router), router])).values()];
  const statuses = useQueries({
    queries: natRouters.map((router) => routerStatusQuery(project, router)),
    combine: (results) => ({
      byRouter: new Map(results.map((result, index) => [routerId(natRouters[index]!), result.data])),
      error: results.find((result) => result.error)?.error,
    }),
  });

  const natIp = ({ nat, router }: NatRow) => {
    const status = statuses.byRouter.get(routerId(router));
    return status ? (natAddress(status, nat.name) ?? 'Allocating') : '';
  };

  const remove = async (row: NatRow) => {
    const operation = await deleteNat(project, row);
    void follow(operation, { description: `Deleting Cloud NAT ${row.nat.name}`, invalidate: [routersKey(project)] });
  };

  const columns: Column<NatRow>[] = [
    { header: 'Name', render: ({ nat }) => nat.name },
    { header: 'Network', render: ({ router }) => nameOf(router.network) },
    { header: 'Region', render: ({ router }) => nameOf(router.region) },
    { header: 'Router', render: ({ router }) => router.name },
    { header: 'Coverage', render: ({ nat }) => coverageLabel(nat) },
    { header: 'NAT IP', render: natIp },
    {
      header: 'Actions',
      render: (row) => (
        <>
          <IconButton aria-label={`Edit coverage of ${row.nat.name}`} onClick={() => setDialog({ kind: 'coverage', row })}>
            <EditIcon />
          </IconButton>
          <IconButton aria-label={`Delete ${row.nat.name}`} onClick={() => setDialog({ kind: 'delete', row })}>
            <DeleteIcon />
          </IconButton>
        </>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Cloud NAT"
        actions={
          <Button variant="contained" onClick={() => setDialog({ kind: 'create' })}>
            Create Cloud NAT
          </Button>
        }
      />
      {routers.isPending && <LinearProgress />}
      {routers.error && <ErrorState error={routers.error} />}
      {statuses.error && <Alert severity="error">The NAT IPs could not be read: {errorMessage(statuses.error)}</Alert>}
      {routers.data && (
        <DataTable
          label="Cloud NATs"
          columns={columns}
          rows={rows}
          rowKey={rowId}
          empty="No Cloud NAT in this project yet. Instances without an external IP reach no outside address until a NAT covers their subnetwork: create one to give them outbound access."
        />
      )}
      {dialog?.kind === 'create' && <CreateNatDialog project={project} routers={routers.data ?? []} onClose={close} />}
      {dialog?.kind === 'coverage' && <NatCoverageDialog project={project} row={dialog.row} onClose={close} />}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          title={`Delete Cloud NAT ${dialog.row.nat.name}`}
          confirmLabel="Delete"
          onConfirm={() => remove(dialog.row)}
          onClose={close}
        >
          {deletesRouter(dialog.row.router)
            ? `The router ${dialog.row.router.name} holds nothing else and is deleted with it.`
            : `The router ${dialog.row.router.name} keeps its other settings; only the NAT is removed.`}{' '}
          Instances relying on the NAT lose their outbound access. This cannot be undone.
        </ConfirmDialog>
      )}
    </>
  );
}
