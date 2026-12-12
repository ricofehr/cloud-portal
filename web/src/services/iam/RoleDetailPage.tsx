import LinearProgress from '@mui/material/LinearProgress';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { useParams } from 'react-router';
import { ErrorState } from '../../components/ErrorState';
import { PageHeader } from '../../components/PageHeader';
import { useRole } from './roles';

export function RoleDetailPage() {
  const { role: id = '' } = useParams();
  const role = useRole(id);

  if (role.isPending) return <LinearProgress />;
  if (role.error) return <ErrorState error={role.error} />;

  const permissions = role.data.includedPermissions ?? [];
  return (
    <>
      <PageHeader title={role.data.title} />
      <Typography variant="body2" color="text.secondary" gutterBottom>
        {role.data.name}
      </Typography>
      <Typography sx={{ mb: 2 }}>{role.data.description}</Typography>
      <Typography variant="subtitle2" component="h2">
        {permissions.length} assigned permissions
      </Typography>
      <Paper variant="outlined">
        <List dense aria-label="Permissions">
          {permissions.map((permission) => (
            <ListItem key={permission}>{permission}</ListItem>
          ))}
        </List>
      </Paper>
    </>
  );
}
