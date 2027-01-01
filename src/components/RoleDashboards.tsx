import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  ImagePlus,
  Loader2,
  Megaphone,
  Search,
  Shield,
  Users,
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
  getOfficialSarpanch,
  getOfficialWardMember,
  VILLAGE_LOCATION,
} from '../data/officialRepresentatives';
import {
  adminGetUserEmail,
  adminSetUserActive,
  adminUpdateUserRole,
  escalateComplaint,
  getAllUsersForAdmin,
  getRecentAuditLogs,
  isComplaintOverdue,
  overrideComplaintPriority,
  reassignComplaintWard,
  updateComplaintStatus,
  type SmartAuditLog,
  type SmartComplaint,
  type SmartUserProfile,
} from '../lib/firestoreService';
import {
  formatFirebaseEmailAuthError,
  sendPasswordReset,
} from '../lib/firebase';
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_STATUSES,
  PRIORITY_META,
  getCategoryLabel,
  getStatusLabel,
  type ComplaintPriority,
  type ComplaintStatus,
} from '../lib/smartData';
import {
  getAllowedNextStatuses,
  isAccountActive,
  isAdministrator,
  isVillageOfficial,
} from '../lib/rbac';
import {
  fetchNotificationChannels,
  uploadMediaFile,
  type NotificationChannelInfo,
  type WardInboxAlertDto,
} from '../lib/smartApi';
import {
  acknowledgeWardBroadcastInFirestore,
  makeBroadcastAckId,
  subscribeWardBroadcastAcks,
  subscribeWardBroadcasts,
  type FirestoreWardBroadcast,
  type FirestoreWardBroadcastAck,
} from '../lib/broadcastStore';
import { AdminCommandCenter } from './AdminCommandCenter';
import { AudioPlayer } from './AudioPlayer';
import { Modal } from './Modal';
import { RepresentativeAvatar } from './RepresentativeAvatar';
import { SarpanchBroadcastPanel } from './SarpanchBroadcastPanel';

function csvSafeCell(val: unknown): string {
  let s = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

function downloadComplaintsCsv(rows: SmartComplaint[], filename: string): void {
  const header = [
    'Complaint ID',
    'Ward',
    'Category',
    'Priority',
    'Status',
    'Escalated',
    'Assigned Ward Member',
    'Assigned Staff',
    'Date',
    'Description (EN)',
    'Description (TE)',
  ];
  const lines = [
    header.map(csvSafeCell).join(','),
    ...rows.map((c) =>
      [
        c.complaintId,
        c.ward,
        c.category,
        c.priority,
        c.status,
        c.escalated ? 'Yes' : 'No',
        c.assignedWardMemberName || '',
        c.assignedStaffName || '',
        c.dateLabel || '',
        c.descriptionEn,
        c.descriptionTe,
      ]
        .map(csvSafeCell)
        .join(',')
    ),
  ];
  const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

interface RoleDashboardsProps {
  lang: Lang;
  wards: Ward[];
  representatives?: OfficialRepresentative[];
  complaints: SmartComplaint[];
  beneficiaries?: Beneficiary[];
  existingLedgerIds?: string[];
  financials?: FinancialsSummary;
  works?: WorkItem[];
  meetingsCount?: number;
  schemeApplications?: SchemeApplication[];
  user: SmartUserProfile | null;
  viewMode?: DashTab;
  onSwitchTab?: (tab: TabId) => void;
  onSignInGoogle: () => Promise<unknown>;
  onOpenVoiceComplaint: () => void;
  onMigrateSeedToFirestore?: () => Promise<number>;
  onRunSlaSweep?: () => Promise<number>;
  onOpenQRPosters?: () => void;
  onRequestLogin?: () => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

type DashTab = 'development' | 'ward' | 'sarpanch' | 'admin';

const SARPANCH_PAGE_SIZE = 20;

export function RoleDashboards({
  lang,
  wards,
  representatives,
  complaints,
  beneficiaries = [],
  existingLedgerIds = [],
  financials,
  works = [],
  meetingsCount = 0,
  schemeApplications = [],
  user,
  viewMode = 'development',
  onSwitchTab,
  onSignInGoogle,
  onOpenVoiceComplaint,
  onMigrateSeedToFirestore,
  onRunSlaSweep,
  onOpenQRPosters,
  onRequestLogin,
  onToast,
}: RoleDashboardsProps) {
  const isTe = lang === 'te';
  const [tab, setTab] = useState<DashTab>(viewMode);
  const [selected, setSelected] = useState<SmartComplaint | null>(null);
  const [nextStatus, setNextStatus] = useState<ComplaintStatus>('Acknowledged');
  const [noteText, setNoteText] = useState('');
  const [staffName, setStaffName] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [afterPhotoFile, setAfterPhotoFile] = useState<File | null>(null);
  const [updating, setUpdating] = useState(false);
  const [escalatingId, setEscalatingId] = useState<string | null>(null);
  const [priorityTarget, setPriorityTarget] = useState<SmartComplaint | null>(null);
  const [newPriority, setNewPriority] = useState<ComplaintPriority>('Medium');
  const [priorityReason, setPriorityReason] = useState('');
  const [reassignTarget, setReassignTarget] = useState<SmartComplaint | null>(null);
  const [reassignWard, setReassignWard] = useState<number>(1);
  const [reassignStaff, setReassignStaff] = useState('');
  const [reassignReason, setReassignReason] = useState('');
  const [reassigning, setReassigning] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [sweepingSla, setSweepingSla] = useState(false);

  // Ward selector (ONLY used when an official inspects #/ward; ward members are strictly locked to user.ward)
  const [officialInspectWard, setOfficialInspectWard] = useState<number>(1);

  // Sarpanch multi-filter & pagination state
  const [sFilterWard, setSFilterWard] = useState<number>(0);
  const [sFilterCat, setSFilterCat] = useState<string>('all');
  const [sFilterPriority, setSFilterPriority] = useState<string>('all');
  const [sFilterStatus, setSFilterStatus] = useState<string>('all');
  const [sSearch, setSSearch] = useState<string>('');
  const [sPage, setSPage] = useState<number>(1);

  // Admin state
  const [allUsers, setAllUsers] = useState<SmartUserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<SmartAuditLog[]>([]);
  const [channels, setChannels] = useState<NotificationChannelInfo | null>(null);
  const [loadingAdmin, setLoadingAdmin] = useState(false);
  const [pendingUserAction, setPendingUserAction] = useState<
    | { kind: 'role'; target: SmartUserProfile; nextRole: SmartUserRole; nextWard: number }
    | { kind: 'active'; target: SmartUserProfile; nextActive: boolean }
    | null
  >(null);
  const [savingUserAction, setSavingUserAction] = useState(false);

  // Two-way Ward Member Alert Acknowledgment state (live Firestore)
  const [fsBroadcasts, setFsBroadcasts] = useState<FirestoreWardBroadcast[]>([]);
  const [fsAcks, setFsAcks] = useState<FirestoreWardBroadcastAck[]>([]);
  const [loadingAlerts, setLoadingAlerts] = useState(false);
  const [ackingId, setAckingId] = useState<string | null>(null);
  const [ackNotes, setAckNotes] = useState<Record<string, string>>({});

  const isActive = isAccountActive(user);
  const isAdmin = isAdministrator(user);
  const isOfficial = isVillageOfficial(user);
  const isSarpanchOrAdmin = Boolean(isActive && user && (user.role === 'sarpanch' || user.role === 'admin'));
  const isWardMember = Boolean(isActive && user && user.role === 'ward_member' && user.ward >= 1 && user.ward <= 8);
  const lockedWardNum = isWardMember && user ? user.ward : isAdmin ? officialInspectWard : 0;

  useEffect(() => {
    setTab(viewMode);
  }, [viewMode]);

  useEffect(() => {
    if (isAdmin) {
      fetchNotificationChannels().then(setChannels).catch(() => undefined);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (tab === 'admin' && isAdmin) {
      setLoadingAdmin(true);
      Promise.all([getAllUsersForAdmin(), getRecentAuditLogs()])
        .then(([u, l]) => {
          setAllUsers(u);
          setAuditLogs(l);
        })
        .catch(() => undefined)
        .finally(() => setLoadingAdmin(false));
    }
  }, [tab, isAdmin]);

  useEffect(() => {
    if (tab !== 'ward') return;
    if (!user || (!isWardMember && !isAdmin)) {
      setFsBroadcasts([]);
      setFsAcks([]);
      setLoadingAlerts(false);
      return;
    }
    setLoadingAlerts(true);
    const unsubB = subscribeWardBroadcasts(user, (items) => {
      setFsBroadcasts(items);
      setLoadingAlerts(false);
    });
    const unsubA = subscribeWardBroadcastAcks(user, setFsAcks);
    return () => {
      unsubB();
      unsubA();
    };
  }, [tab, user, isWardMember, isAdmin]);

  const handleAcknowledgeAlert = async (alertItem: WardInboxAlertDto) => {
    if (!user) return;
    const note = (ackNotes[alertItem.broadcastId] || '').trim();
    setAckingId(alertItem.broadcastId);
    try {
      await acknowledgeWardBroadcastInFirestore(alertItem.broadcastId, alertItem.ward, note, user);
      setAckNotes((prev) => ({ ...prev, [alertItem.broadcastId]: '' }));
      onToast(
        isTe ? 'సర్పంచ్‌కు మీ నిర్ధారణ Firestore లో సేవ్ అయింది!' : 'Confirmation saved to Firestore for Sarpanch!',
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to acknowledge alert.', 'error');
    } finally {
      setAckingId(null);
    }
  };

  // Computed analytics
  const total = complaints.length;
  const resolved = complaints.filter((c) => c.status === 'Resolved').length;
  const pending = complaints.filter((c) => c.status !== 'Resolved' && c.status !== 'Rejected').length;
  const emergencyOpen = complaints.filter((c) => c.priority === 'Emergency' && c.status !== 'Resolved').length;
  const overdue = complaints.filter((c) => isComplaintOverdue(c) || c.escalated);

  const avgResolutionHours = (() => {
    const done = complaints.filter(
      (c) => c.status === 'Resolved' && c.createdAt?.toMillis && c.updatedAt?.toMillis
    );
    if (!done.length) return 0;
    const sum = done.reduce((acc, c) => acc + (c.updatedAt!.toMillis() - c.createdAt!.toMillis()) / 3600000, 0);
    return Math.round((sum / done.length) * 10) / 10;
  })();

  const wardStats = wards.map((w) => {
    const list = complaints.filter((c) => c.ward === w.id);
    return {
      ward: w.id,
      name: isTe ? `వార్డు ${w.id}` : `Ward ${w.id}`,
      total: list.length,
      resolved: list.filter((c) => c.status === 'Resolved').length,
      pending: list.filter((c) => c.status !== 'Resolved' && c.status !== 'Rejected').length,
    };
  });

  const topCategories = COMPLAINT_CATEGORIES.map((cat) => ({
    key: cat.key,
    label: isTe ? cat.labelTe : cat.labelEn,
    count: complaints.filter((c) => c.category === cat.key).length,
  }))
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  // Scoped complaints strictly for ward member (never falls back to all wards!)
  const wardScopedComplaints = lockedWardNum >= 1
    ? complaints.filter((c) => c.ward === lockedWardNum)
    : [];

  const sarpanchFiltered = useMemo(() => {
    const q = sSearch.trim().toLowerCase();
    return complaints.filter((c) => {
      if (sFilterWard > 0 && c.ward !== sFilterWard) return false;
      if (sFilterCat !== 'all' && c.category !== sFilterCat) return false;
      if (sFilterPriority !== 'all' && c.priority !== sFilterPriority) return false;
      if (sFilterStatus !== 'all' && c.status !== sFilterStatus) return false;
      if (q) {
        return (
          c.complaintId.toLowerCase().includes(q) ||
          c.descriptionTe.toLowerCase().includes(q) ||
          c.descriptionEn.toLowerCase().includes(q) ||
          (c.assignedStaffName || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [complaints, sFilterWard, sFilterCat, sFilterPriority, sFilterStatus, sSearch]);

  const sTotalPages = Math.max(1, Math.ceil(sarpanchFiltered.length / SARPANCH_PAGE_SIZE));
  const sSafePage = Math.min(sPage, sTotalPages);
  const sPagedComplaints = sarpanchFiltered.slice(
    (sSafePage - 1) * SARPANCH_PAGE_SIZE,
    sSafePage * SARPANCH_PAGE_SIZE
  );

  const wardPerformanceRows = useMemo(() => {
    return wards.map((w) => {
      const list = complaints.filter((c) => c.ward === w.id);
      const resCount = list.filter((c) => c.status === 'Resolved' || c.status === 'Closed').length;
      const pendCount = list.filter((c) => !['Resolved', 'Closed', 'Rejected'].includes(c.status)).length;
      const overCount = list.filter((c) => isComplaintOverdue(c) || c.escalated).length;
      const rate = list.length > 0 ? Math.round((resCount / list.length) * 100) : 0;
      const rep = getOfficialWardMember(w.id, representatives);
      return {
        ward: w.id,
        memberName: rep ? (isTe ? rep.fullNameTe : rep.fullName) : isTe ? w.memberTe || w.member : w.member,
        total: list.length,
        resolved: resCount,
        pending: pendCount,
        overdue: overCount,
        rate,
      };
    });
  }, [wards, complaints, representatives, isTe]);

  const allowedDashTabs: Array<{ key: DashTab; labelTe: string; labelEn: string; route: TabId; Icon: typeof BarChart3 }> = [
    ...(tab === 'development' || isAdmin
      ? [{ key: 'development' as DashTab, labelTe: 'గ్రామాభివృద్ధి గణాంకాలు', labelEn: 'Village Development', route: 'dashboard' as TabId, Icon: BarChart3 }]
      : []),
    ...(isWardMember || isAdmin
      ? [{ key: 'ward' as DashTab, labelTe: 'వార్డు సభ్యుడు', labelEn: 'Ward Member', route: 'ward' as TabId, Icon: Users }]
      : []),
    ...(isOfficial
      ? [{ key: 'sarpanch' as DashTab, labelTe: 'సర్పంచ్ / కార్యదర్శి', labelEn: 'Sarpanch / Secretary', route: 'sarpanch' as TabId, Icon: AlertTriangle }]
      : []),
    ...(isAdmin
      ? [{ key: 'admin' as DashTab, labelTe: 'అడ్మినిస్ట్రేటర్', labelEn: 'Administrator', route: 'admin' as TabId, Icon: Shield }]
      : []),
  ];

  const handleSaveStatusUpdate = async () => {
    if (!selected) return;
    const hasAfterProof = Boolean(selected.afterPhotoUrl || selected.afterPhotoMediaId || afterPhotoFile);
    if (nextStatus === 'Resolved' && !hasAfterProof) {
      onToast(
        isTe
          ? 'ఫిర్యాదును "పరిష్కారమైంది (Resolved)" గా మార్చడానికి పని పూర్తయిన ఫోటో (After Photo) తప్పనిసరి.'
          : 'Please upload an After-Work photo before marking this complaint as Resolved.',
        'error'
      );
      return;
    }
    if (!user) return;
    setUpdating(true);
    try {
      let afterPhotoMediaId: string | undefined;
      let afterPhotoUrl: string | undefined;
      if (afterPhotoFile) {
        const up = await uploadMediaFile(afterPhotoFile, afterPhotoFile.name, 'image');
        afterPhotoMediaId = up.mediaId;
        afterPhotoUrl = up.storageBackend === 'firebase' ? up.url : undefined;
      }
      await updateComplaintStatus({
        complaint: selected,
        actor: user,
        newStatus: nextStatus,
        noteTe: noteText.trim() || `స్థితి ${getStatusLabel(nextStatus, 'te')} గా మార్చబడింది.`,
        noteEn: noteText.trim() || `Status changed to ${nextStatus}.`,
        assignedStaffName: staffName.trim() || undefined,
        rejectionReason: nextStatus === 'Rejected' ? rejectReason.trim() : undefined,
        afterPhotoMediaId,
        afterPhotoUrl,
      });
      onToast(isTe ? 'ఫిర్యాదు స్థితి నవీకరించబడింది!' : 'Complaint status updated!', 'success');
      setSelected(null);
      setNoteText('');
      setAfterPhotoFile(null);
      setRejectReason('');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setUpdating(false);
    }
  };

  const handleSavePriorityOverride = async () => {
    if (!priorityTarget) return;
    if (!priorityReason.trim()) {
      onToast(
        isTe ? 'దయచేసి ప్రాధాన్యత మార్పుకు కారణం రాయండి.' : 'Please provide a reason for overriding priority.',
        'error'
      );
      return;
    }
    if (!user) return;
    try {
      await overrideComplaintPriority({
        complaint: priorityTarget,
        actor: user,
        newPriority,
        reason: priorityReason.trim(),
      });
      onToast(
        isTe
          ? `${priorityTarget.complaintId} ప్రాధాన్యత ${newPriority} గా మార్చబడింది (ఆడిట్ లాగ్ సేవ్ అయింది).`
          : `${priorityTarget.complaintId} priority updated to ${newPriority} (logged to audit).`,
        'success'
      );
      setPriorityTarget(null);
      setPriorityReason('');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Priority update failed.', 'error');
    }
  };

  const handleEscalate = async (c: SmartComplaint) => {
    if (!user) return;
    setEscalatingId(c.complaintId);
    try {
      await escalateComplaint(
        c,
        user,
        isTe ? 'గడువు ముగిసినా సమస్య పరిష్కారం కాలేదు — సర్పంచ్ సమీక్ష కోసం పంపబడింది.' : 'Escalated to Sarpanch for urgent review.'
      );
      onToast(isTe ? 'సర్పంచ్‌కు ఎస్కలేషన్ పంపబడింది.' : 'Escalated to Sarpanch.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Escalation failed.', 'error');
    } finally {
      setEscalatingId(null);
    }
  };

  const handleSaveReassign = async () => {
    if (!reassignTarget || !user) return;
    setReassigning(true);
    try {
      await reassignComplaintWard({
        complaint: reassignTarget,
        actor: user,
        newWard: reassignWard,
        wardList: wards,
        assignedStaffName: reassignStaff.trim() || undefined,
        reason: reassignReason.trim() || undefined,
      });
      onToast(
        isTe
          ? `${reassignTarget.complaintId} వార్డు ${reassignWard} కు బదిలీ అయింది.`
          : `${reassignTarget.complaintId} reassigned to Ward ${reassignWard}.`,
        'success'
      );
      setReassignTarget(null);
      setReassignStaff('');
      setReassignReason('');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Reassignment failed.', 'error');
    } finally {
      setReassigning(false);
    }
  };

  const handleConfirmUserAction = async () => {
    if (!pendingUserAction || !user || !isAdmin) return;
    setSavingUserAction(true);
    try {
      if (pendingUserAction.kind === 'role') {
        await adminUpdateUserRole(
          pendingUserAction.target.uid,
          pendingUserAction.nextRole,
          pendingUserAction.nextWard,
          user.uid,
          user.role
        );
        setAllUsers((prev) =>
          prev.map((x) =>
            x.uid === pendingUserAction.target.uid
              ? { ...x, role: pendingUserAction.nextRole, ward: pendingUserAction.nextWard }
              : x
          )
        );
        onToast(
          isTe
            ? `${pendingUserAction.target.displayName} పాత్ర నవీకరించబడింది.`
            : `Updated ${pendingUserAction.target.displayName}'s role/ward.`,
          'success'
        );
      } else {
        await adminSetUserActive(
          pendingUserAction.target.uid,
          pendingUserAction.nextActive,
          user.uid,
          user.role
        );
        setAllUsers((prev) =>
          prev.map((x) =>
            x.uid === pendingUserAction.target.uid
              ? { ...x, isActive: pendingUserAction.nextActive }
              : x
          )
        );
        onToast(
          pendingUserAction.nextActive
            ? isTe ? 'ఖాతా తిరిగి యాక్టివేట్ చేయబడింది.' : 'Account reactivated.'
            : isTe ? 'ఖాతా నిష్క్రియం చేయబడింది.' : 'Account deactivated.',
          'success'
        );
      }
      setPendingUserAction(null);
      getRecentAuditLogs().then(setAuditLogs).catch(() => undefined);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'User update failed.', 'error');
    } finally {
      setSavingUserAction(false);
    }
  };

  const handleSendUserReset = async (target: SmartUserProfile) => {
    try {
      const targetEmail = await adminGetUserEmail(target.uid);
      if (!targetEmail) {
        onToast(
          isTe
            ? `${target.displayName} ఖాతాకు నమోదైన ఇమెయిల్ లేదు (ఫోన్ OTP ఖాతా కావచ్చు).`
            : `No email address is registered for ${target.displayName} (likely a Phone OTP account).`,
          'info'
        );
        return;
      }
      await sendPasswordReset(targetEmail);
      onToast(
        isTe
          ? `పాస్‌వర్డ్ రీసెట్ లింక్ ${targetEmail} కు పంపబడింది.`
          : `Password reset email sent to ${targetEmail}.`,
        'success'
      );
    } catch (err) {
      const formatted = formatFirebaseEmailAuthError(err, lang);
      onToast(formatted.message, 'error');
    }
  };

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#162E21]">
            {isTe ? 'స్మార్ట్ గ్రామ పంచాయతీ డ్యాష్‌బోర్డులు' : 'Smart Gram Panchayat Dashboards'}
          </h1>
          <p className="text-xs sm:text-sm text-[#455B50]">
            {isTe
              ? 'గ్రామాభివృద్ధి గణాంకాలు, వార్డు సభ్యుడు, సర్పంచ్ మరియు అడ్మిన్ నియంత్రణ కేంద్రం'
              : 'Village development analytics, Ward Member workspace, Sarpanch monitor, and Admin console'}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {!user ? (
            <button
              type="button"
              onClick={onSignInGoogle}
              className="px-4 py-2 rounded-xl bg-[#1B6B3A] text-white text-xs font-bold cursor-pointer"
            >
              {isTe ? 'Google తో సైన్ ఇన్' : 'Sign in with Google'}
            </button>
          ) : (
            <div className="px-3.5 py-2 rounded-xl bg-[#EFF5EA] border border-[#CFE0C7] text-xs font-bold text-[#1B6B3A]">
              {user.displayName} • {user.role.toUpperCase()}
              {user.ward > 0 ? ` (W${user.ward})` : ''}
            </div>
          )}
          <button
            type="button"
            onClick={onOpenVoiceComplaint}
            className="px-4 py-2 rounded-xl bg-[#D97724] text-white text-xs font-bold cursor-pointer"
          >
            {isTe ? 'వాయిస్ ఫిర్యాదు' : 'Voice Complaint'}
          </button>
        </div>
      </div>

      {/* Role-Gated Workspace Tabs (shown only when role can switch across multiple workspaces) */}
      {allowedDashTabs.length > 1 && (
        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          {allowedDashTabs.map(({ key, labelTe, labelEn, route, Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setTab(key);
                if (onSwitchTab) onSwitchTab(route);
              }}
              className={`flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer border ${
                tab === key
                  ? 'bg-[#1B6B3A] text-white border-[#1B6B3A]'
                  : 'bg-white text-[#162E21] border-[#DFE3D5] hover:bg-[#EFF5EA]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{isTe ? labelTe : labelEn}</span>
            </button>
          ))}
        </div>
      )}

      {/* 1. Village Development Dashboard */}
      {tab === 'development' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              { labelTe: 'మొత్తం ఫిర్యాదులు', labelEn: 'Total Complaints', val: total, color: '#162E21' },
              { labelTe: 'పెండింగ్', labelEn: 'Pending', val: pending, color: '#D97724' },
              { labelTe: 'పరిష్కారమైనవి', labelEn: 'Resolved', val: resolved, color: '#1B6B3A' },
              { labelTe: 'గడువు ముగిసినవి', labelEn: 'Overdue', val: overdue.length, color: '#B91C1C' },
              { labelTe: 'సగటు సమయం', labelEn: 'Avg Resolution', val: `${avgResolutionHours}h`, color: '#223B38' },
            ].map((k) => (
              <div key={k.labelEn} className="bg-white rounded-2xl border border-[#DFE3D5] p-4 shadow-sm">
                <div className="text-[11px] font-semibold text-[#667B70]">
                  {isTe ? k.labelTe : k.labelEn}
                </div>
                <div className="text-2xl font-extrabold mt-1" style={{ color: k.color }}>
                  {k.val}
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Ward-wise Bar Chart */}
            <div className="bg-white rounded-2xl border border-[#DFE3D5] p-4 shadow-sm space-y-3">
              <h3 className="font-bold text-sm text-[#162E21]">
                {isTe ? 'వార్డుల వారీగా ఫిర్యాదులు' : 'Ward-Wise Complaint Statistics'}
              </h3>
              <div className="space-y-2.5 text-xs">
                {wardStats.map((ws) => {
                  const pct = total > 0 ? Math.round((ws.total / total) * 100) : 0;
                  return (
                    <div key={ws.ward} className="space-y-1">
                      <div className="flex justify-between font-semibold">
                        <span>{ws.name}</span>
                        <span className="text-[#455B50]">
                          {ws.resolved}/{ws.total} {isTe ? 'పరిష్కారం' : 'resolved'}
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-[#EEF2E8] overflow-hidden">
                        <div
                          className="h-full bg-[#1B6B3A] rounded-full transition-all"
                          style={{ width: `${Math.max(pct, ws.total > 0 ? 8 : 0)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Most Common Village Problems */}
            <div className="bg-white rounded-2xl border border-[#DFE3D5] p-4 shadow-sm space-y-3">
              <h3 className="font-bold text-sm text-[#162E21]">
                {isTe ? 'ప్రధాన గ్రామ సమస్యలు' : 'Most Common Village Problems'}
              </h3>
              {topCategories.length === 0 ? (
                <p className="text-xs text-[#667B70] py-6 text-center">
                  {isTe ? 'డేటా ఇంకా లేదు.' : 'No complaint categories recorded yet.'}
                </p>
              ) : (
                <div className="space-y-2.5 text-xs">
                  {topCategories.map((cat) => {
                    const pct = total > 0 ? Math.round((cat.count / total) * 100) : 0;
                    return (
                      <div key={cat.key} className="flex items-center gap-3">
                        <div className="w-36 truncate font-semibold text-[#162E21]">{cat.label}</div>
                        <div className="flex-1 h-2.5 rounded-full bg-[#FFF6EC] overflow-hidden">
                          <div className="h-full bg-[#D97724] rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                        <div className="w-8 text-right font-bold text-[#9A3412]">{cat.count}</div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. Ward Member Dashboard (strictly locked to user.ward for Ward Members) */}
      {tab === 'ward' && (
        <div className="space-y-4">
          {!isWardMember && !isAdmin ? (
            <div className="rounded-2xl bg-[#FFF6EC] border border-[#F0CFA6] p-6 text-center space-y-3 text-xs text-[#6B3A10]">
              <p className="font-semibold">
                {isTe
                  ? 'వార్డు సభ్యుల కన్సోల్‌ను యాక్సెస్ చేయడానికి కేటాయించిన వార్డు సభ్యుడి ఖాతాతో సైన్ ఇన్ చేయండి.'
                  : 'Sign in with an assigned Ward Member account to manage complaints strictly for your assigned ward.'}
              </p>
              {onRequestLogin && (
                <button
                  type="button"
                  onClick={onRequestLogin}
                  className="px-4 py-2 rounded-lg bg-[#1B6B3A] text-white font-bold cursor-pointer"
                >
                  {isTe ? 'వార్డు సభ్యుల లాగిన్' : 'Ward Member Sign In'}
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Official Ward Member Identity Banner */}
              {(() => {
                const activeWardNum = lockedWardNum >= 1 ? lockedWardNum : 1;
                const rep = getOfficialWardMember(activeWardNum, representatives);
                const wardMeta = wards.find((w) => w.id === activeWardNum);
                const wOpen = wardScopedComplaints.filter((c) => ['Submitted', 'Assigned', 'Acknowledged', 'Reopened'].includes(c.status)).length;
                const wInProg = wardScopedComplaints.filter((c) => ['In Progress', 'Work Started', 'Work In Progress'].includes(c.status)).length;
                const wEsc = wardScopedComplaints.filter((c) => c.status === 'Escalated' || c.escalated).length;
                const wRes = wardScopedComplaints.filter((c) => c.status === 'Resolved' || c.status === 'Closed').length;
                return (
                  <div className="space-y-3">
                    <div className="rounded-2xl bg-white border-2 border-[#356E78]/40 p-4 flex flex-wrap items-center justify-between gap-4 shadow-xs">
                      <div className="flex items-center gap-3.5">
                        {rep && (
                          <RepresentativeAvatar
                            src={rep.photoURL}
                            name={rep.fullName}
                            size="lg"
                            ringColor="#356E78"
                          />
                        )}
                        <div>
                          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#356E78]">
                            {isTe ? `${activeWardNum}వ వార్డు అధికారిక ప్రతినిధి` : `Official Ward ${activeWardNum} Representative`}
                          </div>
                          <div className="text-lg font-extrabold text-[#162E21]">
                            {rep ? (isTe ? rep.fullNameTe : rep.fullName) : isTe ? `వార్డు ${activeWardNum}` : `Ward ${activeWardNum}`}
                          </div>
                          <div className="text-xs text-[#455B50] font-medium">
                            {rep ? `${isTe ? rep.fullName : rep.fullNameTe} · ` : ''}
                            {isTe ? wardMeta?.te || '' : wardMeta?.name || ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        {isAdmin && !isWardMember && (
                          <select
                            aria-label="Inspect Ward"
                            value={officialInspectWard}
                            onChange={(e) => {
                              setOfficialInspectWard(Number(e.target.value));
                              setSelected(null);
                            }}
                            className="px-3 py-1.5 rounded-lg border border-[#356E78]/40 bg-white text-xs font-bold text-[#223B38]"
                          >
                            {[1, 2, 3, 4, 5, 6, 7, 8].map((w) => (
                              <option key={w} value={w}>
                                {isTe ? `వార్డు ${w} చూడండి` : `Inspect Ward ${w}`}
                              </option>
                            ))}
                          </select>
                        )}
                        {isOfficial && (
                          <button
                            type="button"
                            onClick={() => {
                              downloadComplaintsCsv(wardScopedComplaints, `knp_ward_${activeWardNum}_report.csv`);
                              onToast(isTe ? `వార్డు ${activeWardNum} నివేదిక CSV డౌన్‌లోడ్ అయింది.` : `Ward ${activeWardNum} CSV report downloaded.`, 'success');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EFF5EA] border border-[#CFE0C7] text-[#1B6B3A] text-xs font-bold cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>{isTe ? 'వార్డు CSV' : 'Export Ward CSV'}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Ward-Level Summary Strip */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div className="bg-white rounded-xl border border-[#DFE3D5] p-3">
                        <div className="text-[#667B70] font-semibold">{isTe ? 'కొత్త / ఓపెన్' : 'Open / Assigned'}</div>
                        <div className="text-xl font-extrabold text-[#162E21] mt-0.5">{wOpen}</div>
                      </div>
                      <div className="bg-white rounded-xl border border-[#DFE3D5] p-3">
                        <div className="text-[#667B70] font-semibold">{isTe ? 'పురోగతిలో' : 'In Progress'}</div>
                        <div className="text-xl font-extrabold text-[#356E78] mt-0.5">{wInProg}</div>
                      </div>
                      <div className="bg-white rounded-xl border border-[#F0CFA6] bg-[#FFF6EC]/40 p-3">
                        <div className="text-[#9A3412] font-semibold">{isTe ? 'ఎస్కలేటెడ్' : 'Escalated'}</div>
                        <div className="text-xl font-extrabold text-[#9A3412] mt-0.5">{wEsc}</div>
                      </div>
                      <div className="bg-white rounded-xl border border-[#CFE0C7] bg-[#EFF5EA]/40 p-3">
                        <div className="text-[#1B6B3A] font-semibold">{isTe ? 'పరిష్కారం / మూసివేత' : 'Resolved / Closed'}</div>
                        <div className="text-xl font-extrabold text-[#1B6B3A] mt-0.5">{wRes}</div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Two-Way Alerts from Sarpanch Inbox (live Firestore) */}
              {(() => {
                const viewWard = lockedWardNum >= 1 ? lockedWardNum : 1;
                const ackMap = new Map<string, FirestoreWardBroadcastAck>();
                for (const a of fsAcks) {
                  ackMap.set(a.id, a);
                }
                const visibleAlerts: WardInboxAlertDto[] = fsBroadcasts
                  .filter((b) => b.targetWards.includes(viewWard))
                  .map((b) => {
                    const ack = ackMap.get(makeBroadcastAckId(b.id, viewWard));
                    return {
                      logId: makeBroadcastAckId(b.id, viewWard),
                      broadcastId: b.id,
                      ward: viewWard,
                      title: b.title,
                      transcriptTe: b.transcriptTe,
                      translationEn: b.translationEn,
                      priority: b.priority,
                      isUrgent: b.isUrgent,
                      status: b.smsStatus || 'queued',
                      createdAt: b.createdAt,
                      acknowledgedAt: ack?.acknowledgedAt || null,
                      acknowledgedBy: ack?.acknowledgedByName,
                      ackNote: ack?.ackNote,
                    };
                  });

                return (
                  <div className="bg-white rounded-2xl border border-[#DFE3D5] overflow-hidden">
                    <div className="px-4 py-3 bg-[#FAF9F3] border-b border-[#DFE3D5] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-bold text-sm text-[#162E21]">
                        <Megaphone className="w-4 h-4 text-[#D97724]" />
                        <span>
                          {isTe
                            ? `సర్పంచ్ నుండి వార్డు ${viewWard} అలర్ట్‌లు (${visibleAlerts.length})`
                            : `Alerts from Sarpanch — Ward ${viewWard} (${visibleAlerts.length})`}
                        </span>
                      </div>
                      <span className="text-[11px] font-bold text-[#1B6B3A]">
                        {visibleAlerts.filter((a) => Boolean(a.acknowledgedAt)).length}/{visibleAlerts.length}{' '}
                        {isTe ? 'నిర్ధారించబడ్డాయి' : 'Confirmed'}
                      </span>
                    </div>

                    {loadingAlerts ? (
                      <div className="p-4 text-xs text-[#667B70]">
                        {isTe ? 'అలర్ట్‌లు లోడ్ అవుతున్నాయి...' : 'Loading alerts...'}
                      </div>
                    ) : visibleAlerts.length === 0 ? (
                      <div className="p-4 text-xs text-[#667B70]">
                        {isTe
                          ? 'ప్రస్తుతం సర్పంచ్ నుండి కొత్త బ్రాడ్‌కాస్ట్ అలర్ట్‌లు లేవు.'
                          : 'No broadcast alerts from Sarpanch for this ward yet.'}
                      </div>
                    ) : (
                      <div className="divide-y divide-[#EBEEE4]">
                        {visibleAlerts.map((a) => (
                          <div key={a.broadcastId} className="p-4 text-xs space-y-2.5">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="space-y-1 flex-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono font-bold text-[#1B6B3A]">{a.broadcastId}</span>
                                  <span className="font-bold text-[#162E21]">{a.title}</span>
                                  {a.isUrgent && (
                                    <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold">
                                      {isTe ? 'అత్యవసరం' : 'URGENT'}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[#162E21] text-sm font-medium leading-snug">
                                  {a.transcriptTe}
                                </p>
                                {a.translationEn && (
                                  <p className="text-[#455B50] text-[11px]">{a.translationEn}</p>
                                )}
                              </div>
                              {a.acknowledgedAt ? (
                                <div className="px-3 py-1.5 rounded-xl bg-[#EFF5EA] border border-[#CFE0C7] text-[#1B6B3A] text-[11px] font-bold shrink-0">
                                  ✓ {isTe ? 'చూశారు / చర్య తీసుకుంటున్నారు' : 'Seen / Acting'}
                                  {a.ackNote && (
                                    <div className="font-normal text-[#2E4237] mt-0.5">“{a.ackNote}”</div>
                                  )}
                                </div>
                              ) : (
                                (isWardMember || isAdmin) && (
                                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                                    <input
                                      type="text"
                                      maxLength={140}
                                      value={ackNotes[a.broadcastId] || ''}
                                      onChange={(e) =>
                                        setAckNotes((prev) => ({
                                          ...prev,
                                          [a.broadcastId]: e.target.value,
                                        }))
                                      }
                                      placeholder={isTe ? 'చిన్న గమనిక (ఐచ్ఛికం)...' : 'Short reply note (optional)...'}
                                      className="px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] text-xs bg-white min-w-[170px]"
                                    />
                                    <button
                                      type="button"
                                      disabled={ackingId === a.broadcastId}
                                      onClick={() => void handleAcknowledgeAlert(a)}
                                      className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-[#1B6B3A] hover:bg-[#14532D] text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      <span>
                                        {ackingId === a.broadcastId
                                          ? isTe ? 'పంపుతోంది...' : 'Sending...'
                                          : isTe ? 'నిర్ధారించండి' : 'Acknowledge'}
                                      </span>
                                    </button>
                                  </div>
                                )
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-3">
                  <h3 className="font-bold text-sm text-[#162E21]">
                    {isTe
                      ? `వార్డు ${lockedWardNum} ఫిర్యాదులు (${wardScopedComplaints.length})`
                      : `Ward ${lockedWardNum} Assigned Complaints (${wardScopedComplaints.length})`}
                  </h3>
                  {wardScopedComplaints.length === 0 ? (
                    <div className="bg-white rounded-2xl border border-[#DFE3D5] p-6 text-center text-xs text-[#667B70]">
                      {isTe ? 'ఈ వార్డులో ప్రస్తుతం ఫిర్యాదులు లేవు.' : 'No complaints assigned to this ward yet.'}
                    </div>
                  ) : (
                    wardScopedComplaints.map((c) => {
                      const p = PRIORITY_META[c.priority] || PRIORITY_META.Medium;
                      return (
                        <div
                          key={c.complaintId}
                          onClick={() => {
                            setSelected(c);
                            setNextStatus(c.status);
                            setStaffName(c.assignedStaffName || '');
                          }}
                          className={`bg-white rounded-2xl border p-4 cursor-pointer transition-colors space-y-2 ${
                            selected?.complaintId === c.complaintId
                              ? 'border-[#1B6B3A] ring-2 ring-[#1B6B3A]/20'
                              : 'border-[#DFE3D5] hover:border-[#1B6B3A]'
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-mono font-bold text-[#1B6B3A]">{c.complaintId}</span>
                            <span
                              className="px-2 py-0.5 rounded border text-[10px] font-bold"
                              style={{ backgroundColor: p.bg, color: p.text, borderColor: p.border }}
                            >
                              {isTe ? p.labelTe : p.labelEn}
                            </span>
                          </div>
                          <div className="font-bold text-sm text-[#162E21]">
                            W{c.ward} • {getCategoryLabel(c.category, lang)}
                          </div>
                          <p className="text-xs text-[#455B50] line-clamp-2">
                            {isTe ? c.descriptionTe : c.descriptionEn}
                          </p>
                          <div className="text-[11px] font-semibold text-[#D97724]">
                            {getStatusLabel(c.status, lang)}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Action Panel */}
                <div className="bg-white rounded-2xl border border-[#DFE3D5] p-4 shadow-sm h-fit space-y-3">
                  {selected ? (
                    <>
                      <h3 className="font-bold text-sm text-[#162E21]">
                        {selected.complaintId} — {isTe ? `వార్డు ${selected.ward}` : `Ward ${selected.ward}`}
                      </h3>
                      {(selected.audioUrl || selected.audioMediaId) && (
                        <AudioPlayer
                          src={selected.audioUrl || `/api/media/${selected.audioMediaId}`}
                          label={isTe ? 'వాయిస్ ఫిర్యాదు వినండి' : 'Listen to Complaint'}
                        />
                      )}
                      {(selected.photoUrls?.length || selected.photoMediaIds?.length || selected.videoUrl || selected.videoMediaId) && (
                        <div className="flex gap-2 flex-wrap">
                          {(selected.photoUrls?.length
                            ? selected.photoUrls
                            : (selected.photoMediaIds || []).map((mid) => `/api/media/${mid}`)
                          ).map((src) => (
                            <a key={src} href={src} target="_blank" rel="noopener noreferrer">
                              <img
                                src={src}
                                alt="Citizen attachment"
                                className="w-16 h-16 rounded-lg object-cover border border-[#DFE3D5]"
                              />
                            </a>
                          ))}
                          {(selected.videoUrl || selected.videoMediaId) && (
                            <video
                              src={selected.videoUrl || `/api/media/${selected.videoMediaId}`}
                              controls
                              className="w-40 h-20 rounded-lg border border-[#DFE3D5] bg-black"
                            />
                          )}
                        </div>
                      )}
                      {(() => {
                        const allowedNext = user
                          ? Array.from(
                              new Set([
                                selected.status,
                                ...getAllowedNextStatuses(selected.status, user, selected.reporterUid, selected.ward),
                              ])
                            )
                          : COMPLAINT_STATUSES.map((s) => s.key);
                        return (
                          <div className="space-y-2.5 text-xs">
                            <div>
                              <label className="block font-semibold text-[#455B50] mb-1">
                                {isTe ? 'కొత్త స్థితి' : 'Update Status'}
                              </label>
                              <select
                                value={nextStatus}
                                onChange={(e) => setNextStatus(e.target.value as ComplaintStatus)}
                                className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
                              >
                                {allowedNext.map((sk) => (
                                  <option key={sk} value={sk}>
                                    {getStatusLabel(sk, lang)}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block font-semibold text-[#455B50] mb-1">
                                {isTe ? 'ఫీల్డ్ సిబ్బంది పేరు' : 'Assigned Field Staff'}
                              </label>
                              <input
                                type="text"
                                value={staffName}
                                onChange={(e) => setStaffName(e.target.value)}
                                placeholder={isTe ? 'ఉదా: రాము (ఎలక్ట్రీషియన్)' : 'e.g., Ramu (Electrician)'}
                                className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
                              />
                            </div>
                            <div>
                              <label className="block font-semibold text-[#455B50] mb-1">
                                {isTe ? 'నవీకరణ వివరణ' : 'Progress / Resolution Note'}
                              </label>
                              <textarea
                                rows={2}
                                value={noteText}
                                onChange={(e) => setNoteText(e.target.value)}
                                className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
                              />
                            </div>
                            {nextStatus === 'Rejected' && (
                              <div>
                                <label className="block font-semibold text-red-700 mb-1">
                                  {isTe ? 'తిరస్కరణ కారణం' : 'Rejection Reason'}
                                </label>
                                <input
                                  type="text"
                                  value={rejectReason}
                                  onChange={(e) => setRejectReason(e.target.value)}
                                  className="w-full px-3 py-2 rounded-lg border border-red-200"
                                />
                              </div>
                            )}
                            <label
                              className={`inline-flex items-center gap-1.5 font-bold cursor-pointer px-3 py-2 rounded-lg border-2 border-dashed w-full ${
                                nextStatus === 'Resolved' &&
                                !selected.afterPhotoUrl &&
                                !selected.afterPhotoMediaId &&
                                !afterPhotoFile
                                  ? 'border-[#D97724] bg-[#FFF6EC] text-[#9A3412]'
                                  : 'border-[#CFE0C7] bg-[#F4F9F0] text-[#1B6B3A]'
                              }`}
                            >
                              <ImagePlus className="w-4 h-4 shrink-0" />
                              <span>
                                {afterPhotoFile
                                  ? afterPhotoFile.name
                                  : nextStatus === 'Resolved'
                                    ? isTe ? 'పని పూర్తయిన ఫోటో (తప్పనిసరి) *' : 'After-Work Photo (Required for Resolved) *'
                                    : isTe ? 'పని పూర్తయిన ఫోటో (After Photo)' : 'Upload After-Work Photo'}
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => setAfterPhotoFile(e.target.files?.[0] || null)}
                              />
                            </label>
                            <div className="flex flex-col sm:flex-row gap-2">
                              <button
                                type="button"
                                disabled={updating || (!isWardMember && !isOfficial)}
                                onClick={handleSaveStatusUpdate}
                                className="flex-1 py-2.5 rounded-xl bg-[#1B6B3A] disabled:opacity-50 text-white font-bold flex items-center justify-center gap-2 cursor-pointer"
                              >
                                {updating ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                                <span>{isTe ? 'స్థితి సేవ్ చేయండి' : 'Save Status Update'}</span>
                              </button>
                              {!['Resolved', 'Closed', 'Rejected', 'Escalated'].includes(selected.status) && (
                                <button
                                  type="button"
                                  disabled={escalatingId === selected.complaintId}
                                  onClick={() => handleEscalate(selected)}
                                  className="px-3.5 py-2.5 rounded-xl bg-[#FFF6EC] border border-[#F0CFA6] text-[#9A3412] font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                                >
                                  <AlertTriangle className="w-4 h-4" />
                                  <span>{isTe ? 'సర్పంచ్‌కు ఎస్కలేట్' : 'Escalate'}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </>
                  ) : (
                    <p className="text-xs text-[#667B70] text-center py-8">
                      {isTe ? 'నవీకరించడానికి ఏదైనా ఫిర్యాదును ఎంచుకోండి.' : 'Select a complaint on the left to update status or assign staff.'}
                    </p>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* 3. Sarpanch / Secretary Dashboard (Village-wide monitoring, NO Admin config) */}
      {tab === 'sarpanch' && isOfficial && (
        <div className="space-y-4">
          {/* Official Sarpanch Identity Header */}
          {(() => {
            const sarpanchInfo = getOfficialSarpanch(representatives);
            return (
              <div className="rounded-2xl bg-white border-2 border-[#D97724]/45 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-xs">
                <div className="flex items-center gap-4">
                  <RepresentativeAvatar
                    src={sarpanchInfo.photoURL}
                    name={sarpanchInfo.fullName}
                    size="xl"
                    ringColor="#D97724"
                    className="w-20 h-20 border-[3px]"
                  />
                  <div>
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#9A3412]">
                      {user?.role === 'secretary'
                        ? isTe
                          ? 'పంచాయతీ కార్యదర్శి · పర్యవేక్షణ కేంద్రం'
                          : 'Panchayat Secretary · Central Governance Panel'
                        : isTe
                          ? 'గ్రామ సర్పంచ్ · Sarpanch Dashboard'
                          : 'Sarpanch, Kokanarayanapalem Gram Panchayat'}
                    </div>
                    <h3 className="text-xl font-extrabold text-[#162E21] mt-0.5">
                      {isTe ? sarpanchInfo.fullNameTe : sarpanchInfo.fullName}
                    </h3>
                    <div className="text-xs text-[#455B50] font-medium">
                      {isTe ? sarpanchInfo.fullName : sarpanchInfo.fullNameTe} · {isTe ? `${VILLAGE_LOCATION.mandalTe}, ${VILLAGE_LOCATION.districtTe}` : `${VILLAGE_LOCATION.mandal}, ${VILLAGE_LOCATION.district}`}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-3 py-1 rounded-full bg-[#FFF6EC] border border-[#F0CFA6] text-[#9A3412] text-xs font-extrabold">
                    {isTe ? 'అన్ని 8 వార్డులు' : 'All 8 Wards'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      downloadComplaintsCsv(sarpanchFiltered, 'knp_village_complaints_report.csv');
                      onToast(isTe ? 'గ్రామ నివేదిక CSV డౌన్‌లోడ్ అయింది.' : 'Village complaint CSV exported.', 'success');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EFF5EA] border border-[#CFE0C7] text-[#1B6B3A] text-xs font-bold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isTe ? 'గ్రామ CSV నివేదిక' : 'Export Village CSV'}</span>
                  </button>
                </div>
              </div>
            );
          })()}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-2xl bg-red-50 border border-red-200 p-4">
              <div className="text-xs font-semibold text-red-700">
                {isTe ? 'అత్యవసర ఫిర్యాదులు' : 'Active Emergency Alerts'}
              </div>
              <div className="text-2xl font-extrabold text-red-700 mt-1">{emergencyOpen}</div>
            </div>
            <div className="rounded-2xl bg-[#FFF6EC] border border-[#F0CFA6] p-4">
              <div className="text-xs font-semibold text-[#9A3412]">
                {isTe ? 'గడువు ముగిసిన ఫిర్యాదులు' : 'Overdue / Escalated'}
              </div>
              <div className="text-2xl font-extrabold text-[#9A3412] mt-1">{overdue.length}</div>
            </div>
            <div className="rounded-2xl bg-[#EFF5EA] border border-[#CFE0C7] p-4">
              <div className="text-xs font-semibold text-[#1B6B3A]">
                {isTe ? 'పరిష్కార శాతం' : 'Resolution Rate'}
              </div>
              <div className="text-2xl font-extrabold text-[#1B6B3A] mt-1">
                {total > 0 ? Math.round((resolved / total) * 100) : 0}%
              </div>
            </div>
          </div>

          {isSarpanchOrAdmin && user && (
            <SarpanchBroadcastPanel
              lang={lang}
              wards={wards}
              senderName={user.displayName || 'Sarpanch'}
              actor={user}
              twilioConfigured={Boolean(channels?.sms?.configured)}
              whatsappConfigured={Boolean(channels?.whatsapp?.configured)}
              onToast={onToast}
            />
          )}

          {/* Ward Member Performance Table */}
          <div className="bg-white rounded-2xl border border-[#DFE3D5] overflow-hidden">
            <div className="px-4 py-3 bg-[#FAF9F3] border-b border-[#DFE3D5] font-bold text-sm text-[#162E21]">
              {isTe ? 'వార్డు సభ్యుల పనితీరు సారాంశం' : 'Ward Member Performance Overview'}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#FAF9F3]/70 text-[#455B50] border-b border-[#EBEEE4]">
                  <tr>
                    <th className="px-3.5 py-2 font-bold">{isTe ? 'వార్డు' : 'Ward'}</th>
                    <th className="px-3.5 py-2 font-bold">{isTe ? 'సభ్యుడు' : 'Member'}</th>
                    <th className="px-3.5 py-2 font-bold text-right">{isTe ? 'మొత్తం' : 'Total'}</th>
                    <th className="px-3.5 py-2 font-bold text-right">{isTe ? 'పరిష్కారం' : 'Resolved'}</th>
                    <th className="px-3.5 py-2 font-bold text-right">{isTe ? 'పెండింగ్' : 'Pending'}</th>
                    <th className="px-3.5 py-2 font-bold text-right">{isTe ? 'గడువు' : 'Overdue'}</th>
                    <th className="px-3.5 py-2 font-bold text-right">{isTe ? 'రేటు' : 'Rate'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2E8]">
                  {wardPerformanceRows.map((row) => (
                    <tr key={row.ward} className="hover:bg-[#FAF9F3]">
                      <td className="px-3.5 py-2 font-bold text-[#162E21]">W{row.ward}</td>
                      <td className="px-3.5 py-2 text-[#455B50]">{row.memberName}</td>
                      <td className="px-3.5 py-2 text-right font-semibold">{row.total}</td>
                      <td className="px-3.5 py-2 text-right font-bold text-[#1B6B3A]">{row.resolved}</td>
                      <td className="px-3.5 py-2 text-right font-semibold text-[#D97724]">{row.pending}</td>
                      <td className="px-3.5 py-2 text-right font-bold text-red-700">{row.overdue}</td>
                      <td className="px-3.5 py-2 text-right font-bold">{row.rate}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#DFE3D5] overflow-hidden">
            <div className="px-4 py-3 bg-[#FAF9F3] border-b border-[#DFE3D5] font-bold text-sm text-[#162E21] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#D97724]" />
                <span>
                  {isTe
                    ? `అన్ని వార్డుల పర్యవేక్షణ (${sarpanchFiltered.length})`
                    : isSarpanchOrAdmin
                      ? `Central Monitor & Reassignment Queue (${sarpanchFiltered.length})`
                      : `Central Complaint Monitor (${sarpanchFiltered.length})`}
                </span>
              </div>
              {isOfficial && onRunSlaSweep && (
                <button
                  type="button"
                  disabled={sweepingSla}
                  onClick={async () => {
                    setSweepingSla(true);
                    try {
                      const n = await onRunSlaSweep();
                      onToast(
                        isTe
                          ? `SLA తనిఖీ పూర్తయింది: ${n} ఫిర్యాదులు ఎస్కలేట్ చేయబడ్డాయి.`
                          : `SLA check complete: ${n} overdue complaint(s) escalated.`,
                        'success'
                      );
                    } finally {
                      setSweepingSla(false);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#223B38] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {sweepingSla
                    ? isTe ? 'తనిఖీ జరుగుతోంది...' : 'Checking SLA...'
                    : isTe ? 'ఆటో SLA తనిఖీ నడపండి' : 'Run Auto SLA Check'}
                </button>
              )}
            </div>

            {/* Multi-Filter Bar */}
            <div className="p-3 bg-[#FAF9F3]/60 border-b border-[#EBEEE4] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 text-xs">
              <div className="relative lg:col-span-2">
                <Search className="w-3.5 h-3.5 text-[#667B70] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={sSearch}
                  onChange={(e) => {
                    setSSearch(e.target.value);
                    setSPage(1);
                  }}
                  placeholder={isTe ? 'ID, వివరణ లేదా సిబ్బంది వెతకండి...' : 'Search ID, description, or staff...'}
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-white"
                />
              </div>
              <select
                value={sFilterWard}
                onChange={(e) => {
                  setSFilterWard(Number(e.target.value));
                  setSPage(1);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-white"
              >
                <option value={0}>{isTe ? 'అన్ని వార్డులు' : 'All Wards'}</option>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((w) => (
                  <option key={w} value={w}>{isTe ? `వార్డు ${w}` : `Ward ${w}`}</option>
                ))}
              </select>
              <select
                value={sFilterCat}
                onChange={(e) => {
                  setSFilterCat(e.target.value);
                  setSPage(1);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-white"
              >
                <option value="all">{isTe ? 'అన్ని వర్గాలు' : 'All Categories'}</option>
                {COMPLAINT_CATEGORIES.map((cat) => (
                  <option key={cat.key} value={cat.key}>{isTe ? cat.labelTe : cat.labelEn}</option>
                ))}
              </select>
              <select
                value={sFilterPriority}
                onChange={(e) => {
                  setSFilterPriority(e.target.value);
                  setSPage(1);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-white"
              >
                <option value="all">{isTe ? 'అన్ని ప్రాధాన్యతలు' : 'All Priorities'}</option>
                <option value="Emergency">Emergency</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
              <select
                value={sFilterStatus}
                onChange={(e) => {
                  setSFilterStatus(e.target.value);
                  setSPage(1);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-white"
              >
                <option value="all">{isTe ? 'అన్ని స్థితులు' : 'All Statuses'}</option>
                {COMPLAINT_STATUSES.map((s) => (
                  <option key={s.key} value={s.key}>{isTe ? s.labelTe : s.labelEn}</option>
                ))}
              </select>
            </div>

            {priorityTarget && (
              <div className="p-4 bg-[#FFF6EC] border-b border-[#F0CFA6] space-y-2.5 text-xs">
                <div className="font-bold text-[#9A3412]">
                  {isTe
                    ? `ప్రాధాన్యత మార్పు / నకిలీ అత్యవసర తగ్గింపు: ${priorityTarget.complaintId}`
                    : `Override Priority / Downgrade False Emergency: ${priorityTarget.complaintId}`}
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value as ComplaintPriority)}
                    className="px-3 py-2 rounded-lg border border-[#F0CFA6] bg-white"
                  >
                    <option value="Emergency">Emergency (6h SLA)</option>
                    <option value="High">High (24h SLA)</option>
                    <option value="Medium">Medium (72h SLA)</option>
                    <option value="Low">Low (120h SLA)</option>
                  </select>
                  <input
                    type="text"
                    value={priorityReason}
                    onChange={(e) => setPriorityReason(e.target.value)}
                    placeholder={isTe ? 'కారణం (ఆడిట్ లాగ్‌లో నమోదవుతుంది)...' : 'Reason (logged in audit history)...'}
                    className="flex-1 px-3 py-2 rounded-lg border border-[#F0CFA6] bg-white"
                  />
                  <button
                    type="button"
                    onClick={handleSavePriorityOverride}
                    className="px-4 py-2 rounded-lg bg-[#1B6B3A] text-white font-bold cursor-pointer"
                  >
                    {isTe ? 'మార్చు' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPriorityTarget(null)}
                    className="px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white font-semibold cursor-pointer"
                  >
                    {isTe ? 'రద్దు' : 'Cancel'}
                  </button>
                </div>
              </div>
            )}

            <div className="divide-y divide-[#EEF2E8]">
              {sPagedComplaints.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#667B70]">
                  {isTe ? 'ఫిల్టర్‌లకు సరిపోయే ఫిర్యాదులు లేవు.' : 'No complaints match your current filters.'}
                </div>
              ) : (
                sPagedComplaints.map((c) => {
                  const over = isComplaintOverdue(c);
                  return (
                    <div key={c.complaintId} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold text-[#162E21] flex items-center gap-1.5 flex-wrap">
                          <span>{c.complaintId} • W{c.ward} • {getCategoryLabel(c.category, lang)}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#FAF9F3] border border-[#DFE3D5] text-[#455B50]">
                            {c.priority}
                          </span>
                        </div>
                        <div className="text-[#455B50] line-clamp-1">
                          {isTe ? c.descriptionTe : c.descriptionEn}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        <span className="px-2.5 py-1 rounded-lg bg-[#EFF5EA] text-[#1B6B3A] font-bold">
                          {getStatusLabel(c.status, lang)}
                        </span>
                        {isOfficial && !['Resolved', 'Closed', 'Rejected'].includes(c.status) && (
                          <>
                            {isSarpanchOrAdmin && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReassignTarget(c);
                                  setReassignWard(c.ward);
                                  setReassignStaff(c.assignedStaffName || '');
                                  setReassignReason('');
                                }}
                                className="px-2.5 py-1 rounded-lg font-bold cursor-pointer border bg-[#E4EEF0] text-[#223B38] border-[#B7CCD1] hover:bg-[#D5E4E7]"
                              >
                                {isTe ? 'వార్డు మార్చు' : 'Reassign'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setPriorityTarget(c);
                                setNewPriority(c.priority === 'Emergency' ? 'Medium' : c.priority);
                                setPriorityReason('');
                              }}
                              className="px-2.5 py-1 rounded-lg font-bold cursor-pointer border bg-white text-[#223B38] border-[#DFE3D5] hover:border-[#1B6B3A]"
                            >
                              {isTe ? 'ప్రాధాన్యత మార్చు' : 'Priority'}
                            </button>
                            <button
                              type="button"
                              disabled={escalatingId === c.complaintId}
                              onClick={() => handleEscalate(c)}
                              className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer border disabled:opacity-50 ${
                                over || c.escalated
                                  ? 'bg-red-600 text-white border-red-600'
                                  : 'bg-[#FFF6EC] text-[#9A3412] border-[#F0CFA6]'
                              }`}
                            >
                              {isTe ? 'ఎస్కలేట్' : 'Escalate'}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {sTotalPages > 1 && (
              <div className="px-4 py-3 bg-[#FAF9F3] border-t border-[#DFE3D5] flex items-center justify-between text-xs">
                <span className="text-[#455B50]">
                  {isTe ? `పేజీ ${sSafePage} / ${sTotalPages}` : `Page ${sSafePage} of ${sTotalPages}`}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={sSafePage <= 1}
                    onClick={() => setSPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 rounded-lg border border-[#DFE3D5] bg-white font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {isTe ? 'మునుపటి' : 'Prev'}
                  </button>
                  <button
                    type="button"
                    disabled={sSafePage >= sTotalPages}
                    onClick={() => setSPage((p) => Math.min(sTotalPages, p + 1))}
                    className="px-3 py-1 rounded-lg border border-[#DFE3D5] bg-white font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {isTe ? 'తదుపరి' : 'Next'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. Administrator Dashboard (STRICTLY admin only) */}
      {tab === 'admin' && isAdmin && user && (
        <AdminCommandCenter
          lang={lang}
          user={user}
          wards={wards}
          representatives={representatives || []}
          complaints={complaints}
          beneficiaries={beneficiaries}
          existingLedgerIds={existingLedgerIds}
          financials={financials}
          works={works}
          meetingsCount={meetingsCount}
          schemeApplications={schemeApplications}
          wardPerformanceRows={wardPerformanceRows}
          allUsers={allUsers}
          setAllUsers={setAllUsers}
          auditLogs={auditLogs}
          setAuditLogs={setAuditLogs}
          channels={channels}
          loadingAdmin={loadingAdmin}
          migrating={migrating}
          onMigrateSeedToFirestore={
            onMigrateSeedToFirestore
              ? async () => {
                  setMigrating(true);
                  try {
                    return await onMigrateSeedToFirestore();
                  } finally {
                    setMigrating(false);
                  }
                }
              : undefined
          }
          onSwitchTab={onSwitchTab}
          onOpenQRPosters={onOpenQRPosters}
          onRequestUserAction={(action) => setPendingUserAction(action)}
          onSendUserReset={handleSendUserReset}
          onToast={onToast}
        />
      )}

      {/* Reassign Complaint Ward Modal (Sarpanch / Admin) */}
      <Modal
        open={Boolean(reassignTarget)}
        onClose={() => setReassignTarget(null)}
        title={isTe ? 'ఫిర్యాదు వార్డు / సిబ్బంది బదిలీ' : 'Reassign Complaint Ward & Staff'}
        subtitle={reassignTarget?.complaintId}
      >
        {reassignTarget && (
          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold text-[#455B50] mb-1">
                {isTe ? 'కొత్త వార్డు (1–8)' : 'Target Ward (1–8)'}
              </label>
              <select
                value={reassignWard}
                onChange={(e) => setReassignWard(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map((w) => {
                  const rep = getOfficialWardMember(w, representatives);
                  return (
                    <option key={w} value={w}>
                      Ward {w} — {rep ? (isTe ? rep.fullNameTe : rep.fullName) : `Ward ${w} Member`}
                    </option>
                  );
                })}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#455B50] mb-1">
                {isTe ? 'ఫీల్డ్ సిబ్బంది (ఐచ్ఛికం)' : 'Assigned Field Staff (Optional)'}
              </label>
              <input
                type="text"
                value={reassignStaff}
                onChange={(e) => setReassignStaff(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#455B50] mb-1">
                {isTe ? 'బదిలీ కారణం (ఐచ్ఛికం)' : 'Reassignment Reason (Optional)'}
              </label>
              <textarea
                rows={2}
                value={reassignReason}
                onChange={(e) => setReassignReason(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setReassignTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#DFE3D5] font-semibold cursor-pointer"
              >
                {isTe ? 'రద్దు' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={reassigning}
                onClick={handleSaveReassign}
                className="px-4 py-2 rounded-lg bg-[#1B6B3A] text-white font-bold cursor-pointer disabled:opacity-60"
              >
                {reassigning ? (isTe ? 'మారుతోంది...' : 'Saving...') : (isTe ? 'బదిలీ నిర్ధారించండి' : 'Confirm Reassign')}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Admin Sensitive Action Confirmation Modal */}
      <Modal
        open={Boolean(pendingUserAction)}
        onClose={() => setPendingUserAction(null)}
        title={isTe ? 'ఖాతా మార్పు నిర్ధారణ' : 'Confirm Account Change'}
      >
        {pendingUserAction && (
          <div className="space-y-4 text-xs text-[#455B50]">
            <p className="leading-relaxed">
              {pendingUserAction.kind === 'role'
                ? isTe
                  ? `${pendingUserAction.target.displayName} ఖాతాను "${pendingUserAction.nextRole}" (వార్డు ${pendingUserAction.nextWard || 'అన్నీ'}) కు మార్చాలా? ఇది ఆడిట్ లాగ్‌లో నమోదవుతుంది.`
                  : `Update ${pendingUserAction.target.displayName} to role "${pendingUserAction.nextRole}" (Ward ${pendingUserAction.nextWard || 'All'})? This change will be recorded in audit logs.`
                : pendingUserAction.nextActive
                  ? isTe
                    ? `${pendingUserAction.target.displayName} ఖాతాను తిరిగి యాక్టివేట్ చేయాలా?`
                    : `Reactivate account access for ${pendingUserAction.target.displayName}?`
                  : isTe
                    ? `${pendingUserAction.target.displayName} ఖాతాను నిష్క్రియం చేయాలా? వారు రక్షిత పేజీలను యాక్సెస్ చేయలేరు.`
                    : `Deactivate ${pendingUserAction.target.displayName}? They will immediately lose access to official consoles and protected APIs.`}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingUserAction(null)}
                className="px-4 py-2 rounded-lg border border-[#DFE3D5] font-semibold cursor-pointer"
              >
                {isTe ? 'రద్దు' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={savingUserAction}
                onClick={handleConfirmUserAction}
                className={`px-4 py-2 rounded-lg text-white font-bold cursor-pointer disabled:opacity-60 ${
                  pendingUserAction.kind === 'active' && !pendingUserAction.nextActive
                    ? 'bg-[#A62B22]'
                    : 'bg-[#1B6B3A]'
                }`}
              >
                {savingUserAction ? (isTe ? 'సేవ్ అవుతోంది...' : 'Saving...') : (isTe ? 'నిర్ధారించండి' : 'Confirm')}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
}
