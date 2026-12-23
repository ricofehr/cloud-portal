import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useEffect, useState } from 'react';
import { errorMessage, isTooManyRequests } from '../../api/errors';
import { readSerialPort } from './instances';

interface SerialPortPanelProps {
  project: string;
  zone: string;
  name: string;
}

interface Output {
  text: string;
  /** Where the next read starts. */
  next: string;
}

const START: Output = { text: '', next: '0' };

/** What the serial port holds beyond `from`, appended to it. */
async function readMore(project: string, zone: string, name: string, from: Output): Promise<Output> {
  const result = await readSerialPort(project, { name, zone }, from.next);
  return { text: from.text + (result.contents ?? ''), next: result.next ?? from.next };
}

/**
 * The text and the read position live here and not in the query cache: the output is an append-only
 * stream, and each read asks only for what was written since the previous one.
 */
export function SerialPortPanel({ project, zone, name }: SerialPortPanelProps) {
  const [output, setOutput] = useState<Output>(START);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<unknown>();

  useEffect(() => {
    let current = true;
    readMore(project, zone, name, START)
      .then((read) => current && setOutput(read))
      .catch((error: unknown) => current && setFailure(error))
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [project, zone, name]);

  const refresh = () => {
    setLoading(true);
    setFailure(undefined);
    readMore(project, zone, name, output)
      .then(setOutput)
      .catch((error: unknown) => setFailure(error))
      .finally(() => setLoading(false));
  };

  return (
    <>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center', mb: 1 }}>
        <Typography variant="h6" component="h2">
          Serial port output
        </Typography>
        <Button onClick={refresh} disabled={loading}>
          Refresh
        </Button>
      </Stack>
      {failure !== undefined && (
        <Alert severity={isTooManyRequests(failure) ? 'warning' : 'error'} sx={{ mb: 1 }}>
          {isTooManyRequests(failure)
            ? 'Too many reads of the serial port are in progress. Retry in a few seconds; the text below is kept.'
            : errorMessage(failure)}
        </Alert>
      )}
      <Paper
        variant="outlined"
        component="pre"
        role="region"
        aria-label="Serial port text"
        tabIndex={0}
        sx={{ p: 1, m: 0, maxHeight: 400, overflow: 'auto', whiteSpace: 'pre-wrap', fontSize: 12 }}
      >
        {output.text || (loading ? 'Reading…' : 'Nothing was written to the serial port yet.')}
      </Paper>
    </>
  );
}
