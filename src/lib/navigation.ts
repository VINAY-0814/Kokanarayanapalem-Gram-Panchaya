import {
  AlertCircle,
  BarChart3,
  Calendar,
  Crown,
  Download,
  FileText,
  Home,
  Landmark,
  Lightbulb,
  Map,
  Settings,
  Shield,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { SmartUserRole, TabId } from '../types/portal';
import {
  hasPermission,
  hasRole,
  isAccountActive,
  type AuthPrincipal,
  type Permission,
} from './rbac';

export type NavGroup = 'services' | 'governance' | 'workspace';

export interface NavItemConfig {
  id: TabId;
  group: NavGroup;
  labelKey?: string;
  labelTe: string;
  labelEn: string;
  shortTe: string;
  shortEn: string;
  icon: LucideIcon;
  requiresAuth?: boolean;
  allowedRoles?: ReadonlyArray<SmartUserRole>;
  requiredPermission?: Permission;
  requireWardAssignment?: boolean;
  showInHeader?: boolean;
  showInMobileMore?: boolean;
  bannerSubTe?: string;
  bannerSubEn?: string;
  breadcrumbParent?: TabId;
}

export const ALL_VALID_TABS: ReadonlyArray<TabId> = [
  'home',
  'funds',
  'scheme',
  'community',
  'temples',
  'wards',
  'problems',
  'meetings',
  'downloads',
  'settings',
  'dashboard',
  'ward',
  'sarpanch',
  'admin',
  'login-public',
  'login-ward',
  'login-sarpanch',
  'login-admin',
];

export const LOGIN_TABS: ReadonlyArray<TabId> = [
  'login-public',
  'login-ward',
  'login-sarpanch',
  'login-admin',
];

export function isLoginRoute(tab: TabId): tab is 'login-public' | 'login-ward' | 'login-sarpanch' | 'login-admin' {
  return LOGIN_TABS.includes(tab);
}

/**
 * Centralized navigation registry for Desktop header, Mobile drawer/bottom bar,
 * breadcrumbs, inner banners, and route access control.
 */
export const NAV_CONFIG: ReadonlyArray<NavItemConfig> = [
  // Row 1: Public Village Services & Transparency
  {
    id: 'home',
    group: 'services',
    labelKey: 'navHome',
    labelTe: 'హోమ్',
    labelEn: 'Home',
    shortTe: 'హోమ్',
    shortEn: 'Home',
    icon: Home,
    showInHeader: true,
  },
  {
    id: 'funds',
    group: 'services',
    labelKey: 'navFunds',
    labelTe: 'నిధులు & పారదర్శకత',
    labelEn: 'Funds & Transparency',
    shortTe: 'నిధులు',
    shortEn: 'Funds',
    icon: Wallet,
    showInHeader: true,
  },
  {
    id: 'scheme',
    group: 'services',
    labelKey: 'navScheme',
    labelTe: '₹3,000 సంక్షేమ పథకం',
    labelEn: '₹3,000 Welfare Scheme',
    shortTe: '₹3,000 పథకం',
    shortEn: '₹3,000 Scheme',
    icon: Wallet,
    showInHeader: true,
    showInMobileMore: true,
  },
  {
    id: 'community',
    group: 'services',
    labelKey: 'navCommunity',
    labelTe: 'గ్రామస్తుల హబ్, సూచనలు & అత్యవసర సేవలు',
    labelEn: 'Community Hub, Suggestions & SOS',
    shortTe: 'గ్రామ హబ్',
    shortEn: 'Community Hub',
    icon: Lightbulb,
    showInHeader: true,
    showInMobileMore: true,
    bannerSubTe: 'వ్యక్తిగత డ్యాష్‌బోర్డ్, గ్రామ అభివృద్ధి సూచనల ఓటింగ్, ప్రజా ఆస్తుల రిజిస్టర్ & ధృవీకరించిన అత్యవసర నంబర్లు',
    bannerSubEn: 'Personal dashboard, village suggestions with voting, public asset register, and verified emergency helplines',
  },
  {
    id: 'temples',
    group: 'services',
    labelKey: 'navTemples',
    labelTe: 'దేవాలయాల నిర్వహణ & పారదర్శకత',
    labelEn: 'Temple Management & Transparency',
    shortTe: 'దేవాలయాలు',
    shortEn: 'Temples',
    icon: Landmark,
    showInHeader: true,
    showInMobileMore: true,
    bannerSubTe: 'శివాలయం, శ్రీ రామాలయం & శ్రీ ఆంజనేయ స్వామి ఆలయాల విడి విడి ఆర్థిక లెక్కలు, విరాళాలు, నిర్వహణ & ఉత్సవాలు',
    bannerSubEn: 'Independent finances, donations, expenses, maintenance & festivals for Shivalayam, Ramalayam & Sri Anjaneya Swamy Temple',
  },

  // Row 2: Governance, Tracking & Role-Protected Workspaces
  {
    id: 'wards',
    group: 'governance',
    labelKey: 'navWards',
    labelTe: 'వార్డులు & పనులు',
    labelEn: 'Wards & Development Works',
    shortTe: 'వార్డులు & పనులు',
    shortEn: 'Wards & Works',
    icon: Map,
    showInHeader: true,
    showInMobileMore: true,
  },
  {
    id: 'problems',
    group: 'governance',
    labelKey: 'navProblems',
    labelTe: 'సమస్యలు & ఫిర్యాదులు',
    labelEn: 'Complaints & Tracking',
    shortTe: 'సమస్యలు',
    shortEn: 'Problems',
    icon: AlertCircle,
    showInHeader: true,
  },
  {
    id: 'meetings',
    group: 'governance',
    labelKey: 'navMeetings',
    labelTe: 'గ్రామ సభలు',
    labelEn: 'Gram Sabha Meetings',
    shortTe: 'గ్రామ సభలు',
    shortEn: 'Meetings',
    icon: Calendar,
    showInHeader: true,
    showInMobileMore: true,
  },
  {
    id: 'dashboard',
    group: 'governance',
    labelKey: 'navDashboard',
    labelTe: 'గ్రామ అభివృద్ధి విశ్లేషణలు',
    labelEn: 'Village Analytics',
    shortTe: 'అభివృద్ధి',
    shortEn: 'Analytics',
    icon: BarChart3,
    showInHeader: true,
    showInMobileMore: true,
    bannerSubTe: 'గ్రామస్థాయి ఫిర్యాదు గణాంకాలు & వార్డుల వారీ పురోగతి',
    bannerSubEn: 'Public village-wide complaint statistics and ward progress charts',
  },
  {
    id: 'ward',
    group: 'workspace',
    labelTe: 'వార్డు సభ్యుడి డ్యాష్‌బోర్డ్',
    labelEn: 'Ward Member Dashboard',
    shortTe: 'నా వార్డు',
    shortEn: 'Ward Panel',
    icon: Users,
    requiresAuth: true,
    allowedRoles: ['ward_member', 'admin'],
    requiredPermission: 'complaints:ward_manage',
    requireWardAssignment: true,
    showInHeader: true,
    showInMobileMore: true,
    breadcrumbParent: 'dashboard',
    bannerSubTe: 'మీకు కేటాయించిన వార్డు ఫిర్యాదులు, వాయిస్ రికార్డింగ్‌లు, పురోగతి అప్‌డేట్లు & ఎస్కలేషన్',
    bannerSubEn: 'Complaints assigned to your ward, voice recordings, evidence uploads, escalation, and ward reports',
  },
  {
    id: 'sarpanch',
    group: 'workspace',
    labelTe: 'సర్పంచ్ పర్యవేక్షణ కేంద్రం',
    labelEn: 'Sarpanch Dashboard',
    shortTe: 'సర్పంచ్ ప్యానెల్',
    shortEn: 'Sarpanch Panel',
    icon: Crown,
    requiresAuth: true,
    allowedRoles: ['sarpanch', 'secretary', 'admin'],
    requiredPermission: 'complaints:village_monitor',
    showInHeader: true,
    showInMobileMore: true,
    breadcrumbParent: 'dashboard',
    bannerSubTe: 'అన్ని 8 వార్డుల ఫిర్యాదుల పర్యవేక్షణ, ఫిల్టరింగ్, పనితీరు నివేదికలు & సర్పంచ్ బ్రాడ్‌కాస్ట్ అలర్ట్‌లు',
    bannerSubEn: 'All-ward complaint monitoring, filtering, performance summaries, and Sarpanch assignment & broadcast controls',
  },
  {
    id: 'admin',
    group: 'workspace',
    labelTe: 'అడ్మినిస్ట్రేటర్ కన్సోల్',
    labelEn: 'Administrator Console',
    shortTe: 'అడ్మిన్ కన్సోల్',
    shortEn: 'Admin Console',
    icon: Shield,
    requiresAuth: true,
    allowedRoles: ['admin'],
    requiredPermission: 'admin:users',
    showInHeader: true,
    showInMobileMore: true,
    breadcrumbParent: 'dashboard',
    bannerSubTe: 'వినియోగదారుల నిర్వహణ, పాత్రలు, సిస్టమ్ ఆరోగ్యం, ప్రతినిధులు & ఆడిట్ లాగ్‌లు',
    bannerSubEn: 'System-wide user management, roles, account status, health checks, representatives, and audit logs',
  },
  {
    id: 'downloads',
    group: 'governance',
    labelKey: 'navDownloads',
    labelTe: 'నివేదికలు & CSV',
    labelEn: 'Reports & CSV',
    shortTe: 'నివేదికలు & CSV',
    shortEn: 'Reports & CSV',
    icon: Download,
    showInHeader: true,
    showInMobileMore: true,
  },
  {
    id: 'settings',
    group: 'governance',
    labelKey: 'navSettings',
    labelTe: 'సెట్టింగ్‌లు & ప్రకటనలు',
    labelEn: 'Settings & Announcements',
    shortTe: 'సెట్టింగ్‌లు',
    shortEn: 'Settings',
    icon: Settings,
    showInHeader: true,
    showInMobileMore: true,
    bannerSubTe: 'భాష, ఫాంట్, ఖాతా వివరాలు, ప్రకటనలు & ప్రారంభ తనిఖీ జాబితా',
    bannerSubEn: 'Language, font, account details, announcements, and launch readiness',
  },
];

export function getNavItem(tab: TabId): NavItemConfig | undefined {
  return NAV_CONFIG.find((item) => item.id === tab);
}

export type RouteAccessResult =
  | { allowed: true }
  | { allowed: false; reason: 'unauthenticated' | 'deactivated' | 'forbidden' | 'no_ward' };

/**
 * Centralized route protection gate executed before rendering any protected view
 * (including direct hash URL navigation like #/admin, #/sarpanch, #/ward).
 */
export function evaluateRouteAccess(
  tab: TabId,
  user: AuthPrincipal | null | undefined,
  hasFirebaseUser: boolean
): RouteAccessResult {
  const item = getNavItem(tab);
  if (!item || !item.requiresAuth) {
    return { allowed: true };
  }

  if (!hasFirebaseUser || !user) {
    return { allowed: false, reason: 'unauthenticated' };
  }

  if (!isAccountActive(user)) {
    return { allowed: false, reason: 'deactivated' };
  }

  if (item.allowedRoles && !hasRole(user, item.allowedRoles)) {
    return { allowed: false, reason: 'forbidden' };
  }

  if (item.requiredPermission && !hasPermission(user, item.requiredPermission)) {
    return { allowed: false, reason: 'forbidden' };
  }

  if (
    item.requireWardAssignment &&
    user.role === 'ward_member' &&
    (user.ward < 1 || user.ward > 8)
  ) {
    return { allowed: false, reason: 'no_ward' };
  }

  return { allowed: true };
}

export function getVisibleNavItems(
  group: NavGroup,
  user: AuthPrincipal | null | undefined
): NavItemConfig[] {
  return NAV_CONFIG.filter((item) => {
    if (item.group !== group || !item.showInHeader) return false;
    if (!item.requiresAuth) return true;
    return evaluateRouteAccess(item.id, user, Boolean(user)).allowed;
  });
}

export function getVisibleMobileMoreItems(
  user: AuthPrincipal | null | undefined
): NavItemConfig[] {
  return NAV_CONFIG.filter((item) => {
    if (!item.showInMobileMore) return false;
    if (!item.requiresAuth) return true;
    return evaluateRouteAccess(item.id, user, Boolean(user)).allowed;
  });
}

export function getLoginTabForProtectedRoute(tab: TabId): TabId {
  if (tab === 'admin') return 'login-admin';
  if (tab === 'sarpanch') return 'login-sarpanch';
  if (tab === 'ward') return 'login-ward';
  return 'login-public';
}

export function getSafeWorkspaceRouteForUser(user: AuthPrincipal | null | undefined): TabId | null {
  if (!user || !isAccountActive(user)) return null;
  if (user.role === 'admin') return 'admin';
  if (user.role === 'sarpanch' || user.role === 'secretary') return 'sarpanch';
  if (user.role === 'ward_member' && user.ward >= 1) return 'ward';
  return 'community';
}
