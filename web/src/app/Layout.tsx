import MenuIcon from '@mui/icons-material/Menu';
import AppBar from '@mui/material/AppBar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import ListSubheader from '@mui/material/ListSubheader';
import Toolbar from '@mui/material/Toolbar';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { errorMessage } from '../api/errors';
import { serviceAreas } from '../services/registry';
import { ErrorBoundary } from './ErrorBoundary';
import { Notifications, useNotify } from './notifications';
import { projectSearch, useCurrentProject } from './project';
import { ProjectPicker } from './ProjectPicker';
import { signOut, useIdentity } from './session';

const DRAWER_WIDTH = 256;

function Navigation({ onNavigate }: { onNavigate: () => void }) {
  const project = useCurrentProject();
  const groups = [...new Set(serviceAreas.map((area) => area.group))];
  return (
    <Box component="nav" aria-label="Services">
      {groups.map((group) => (
        <List key={group} dense subheader={<ListSubheader>{group}</ListSubheader>}>
          {serviceAreas
            .filter((area) => area.group === group)
            .map(({ title, path, Icon }) => (
              <ListItemButton
                key={path}
                component={NavLink}
                to={{ pathname: path, search: projectSearch(project) }}
                onClick={onNavigate}
                sx={{ '&.active': { color: 'primary.main', bgcolor: 'action.selected' } }}
              >
                <ListItemIcon sx={{ color: 'inherit', minWidth: 40 }}>
                  <Icon fontSize="small" />
                </ListItemIcon>
                <ListItemText primary={title} />
              </ListItemButton>
            ))}
        </List>
      ))}
    </Box>
  );
}

export function Layout() {
  const wide = useMediaQuery('(min-width:900px)');
  const [menuOpen, setMenuOpen] = useState(wide);
  const identity = useIdentity();
  const notify = useNotify();
  const { pathname } = useLocation();

  const leave = () => {
    signOut().catch((error: unknown) =>
      notify({ id: 'sign-out', severity: 'error', message: `Sign-out failed: ${errorMessage(error)}` }),
    );
  };

  return (
    <Box sx={{ display: 'flex' }}>
      <AppBar
        position="fixed"
        color="inherit"
        elevation={0}
        sx={{ bgcolor: 'common.white', borderBottom: 1, borderColor: 'divider', zIndex: (theme) => theme.zIndex.drawer + 1 }}
      >
        <Toolbar variant="dense" sx={{ gap: 2 }}>
          <IconButton edge="start" aria-label="Navigation menu" onClick={() => setMenuOpen((open) => !open)}>
            <MenuIcon />
          </IconButton>
          <Typography variant="h6" component="div" color="primary" noWrap>
            Cloud Console
          </Typography>
          <ProjectPicker />
          <Box sx={{ flexGrow: 1 }} />
          {identity.data && (
            <Tooltip title={identity.data.email}>
              <Typography variant="body2" noWrap>
                {identity.data.name || identity.data.email}
              </Typography>
            </Tooltip>
          )}
          <Button onClick={leave}>Sign out</Button>
        </Toolbar>
      </AppBar>
      <Drawer
        variant={wide ? 'persistent' : 'temporary'}
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        sx={{
          width: wide && menuOpen ? DRAWER_WIDTH : 0,
          flexShrink: 0,
          '& .MuiDrawer-paper': { width: DRAWER_WIDTH, boxSizing: 'border-box' },
        }}
      >
        <Toolbar variant="dense" />
        <Navigation onNavigate={() => !wide && setMenuOpen(false)} />
      </Drawer>
      <Box component="main" sx={{ flexGrow: 1, minWidth: 0, p: 3 }}>
        <Toolbar variant="dense" />
        <ErrorBoundary key={pathname}>
          <Outlet />
        </ErrorBoundary>
      </Box>
      <Notifications />
    </Box>
  );
}
