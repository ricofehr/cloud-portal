import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import LinearProgress from '@mui/material/LinearProgress';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableRow from '@mui/material/TableRow';
import { type ReactNode, useState } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router';
import { ApiError, errorMessage } from '../../api/errors';
import { useOperation } from '../../api/operations';
import { useNotify } from '../../app/notifications';
import { projectSearch } from '../../app/project';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ErrorState } from '../../components/ErrorState';
import { PageHeader } from '../../components/PageHeader';
import { addressesKey } from '../network/addresses';
import { disksKey } from './disks';
import { AddExternalIpDialog } from './ExternalIpDialog';
import { InstanceDisksPanel } from './InstanceDisksPanel';
import { LabelsDialog, MetadataDialog, TagsDialog } from './InstanceSettingsDialogs';
import {
  type AccessConfig,
  accessConfigOf,
  deleteAccessConfig,
  deleteInstance,
  type Instance,
  instanceKey,
  instancesKey,
  internalIP,
  type PowerAction,
  powerActions,
  runPowerAction,
  useInstance,
} from './instances';
import { nameOf } from './names';
import { SerialPortPanel } from './SerialPortPanel';

type OpenDialog =
  | { kind: 'power'; action: Exclude<PowerAction, 'start'> }
  | { kind: 'delete' | 'labels' | 'tags' | 'metadata' | 'add-external-ip' | 'remove-external-ip' };

const ACTIONS: Record<PowerAction, { label: string; progressive: string }> = {
  start: { label: 'Start', progressive: 'Starting' },
  stop: { label: 'Stop', progressive: 'Stopping' },
  reset: { label: 'Reset', progressive: 'Resetting' },
};

function Detail({ label, children, action }: { label: string; children: ReactNode; action?: ReactNode }) {
  return (
    <TableRow>
      <TableCell component="th" scope="row" sx={{ width: '25%' }}>
        {label}
      </TableCell>
      <TableCell>{children}</TableCell>
      {action !== undefined && <TableCell align="right">{action}</TableCell>}
    </TableRow>
  );
}

const chips = (values: string[]) =>
  values.length === 0 ? 'None' : (
    <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
      {values.map((value) => (
        <Chip key={value} size="small" label={value} />
      ))}
    </Stack>
  );

export function InstancePage({ project }: { project: string }) {
  const { zone = '', name = '' } = useParams();
  const instance = useInstance(project, zone, name);
  const back = { pathname: '/compute/instances', search: projectSearch(project) };

  if (instance.isPending) return <LinearProgress />;
  if (instance.error instanceof ApiError && instance.error.code === 404) {
    return (
      <>
        <PageHeader title={name} />
        <Alert severity="warning">
          The instance {name} was not found in zone {zone} of project {project}. It may have been deleted.{' '}
          <Link component={RouterLink} to={back}>
            Back to the VM instances
          </Link>
        </Alert>
      </>
    );
  }
  if (instance.error) return <ErrorState error={instance.error} />;

  return <InstanceDetails project={project} instance={instance.data} backTo={back} />;
}

interface InstanceDetailsProps {
  project: string;
  instance: Instance;
  backTo: { pathname: string; search: string };
}

function InstanceDetails({ project, instance, backTo }: InstanceDetailsProps) {
  const [dialog, setDialog] = useState<OpenDialog>();
  const follow = useOperation();
  const notify = useNotify();
  const navigate = useNavigate();
  const zone = nameOf(instance.zone);
  const nic = instance.networkInterfaces?.[0];
  const close = () => setDialog(undefined);
  const refreshKeys = [instanceKey(project, zone, instance.name), instancesKey(project)];
  const access = accessConfigOf(instance);

  const power = async (action: PowerAction) => {
    const operation = await runPowerAction(project, instance, action);
    void follow(operation, {
      description: `${ACTIONS[action].progressive} instance ${instance.name}`,
      invalidate: refreshKeys,
    });
  };

  const remove = async () => {
    const operation = await deleteInstance(project, instance);
    void follow(operation, {
      description: `Deleting instance ${instance.name}`,
      invalidate: [instancesKey(project), disksKey(project)],
    });
    await navigate(backTo);
  };

  const removeExternalIp = async () => {
    if (!access) return;
    const operation = await deleteAccessConfig(project, instance, access);
    void follow(operation, {
      description: `Removing the external IP of instance ${instance.name}`,
      invalidate: [...refreshKeys, addressesKey(project)],
    });
  };

  const start = () => {
    power('start').catch((error: unknown) =>
      notify({ id: instance.name, severity: 'error', message: `${instance.name}: ${errorMessage(error)}` }),
    );
  };

  const edit = (kind: 'labels' | 'tags' | 'metadata') => (
    <Button onClick={() => setDialog({ kind })} aria-label={`Edit ${kind}`}>
      Edit
    </Button>
  );

  return (
    <>
      <PageHeader
        title={instance.name}
        actions={
          <Stack direction="row" spacing={1}>
            {powerActions(instance).map((action) =>
              action === 'start' ? (
                <Button key={action} variant="outlined" onClick={start}>
                  {ACTIONS[action].label}
                </Button>
              ) : (
                <Button key={action} variant="outlined" onClick={() => setDialog({ kind: 'power', action })}>
                  {ACTIONS[action].label}
                </Button>
              ),
            )}
            <Button color="error" onClick={() => setDialog({ kind: 'delete' })}>
              Delete
            </Button>
          </Stack>
        }
      />
      <TableContainer component={Paper} variant="outlined" sx={{ mb: 3 }}>
        <Table size="small" aria-label="Instance details">
          <TableBody>
            <Detail label="Status">{instance.status}</Detail>
            <Detail label="Zone">{zone}</Detail>
            <Detail label="Machine type">{nameOf(instance.machineType)}</Detail>
            <Detail label="Internal IP">{internalIP(instance)}</Detail>
            <Detail
              label="External IP"
              action={
                access ? (
                  <Button onClick={() => setDialog({ kind: 'remove-external-ip' })} aria-label="Remove the external IP">
                    Remove
                  </Button>
                ) : (
                  <Button onClick={() => setDialog({ kind: 'add-external-ip' })} aria-label="Add an external IP">
                    Add
                  </Button>
                )
              }
            >
              {externalIpLabel(access, instance.status)}
            </Detail>
            <Detail label="Network">
              {nic?.network ? (
                <Link
                  component={RouterLink}
                  to={{ pathname: `/networking/networks/${nameOf(nic.network)}`, search: projectSearch(project) }}
                >
                  {nameOf(nic.network)}
                </Link>
              ) : (
                'None'
              )}
            </Detail>
            <Detail label="Subnetwork">{nameOf(nic?.subnetwork)}</Detail>
            <Detail label="Network tags" action={edit('tags')}>
              {chips(instance.tags?.items ?? [])}
            </Detail>
            <Detail label="Labels" action={edit('labels')}>
              {chips(Object.entries(instance.labels ?? {}).map(([key, value]) => `${key}: ${value}`))}
            </Detail>
            <Detail label="Metadata keys" action={edit('metadata')}>
              {chips((instance.metadata?.items ?? []).map(({ key }) => key))}
            </Detail>
            <Detail label="Created">{instance.creationTimestamp}</Detail>
          </TableBody>
        </Table>
      </TableContainer>
      <InstanceDisksPanel project={project} instance={instance} />
      <SerialPortPanel project={project} zone={zone} name={instance.name} />
      {dialog?.kind === 'power' && (
        <ConfirmDialog
          title={`${ACTIONS[dialog.action].label} ${instance.name}`}
          confirmLabel={ACTIONS[dialog.action].label}
          onConfirm={() => power(dialog.action)}
          onClose={close}
        >
          {dialog.action === 'reset' ? (
            <Alert severity="warning">
              The guest restarts without shutting down: data in memory is lost and its file systems may need repair.
            </Alert>
          ) : (
            <Alert severity="info">The guest is shut down. Its disks are kept, and you can start it again.</Alert>
          )}
        </ConfirmDialog>
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          title={`Delete ${instance.name}`}
          confirmLabel="Delete"
          typeToConfirm={instance.name}
          onConfirm={remove}
          onClose={close}
        >
          <Alert severity="warning">
            The instance is deleted for good, and so are its disks that are set to be deleted with it. Other disks are
            kept.
          </Alert>
        </ConfirmDialog>
      )}
      {dialog?.kind === 'add-external-ip' && <AddExternalIpDialog project={project} instance={instance} onClose={close} />}
      {dialog?.kind === 'remove-external-ip' && (
        <ConfirmDialog
          title={`Remove the external IP of ${instance.name}`}
          confirmLabel="Remove"
          onConfirm={removeExternalIp}
          onClose={close}
        >
          <Alert severity="warning">
            The instance can no longer be reached from the internet. An ephemeral address is released for good; a static
            address stays reserved in the project.
          </Alert>
        </ConfirmDialog>
      )}
      {dialog?.kind === 'labels' && <LabelsDialog project={project} instance={instance} onClose={close} />}
      {dialog?.kind === 'tags' && <TagsDialog project={project} instance={instance} onClose={close} />}
      {dialog?.kind === 'metadata' && <MetadataDialog project={project} instance={instance} onClose={close} />}
    </>
  );
}

function externalIpLabel(access: AccessConfig | undefined, status: string | undefined): string {
  if (!access) return 'None';
  if (access.natIP) return access.natIP;
  return status === 'RUNNING' ? 'Allocating' : 'Ephemeral, assigned at start';
}
