import Alert from '@mui/material/Alert';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { useOperation } from '../../api/operations';
import { projectSearch } from '../../app/project';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { deleteNetwork, networksKey, subnetworksKey } from './networks';

interface DeleteNetworkDialogProps {
  project: string;
  network: string;
  onClose: () => void;
}

export function DeleteNetworkDialog({ project, network, onClose }: DeleteNetworkDialogProps) {
  const follow = useOperation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const open = useRef(true);
  useEffect(
    () => () => {
      open.current = false;
    },
    [],
  );

  const remove = async () => {
    const operation = await deleteNetwork(project, network);
    await follow(operation, { description: `Deleting network ${network}`, invalidate: [subnetworksKey(project)] });
    // Refreshed once the network's page is left, so that it does not report its own network as not found.
    // A person who closed the dialog meanwhile may be elsewhere already: leave them there.
    if (open.current) await navigate({ pathname: '/networking/networks', search: projectSearch(project) });
    await queryClient.invalidateQueries({ queryKey: networksKey(project) });
  };

  return (
    <ConfirmDialog
      title={`Delete network ${network}`}
      confirmLabel="Delete"
      typeToConfirm={network}
      onConfirm={remove}
      onClose={onClose}
    >
      <Alert severity="warning">
        The network is deleted for good, with the subnetworks it created by itself. Its firewall rules and the
        subnetworks added to it must be deleted first.
      </Alert>
    </ConfirmDialog>
  );
}
