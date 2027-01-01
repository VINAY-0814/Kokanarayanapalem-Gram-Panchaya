import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Download,
  FileText,
  Hammer,
  KeyRound,
  Landmark,
  Loader2,
  Map,
  RefreshCw,
  Search,
  Shield,
  UserCheck,
  UserCog,
  UserX,
  Users,
  Wallet,
} from 'lucide-react';
import type {
  Beneficiary,
  FinancialsSummary,
  Lang,
  OfficialRepresentative,
  SchemeApplication,
  SmartUserRole,
  TabId,
  Ward,
  WorkItem,
} from '../types/portal';
import {
  getRecentAuditLogs,
  isComplaintOverdue,
  type SmartAuditLog,
  type SmartComplaint,
  type SmartUserProfile,
} from '../lib/firestoreService';
import type { NotificationChannelInfo } from '../lib/smartApi';
import { fmtINR } from '../utils/portalHelpers';
import { AdminNotificationsPanel } from './AdminNotificationsPanel';
import { AdminOfficialAccountsPanel } from './AdminOfficialAccountsPanel';
import { AdminRepresentativesPanel } from './AdminRepresentativesPanel';
import { AdminSystemHealthPanel } from './AdminSystemHealthPanel';
import { DataImportPanel } from './DataImportPanel';
import { LaunchChecklistCard } from './LaunchChecklistCard';
import { SarpanchBroadcastPanel } from './SarpanchBroadcastPanel';

type AdminSection = 'overview' | 'users' | 'finance' | 'alerts' | 'audit' | 'system';

interface WardPerfRow {
  ward: number;
  memberName: string;
  total: number;
  resolved: number;
  pending: number;
  overdue: number;
  rate: number;
}

interface AdminCommandCenterProps {
  lang: Lang;
  user: SmartUserProfile;
  wards: Ward[];
  representatives: OfficialRepresentative[];
  complaints: SmartComplaint[];
  beneficiaries: Beneficiary[];
  existingLedgerIds: string[];
  financials?: FinancialsSummary;
  works?: WorkItem[];
  meetingsCount?: number;
  schemeApplications?: SchemeApplication[];
  wardPerformanceRows: WardPerfRow[];
  allUsers: SmartUserProfile[];
  setAllUsers: React.Dispatch<React.SetStateAction<SmartUserProfile[]>>;
  auditLogs: SmartAuditLog[];
  setAuditLogs: React.Dispatch<React.SetStateAction<SmartAuditLog[]>>;
  channels: NotificationChannelInfo | null;
  loadingAdmin: boolean;
  migrating: boolean;
  onMigrateSeedToFirestore?: () => Promise<number>;
  onSwitchTab?: (tab: TabId) => void;
  onOpenQRPosters?: () => void;
  onRequestUserAction: (
    action:
      | { kind: 'role'; target: SmartUserProfile; nextRole: SmartUserRole; nextWard: number }
      | { kind: 'active'; target: SmartUserProfile; nextActive: boolean }
  ) => void;
  onSendUserReset: (target: SmartUserProfile) => Promise<void>;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

function csvSafeCell(val: unknown): string {
  let s = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

function formatAuditTime(log: SmartAuditLog): string {
  try {
    if (log.createdAt && typeof log.createdAt.toDate === 'function') {
      return log.createdAt.toDate().toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
  } catch {
    // ignore formatting error
  }
  return '—';
}

function exportAuditLogsCsv(logs: SmartAuditLog[]): void {
  const headers = ['Timestamp', 'Action', 'Actor Role', 'Actor UID', 'Target ID', 'Summary'];
  const lines = [
    headers.map(csvSafeCell).join(','),
    ...logs.map((log) =>
      [
        formatAuditTime(log),
        log.action,
        log.actorRole,
        log.actorUid,
        log.targetId,
        log.summary,
      ]
        .map(csvSafeCell)
        .join(',')
    ),
  ];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `knp_admin_audit_logs_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function AdminCommandCenter({
  lang,
  user,
  wards,
  representatives,
  complaints,
  beneficiaries,
  existingLedgerIds,
  financials,
  works = [],
  meetingsCount = 0,
  schemeApplications = [],
  wardPerformanceRows,
  allUsers,
  setAllUsers,
  auditLogs,
  setAuditLogs,
  channels,
  loadingAdmin,
  migrating,
  onMigrateSeedToFirestore,
  onSwitchTab,
  onOpenQRPosters,
  onRequestUserAction,
  onSendUserReset,
  onToast,
}: AdminCommandCenterProps) {
  const isTe = lang === 'te';
  const [section, setSection] = useState<AdminSection>('overview');

  // Users filters
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | SmartUserRole>('all');
  const [userWardFilter, setUserWardFilter] = useState<number>(-1);

  // Audit log filters
  const [auditSearch, setAuditSearch] = useState('');
  const [auditRoleFilter, setAuditRoleFilter] = useState<string>('all');
  const [auditActionFilter, setAuditActionFilter] = useState<string>('all');
  const [refreshingLogs, setRefreshingLogs] = useState(false);

  // Derived analytics
  const stats = useMemo(() => {
    const citizens = allUsers.filter((u) => u.role === 'citizen').length;
    const officials = allUsers.filter((u) => ['admin', 'sarpanch', 'secretary', 'ward_member'].includes(u.role)).length;
    const activeUsers = allUsers.filter((u) => u.isActive !== false).length;

    const totalComplaints = complaints.length;
    const resolvedComplaints = complaints.filter((c) => ['Resolved', 'Closed'].includes(c.status)).length;
    const pendingComplaints = complaints.filter(
      (c) => !['Resolved', 'Closed', 'Rejected'].includes(c.status)
    ).length;
    const urgentComplaints = complaints.filter(
      (c) =>
        (c.priority === 'Emergency' || c.escalated || isComplaintOverdue(c)) &&
        !['Resolved', 'Closed', 'Rejected'].includes(c.status)
    ).length;

    const ongoingWorks = works.filter((w) => w.status !== 'Completed' && w.progress < 100).length;
    const completedWorks = works.filter((w) => w.status === 'Completed' || w.progress >= 100).length;

    const pendingWelfare = schemeApplications.filter(
      (a) => a.status === 'Submitted' || a.status === 'Under Review'
    ).length;

    return {
      citizens,
      officials,
      activeUsers,
      totalComplaints,
      resolvedComplaints,
      pendingComplaints,
      urgentComplaints,
      ongoingWorks,
      completedWorks,
      pendingWelfare,
    };
  }, [allUsers, complaints, works, schemeApplications]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return allUsers.filter((u) => {
      if (userRoleFilter !== 'all' && u.role !== userRoleFilter) return false;
      if (userWardFilter >= 0 && u.ward !== userWardFilter) return false;
      if (q) {
        return (
          u.displayName.toLowerCase().includes(q) ||
          u.uid.toLowerCase().includes(q) ||
          u.role.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allUsers, userSearch, userRoleFilter, userWardFilter]);

  const auditActions = useMemo(
    () => Array.from(new Set(auditLogs.map((l) => l.action).filter(Boolean))).sort(),
    [auditLogs]
  );

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (auditRoleFilter !== 'all' && log.actorRole !== auditRoleFilter) return false;
      if (auditActionFilter !== 'all' && log.action !== auditActionFilter) return false;
      if (q) {
        return (
          log.action.toLowerCase().includes(q) ||
          log.summary.toLowerCase().includes(q) ||
          log.targetId.toLowerCase().includes(q) ||
          log.actorUid.toLowerCase().includes(q) ||
          log.actorRole.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [auditLogs, auditSearch, auditRoleFilter, auditActionFilter]);

  const sectionTabs: Array<{ key: AdminSection; labelTe: string; labelEn: string; Icon: typeof Activity }> = [
    { key: 'overview', labelTe: 'సమీక్ష', labelEn: 'Overview', Icon: Activity },
    { key: 'users', labelTe: 'వినియోగదారులు & పాత్రలు', labelEn: 'Users & Roles', Icon: UserCog },
    { key: 'finance', labelTe: 'బడ్జెట్ & డేటా', labelEn: 'Budget & Data', Icon: Wallet },
    { key: 'alerts', labelTe: 'అలర్ట్‌లు & SOS', labelEn: 'Alerts & SOS', Icon: Bell },
    { key: 'audit', labelTe: 'ఆడిట్ లాగ్‌లు', labelEn: 'Audit Logs', Icon: ClipboardList },
    { key: 'system', labelTe: 'ఆరోగ్యం & భద్రత', labelEn: 'Health & Security', Icon: Shield },
  ];

  const moduleShortcuts: Array<{
    tab: TabId;
    titleTe: string;
    titleEn: string;
    subTe: string;
    subEn: string;
    Icon: typeof Wallet;
    badge?: string;
  }> = [
    {
      tab: 'funds',
      titleTe: 'బడ్జెట్ & లెడ్జర్',
      titleEn: 'Budget & Ledger',
      subTe: 'గ్రాంట్లు, బిల్లులు, రసీదులు',
      subEn: 'Grants, bills & receipts',
      Icon: Wallet,
      badge: `${existingLedgerIds.length}`,
    },
    {
      tab: 'sarpanch',
      titleTe: 'ఫిర్యాదుల పర్యవేక్షణ',
      titleEn: 'Complaint Control',
      subTe: '8 వార్డుల కేటాయింపు & SLA',
      subEn: 'All 8 wards & reassignment',
      Icon: AlertTriangle,
      badge: stats.pendingComplaints > 0 ? `${stats.pendingComplaints} open` : undefined,
    },
    {
      tab: 'wards',
      titleTe: 'వార్డులు & పనులు',
      titleEn: 'Wards & Works',
      subTe: 'రోడ్లు, డ్రైనేజీ, నీరు, లైట్లు',
      subEn: 'Projects & cost tracking',
      Icon: Hammer,
      badge: `${works.length}`,
    },
    {
      tab: 'scheme',
      titleTe: '₹3,000 సంక్షేమ పథకం',
      titleEn: '₹3,000 Welfare Scheme',
      subTe: 'దరఖాస్తుల సమీక్ష & లబ్ధిదారులు',
      subEn: 'Applications & beneficiaries',
      Icon: Users,
      badge: stats.pendingWelfare > 0 ? `${stats.pendingWelfare} pending` : undefined,
    },
    {
      tab: 'temples',
      titleTe: 'దేవాలయాల నిర్వహణ',
      titleEn: 'Temple Management',
      subTe: 'శివాలయం, రామాలయం, ఆంజనేయ',
      subEn: 'Shivalayam, Ramalayam, Anjaneya',
      Icon: Landmark,
    },
    {
      tab: 'meetings',
      titleTe: 'గ్రామ సభ & తీర్మానాలు',
      titleEn: 'Gram Sabha',
      subTe: 'షెడ్యూల్, అజెండా, మినిట్స్',
      subEn: 'Meetings, minutes & proposals',
      Icon: Calendar,
      badge: `${meetingsCount}`,
    },
    {
      tab: 'ward',
      titleTe: 'వార్డు ఇన్‌స్పెక్టర్',
      titleEn: 'Ward Inspector',
      subTe: 'ఏదైనా వార్డు (1–8) పర్యవేక్షణ',
      subEn: 'Inspect any ward (1–8)',
      Icon: Map,
    },
    {
      tab: 'downloads',
      titleTe: 'నివేదికలు & CSV',
      titleEn: 'Reports & CSV',
      subTe: 'పూర్తి గ్రామ ఎగుమతులు',
      subEn: 'Official village exports',
      Icon: Download,
    },
    {
      tab: 'community',
      titleTe: 'అత్యవసర & హెల్ప్‌లైన్',
      titleEn: 'SOS & Community',
      subTe: 'సూచనలు & అత్యవసర నంబర్లు',
      subEn: 'Helplines & village hub',
      Icon: Building2,
    },
  ];

  const handleRefreshLogs = async () => {
    setRefreshingLogs(true);
    try {
      const fresh = await getRecentAuditLogs();
      setAuditLogs(fresh);
      onToast(isTe ? 'ఆడిట్ లాగ్‌లు అప్‌డేట్ అయ్యాయి.' : 'Audit logs refreshed.', 'success');
    } catch {
      onToast(isTe ? 'ఆడిట్ లాగ్‌లను లోడ్ చేయలేకపోయాము.' : 'Could not refresh audit logs.', 'error');
    } finally {
      setRefreshingLogs(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Executive Admin Identity Header */}
      <div className="rounded-2xl bg-[#162E21] text-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-[#2A4B3A]">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#F4C44E]">
            <Shield className="w-3.5 h-3.5" />
            <span>
              {isTe
                ? 'కేంద్ర అడ్మినిస్ట్రేటర్ కన్సోల్ · కొకనారాయణపాలెం'
                : 'Central Administrator Control Panel · Kokanarayanapalem'}
            </span>
          </div>
          <h2 className="text-lg sm:text-xl font-extrabold">
            {isTe ? 'గ్రామ పంచాయతీ పూర్తి పాలనా నియంత్రణ' : 'Full Gram Panchayat Portal Control'}
          </h2>
          <p className="text-xs text-white/80 max-w-2xl">
            {isTe
              ? 'వినియోగదారులు, 8 వార్డులు, నిధులు, ఫిర్యాదులు, సంక్షేమం, దేవాలయాలు, ఆడిట్ లాగ్‌లు మరియు సిస్టమ్ భద్రత — ఒకే కేంద్రం నుండి.'
              : 'Manage users, all 8 wards, finances, complaints, development works, welfare, temples, audit logs, and system security from one hub.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs shrink-0">
          <div className="px-3 py-2 rounded-xl bg-white/10 border border-white/15">
            <div className="text-[10px] text-white/70">{isTe ? 'మొత్తం ఖాతాలు' : 'Accounts'}</div>
            <div className="font-extrabold text-sm tabular-nums">{allUsers.length}</div>
          </div>
          <div className="px-3 py-2 rounded-xl bg-white/10 border border-white/15">
            <div className="text-[10px] text-white/70">{isTe ? 'పెండింగ్ ఫిర్యాదులు' : 'Open Complaints'}</div>
            <div className="font-extrabold text-sm tabular-nums text-[#F4C44E]">{stats.pendingComplaints}</div>
          </div>
          <div className="px-3 py-2 rounded-xl bg-white/10 border border-white/15">
            <div className="text-[10px] text-white/70">{isTe ? 'ఆడిట్ రికార్డులు' : 'Audit Logs'}</div>
            <div className="font-extrabold text-sm tabular-nums">{auditLogs.length}</div>
          </div>
        </div>
      </div>

      {/* Admin Module Switcher */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {sectionTabs.map(({ key, labelTe, labelEn, Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setSection(key)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer border transition-colors ${
              section === key
                ? 'bg-[#1B6B3A] text-white border-[#1B6B3A]'
                : 'bg-white text-[#162E21] border-[#DFE3D5] hover:bg-[#EFF5EA]'
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span>{isTe ? labelTe : labelEn}</span>
          </button>
        ))}
      </div>

      {/* 1. OVERVIEW & ANALYTICS */}
      {section === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="bg-white rounded-2xl border border-[#DFE3D5] p-4">
              <div className="text-[11px] font-semibold text-[#667B70]">
                {isTe ? 'నమోదిత పౌరులు & అధికారులు' : 'Registered Citizens & Officials'}
              </div>
              <div className="text-2xl font-extrabold text-[#162E21] mt-1 tabular-nums">
                {allUsers.length}
              </div>
              <div className="text-[11px] text-[#455B50] mt-1">
                {isTe
                  ? `పౌరులు: ${stats.citizens} · అధికారులు: ${stats.officials} · యాక్టివ్: ${stats.activeUsers}`
                  : `Citizens: ${stats.citizens} · Officials: ${stats.officials} · Active: ${stats.activeUsers}`}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#DFE3D5] p-4">
              <div className="text-[11px] font-semibold text-[#667B70]">
                {isTe ? 'ఫిర్యాదుల స్థితి (8 వార్డులు)' : 'Complaints Status (All 8 Wards)'}
              </div>
              <div className="text-2xl font-extrabold text-[#162E21] mt-1 tabular-nums">
                {stats.totalComplaints}
              </div>
              <div className="text-[11px] text-[#455B50] mt-1 flex flex-wrap gap-x-2">
                <span className="text-[#D97724] font-semibold">
                  {isTe ? `పెండింగ్: ${stats.pendingComplaints}` : `Pending: ${stats.pendingComplaints}`}
                </span>
                <span className="text-[#B91C1C] font-semibold">
                  {isTe ? `అత్యవసర: ${stats.urgentComplaints}` : `Urgent: ${stats.urgentComplaints}`}
                </span>
                <span className="text-[#1B6B3A] font-semibold">
                  {isTe ? `పరిష్కారం: ${stats.resolvedComplaints}` : `Resolved: ${stats.resolvedComplaints}`}
                </span>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#DFE3D5] p-4">
              <div className="text-[11px] font-semibold text-[#667B70]">
                {isTe ? 'పంచాయతీ నిధులు & ఖర్చు' : 'Panchayat Budget & Expenditure'}
              </div>
              <div className="text-2xl font-extrabold text-[#1B6B3A] mt-1 tabular-nums">
                {financials ? fmtINR(financials.remaining) : '—'}
              </div>
              <div className="text-[11px] text-[#455B50] mt-1">
                {financials
                  ? isTe
                    ? `మొత్తం: ${fmtINR(financials.totalAvailable)} · ఖర్చు: ${fmtINR(financials.totalSpent)}`
                    : `Received: ${fmtINR(financials.totalAvailable)} · Spent: ${fmtINR(financials.totalSpent)}`
                  : isTe ? 'లెడ్జర్ లోడ్ అవుతోంది...' : 'Remaining balance'}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#DFE3D5] p-4">
              <div className="text-[11px] font-semibold text-[#667B70]">
                {isTe ? 'అభివృద్ధి పనులు' : 'Development Works'}
              </div>
              <div className="text-2xl font-extrabold text-[#223B38] mt-1 tabular-nums">
                {works.length}
              </div>
              <div className="text-[11px] text-[#455B50] mt-1">
                {isTe
                  ? `కొనసాగుతున్నవి: ${stats.ongoingWorks} · పూర్తయినవి: ${stats.completedWorks}`
                  : `Ongoing: ${stats.ongoingWorks} · Completed: ${stats.completedWorks}`}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#DFE3D5] p-4 sm:col-span-2 lg:col-span-2">
              <div className="text-[11px] font-semibold text-[#667B70]">
                {isTe ? '₹3,000 సంక్షేమ దరఖాస్తులు' : '₹3,000 Welfare Applications'}
              </div>
              <div className="text-2xl font-extrabold text-[#162E21] mt-1 tabular-nums">
                {schemeApplications.length}
              </div>
              <div className="text-[11px] text-[#455B50] mt-1">
                {isTe
                  ? `సమీక్ష పెండింగ్: ${stats.pendingWelfare} · లబ్ధిదారులు: ${beneficiaries.length}`
                  : `Pending review: ${stats.pendingWelfare} · Beneficiaries: ${beneficiaries.length}`}
              </div>
            </div>
          </div>

          {/* Quick Module Launchpad */}
          <div className="bg-white rounded-2xl border border-[#DFE3D5] overflow-hidden">
            <div className="px-4 py-3 bg-[#FAF9F3] border-b border-[#DFE3D5] font-bold text-sm text-[#162E21]">
              {isTe ? 'అన్ని పాలనా విభాగాలు (త్వరిత ప్రవేశం)' : 'Central Governance Modules (Quick Access)'}
            </div>
            <div className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {moduleShortcuts.map(({ tab, titleTe, titleEn, subTe, subEn, Icon, badge }) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => onSwitchTab?.(tab)}
                  className="text-left p-3 rounded-xl border border-[#DFE3D5] bg-[#FAF9F3]/60 hover:bg-[#EFF5EA] hover:border-[#1B6B3A] transition-colors cursor-pointer flex flex-col justify-between gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="w-8 h-8 rounded-lg bg-white border border-[#DFE3D5] text-[#1B6B3A] flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    {badge && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#FFF6EC] text-[#9A3412] border border-[#F0CFA6] whitespace-nowrap">
                        {badge}
                      </span>
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#162E21] flex items-center justify-between gap-1">
                      <span className="truncate">{isTe ? titleTe : titleEn}</span>
                      <ArrowRight className="w-3 h-3 text-[#667B70] shrink-0" />
                    </div>
                    <div className="text-[10px] text-[#5C7065] mt-0.5 line-clamp-1">
                      {isTe ? subTe : subEn}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Ward-wise Complaint Performance Table */}
            <div className="lg:col-span-2 bg-white rounded-2xl border border-[#DFE3D5] overflow-hidden">
              <div className="px-4 py-3 bg-[#FAF9F3] border-b border-[#DFE3D5] font-bold text-sm text-[#162E21]">
                {isTe ? 'వార్డుల వారీ ఫిర్యాదులు & పనితీరు (W1–W8)' : 'Ward-Wise Complaints & Performance (W1–W8)'}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#FAF9F3]/70 text-[#455B50] border-b border-[#EBEEE4]">
                    <tr>
                      <th className="px-3.5 py-2 font-bold">{isTe ? 'వార్డు' : 'Ward'}</th>
                      <th className="px-3.5 py-2 font-bold">{isTe ? 'సభ్యుడు' : 'Member'}</th>
                      <th className="px-3.5 py-2 font-bold text-right">{isTe ? 'మొత్తం' : 'Total'}</th>
                      <th className="px-3.5 py-2 font-bold text-right">{isTe ? 'పెండింగ్' : 'Pending'}</th>
                      <th className="px-3.5 py-2 font-bold text-right">{isTe ? 'పరిష్కారం' : 'Resolved'}</th>
                      <th className="px-3.5 py-2 font-bold text-right">{isTe ? 'రేటు' : 'Rate'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2E8]">
                    {wardPerformanceRows.map((row) => (
                      <tr key={row.ward} className="hover:bg-[#FAF9F3]">
                        <td className="px-3.5 py-2 font-bold text-[#162E21]">W{row.ward}</td>
                        <td className="px-3.5 py-2 text-[#455B50]">{row.memberName}</td>
                        <td className="px-3.5 py-2 text-right font-semibold">{row.total}</td>
                        <td className="px-3.5 py-2 text-right font-semibold text-[#D97724]">{row.pending}</td>
                        <td className="px-3.5 py-2 text-right font-bold text-[#1B6B3A]">{row.resolved}</td>
                        <td className="px-3.5 py-2 text-right font-bold">{row.rate}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Recent Activity Feed */}
            <div className="bg-white rounded-2xl border border-[#DFE3D5] overflow-hidden">
              <div className="px-4 py-3 bg-[#FAF9F3] border-b border-[#DFE3D5] flex items-center justify-between gap-2">
                <span className="font-bold text-sm text-[#162E21]">
                  {isTe ? 'ఇటీవలి కార్యకలాపాలు' : 'Recent Activity'}
                </span>
                <button
                  type="button"
                  onClick={() => setSection('audit')}
                  className="text-[11px] font-bold text-[#1B6B3A] hover:underline cursor-pointer"
                >
                  {isTe ? 'అన్నీ చూడండి' : 'View all'}
                </button>
              </div>
              <div className="divide-y divide-[#EEF2E8] text-xs">
                {auditLogs.slice(0, 6).length === 0 ? (
                  <div className="p-6 text-center text-[#667B70]">
                    {isTe ? 'ఇటీవలి కార్యకలాపాలు లేవు.' : 'No recent activity logged yet.'}
                  </div>
                ) : (
                  auditLogs.slice(0, 6).map((log) => (
                    <div key={log.id} className="p-3 space-y-0.5">
                      <div className="font-bold text-[#162E21] line-clamp-1">{log.action}</div>
                      <div className="text-[#455B50] line-clamp-2">{log.summary}</div>
                      <div className="text-[10px] text-[#667B70]">
                        {log.actorRole} • {formatAuditTime(log)}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. USERS, OFFICIAL ACCOUNTS & ROLE MANAGEMENT */}
      {section === 'users' && (
        loadingAdmin ? (
          <div className="py-10 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#1B6B3A]" />
          </div>
        ) : (
          <div className="space-y-4">
            <AdminOfficialAccountsPanel
              lang={lang}
              representatives={representatives}
              allUsers={allUsers}
              currentUser={user}
              onAccountCreated={(profile) => {
                setAllUsers((prev) => [profile, ...prev.filter((u) => u.uid !== profile.uid)]);
                getRecentAuditLogs().then(setAuditLogs).catch(() => undefined);
              }}
              onToast={onToast}
            />

            <AdminRepresentativesPanel
              lang={lang}
              representatives={representatives}
              user={user}
              onToast={onToast}
            />

            {/* Full Users & Role Mapping Table */}
            <div className="bg-white rounded-2xl border border-[#DFE3D5] overflow-hidden">
              <div className="px-4 py-3 bg-[#FAF9F3] border-b border-[#DFE3D5] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-sm text-[#162E21]">
                    {isTe
                      ? `వినియోగదారులు & పాత్రలు (${filteredUsers.length}/${allUsers.length})`
                      : `Users & Role Mapping (${filteredUsers.length}/${allUsers.length})`}
                  </div>
                  <div className="text-[11px] text-[#5C7065]">
                    {isTe
                      ? 'ప్రతి మార్పు నిర్ధారణ తర్వాత ఆడిట్ లాగ్‌లో నమోదవుతుంది.'
                      : 'Role and status changes require confirmation and are automatically audited.'}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                  <div className="relative sm:col-span-2">
                    <Search className="w-3.5 h-3.5 text-[#667B70] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder={isTe ? 'పేరు, పాత్ర లేదా UID వెతకండి...' : 'Search by name, role, or UID...'}
                      className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-white"
                    />
                  </div>
                  <select
                    value={userRoleFilter}
                    onChange={(e) => setUserRoleFilter(e.target.value as 'all' | SmartUserRole)}
                    className="px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-white"
                  >
                    <option value="all">{isTe ? 'అన్ని పాత్రలు' : 'All roles'}</option>
                    <option value="citizen">citizen</option>
                    <option value="ward_member">ward_member</option>
                    <option value="sarpanch">sarpanch</option>
                    <option value="secretary">secretary</option>
                    <option value="admin">admin</option>
                  </select>
                  <select
                    value={userWardFilter}
                    onChange={(e) => setUserWardFilter(Number(e.target.value))}
                    className="px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-white"
                  >
                    <option value={-1}>{isTe ? 'అన్ని వార్డులు' : 'All wards'}</option>
                    <option value={0}>{isTe ? 'గ్రామస్థాయి (All)' : 'Village-wide (All)'}</option>
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((w) => (
                      <option key={w} value={w}>{isTe ? `వార్డు ${w}` : `Ward ${w}`}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="divide-y divide-[#EEF2E8] max-h-[28rem] overflow-y-auto">
                {filteredUsers.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#667B70]">
                    {isTe ? 'సరిపోయే ఖాతాలు లేవు.' : 'No users match the current filter.'}
                  </div>
                ) : (
                  filteredUsers.map((u) => {
                    const activeFlag = u.isActive !== false;
                    return (
                      <div
                        key={u.uid}
                        className={`p-3 flex flex-wrap items-center justify-between gap-2 text-xs ${
                          activeFlag ? '' : 'bg-red-50/50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-[#162E21] truncate flex items-center gap-1.5">
                            <span>{u.displayName}</span>
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                                activeFlag
                                  ? 'bg-[#EFF5EA] text-[#1B6B3A]'
                                  : 'bg-red-100 text-red-700'
                              }`}
                            >
                              {activeFlag
                                ? isTe ? 'యాక్టివ్' : 'Active'
                                : isTe ? 'నిష్క్రియం' : 'Deactivated'}
                            </span>
                          </div>
                          <div className="text-[10px] font-mono text-[#667B70] truncate">{u.uid}</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                          <select
                            value={u.role}
                            onChange={(e) => {
                              const nextRole = e.target.value as SmartUserRole;
                              if (nextRole === u.role) return;
                              onRequestUserAction({
                                kind: 'role',
                                target: u,
                                nextRole,
                                nextWard: nextRole === 'ward_member' ? Math.max(1, u.ward) : u.ward,
                              });
                            }}
                            className="px-2 py-1 rounded border border-[#DFE3D5] text-[11px] bg-white"
                          >
                            <option value="citizen">citizen</option>
                            <option value="ward_member">ward_member</option>
                            <option value="sarpanch">sarpanch</option>
                            <option value="secretary">secretary</option>
                            <option value="admin">admin</option>
                          </select>
                          <select
                            value={u.ward}
                            onChange={(e) => {
                              const nextWard = Number(e.target.value);
                              if (nextWard === u.ward) return;
                              onRequestUserAction({
                                kind: 'role',
                                target: u,
                                nextRole: u.role,
                                nextWard,
                              });
                            }}
                            className="px-1.5 py-1 rounded border border-[#DFE3D5] text-[11px] bg-white"
                          >
                            <option value={0}>All</option>
                            {[1, 2, 3, 4, 5, 6, 7, 8].map((w) => (
                              <option key={w} value={w}>W{w}</option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => void onSendUserReset(u)}
                            title={isTe ? 'పాస్‌వర్డ్ రీసెట్ లింక్ పంపండి' : 'Send password reset email'}
                            className="p-1.5 rounded border border-[#DFE3D5] text-[#1B6B3A] hover:bg-[#EFF5EA] cursor-pointer"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                          </button>
                          {u.uid !== user.uid && (
                            <button
                              type="button"
                              onClick={() =>
                                onRequestUserAction({
                                  kind: 'active',
                                  target: u,
                                  nextActive: !activeFlag,
                                })
                              }
                              title={activeFlag ? 'Deactivate account' : 'Reactivate account'}
                              className={`p-1.5 rounded border cursor-pointer ${
                                activeFlag
                                  ? 'border-red-200 text-red-700 hover:bg-red-50'
                                  : 'border-[#CFE0C7] text-[#1B6B3A] hover:bg-[#EFF5EA]'
                              }`}
                            >
                              {activeFlag ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )
      )}

      {/* 3. BUDGET, DATA IMPORT & DATABASE SYNC */}
      {section === 'finance' && (
        <div className="space-y-4">
          {/* Auto-calculated Panchayat Financial Summary */}
          {financials && (
            <div className="bg-white rounded-2xl border border-[#DFE3D5] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-sm text-[#162E21]">
                  {isTe ? 'పంచాయతీ బడ్జెట్ & ఆర్థిక సారాంశం' : 'Panchayat Budget & Expenditure Summary'}
                </h3>
                <button
                  type="button"
                  onClick={() => onSwitchTab?.('funds')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1B6B3A] text-white text-xs font-bold cursor-pointer"
                >
                  <Wallet className="w-3.5 h-3.5" />
                  <span>{isTe ? 'బడ్జెట్ & లెడ్జర్ తెరవండి' : 'Manage Budget & Ledger'}</span>
                </button>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="rounded-xl bg-[#FAF9F3] border border-[#DFE3D5] p-3">
                  <div className="text-[#5C7065]">{isTe ? 'మొత్తం నిధులు' : 'Total Funds Available'}</div>
                  <div className="text-lg font-extrabold text-[#162E21] mt-0.5 tabular-nums">
                    {fmtINR(financials.totalAvailable)}
                  </div>
                </div>
                <div className="rounded-xl bg-[#FFF6EC] border border-[#F0CFA6] p-3">
                  <div className="text-[#9A3412]">{isTe ? 'మొత్తం ఖర్చు' : 'Total Spent'}</div>
                  <div className="text-lg font-extrabold text-[#9A3412] mt-0.5 tabular-nums">
                    {fmtINR(financials.totalSpent)}
                  </div>
                </div>
                <div className="rounded-xl bg-[#EFF5EA] border border-[#CFE0C7] p-3">
                  <div className="text-[#1B6B3A]">{isTe ? 'మిగిలిన నిల్వ' : 'Remaining Balance'}</div>
                  <div className="text-lg font-extrabold text-[#1B6B3A] mt-0.5 tabular-nums">
                    {fmtINR(financials.remaining)}
                  </div>
                </div>
                <div className="rounded-xl bg-[#FAF9F3] border border-[#DFE3D5] p-3">
                  <div className="text-[#5C7065]">{isTe ? '₹3,000 సంక్షేమం' : '₹3,000 Welfare Spent'}</div>
                  <div className="text-lg font-extrabold text-[#223B38] mt-0.5 tabular-nums">
                    {fmtINR(financials.welfareSpent)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Direct Operations Links */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            {[
              { tab: 'wards' as TabId, labelTe: 'పనులు నిర్వహించండి', labelEn: 'Manage Works', Icon: Hammer },
              { tab: 'scheme' as TabId, labelTe: 'సంక్షేమ దరఖాస్తులు', labelEn: 'Welfare Reviews', Icon: Users },
              { tab: 'temples' as TabId, labelTe: 'దేవాలయాల ఖాతాలు', labelEn: 'Temple Finances', Icon: Landmark },
            ].map(({ tab, labelTe, labelEn, Icon }) => (
              <button
                key={tab}
                type="button"
                onClick={() => onSwitchTab?.(tab)}
                className="p-3 rounded-xl bg-white border border-[#DFE3D5] hover:border-[#1B6B3A] hover:bg-[#EFF5EA] text-[#162E21] font-bold flex items-center gap-2 cursor-pointer"
              >
                <Icon className="w-4 h-4 text-[#1B6B3A] shrink-0" />
                <span className="truncate">{isTe ? labelTe : labelEn}</span>
              </button>
            ))}
          </div>

          <DataImportPanel
            lang={lang}
            beneficiaries={beneficiaries}
            existingLedgerIds={existingLedgerIds}
            actorName={user.displayName || 'Administrator'}
            actorUser={user}
            onToast={onToast}
          />

          {onMigrateSeedToFirestore && (
            <div className="rounded-2xl bg-[#EFF5EA] border border-[#CFE0C7] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div>
                <div className="font-bold text-sm text-[#162E21]">
                  {isTe ? 'గ్రామ డేటాబేస్ ఏకీకరణ (Firestore)' : 'Unified Firestore Village Data Sync'}
                </div>
                <p className="text-[#455B50] mt-0.5">
                  {isTe
                    ? 'నిధులు, ₹3,000 లబ్ధిదారులు, వార్డులు, పనులు మరియు సమావేశాలను Firestore లోకి ఒకే క్లిక్‌తో సింక్ చేయండి.'
                    : 'Seed or synchronize funds ledger, ₹3,000 welfare beneficiaries, wards, works, meetings, and problems into shared Firestore collections.'}
                </p>
              </div>
              <button
                type="button"
                disabled={migrating}
                onClick={async () => {
                  try {
                    const count = await onMigrateSeedToFirestore();
                    onToast(
                      isTe
                        ? `${count} రికార్డులు Firestore కు విజయవంతంగా మైగ్రేట్ చేయబడ్డాయి!`
                        : `Migrated ${count} records into Firestore!`,
                      'success'
                    );
                  } catch (err) {
                    onToast(err instanceof Error ? err.message : 'Migration failed.', 'error');
                  }
                }}
                className="px-4 py-2.5 rounded-xl bg-[#1B6B3A] hover:bg-[#14532D] disabled:opacity-60 text-white font-bold cursor-pointer shrink-0"
              >
                {migrating
                  ? isTe ? 'మైగ్రేట్ అవుతోంది...' : 'Migrating...'
                  : isTe ? 'సీడ్ డేటాను Firestore కు పంపండి' : 'Sync Seed Data to Firestore'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* 4. ALERTS, BROADCASTS & EMERGENCY */}
      {section === 'alerts' && (
        <div className="space-y-4">
          <SarpanchBroadcastPanel
            lang={lang}
            wards={wards}
            senderName={user.displayName || 'Administrator'}
            actor={user}
            twilioConfigured={Boolean(channels?.sms?.configured)}
            whatsappConfigured={Boolean(channels?.whatsapp?.configured)}
            onToast={onToast}
          />

          <div className="bg-white rounded-2xl border border-[#DFE3D5] p-4 space-y-3">
            <h3 className="font-bold text-sm text-[#162E21]">
              {isTe ? 'నోటిఫికేషన్ ఛానెల్ స్థితి' : 'Multi-Channel Notification Status'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
              {channels &&
                (Object.entries(channels) as Array<[string, { configured: boolean; provider: string }]>).map(
                  ([key, info]) => (
                    <div key={key} className="rounded-xl border border-[#DFE3D5] p-3 bg-[#FAF9F3]">
                      <div className="font-bold uppercase text-[11px] text-[#162E21]">{key}</div>
                      <div className="text-[10px] text-[#667B70] truncate">{info.provider}</div>
                      <div
                        className={`mt-1.5 text-[10px] font-bold ${
                          info.configured ? 'text-[#1B6B3A]' : 'text-[#9A3412]'
                        }`}
                      >
                        {info.configured
                          ? isTe ? '● కనెక్ట్ అయింది' : '● Configured'
                          : isTe ? '○ సెటప్ అవసరం' : '○ Env Not Set'}
                      </div>
                    </div>
                  )
                )}
            </div>
          </div>

          <AdminNotificationsPanel
            lang={lang}
            canEditContacts={true}
            allUsers={allUsers}
            currentUser={user}
            onUserRoleSynced={(uid, newRole, newWard) =>
              setAllUsers((prev) =>
                prev.map((x) => (x.uid === uid ? { ...x, role: newRole, ward: newWard } : x))
              )
            }
            onOpenQRPosters={onOpenQRPosters}
            onToast={onToast}
          />
        </div>
      )}

      {/* 5. AUDIT LOGS & ACTIVITY MONITORING */}
      {section === 'audit' && (
        <div className="bg-white rounded-2xl border border-[#DFE3D5] overflow-hidden">
          <div className="px-4 py-3 bg-[#FAF9F3] border-b border-[#DFE3D5] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-sm text-[#162E21]">
                {isTe
                  ? `సిస్టమ్ ఆడిట్ లాగ్‌లు (${filteredAuditLogs.length}/${auditLogs.length})`
                  : `Immutable System Audit Logs (${filteredAuditLogs.length}/${auditLogs.length})`}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={refreshingLogs}
                  onClick={() => void handleRefreshLogs()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DFE3D5] bg-white text-xs font-bold text-[#162E21] cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshingLogs ? 'animate-spin' : ''}`} />
                  <span>{isTe ? 'రిఫ్రెష్' : 'Refresh'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportAuditLogsCsv(filteredAuditLogs);
                    onToast(isTe ? 'ఆడిట్ లాగ్‌లు CSV డౌన్‌లోడ్ అయ్యాయి.' : 'Audit logs CSV downloaded.', 'success');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1B6B3A] text-white text-xs font-bold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isTe ? 'ఆడిట్ CSV' : 'Export Audit CSV'}</span>
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
              <div className="relative sm:col-span-2">
                <Search className="w-3.5 h-3.5 text-[#667B70] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder={isTe ? 'చర్య, వివరణ, టార్గెట్ ID లేదా UID వెతకండి...' : 'Search action, summary, target ID, or UID...'}
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-white"
                />
              </div>
              <select
                value={auditRoleFilter}
                onChange={(e) => setAuditRoleFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-white"
              >
                <option value="all">{isTe ? 'అన్ని పాత్రలు' : 'All actor roles'}</option>
                <option value="admin">admin</option>
                <option value="sarpanch">sarpanch</option>
                <option value="secretary">secretary</option>
                <option value="ward_member">ward_member</option>
                <option value="citizen">citizen</option>
              </select>
              <select
                value={auditActionFilter}
                onChange={(e) => setAuditActionFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-white"
              >
                <option value="all">{isTe ? 'అన్ని చర్యలు' : 'All actions'}</option>
                {auditActions.map((act) => (
                  <option key={act} value={act}>{act}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="divide-y divide-[#EEF2E8] max-h-[34rem] overflow-y-auto text-xs">
            {filteredAuditLogs.length === 0 ? (
              <div className="p-8 text-center text-[#667B70]">
                {isTe ? 'ఆడిట్ రికార్డులు కనుగొనబడలేదు.' : 'No audit records match your filters.'}
              </div>
            ) : (
              filteredAuditLogs.map((log) => (
                <div key={log.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-bold text-[#162E21] flex items-center gap-2 flex-wrap">
                      <span>{log.action}</span>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#EFF5EA] text-[#1B6B3A] border border-[#CFE0C7]">
                        {log.actorRole}
                      </span>
                    </div>
                    <div className="text-[#455B50]">{log.summary}</div>
                    <div className="text-[10px] text-[#667B70] font-mono">
                      Target: {log.targetId} · Actor: {log.actorUid}
                    </div>
                  </div>
                  <div className="text-[11px] font-semibold text-[#5C7065] shrink-0 whitespace-nowrap">
                    {formatAuditTime(log)}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 6. SYSTEM HEALTH, BACKUPS & SECURITY */}
      {section === 'system' && (
        <div className="space-y-4">
          <AdminSystemHealthPanel
            lang={lang}
            isAdmin={true}
            stats={{
              complaints: complaints.length,
              beneficiaries: beneficiaries.length,
              ledgerEntries: existingLedgerIds.length,
              users: allUsers.length,
            }}
            onToast={onToast}
          />

          <LaunchChecklistCard
            lang={lang}
            smartUser={user}
            onSwitchTab={(t) => onSwitchTab?.(t)}
          />

          <div className="rounded-2xl bg-[#FAF9F3] border border-[#DFE3D5] p-4 text-xs text-[#455B50] flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-[#1B6B3A] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold text-[#162E21]">
                {isTe ? 'భద్రతా & అనుమతుల స్థితి' : 'Security & Access Control Summary'}
              </div>
              <p>
                {isTe
                  ? 'అన్ని సున్నితమైన చర్యలు (పాత్రల మార్పు, ఖాతా నిష్క్రియ, నిధులు, దేవాలయ ఆమోదాలు) పాత్ర ఆధారిత నియమాలు, నిర్ధారణ విండోలు మరియు మార్చలేని ఆడిట్ లాగ్‌ల ద్వారా రక్షించబడ్డాయి.'
                  : 'All sensitive operations (role updates, account activation/deactivation, budget records, and temple approvals) are enforced by server/database security rules, confirmation dialogs, and immutable audit logging.'}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
