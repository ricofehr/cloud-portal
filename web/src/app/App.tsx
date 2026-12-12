import Alert from '@mui/material/Alert';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { type AreaRoute, serviceAreas } from '../services/registry';
import { Layout } from './Layout';
import { NotificationProvider } from './notifications';
import { RequireProject } from './RequireProject';

const HOME = '/cloud-resource-manager';

function Home() {
  const { search } = useLocation();
  return <Navigate to={{ pathname: HOME, search }} replace />;
}

function routeElement(route: AreaRoute) {
  return route.projectScoped ? <RequireProject Page={route.Page} /> : <route.Page />;
}

export function App() {
  return (
    <NotificationProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          {serviceAreas.flatMap((area) =>
            area.routes.map((route) => <Route key={route.path} path={route.path} element={routeElement(route)} />),
          )}
          <Route path="*" element={<Alert severity="info">This page does not exist.</Alert>} />
        </Route>
      </Routes>
    </NotificationProvider>
  );
}
