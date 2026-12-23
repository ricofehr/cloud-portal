import Alert from '@mui/material/Alert';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import LinearProgress from '@mui/material/LinearProgress';
import MenuItem from '@mui/material/MenuItem';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { errorMessage } from '../../api/errors';
import { useOperation } from '../../api/operations';
import { FormDialog } from '../../components/FormDialog';
import { RESOURCE_NAME_RULE } from '../compute/names';
import { areValidTags, parseTags } from '../compute/tags';
import {
  createFirewall,
  type Direction,
  emptyFirewallForm,
  type FirewallForm,
  firewallFormErrors,
  firewallsKey,
  fromFirewall,
  getFirewall,
  PROTOCOLS_RULE,
  replaceFirewall,
  toFirewall,
} from './firewalls';
import { useNetworks } from './networks';
import { FIREWALL_RANGE_RULE } from './ranges';

interface FirewallRuleDialogProps {
  project: string;
  /** The rule to edit; a new rule is created when absent. */
  ruleName?: string;
  onClose: () => void;
}

/** Creates a rule, or edits one after reloading it from the platform. */
export function FirewallRuleDialog({ project, ruleName, onClose }: FirewallRuleDialogProps) {
  const rule = useQuery({
    queryKey: [...firewallsKey(project), ruleName],
    queryFn: () => getFirewall(project, ruleName!),
    enabled: ruleName !== undefined,
    gcTime: 0,
  });

  if (ruleName === undefined) return <RuleForm project={project} initial={emptyFirewallForm()} onClose={onClose} />;
  if (rule.data) return <RuleForm project={project} initial={fromFirewall(rule.data)} editing onClose={onClose} />;
  return (
    <FormDialog title={`Edit firewall rule ${ruleName}`} submitLabel="Save" canSubmit={false} onSubmit={() => Promise.resolve()} onClose={onClose}>
      {rule.error ? <Alert severity="error">{errorMessage(rule.error)}</Alert> : <LinearProgress />}
    </FormDialog>
  );
}

interface RuleFormProps {
  project: string;
  initial: FirewallForm;
  editing?: boolean;
  onClose: () => void;
}

function RuleForm({ project, initial, editing = false, onClose }: RuleFormProps) {
  const [fields, setFields] = useState(initial);
  const [targetTags, setTargetTags] = useState(initial.targetTags.join(', '));
  const [sourceTags, setSourceTags] = useState(initial.sourceTags.join(', '));
  const networks = useNetworks(project);
  const follow = useOperation();

  const form: FirewallForm = { ...fields, targetTags: parseTags(targetTags), sourceTags: parseTags(sourceTags) };
  const errors = firewallFormErrors(form);
  const ingress = form.direction === 'INGRESS';
  const set = <Key extends keyof FirewallForm>(key: Key, value: FirewallForm[Key]) => setFields((current) => ({ ...current, [key]: value }));

  const submit = async () => {
    const rule = toFirewall(project, form);
    const operation = editing ? await replaceFirewall(project, rule) : await createFirewall(project, rule);
    const verb = editing ? 'Updating' : 'Creating';
    void follow(operation, { description: `${verb} firewall rule ${form.name}`, invalidate: [firewallsKey(project)] });
  };

  return (
    <FormDialog
      title={editing ? `Edit firewall rule ${initial.name}` : 'Create firewall rule'}
      submitLabel={editing ? 'Save' : 'Create'}
      canSubmit={Object.keys(errors).length === 0}
      onSubmit={submit}
      onClose={onClose}
    >
      <TextField
        label="Name"
        value={form.name}
        onChange={(event) => set('name', event.target.value)}
        error={form.name !== '' && errors.name !== undefined}
        helperText={RESOURCE_NAME_RULE}
        disabled={editing}
        required
        autoFocus={!editing}
        fullWidth
      />
      <TextField label="Description" value={form.description} onChange={(event) => set('description', event.target.value)} fullWidth />
      {networks.error && <Alert severity="error">The networks could not be listed: {errorMessage(networks.error)}</Alert>}
      <TextField
        select
        label="Network"
        value={form.network}
        onChange={(event) => set('network', event.target.value)}
        disabled={editing}
        helperText={editing ? undefined : errors.network}
        required
        fullWidth
      >
        {editing && <MenuItem value={form.network}>{form.network}</MenuItem>}
        {!editing &&
          (networks.data ?? []).map((candidate) => (
            <MenuItem key={candidate.name} value={candidate.name}>
              {candidate.name}
            </MenuItem>
          ))}
      </TextField>
      <TextField
        select
        label="Direction"
        value={form.direction}
        onChange={(event) => set('direction', event.target.value as Direction)}
        disabled={editing}
        fullWidth
      >
        <MenuItem value="INGRESS">Ingress</MenuItem>
        <MenuItem value="EGRESS">Egress</MenuItem>
      </TextField>
      <TextField
        label="Priority"
        value={form.priority}
        onChange={(event) => set('priority', event.target.value)}
        error={errors.priority !== undefined}
        helperText={errors.priority ?? 'From 0 to 65535; the lowest number wins.'}
        slotProps={{ htmlInput: { inputMode: 'numeric' } }}
        required
        fullWidth
      />
      <TextField select label="Action" value={form.action} onChange={(event) => set('action', event.target.value as FirewallForm['action'])} fullWidth>
        <MenuItem value="allow">Allow</MenuItem>
        <MenuItem value="deny">Deny</MenuItem>
      </TextField>
      <FormControlLabel
        control={<Switch checked={form.allProtocols} onChange={(event) => set('allProtocols', event.target.checked)} />}
        label="All protocols"
      />
      {!form.allProtocols && (
        <TextField
          label="Protocols and ports"
          value={form.protocols}
          onChange={(event) => set('protocols', event.target.value)}
          error={form.protocols !== '' && errors.protocols !== undefined}
          helperText={(form.protocols !== '' && errors.protocols) || PROTOCOLS_RULE}
          multiline
          minRows={2}
          required
          fullWidth
        />
      )}
      <TextField
        label="Target tags"
        value={targetTags}
        onChange={(event) => setTargetTags(event.target.value)}
        error={!areValidTags(form.targetTags)}
        helperText="Separated by commas. Without target tags the rule applies to all instances of the network."
        fullWidth
      />
      {ingress ? (
        <>
          <TextField
            label="Source IPv4 ranges"
            value={form.sourceRanges}
            onChange={(event) => set('sourceRanges', event.target.value)}
            error={errors.ranges !== undefined}
            helperText={errors.ranges ?? `Separated by commas. ${FIREWALL_RANGE_RULE}`}
            fullWidth
          />
          <TextField
            label="Source tags"
            value={sourceTags}
            onChange={(event) => setSourceTags(event.target.value)}
            error={!areValidTags(form.sourceTags)}
            helperText="Separated by commas. With no source range and no source tag, the rule matches every address."
            fullWidth
          />
        </>
      ) : (
        <TextField
          label="Destination IPv4 ranges"
          value={form.destinationRanges}
          onChange={(event) => set('destinationRanges', event.target.value)}
          error={errors.ranges !== undefined}
          helperText={errors.ranges ?? `Separated by commas; empty matches every address. ${FIREWALL_RANGE_RULE}`}
          fullWidth
        />
      )}
      {errors.tags && <Alert severity="error">{errors.tags}</Alert>}
      <FormControlLabel
        control={<Checkbox checked={form.disabled} onChange={(event) => set('disabled', event.target.checked)} />}
        label="Disabled"
      />
    </FormDialog>
  );
}
