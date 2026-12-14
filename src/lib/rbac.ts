export const ROLES = [
  'Super Admin',
  'Admin',
  'Moderator',
  'Reviewer',
  'Finance Manager',
  'Support Agent',
  'Content Manager',
  'User',
] as const;

export type AppRole = (typeof ROLES)[number];

export type AdminPermission =
  | 'dashboard:view'
  | 'users:manage'
  | 'roles:manage'
  | 'tasks:manage'
  | 'jobs:manage'
  | 'submissions:review'
  | 'finance:manage'
  | 'referrals:manage'
  | 'support:manage'
  | 'links:manage'
  | 'payments:manage'
  | 'banners:manage'
  | 'notifications:send'
  | 'audit:view'
  | 'settings:manage';

const ROLE_PERMISSIONS: Record<AppRole, AdminPermission[]> = {
  'Super Admin': [
    'dashboard:view',
    'users:manage',
    'roles:manage',
    'tasks:manage',
    'jobs:manage',
    'submissions:review',
    'finance:manage',
    'referrals:manage',
    'support:manage',
    'links:manage',
    'payments:manage',
    'banners:manage',
    'notifications:send',
    'audit:view',
    'settings:manage',
  ],
  Admin: [
    'dashboard:view',
    'users:manage',
    'tasks:manage',
    'jobs:manage',
    'submissions:review',
    'finance:manage',
    'referrals:manage',
    'support:manage',
    'links:manage',
    'payments:manage',
    'banners:manage',
    'notifications:send',
    'audit:view',
    'settings:manage',
  ],
  Moderator: [
    'dashboard:view',
    'users:manage',
    'tasks:manage',
    'jobs:manage',
    'submissions:review',
    'referrals:manage',
    'support:manage',
    'audit:view',
  ],
  Reviewer: [
    'dashboard:view',
    'submissions:review',
    'referrals:manage',
  ],
  'Finance Manager': [
    'dashboard:view',
    'finance:manage',
    'payments:manage',
    'audit:view',
  ],
  'Support Agent': [
    'dashboard:view',
    'support:manage',
  ],
  'Content Manager': [
    'dashboard:view',
    'tasks:manage',
    'links:manage',
    'banners:manage',
    'notifications:send',
  ],
  User: [],
};

export function isAdminRole(role: string | undefined | null): boolean {
  return Boolean(role && role !== 'User' && ROLES.includes(role as AppRole));
}

export function hasPermission(role: string | undefined | null, permission: AdminPermission): boolean {
  if (!role || !(role in ROLE_PERMISSIONS)) return false;
  return ROLE_PERMISSIONS[role as AppRole].includes(permission);
}

export function getPermissionsForRole(role: string | undefined | null): AdminPermission[] {
  if (!role || !(role in ROLE_PERMISSIONS)) return [];
  return ROLE_PERMISSIONS[role as AppRole];
}
