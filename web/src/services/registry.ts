import AccountTreeIcon from '@mui/icons-material/AccountTreeOutlined';
import BadgeIcon from '@mui/icons-material/BadgeOutlined';
import ManageAccountsIcon from '@mui/icons-material/ManageAccountsOutlined';
import PersonAddIcon from '@mui/icons-material/PersonAddAlt1Outlined';
import type { SvgIconComponent } from '@mui/icons-material';
import type { ComponentType } from 'react';
import { IamPage } from './iam/IamPage';
import { RoleDetailPage } from './iam/RoleDetailPage';
import { RolesPage } from './iam/RolesPage';
import { ServiceAccountPage } from './iam/ServiceAccountPage';
import { ServiceAccountsPage } from './iam/ServiceAccountsPage';
import { ManageResourcesPage } from './resource-manager/ManageResourcesPage';

export type AreaRoute =
  | { path: string; projectScoped: true; Page: ComponentType<{ project: string }> }
  | { path: string; projectScoped: false; Page: ComponentType };

export interface ServiceArea {
  title: string;
  group: string;
  Icon: SvgIconComponent;
  /** Where the navigation entry leads; one of the area's routes. */
  path: string;
  routes: AreaRoute[];
}

const IAM_AND_ADMIN = 'IAM & Admin';

export const serviceAreas: ServiceArea[] = [
  {
    title: 'IAM',
    group: IAM_AND_ADMIN,
    Icon: PersonAddIcon,
    path: '/iam-admin/iam',
    routes: [{ path: '/iam-admin/iam', projectScoped: true, Page: IamPage }],
  },
  {
    title: 'Service Accounts',
    group: IAM_AND_ADMIN,
    Icon: ManageAccountsIcon,
    path: '/iam-admin/serviceaccounts',
    routes: [
      { path: '/iam-admin/serviceaccounts', projectScoped: true, Page: ServiceAccountsPage },
      { path: '/iam-admin/serviceaccounts/:email', projectScoped: true, Page: ServiceAccountPage },
    ],
  },
  {
    title: 'Roles',
    group: IAM_AND_ADMIN,
    Icon: BadgeIcon,
    path: '/iam-admin/roles',
    routes: [
      { path: '/iam-admin/roles', projectScoped: false, Page: RolesPage },
      { path: '/iam-admin/roles/:role', projectScoped: false, Page: RoleDetailPage },
    ],
  },
  {
    title: 'Manage Resources',
    group: IAM_AND_ADMIN,
    Icon: AccountTreeIcon,
    path: '/cloud-resource-manager',
    routes: [{ path: '/cloud-resource-manager', projectScoped: false, Page: ManageResourcesPage }],
  },
];
