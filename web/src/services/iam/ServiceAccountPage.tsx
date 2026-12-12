import LinearProgress from '@mui/material/LinearProgress';
import Typography from '@mui/material/Typography';
import { useParams } from 'react-router';
import { ErrorState } from '../../components/ErrorState';
import { PageHeader } from '../../components/PageHeader';
import { KeysPanel } from './KeysPanel';
import { useServiceAccount } from './serviceAccounts';

export function ServiceAccountPage({ project }: { project: string }) {
  const { email = '' } = useParams();
  const account = useServiceAccount(project, email);

  if (account.isPending) return <LinearProgress />;
  if (account.error) return <ErrorState error={account.error} />;

  return (
    <>
      <PageHeader title={account.data.displayName || account.data.email} />
      <Typography variant="body2" color="text.secondary">
        {account.data.email} · {account.data.disabled ? 'Disabled' : 'Enabled'}
      </Typography>
      <Typography sx={{ mb: 3 }}>{account.data.description}</Typography>
      <KeysPanel project={project} email={account.data.email} />
    </>
  );
}
