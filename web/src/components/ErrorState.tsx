import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import { errorMessage, isPermissionDenied, missingPermission } from '../api/errors';

export function ErrorState({ error }: { error: unknown }) {
  if (!isPermissionDenied(error)) {
    return <Alert severity="error">{errorMessage(error)}</Alert>;
  }
  const permission = missingPermission(error);
  return (
    <Alert severity="warning">
      <AlertTitle>You do not have permission to view this page</AlertTitle>
      {permission ? (
        <>
          Missing permission: <code>{permission}</code>. Ask an owner of the project to grant you a role that
          includes it.
        </>
      ) : (
        error.message
      )}
    </Alert>
  );
}
