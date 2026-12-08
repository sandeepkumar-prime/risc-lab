import { Role } from '../core/models';

export interface NavItem {
  label: string;
  icon: string;
  link: string;
  roles?: Role[];
  section: 'Monitor' | 'Investigate' | 'Govern';
}

export const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', icon: 'dashboard', link: '/dashboard', section: 'Monitor' },
  { label: 'Alerts', icon: 'bell', link: '/alerts', section: 'Monitor' },
  { label: 'Transactions', icon: 'transactions', link: '/transactions', section: 'Monitor' },
  { label: 'Screening', icon: 'shield-check', link: '/screening', section: 'Monitor' },
  { label: 'Cases', icon: 'folder', link: '/cases', section: 'Investigate' },
  { label: 'Customers', icon: 'users', link: '/customers', section: 'Investigate' },
  { label: 'SAR filings', icon: 'file', link: '/sar', roles: ['investigator', 'compliance_officer', 'admin'], section: 'Investigate' },
  { label: 'Detection rules', icon: 'sliders', link: '/rules', roles: ['compliance_officer', 'admin'], section: 'Govern' },
  { label: 'Administration', icon: 'settings', link: '/admin', roles: ['compliance_officer', 'admin'], section: 'Govern' },
];
