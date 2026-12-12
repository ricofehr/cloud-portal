import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import { Component, type ReactNode } from 'react';
import { errorMessage } from '../api/errors';

interface ErrorBoundaryState {
  error?: unknown;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = {};

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { error };
  }

  render() {
    if (this.state.error === undefined) return this.props.children;
    return (
      <Alert severity="error">
        <AlertTitle>This page failed to display</AlertTitle>
        {errorMessage(this.state.error)}
      </Alert>
    );
  }
}
