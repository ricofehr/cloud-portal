import { createTheme } from '@mui/material/styles';

export const theme = createTheme({
  palette: {
    primary: { main: '#1a73e8' },
    background: { default: '#f8f9fa' },
    text: { primary: '#202124', secondary: '#5f6368' },
  },
  typography: {
    fontFamily: 'Roboto, "Google Sans", "Helvetica Neue", Arial, sans-serif',
    fontSize: 13,
    h5: { fontSize: '1.25rem', fontWeight: 500 },
    button: { textTransform: 'none', fontWeight: 500 },
  },
  shape: { borderRadius: 4 },
  components: {
    MuiButton: { defaultProps: { disableElevation: true, size: 'small' } },
    MuiTextField: { defaultProps: { size: 'small' } },
    MuiIconButton: { defaultProps: { size: 'small' } },
    MuiChip: { defaultProps: { size: 'small' } },
    MuiTableCell: { styleOverrides: { head: { fontWeight: 500, color: '#5f6368' } } },
  },
});
