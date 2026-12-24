import AccountTreeIcon from '@mui/icons-material/AccountTreeOutlined';
import AlbumIcon from '@mui/icons-material/AlbumOutlined';
import BadgeIcon from '@mui/icons-material/BadgeOutlined';
import DnsIcon from '@mui/icons-material/DnsOutlined';
import HubIcon from '@mui/icons-material/HubOutlined';
import LayersIcon from '@mui/icons-material/LayersOutlined';
import ManageAccountsIcon from '@mui/icons-material/ManageAccountsOutlined';
import PersonAddIcon from '@mui/icons-material/PersonAddAlt1Outlined';
import PublicIcon from '@mui/icons-material/PublicOutlined';
import RouterIcon from '@mui/icons-material/RouterOutlined';
import SecurityIcon from '@mui/icons-material/SecurityOutlined';
import type { SvgIconComponent } from '@mui/icons-material';
import type { ComponentType } from 'react';
import { DisksPage } from './compute/DisksPage';
import { ImagesPage } from './compute/ImagesPage';
import { InstancePage } from './compute/InstancePage';
import { InstancesPage } from './compute/InstancesPage';
import { IamPage } from './iam/IamPage';
import { RoleDetailPage } from './iam/RoleDetailPage';
import { RolesPage } from './iam/RolesPage';
import { ServiceAccountPage } from './iam/ServiceAccountPage';
import { ServiceAccountsPage } from './iam/ServiceAccountsPage';
import { AddressesPage } from './network/AddressesPage';
import { FirewallsPage } from './network/FirewallsPage';
import { NatsPage } from './network/NatsPage';
import { NetworkPage } from './network/NetworkPage';
import { NetworksPage } from './network/NetworksPage';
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
const COMPUTE_ENGINE = 'Compute Engine';
const VPC_NETWORK = 'VPC network';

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
  {
    title: 'VM instances',
    group: COMPUTE_ENGINE,
    Icon: DnsIcon,
    path: '/compute/instances',
    routes: [
      { path: '/compute/instances', projectScoped: true, Page: InstancesPage },
      { path: '/compute/instances/:zone/:name', projectScoped: true, Page: InstancePage },
    ],
  },
  {
    title: 'Disks',
    group: COMPUTE_ENGINE,
    Icon: AlbumIcon,
    path: '/compute/disks',
    routes: [{ path: '/compute/disks', projectScoped: true, Page: DisksPage }],
  },
  {
    title: 'Images',
    group: COMPUTE_ENGINE,
    Icon: LayersIcon,
    path: '/compute/images',
    routes: [{ path: '/compute/images', projectScoped: false, Page: ImagesPage }],
  },
  {
    title: 'VPC networks',
    group: VPC_NETWORK,
    Icon: HubIcon,
    path: '/networking/networks',
    routes: [
      { path: '/networking/networks', projectScoped: true, Page: NetworksPage },
      { path: '/networking/networks/:name', projectScoped: true, Page: NetworkPage },
    ],
  },
  {
    title: 'Firewall',
    group: VPC_NETWORK,
    Icon: SecurityIcon,
    path: '/networking/firewalls',
    routes: [{ path: '/networking/firewalls', projectScoped: true, Page: FirewallsPage }],
  },
  {
    title: 'Cloud NAT',
    group: VPC_NETWORK,
    Icon: RouterIcon,
    path: '/networking/nats',
    routes: [{ path: '/networking/nats', projectScoped: true, Page: NatsPage }],
  },
  {
    title: 'IP addresses',
    group: VPC_NETWORK,
    Icon: PublicIcon,
    path: '/networking/addresses',
    routes: [{ path: '/networking/addresses', projectScoped: true, Page: AddressesPage }],
  },
];
