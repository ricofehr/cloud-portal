import { ThemeProvider } from '@mui/material/styles';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { App } from '../app/App';
import { NotificationProvider, Notifications } from '../app/notifications';
import { theme } from '../app/theme';

function CurrentAddress() {
  const { pathname, search } = useLocation();
  return <output data-testid="address">{pathname + search}</output>;
}

function renderWithProviders(ui: ReactNode, address: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider theme={theme}>
        <MemoryRouter initialEntries={[address]}>
          {ui}
          <CurrentAddress />
        </MemoryRouter>
      </ThemeProvider>
    </QueryClientProvider>,
  );
  return { ...view, queryClient };
}

/** Renders the whole console at an address. */
export function renderConsole(address: string) {
  return renderWithProviders(<App />, address);
}

/** Renders one piece with the providers a page gets from the shell. */
export function renderInShell(ui: ReactNode, address = '/') {
  return renderWithProviders(
    <NotificationProvider>
      {ui}
      <Notifications />
    </NotificationProvider>,
    address,
  );
}
