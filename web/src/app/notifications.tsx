import Alert, { type AlertColor } from '@mui/material/Alert';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from 'react';

export interface Notification {
  id: string;
  severity: AlertColor;
  message: string;
}

interface NotificationQueue {
  notifications: Notification[];
  notify: (notification: Notification) => void;
  dismiss: (id: string) => void;
}

const NotificationContext = createContext<NotificationQueue | undefined>(undefined);

export function NotificationProvider({ children }: { children: ReactNode }) {
  const [notifications, setNotifications] = useState<Notification[]>([]);

  const notify = useCallback((notification: Notification) => {
    setNotifications((queue) =>
      queue.some((queued) => queued.id === notification.id)
        ? queue.map((queued) => (queued.id === notification.id ? notification : queued))
        : [...queue, notification],
    );
  }, []);

  const dismiss = useCallback((id: string) => {
    setNotifications((queue) => queue.filter((queued) => queued.id !== id));
  }, []);

  const queue = useMemo(() => ({ notifications, notify, dismiss }), [notifications, notify, dismiss]);
  return <NotificationContext.Provider value={queue}>{children}</NotificationContext.Provider>;
}

function useQueue(): NotificationQueue {
  const queue = useContext(NotificationContext);
  if (!queue) throw new Error('NotificationProvider is missing');
  return queue;
}

export function useNotify(): NotificationQueue['notify'] {
  return useQueue().notify;
}

export function Notifications() {
  const { notifications, dismiss } = useQueue();
  return (
    <Stack
      spacing={1}
      aria-label="Notifications"
      sx={{ position: 'fixed', bottom: 16, left: 16, zIndex: 'snackbar', maxWidth: 480 }}
    >
      {notifications.map(({ id, severity, message }) => (
        <Alert
          key={id}
          severity={severity}
          variant="filled"
          icon={severity === 'info' ? <CircularProgress size={18} color="inherit" /> : undefined}
          onClose={() => dismiss(id)}
        >
          {message}
        </Alert>
      ))}
    </Stack>
  );
}
