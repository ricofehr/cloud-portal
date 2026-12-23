import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import EditIcon from '@mui/icons-material/EditOutlined';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import Switch from '@mui/material/Switch';
import { useState } from 'react';
import { errorMessage } from '../../api/errors';
import { useOperation } from '../../api/operations';
import { useNotify } from '../../app/notifications';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { type Column, DataTable } from '../../components/DataTable';
import { ErrorState } from '../../components/ErrorState';
import { PageHeader } from '../../components/PageHeader';
import { nameOf } from '../compute/names';
import { FirewallRuleDialog } from './FirewallRuleDialog';
import {
  actionOf,
  directionLabel,
  deleteFirewall,
  type Firewall,
  firewallsKey,
  peersLabel,
  protocolsLabel,
  setFirewallDisabled,
  targetsLabel,
  useFirewalls,
} from './firewalls';

type OpenDialog = { kind: 'create' } | { kind: 'edit' | 'delete'; name: string };

export function FirewallsPage({ project }: { project: string }) {
  const firewalls = useFirewalls(project);
  const [dialog, setDialog] = useState<OpenDialog>();
  const follow = useOperation();
  const notify = useNotify();
  const close = () => setDialog(undefined);

  const setEnabled = async (rule: Firewall, enabled: boolean) => {
    const description = `${enabled ? 'Enabling' : 'Disabling'} firewall rule ${rule.name}`;
    try {
      const operation = await setFirewallDisabled(project, rule.name, !enabled);
      void follow(operation, { description, invalidate: [firewallsKey(project)] });
    } catch (error) {
      notify({ id: `${description}-error`, severity: 'error', message: `${description} failed: ${errorMessage(error)}` });
    }
  };

  const remove = async (name: string) => {
    const operation = await deleteFirewall(project, name);
    void follow(operation, { description: `Deleting firewall rule ${name}`, invalidate: [firewallsKey(project)] });
  };

  const columns: Column<Firewall>[] = [
    { header: 'Name', render: (rule) => rule.name },
    { header: 'Network', render: (rule) => nameOf(rule.network) },
    { header: 'Direction', render: directionLabel },
    { header: 'Priority', render: (rule) => rule.priority },
    { header: 'Action', render: actionOf },
    { header: 'Targets', render: targetsLabel },
    { header: 'Sources or destinations', render: peersLabel },
    { header: 'Protocols and ports', render: protocolsLabel },
    {
      header: 'Enabled',
      render: (rule) => (
        <Switch
          checked={!rule.disabled}
          onChange={(event) => void setEnabled(rule, event.target.checked)}
          slotProps={{ input: { 'aria-label': `Enabled ${rule.name}` } }}
        />
      ),
    },
    {
      header: 'Actions',
      render: (rule) => (
        <>
          <IconButton aria-label={`Edit ${rule.name}`} onClick={() => setDialog({ kind: 'edit', name: rule.name })}>
            <EditIcon />
          </IconButton>
          <IconButton aria-label={`Delete ${rule.name}`} onClick={() => setDialog({ kind: 'delete', name: rule.name })}>
            <DeleteIcon />
          </IconButton>
        </>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Firewall"
        actions={
          <Button variant="contained" onClick={() => setDialog({ kind: 'create' })}>
            Create firewall rule
          </Button>
        }
      />
      {firewalls.isPending && <LinearProgress />}
      {firewalls.error && <ErrorState error={firewalls.error} />}
      {firewalls.data && (
        <DataTable
          label="Firewall rules"
          columns={columns}
          rows={firewalls.data}
          rowKey={(rule) => rule.name}
          empty="No firewall rule in this project yet."
        />
      )}
      {dialog?.kind === 'create' && <FirewallRuleDialog project={project} onClose={close} />}
      {dialog?.kind === 'edit' && <FirewallRuleDialog project={project} ruleName={dialog.name} onClose={close} />}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog title={`Delete firewall rule ${dialog.name}`} confirmLabel="Delete" onConfirm={() => remove(dialog.name)} onClose={close}>
          The firewall rule {dialog.name} stops applying to the instances of its network. This cannot be undone.
        </ConfirmDialog>
      )}
    </>
  );
}
