import type { SmartUserRole, TabId } from '../types/portal';
import type { ComplaintStatus } from './smartData';

/**
 * Single source of truth for permissions, roles, account status,
 * post-login landing routes, and valid complaint status transitions.
 *
 * NOTE: Client-side RBAC is ONLY for UX and route protection.
 * True authorization is ALWAYS enforced in firestore.rules and server.ts.
 */
export type Permission =
  | 'view:public'
  | 'complaints:create'
  | 'complaints:track_own'
  | 'complaints:ward_manage'
  | 'complaints:village_monitor'
  | 'complaints:assign_ward'
  | 'complaints:escalate'
  | 'complaints:override_priority'
  | 'broadcasts:ward_view'
  | 'broadcasts:village_send'
  | 'announcements:publish'
  | 'funds:edit'
  | 'scheme:review'
  | 'services:process'
  | 'services:issue_final'
  | 'works:ward_update'
  | 'works:manage'
  | 'meetings:ward_input'
  | 'meetings:manage'
  | 'admin:users'
  | 'admin:system_health'
  | 'admin:audit_logs'
  | 'admin:representatives'
  | 'admin:config';

export const ROLE_PERMISSIONS: Record<SmartUserRole, ReadonlyArray<Permission>> = {
  citizen: [
    'view:public',
    'complaints:create',
    'complaints:track_own',
  ],
  ward_member: [
    'view:public',
    'complaints:create',
    'complaints:track_own',
    'complaints:ward_manage',
    'complaints:escalate',
    'broadcasts:ward_view',
    'announcements:publish',
    'services:process',
    'works:ward_update',
    'meetings:ward_input',
  ],
  sarpanch: [
    'view:public',
    'complaints:create',
    'complaints:track_own',
    'complaints:ward_manage',
    'complaints:village_monitor',
    'complaints:assign_ward',
    'complaints:escalate',
    'complaints:override_priority',
    'broadcasts:ward_view',
    'broadcasts:village_send',
    'announcements:publish',
    'funds:edit',
    'scheme:review',
    'services:process',
    'services:issue_final',
    'works:ward_update',
    'works:manage',
    'meetings:ward_input',
    'meetings:manage',
    'admin:audit_logs',
  ],
  secretary: [
    'view:public',
    'complaints:create',
    'complaints:track_own',
    'complaints:ward_manage',
    'complaints:village_monitor',
    'complaints:escalate',
    'complaints:override_priority',
    'broadcasts:ward_view',
    'announcements:publish',
    'funds:edit',
    'scheme:review',
    'services:process',
    'services:issue_final',
    'works:ward_update',
    'works:manage',
    'meetings:ward_input',
    'meetings:manage',
    'admin:audit_logs',
  ],
  admin: [
    'view:public',
    'complaints:create',
    'complaints:track_own',
    'complaints:ward_manage',
    'complaints:village_monitor',
    'complaints:assign_ward',
    'complaints:escalate',
    'complaints:override_priority',
    'broadcasts:ward_view',
    'broadcasts:village_send',
    'announcements:publish',
    'funds:edit',
    'scheme:review',
    'services:process',
    'services:issue_final',
    'works:ward_update',
    'works:manage',
    'meetings:ward_input',
    'meetings:manage',
    'admin:users',
    'admin:system_health',
    'admin:audit_logs',
    'admin:representatives',
    'admin:config',
  ],
};

export interface AuthPrincipal {
  uid: string;
  role: SmartUserRole;
  ward: number;
  isActive?: boolean;
}

export function isAccountActive(user: AuthPrincipal | null | undefined): boolean {
  if (!user) return false;
  return user.isActive !== false;
}

export function hasRole(
  user: AuthPrincipal | null | undefined,
  roles: ReadonlyArray<SmartUserRole>
): boolean {
  if (!user || !isAccountActive(user)) return false;
  return roles.includes(user.role);
}

export function hasPermission(
  user: AuthPrincipal | null | undefined,
  permission: Permission
): boolean {
  if (!user || !isAccountActive(user)) return false;
  return ROLE_PERMISSIONS[user.role]?.includes(permission) ?? false;
}

export function isVillageOfficial(user: AuthPrincipal | null | undefined): boolean {
  return hasRole(user, ['admin', 'sarpanch', 'secretary']);
}

export function isAdministrator(user: AuthPrincipal | null | undefined): boolean {
  return hasRole(user, ['admin']);
}

export function isSarpanchOrAdmin(user: AuthPrincipal | null | undefined): boolean {
  return hasRole(user, ['admin', 'sarpanch']);
}

export function isAssignedWardMember(
  user: AuthPrincipal | null | undefined,
  wardNumber?: number
): boolean {
  if (!user || !isAccountActive(user)) return false;
  if (user.role !== 'ward_member') return false;
  if (user.ward < 1 || user.ward > 8) return false;
  if (wardNumber === undefined) return true;
  return user.ward === wardNumber;
}

export function canAccessWardComplaints(
  user: AuthPrincipal | null | undefined,
  wardNumber: number
): boolean {
  if (!user || !isAccountActive(user)) return false;
  if (isVillageOfficial(user)) return true;
  return isAssignedWardMember(user, wardNumber);
}

/**
 * Computes the authoritative post-login destination from the verified
 * Firestore user profile — NEVER from the UI login tab clicked by the user.
 */
export function getDefaultRouteForRole(user: AuthPrincipal | null | undefined): TabId {
  if (!user || !isAccountActive(user)) return 'home';
  switch (user.role) {
    case 'admin':
      return 'admin';
    case 'sarpanch':
    case 'secretary':
      return 'sarpanch';
    case 'ward_member':
      return user.ward >= 1 && user.ward <= 8 ? 'ward' : 'home';
    case 'citizen':
    default:
      return 'home';
  }
}

export function getRoleDisplayLabel(
  role: SmartUserRole,
  lang: 'te' | 'en',
  ward?: number
): string {
  const isTe = lang === 'te';
  switch (role) {
    case 'admin':
      return isTe ? 'సిస్టమ్ అడ్మినిస్ట్రేటర్' : 'Administrator';
    case 'sarpanch':
      return isTe ? 'సర్పంచ్' : 'Sarpanch';
    case 'secretary':
      return isTe ? 'పంచాయతీ కార్యదర్శి' : 'Panchayat Secretary';
    case 'ward_member':
      return ward && ward >= 1
        ? isTe
          ? `వార్డు ${ward} సభ్యుడు`
          : `Ward ${ward} Member`
        : isTe
          ? 'వార్డు సభ్యుడు'
          : 'Ward Member';
    case 'citizen':
    default:
      return isTe ? 'పౌరులు' : 'Citizen';
  }
}

/**
 * Valid complaint status transitions enforced in both UI and Firestore rules.
 * Legacy statuses ('Work Started', 'Work In Progress') are kept readable and
 * cleanly mapped forward so existing records continue working seamlessly.
 */
export const ALLOWED_STATUS_TRANSITIONS: Record<ComplaintStatus, ReadonlyArray<ComplaintStatus>> = {
  Submitted: ['Assigned', 'Acknowledged', 'In Progress', 'Escalated', 'Rejected'],
  Assigned: ['Acknowledged', 'In Progress', 'Escalated', 'Resolved', 'Rejected'],
  Acknowledged: ['Assigned', 'In Progress', 'Escalated', 'Resolved', 'Rejected'],
  'Work Started': ['In Progress', 'Work In Progress', 'Escalated', 'Resolved', 'Rejected'],
  'Work In Progress': ['In Progress', 'Escalated', 'Resolved', 'Rejected'],
  'In Progress': ['Escalated', 'Resolved', 'Rejected'],
  Escalated: ['Assigned', 'Acknowledged', 'In Progress', 'Resolved', 'Rejected'],
  Reopened: ['Assigned', 'Acknowledged', 'In Progress', 'Escalated', 'Resolved', 'Rejected'],
  Resolved: ['Closed', 'Reopened'],
  Closed: [],
  Rejected: [],
};

export function getAllowedNextStatuses(
  current: ComplaintStatus,
  user: AuthPrincipal | null | undefined,
  reporterUid?: string,
  ward?: number
): ComplaintStatus[] {
  if (!user || !isAccountActive(user)) return [];
  const next = [...(ALLOWED_STATUS_TRANSITIONS[current] || [])];

  if (user.role === 'admin' || user.role === 'sarpanch') {
    // Officials can also keep current status to add remarks/staff assignments,
    // and can reopen Closed/Rejected if administrative correction is needed.
    if (current === 'Closed' || current === 'Rejected') return ['Reopened'];
    return [current, ...next.filter((s) => s !== 'Closed' && s !== 'Reopened')];
  }

  if (user.role === 'secretary') {
    if (current === 'Closed' || current === 'Rejected' || current === 'Resolved') return [];
    return [current, ...next.filter((s) => s !== 'Closed' && s !== 'Reopened' && s !== 'Rejected')];
  }

  if (user.role === 'ward_member' && ward !== undefined && user.ward === ward) {
    if (current === 'Closed' || current === 'Rejected' || current === 'Resolved') return [];
    return [current, ...next.filter((s) => s !== 'Closed' && s !== 'Reopened')];
  }

  if (reporterUid && user.uid === reporterUid) {
    if (current === 'Resolved') return ['Closed', 'Reopened'];
    if (!['Closed', 'Rejected'].includes(current)) return ['Escalated'];
  }

  return [];
}

export function isTerminalComplaintStatus(status: ComplaintStatus): boolean {
  return status === 'Closed' || status === 'Rejected';
}
