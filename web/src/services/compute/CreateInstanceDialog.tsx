import Alert from '@mui/material/Alert';
import Link from '@mui/material/Link';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import { useState } from 'react';
import { Link as RouterLink } from 'react-router';
import { useOperation } from '../../api/operations';
import { projectSearch } from '../../app/project';
import { FormDialog } from '../../components/FormDialog';
import { areValidLabels, fromLabels, LabelsEditor, toLabels } from '../../components/LabelsEditor';
import { addressesKey } from '../network/addresses';
import { BootDiskFields } from './BootDiskFields';
import { type BootDiskForm, emptyBootDisk, resolveBootDisk } from './bootDisk';
import { useConsoleConfig } from './config';
import { disksKey, useDisks } from './disks';
import { GuestConfigFields } from './GuestConfigFields';
import { isChosen, minimumSizeGb, useImageCatalogue } from './images';
import { ExternalIpField } from './ExternalIpDialog';
import { createInstance, type ExternalIpChoice, type GuestMetadata, instancesKey, unattachedDisks } from './instances';
import { regionOf, useDiskTypes, useMachineTypes, useSubnetworks, useZones } from './locations';
import { isValidResourceName, nameOf, RESOURCE_NAME_RULE } from './names';
import { areValidTags, parseTags } from './tags';
import { TagsField } from './TagsField';

export function CreateInstanceDialog({ project, onClose }: { project: string; onClose: () => void }) {
  const [name, setName] = useState('');
  const [zone, setZone] = useState('');
  const [machineType, setMachineType] = useState('');
  const [subnetwork, setSubnetwork] = useState('');
  const [bootDisk, setBootDisk] = useState<BootDiskForm>(emptyBootDisk);
  const [tags, setTags] = useState('');
  const [labels, setLabels] = useState(toLabels());
  const [guest, setGuest] = useState<GuestMetadata>({});
  const [externalIp, setExternalIp] = useState<ExternalIpChoice>({ kind: 'none' });
  const follow = useOperation();

  const zones = useZones(project);
  const region = regionOf(zones.data?.find((candidate) => candidate.name === zone));
  const machineTypes = useMachineTypes(project, zone).data ?? [];
  const diskTypes = useDiskTypes(project, zone).data ?? [];
  const subnetworks = useSubnetworks(project, region);
  const existingDisks = unattachedDisks(useDisks(project).data ?? [], zone);
  const imageProjects = useConsoleConfig().data?.imageProjects ?? [];
  const listings = useImageCatalogue(imageProjects);

  const subnetworkChoices = subnetworks.data ?? [];
  const noSubnetwork = region !== '' && subnetworks.data !== undefined && subnetworkChoices.length === 0;
  const chosenMachineType = machineType || machineTypes[0]?.name || '';
  const chosenSubnetwork = subnetwork || subnetworkChoices[0]?.name || '';
  const minimumGb = isChosen(bootDisk.source) ? minimumSizeGb(bootDisk.source, listings) : 1;
  const resolvedBootDisk = resolveBootDisk(bootDisk, minimumGb, diskTypes);
  const parsedTags = parseTags(tags);

  const changeZone = (next: string) => {
    const nextRegion = regionOf(zones.data?.find((candidate) => candidate.name === next));
    if (nextRegion !== region && externalIp.kind === 'static') setExternalIp({ kind: 'none' });
    setZone(next);
    setMachineType('');
    setSubnetwork('');
    setBootDisk((current) => ({ ...current, diskType: '', existing: '' }));
  };

  const canSubmit =
    isValidResourceName(name) &&
    zone !== '' &&
    chosenMachineType !== '' &&
    chosenSubnetwork !== '' &&
    resolvedBootDisk !== undefined &&
    areValidTags(parsedTags) &&
    areValidLabels(labels);

  const submit = async () => {
    if (!resolvedBootDisk) return;
    const operation = await createInstance(project, {
      name,
      zone,
      machineType: chosenMachineType,
      bootDisk: resolvedBootDisk,
      subnetwork: `projects/${project}/regions/${region}/subnetworks/${chosenSubnetwork}`,
      tags: parsedTags,
      labels: fromLabels(labels),
      metadata: guest,
      externalIp,
    });
    void follow(operation, {
      description: `Creating instance ${name}`,
      invalidate: [instancesKey(project), disksKey(project), addressesKey(project)],
    });
  };

  return (
    <FormDialog title="Create instance" submitLabel="Create" canSubmit={canSubmit} onSubmit={submit} onClose={onClose}>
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
      <TextField
        select
        label="Zone"
        value={zone}
        onChange={(event) => changeZone(event.target.value)}
        required
        fullWidth
      >
        {(zones.data ?? []).map((candidate) => (
          <MenuItem key={candidate.name} value={candidate.name}>
            {candidate.name}
          </MenuItem>
        ))}
      </TextField>
      <TextField
        select
        label="Machine type"
        value={chosenMachineType}
        onChange={(event) => setMachineType(event.target.value)}
        required
        fullWidth
      >
        {machineTypes.map((type) => (
          <MenuItem key={type.name} value={type.name}>
            {type.name}
            {type.description ? ` (${type.description})` : ''}
          </MenuItem>
        ))}
      </TextField>
      <TextField
        select
        label="Network"
        value={chosenSubnetwork}
        onChange={(event) => setSubnetwork(event.target.value)}
        required
        fullWidth
      >
        {subnetworkChoices.map((candidate) => (
          <MenuItem key={candidate.name} value={candidate.name}>
            {nameOf(candidate.network)} / {candidate.name}
          </MenuItem>
        ))}
      </TextField>
      {noSubnetwork && (
        <Alert severity="warning">
          The region {region} has no subnetwork in this project, so an instance cannot be created in this zone.{' '}
          <Link component={RouterLink} to={{ pathname: '/networking/networks', search: projectSearch(project) }}>
            Create one on the VPC networks page
          </Link>
        </Alert>
      )}
      <ExternalIpField project={project} region={region} value={externalIp} onChange={setExternalIp} optional />
      <BootDiskFields
        value={bootDisk}
        onChange={setBootDisk}
        listings={listings}
        diskTypes={diskTypes}
        existingDisks={existingDisks}
        minimumGb={minimumGb}
      />
      <TagsField value={tags} onChange={setTags} />
      <LabelsEditor labels={labels} onChange={setLabels} />
      <GuestConfigFields value={guest} onChange={setGuest} />
    </FormDialog>
  );
}
