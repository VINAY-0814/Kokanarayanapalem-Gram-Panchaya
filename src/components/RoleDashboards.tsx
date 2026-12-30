import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  ImagePlus,
  Loader2,
  Megaphone,
  Shield,
  Users,
} from 'lucide-react';
import type { Beneficiary, Lang, SessionRole, SmartUserRole, Ward } from '../types/portal';
import {
  adminUpdateUserRole,
  escalateComplaint,
  getAllUsersForAdmin,
  getRecentAuditLogs,
  isComplaintOverdue,
  overrideComplaintPriority,
  updateComplaintStatus,
  type SmartAuditLog,
  type SmartComplaint,
  type SmartUserProfile,
} from '../lib/firestoreService';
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
  acknowledgeBroadcastAlert,
  fetchNotificationChannels,
  fetchWardInboxBroadcasts,
  uploadMediaFile,
  type NotificationChannelInfo,
  type WardBroadcastOutcomeDto,
  type WardInboxAlertDto,
} from '../lib/smartApi';
import { compressImage } from '../utils/portalHelpers';
import { AdminNotificationsPanel } from './AdminNotificationsPanel';
import { AudioPlayer } from './AudioPlayer';
import { DataImportPanel } from './DataImportPanel';
import { PublicComplaintMap } from './PublicComplaintMap';
import { SarpanchBroadcastPanel } from './SarpanchBroadcastPanel';

interface RoleDashboardsProps {
  lang: Lang;
  wards: Ward[];
  complaints: SmartComplaint[];
  beneficiaries?: Beneficiary[];
  existingLedgerIds?: string[];
  user: SmartUserProfile | null;
  demoPreviewRole?: SessionRole | null;
  onDemoUpdateComplaint?: (complaintId: string, patch: Partial<SmartComplaint>) => void;
  onDemoImportBeneficiaries?: (items: Beneficiary[]) => void;
  onDemoImportLedger?: (entries: import('../types/portal').LedgerEntry[]) => void;
  onDemoVerifyBeneficiaries?: (ids: string[], status: 'Verified' | 'Pending Verification' | 'Flagged') => void;
  onSignInGoogle: () => Promise<void>;
  onOpenVoiceComplaint: () => void;
  onMigrateSeedToFirestore?: () => Promise<number>;
  onRunSlaSweep?: () => Promise<number>;
  onOpenQRPosters?: () => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

type DashTab = 'development' | 'ward' | 'sarpanch' | 'admin';

export function RoleDashboards({
  lang,
  wards,
  complaints,
  beneficiaries = [],
  existingLedgerIds = [],
  user,
  demoPreviewRole = null,
  onDemoUpdateComplaint,
  onDemoImportBeneficiaries,
  onDemoImportLedger,
  onDemoVerifyBeneficiaries,
  onSignInGoogle,
  onOpenVoiceComplaint,
  onMigrateSeedToFirestore,
  onRunSlaSweep,
  onOpenQRPosters,
  onToast,
}: RoleDashboardsProps) {
  const isTe = lang === 'te';
  const [tab, setTab] = useState<DashTab>(() => {
    if (demoPreviewRole?.type === 'sarpanch') return 'sarpanch';
    if (demoPreviewRole?.type === 'ward') return 'ward';
    return 'development';
  });
  const [selected, setSelected] = useState<SmartComplaint | null>(null);
  const [nextStatus, setNextStatus] = useState<ComplaintStatus>('Acknowledged');
  const [noteText, setNoteText] = useState('');
  const [staffName, setStaffName] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [afterPhotoFile, setAfterPhotoFile] = useState<File | null>(null);
  const [updating, setUpdating] = useState(false);
  const [priorityTarget, setPriorityTarget] = useState<SmartComplaint | null>(null);
  const [newPriority, setNewPriority] = useState<ComplaintPriority>('Medium');
  const [priorityReason, setPriorityReason] = useState('');
  const [migrating, setMigrating] = useState(false);
  const [sweepingSla, setSweepingSla] = useState(false);

  // Admin state
  const [allUsers, setAllUsers] = useState<SmartUserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<SmartAuditLog[]>([]);
  const [channels, setChannels] = useState<NotificationChannelInfo | null>(null);
  const [loadingAdmin, setLoadingAdmin] = useState(false);

  // Two-way Ward Member Alert Acknowledgment state
  const [wardAlerts, setWardAlerts] = useState<WardInboxAlertDto[]>([]);
  const [loadingAlerts, setLoadingAlerts] = useState(false);
  const [ackingId, setAckingId] = useState<string | null>(null);
  const [ackNotes, setAckNotes] = useState<Record<string, string>>({});
  const [demoBroadcasts, setDemoBroadcasts] = useState<WardBroadcastOutcomeDto[]>(() => {
    const nowIso = new Date().toISOString();
    const allIds = [1, 2, 3, 4, 5, 6, 7, 8];
    return [
      {
        broadcastId: 'DEMO-BCAST-001',
        createdAt: nowIso,
        title: 'Water Supply Alert',
        transcriptTe:
          'ఈరోజు సాయంత్రం 5 గంటలకు ట్యాంక్ మరమ్మతు కారణంగా తాగునీటి సరఫరా 2 గంటలు ఆలస్యమవుతుంది. మీ వార్డు ప్రజలకు వెంటనే తెలియజేయండి.',
        translationEn:
          'Drinking water supply will be delayed by 2 hours this evening due to tank repair. Please inform ward residents.',
        priority: 'High',
        isUrgent: false,
        targetWards: allIds,
        senderName: 'Sarpanch (Demo)',
        messageBody: '',
        recipients: allIds.map((wId) => ({
          logId: `DEMO-LOG-W${wId}`,
          ward: wId,
          wardNameEn: `Ward ${wId}`,
          wardNameTe: `వార్డు ${wId}`,
          recipientName: `Ward ${wId} Member`,
          maskedPhone: '••••',
          status: 'queued',
          providerStatus: 'demo_simulated',
          whatsappStatus: 'queued',
          acknowledgedAt: null,
        })),
        summary: { total: 8, sent: 0, queued: 8, delivered: 0, failed: 0, acknowledged: 0 },
        twilioConfigured: false,
        whatsappConfigured: false,
        isDemoSimulated: true,
      },
    ];
  });

  const isOfficial = user && ['admin', 'sarpanch', 'secretary'].includes(user.role);
  const isWardMember = user?.role === 'ward_member' && user.ward >= 1;
  const isDemoSandbox = !user && Boolean(demoPreviewRole);
  const isDemoWard = isDemoSandbox && demoPreviewRole?.type === 'ward' && Boolean(demoPreviewRole.ward);
  const isDemoSarpanch = isDemoSandbox && demoPreviewRole?.type === 'sarpanch';
  const effectiveWardNum = isWardMember
    ? user.ward
    : isDemoWard
      ? demoPreviewRole?.ward || 0
      : 0;

  useEffect(() => {
    if (!user && demoPreviewRole) {
      if (demoPreviewRole.type === 'sarpanch') setTab('sarpanch');
      else if (demoPreviewRole.type === 'ward') setTab('ward');
      else setTab('development');
    }
  }, [user, demoPreviewRole]);

  useEffect(() => {
    fetchNotificationChannels().then(setChannels).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (tab === 'admin' && isOfficial) {
      setLoadingAdmin(true);
      Promise.all([getAllUsersForAdmin(), getRecentAuditLogs()])
        .then(([u, l]) => {
          setAllUsers(u);
          setAuditLogs(l);
        })
        .catch(() => undefined)
        .finally(() => setLoadingAdmin(false));
    }
  }, [tab, isOfficial]);

  useEffect(() => {
    if (tab !== 'ward') return;
    if (!user || isDemoSandbox) return;
    if (!isWardMember && !isOfficial) return;
    const wNum = isWardMember ? user.ward : effectiveWardNum || 1;
    setLoadingAlerts(true);
    fetchWardInboxBroadcasts(wNum)
      .then(setWardAlerts)
      .catch(() => undefined)
      .finally(() => setLoadingAlerts(false));
  }, [tab, user, isDemoSandbox, isWardMember, isOfficial, effectiveWardNum]);

  const handleAcknowledgeAlert = async (alertItem: WardInboxAlertDto) => {
    const note = (ackNotes[alertItem.broadcastId] || '').trim();
    if (!user && isDemoSandbox) {
      const nowIso = new Date().toISOString();
      const actor = demoPreviewRole?.name || `Ward ${alertItem.ward} Member`;
      setDemoBroadcasts((prev) =>
        prev.map((b) => {
          if (b.broadcastId !== alertItem.broadcastId) return b;
          const nextRecipients = b.recipients.map((r) =>
            r.ward === alertItem.ward
              ? { ...r, acknowledgedAt: r.acknowledgedAt || nowIso, acknowledgedBy: actor, ackNote: note || undefined }
              : r
          );
          return {
            ...b,
            recipients: nextRecipients,
            summary: {
              ...b.summary,
              acknowledged: nextRecipients.filter((r) => Boolean(r.acknowledgedAt)).length,
            },
          };
        })
      );
      onToast(
        isTe ? 'డెమో సాండ్‌బాక్స్‌లో అలర్ట్ నిర్ధారించబడింది.' : 'Alert acknowledged in Demo Sandbox!',
        'success'
      );
      return;
    }

    setAckingId(alertItem.broadcastId);
    try {
      const updated = await acknowledgeBroadcastAlert({
        broadcastId: alertItem.broadcastId,
        ward: alertItem.ward,
        ackNote: note,
      });
      setWardAlerts((prev) =>
        prev.map((a) => (a.broadcastId === updated.broadcastId ? updated : a))
      );
      onToast(
        isTe ? 'సర్పంచ్‌కు మీ నిర్ధారణ పంపబడింది!' : 'Confirmation sent back to Sarpanch!',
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

  // Scoped complaints strictly for ward member (or ward preview)
  const wardScopedComplaints = effectiveWardNum >= 1
    ? complaints.filter((c) => c.ward === effectiveWardNum)
    : complaints;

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
    if (!user && isDemoSandbox) {
      let demoAfterUrl = selected.afterPhotoUrl;
      if (afterPhotoFile) {
        try {
          demoAfterUrl = await compressImage(afterPhotoFile, 800, 0.72);
        } catch {
          // ignore preview failure
        }
      }
      onDemoUpdateComplaint?.(selected.complaintId, {
        status: nextStatus,
        assignedStaffName: staffName.trim() || selected.assignedStaffName,
        resolutionNoteTe: noteText.trim() || `స్థితి ${getStatusLabel(nextStatus, 'te')} గా మార్చబడింది.`,
        resolutionNoteEn: noteText.trim() || `Status changed to ${nextStatus}.`,
        rejectionReason: nextStatus === 'Rejected' ? rejectReason.trim() : selected.rejectionReason,
        afterPhotoUrl: demoAfterUrl,
      });
      onToast(
        isTe
          ? 'డెమో సాండ్‌బాక్స్‌లో ఫిర్యాదు స్థితి మార్చబడింది (లైవ్ DB మార్చబడదు).'
          : 'Updated complaint status in Demo Sandbox (local only).',
        'success'
      );
      setSelected(null);
      setNoteText('');
      setAfterPhotoFile(null);
      setRejectReason('');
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
    if (!user && isDemoSandbox) {
      onDemoUpdateComplaint?.(priorityTarget.complaintId, { priority: newPriority });
      onToast(
        isTe
          ? `డెమో సాండ్‌బాక్స్‌లో ప్రాధాన్యత ${newPriority} గా మార్చబడింది.`
          : `Updated priority to ${newPriority} in Demo Sandbox.`,
        'success'
      );
      setPriorityTarget(null);
      setPriorityReason('');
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
    if (!user && isDemoSandbox) {
      onDemoUpdateComplaint?.(c.complaintId, {
        escalated: true,
        escalatedCount: (c.escalatedCount || 0) + 1,
        lastEscalatedMs: Date.now(),
      });
      onToast(
        isTe
          ? 'డెమో సాండ్‌బాక్స్‌లో రిమైండర్ ఎస్కలేషన్ నమోదైంది.'
          : 'Escalation simulated in Demo Sandbox (local only).',
        'success'
      );
      return;
    }
    if (!user) return;
    try {
      await escalateComplaint(
        c,
        user,
        isTe ? 'గడువు ముగిసినా సమస్య పరిష్కారం కాలేదు.' : 'Complaint exceeded resolution SLA period.'
      );
      onToast(isTe ? 'వార్డు సభ్యుడు & సర్పంచ్‌కు రిమైండర్ పంపబడింది.' : 'Escalated to Ward Member & Sarpanch.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Escalation failed.', 'error');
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

      {/* Role Switcher Tabs */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {(
          [
            { key: 'development', labelTe: 'గ్రామాభివృద్ధి గణాంకాలు', labelEn: 'Village Development', Icon: BarChart3 },
            { key: 'ward', labelTe: 'వార్డు సభ్యుడు', labelEn: 'Ward Member', Icon: Users },
            { key: 'sarpanch', labelTe: 'సర్పంచ్ / కార్యదర్శి', labelEn: 'Sarpanch / Staff', Icon: AlertTriangle },
            { key: 'admin', labelTe: 'అడ్మినిస్ట్రేటర్', labelEn: 'Administrator', Icon: Shield },
          ] as const
        ).map(({ key, labelTe, labelEn, Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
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

          <PublicComplaintMap lang={lang} complaints={complaints} viewer={user} />
        </div>
      )}

      {/* 2. Ward Member Dashboard */}
      {tab === 'ward' && (
        <div className="space-y-4">
          {isDemoWard ? (
            <div className="rounded-xl bg-[#E4EEF0] border border-[#B8D0D5] px-4 py-2.5 text-xs text-[#223B38] font-medium">
              {isTe
                ? `డెమో సాండ్‌బాక్స్: వార్డు ${effectiveWardNum} సభ్యుడి వీక్షణ (అన్ని ఫీచర్లు స్థానికంగా పనిచేస్తాయి). లైవ్ DB మార్పులు & నిజమైన SMS పంపబడవు.`
                : `Demo Sandbox: Interactive Ward ${effectiveWardNum} Member workspace (local only). Acknowledge Sarpanch alerts and update complaints safely without touching live data.`}
            </div>
          ) : !isWardMember && !isOfficial && (
            <div className="rounded-xl bg-[#FFF6EC] border border-[#F0CFA6] p-4 text-xs text-[#6B3A10]">
              {isTe
                ? 'వార్డు సభ్యుడి ఖాతాతో సైన్ ఇన్ చేసినప్పుడు కేవలం మీ వార్డు ఫిర్యాదులు మాత్రమే కనిపిస్తాయి మరియు స్థితి మార్చడానికి అనుమతి ఉంటుంది.'
                : 'Sign in with an assigned Ward Member account to manage only your ward complaints, update status, and attach before/after proof.'}
            </div>
          )}

          {/* Two-Way Alerts from Sarpanch Inbox */}
          {(() => {
            const viewWard = effectiveWardNum >= 1 ? effectiveWardNum : 1;
            const visibleAlerts: WardInboxAlertDto[] = isDemoSandbox
              ? demoBroadcasts
                  .filter((b) => b.targetWards.includes(viewWard))
                  .map((b) => {
                    const rec = b.recipients.find((r) => r.ward === viewWard);
                    return {
                      logId: rec?.logId || b.broadcastId,
                      broadcastId: b.broadcastId,
                      ward: viewWard,
                      title: b.title,
                      transcriptTe: b.transcriptTe,
                      translationEn: b.translationEn,
                      priority: b.priority,
                      isUrgent: b.isUrgent,
                      status: rec?.status || 'queued',
                      createdAt: b.createdAt,
                      acknowledgedAt: rec?.acknowledgedAt || null,
                      acknowledgedBy: rec?.acknowledgedBy,
                      ackNote: rec?.ackNote,
                    };
                  })
              : wardAlerts;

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
                            (isWardMember || isOfficial || isDemoWard || isDemoSarpanch) && (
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
                {effectiveWardNum >= 1
                  ? isTe ? `వార్డు ${effectiveWardNum} ఫిర్యాదులు (${wardScopedComplaints.length})` : `Ward ${effectiveWardNum} Assigned Complaints (${wardScopedComplaints.length})`
                  : isTe ? `వార్డుల ఫిర్యాదుల క్యూ (${wardScopedComplaints.length})` : `Ward Complaint Queue (${wardScopedComplaints.length})`}
              </h3>
              {wardScopedComplaints.map((c) => {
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
              })}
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
                        {COMPLAINT_STATUSES.map((s) => (
                          <option key={s.key} value={s.key}>
                            {isTe ? s.labelTe : s.labelEn}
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
                    <button
                      type="button"
                      disabled={updating || (!isWardMember && !isOfficial && !isDemoWard && !isDemoSarpanch)}
                      onClick={handleSaveStatusUpdate}
                      className="w-full py-2.5 rounded-xl bg-[#1B6B3A] disabled:opacity-50 text-white font-bold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {updating ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                      <span>
                        {isDemoWard || isDemoSarpanch
                          ? (isTe ? 'డెమోలో స్థితి సేవ్ చేయండి' : 'Save Status (Demo Sandbox)')
                          : (isTe ? 'స్థితి సేవ్ చేయండి' : 'Save Status Update')}
                      </span>
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-xs text-[#667B70] text-center py-8">
                  {isTe ? 'నవీకరించడానికి ఏదైనా ఫిర్యాదును ఎంచుకోండి.' : 'Select a complaint on the left to update status or assign staff.'}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. Sarpanch / Secretary Dashboard */}
      {tab === 'sarpanch' && (
        <div className="space-y-4">
          {isDemoSarpanch && (
            <div className="rounded-xl bg-[#FFF6EC] border border-[#F0CFA6] px-4 py-2.5 text-xs text-[#6B3A10] font-medium">
              {isTe
                ? 'డెమో సాండ్‌బాక్స్: సర్పంచ్ ప్రధాన వీక్షణ. తెలుగు వాయిస్-అలర్ట్ SMS ప్రసారం, SLA ఎస్కలేషన్ మరియు ప్రాధాన్యత మార్పులను ఇక్కడే స్థానికంగా పరీక్షించండి (లైవ్ DB/SMS పంపబడవు).'
                : 'Demo Sandbox: Sarpanch dashboard is interactive locally. Test Telugu voice-alert SMS broadcasts, SLA escalation, and priority adjustments without sending real SMS or changing live records.'}
            </div>
          )}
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

          {(user?.role === 'sarpanch' || user?.role === 'admin' || isDemoSarpanch) && (
            <SarpanchBroadcastPanel
              lang={lang}
              wards={wards}
              senderName={user?.displayName || demoPreviewRole?.name || 'Sarpanch'}
              isDemoSandbox={isDemoSarpanch && !isOfficial}
              twilioConfigured={Boolean(channels?.sms?.configured)}
              whatsappConfigured={Boolean(channels?.whatsapp?.configured)}
              externalDemoBroadcasts={demoBroadcasts}
              onDemoBroadcastCreated={(b) => setDemoBroadcasts((prev) => [b, ...prev].slice(0, 15))}
              onToast={onToast}
            />
          )}

          <div className="bg-white rounded-2xl border border-[#DFE3D5] overflow-hidden">
            <div className="px-4 py-3 bg-[#FAF9F3] border-b border-[#DFE3D5] font-bold text-sm text-[#162E21] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#D97724]" />
                <span>{isTe ? 'అన్ని వార్డుల పర్యవేక్షణ & ఎస్కలేషన్' : 'Central Monitor & Escalation Queue'}</span>
              </div>
              {(isOfficial || isDemoSarpanch) && onRunSlaSweep && (
                <button
                  type="button"
                  disabled={sweepingSla}
                  onClick={async () => {
                    if (!user && isDemoSarpanch) {
                      const overdueItems = complaints.filter((c) => isComplaintOverdue(c));
                      overdueItems.slice(0, 5).forEach((c) =>
                        onDemoUpdateComplaint?.(c.complaintId, {
                          escalated: true,
                          escalatedCount: (c.escalatedCount || 0) + 1,
                          lastEscalatedMs: Date.now(),
                        })
                      );
                      onToast(
                        isTe
                          ? `డెమో SLA తనిఖీ: ${overdueItems.slice(0, 5).length} ఫిర్యాదులు ఎస్కలేట్ చేయబడ్డాయి.`
                          : `Demo SLA check: ${overdueItems.slice(0, 5).length} overdue issue(s) escalated locally.`,
                        'success'
                      );
                      return;
                    }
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
              {complaints.slice(0, 20).map((c) => {
                const over = isComplaintOverdue(c);
                return (
                  <div key={c.complaintId} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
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
                      {(isOfficial || isDemoSarpanch) && c.status !== 'Resolved' && c.status !== 'Rejected' && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setPriorityTarget(c);
                              setNewPriority(c.priority === 'Emergency' ? 'Medium' : c.priority);
                              setPriorityReason('');
                            }}
                            className="px-2.5 py-1 rounded-lg font-bold cursor-pointer border bg-white text-[#223B38] border-[#DFE3D5] hover:border-[#1B6B3A]"
                          >
                            {isTe ? 'ప్రాధాన్యత మార్చు' : 'Adjust Priority'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEscalate(c)}
                            className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer border ${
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
              })}
            </div>
          </div>
        </div>
      )}

      {/* 4. Administrator Dashboard */}
      {tab === 'admin' && (
        <div className="space-y-4">
          {/* Unified Firestore Village Data Migration */}
          {isOfficial && onMigrateSeedToFirestore && (
            <div className="rounded-2xl bg-[#EFF5EA] border border-[#CFE0C7] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div>
                <div className="font-bold text-sm text-[#162E21]">
                  {isTe ? 'గ్రామ డేటాబేస్ ఏకీకరణ (Firestore)' : 'Unified Firestore Village Data'}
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
                  setMigrating(true);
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
                  } finally {
                    setMigrating(false);
                  }
                }}
                className="px-4 py-2.5 rounded-xl bg-[#1B6B3A] hover:bg-[#14532D] disabled:opacity-60 text-white font-bold cursor-pointer shrink-0"
              >
                {migrating
                  ? isTe ? 'మైగ్రేట్ అవుతోంది...' : 'Migrating...'
                  : isTe ? 'సీడ్ డేటాను Firestore కు పంపండి' : 'Migrate Seed Data to Firestore'}
              </button>
            </div>
          )}

          {/* Notification Channel Status */}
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

          {!isOfficial && !isDemoSarpanch ? (
            <div className="rounded-xl bg-[#FFF6EC] border border-[#F0CFA6] p-4 text-xs text-[#6B3A10]">
              {isTe
                ? 'యూజర్ పాత్రలు, వార్డు కేటాయింపులు, అధికారిక ఫోన్ నంబర్లు మరియు నోటిఫికేషన్ లాగ్‌లను నిర్వహించడానికి అడ్మిన్ ఖాతాతో సైన్ ఇన్ చేయండి.'
                : 'Sign in with an Administrator account to manage official contact numbers, SMS notification history, user roles, and audit logs.'}
            </div>
          ) : isDemoSarpanch && !isOfficial ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-[#FFF6EC] border border-[#F0CFA6] px-4 py-3 text-xs text-[#6B3A10]">
                {isTe
                  ? 'డెమో సాండ్‌బాక్స్ అడ్మిన్ వీక్షణ: CSV/Excel దిగుమతి, ఆధార్ మాస్కింగ్ మరియు బల్క్ ధృవీకరణ ఇక్కడే పరీక్షించవచ్చు. లైవ్ SMS లాగ్‌లు మరియు యూజర్ పాత్ర మార్పులకు నిజమైన అడ్మిన్ సైన్-ఇన్ అవసరం.'
                  : 'Demo Sandbox Admin view: Test CSV/Excel import, Aadhaar masking, and bulk beneficiary verification interactively below. Real SMS logs, official phone directory, and user roles stay protected behind Admin sign-in.'}
              </div>
              <DataImportPanel
                lang={lang}
                beneficiaries={beneficiaries}
                existingLedgerIds={existingLedgerIds}
                actorName={demoPreviewRole?.name || 'Demo Sarpanch'}
                isDemoSandbox
                onDemoImportBeneficiaries={onDemoImportBeneficiaries}
                onDemoImportLedger={onDemoImportLedger}
                onDemoVerifyBeneficiaries={onDemoVerifyBeneficiaries}
                onToast={onToast}
              />
            </div>
          ) : loadingAdmin ? (
            <div className="py-8 flex justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-[#1B6B3A]" />
            </div>
          ) : (
            <div className="space-y-4">
              <AdminNotificationsPanel
                lang={lang}
                canEditContacts={user?.role === 'admin' || user?.role === 'sarpanch'}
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
              <DataImportPanel
                lang={lang}
                beneficiaries={beneficiaries}
                existingLedgerIds={existingLedgerIds}
                actorName={user?.displayName || 'Official'}
                onToast={onToast}
              />
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Users & Roles */}
              <div className="bg-white rounded-2xl border border-[#DFE3D5] overflow-hidden">
                <div className="px-4 py-3 bg-[#FAF9F3] border-b border-[#DFE3D5] font-bold text-sm">
                  {isTe ? `వినియోగదారులు & పాత్రలు (${allUsers.length})` : `Users & Role Mapping (${allUsers.length})`}
                </div>
                <div className="divide-y divide-[#EEF2E8] max-h-96 overflow-y-auto">
                  {allUsers.map((u) => (
                    <div key={u.uid} className="p-3 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold text-[#162E21] truncate">{u.displayName}</div>
                        <div className="text-[10px] font-mono text-[#667B70] truncate">{u.uid}</div>
                      </div>
                      {user?.role === 'admin' && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <select
                            value={u.role}
                            onChange={async (e) => {
                              await adminUpdateUserRole(
                                u.uid,
                                e.target.value as SmartUserRole,
                                u.ward,
                                user.uid,
                                user.role
                              );
                              setAllUsers((prev) =>
                                prev.map((x) =>
                                  x.uid === u.uid ? { ...x, role: e.target.value as SmartUserRole } : x
                                )
                              );
                              onToast('Role updated', 'success');
                            }}
                            className="px-2 py-1 rounded border border-[#DFE3D5] text-[11px]"
                          >
                            <option value="citizen">citizen</option>
                            <option value="ward_member">ward_member</option>
                            <option value="sarpanch">sarpanch</option>
                            <option value="secretary">secretary</option>
                            <option value="admin">admin</option>
                          </select>
                          <select
                            value={u.ward}
                            onChange={async (e) => {
                              const w = Number(e.target.value);
                              await adminUpdateUserRole(u.uid, u.role, w, user.uid, user.role);
                              setAllUsers((prev) =>
                                prev.map((x) => (x.uid === u.uid ? { ...x, ward: w } : x))
                              );
                              onToast('Ward assigned', 'success');
                            }}
                            className="px-1.5 py-1 rounded border border-[#DFE3D5] text-[11px]"
                          >
                            <option value={0}>All</option>
                            {[1, 2, 3, 4, 5, 6, 7, 8].map((w) => (
                              <option key={w} value={w}>W{w}</option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Immutable Audit Logs */}
              <div className="bg-white rounded-2xl border border-[#DFE3D5] overflow-hidden">
                <div className="px-4 py-3 bg-[#FAF9F3] border-b border-[#DFE3D5] font-bold text-sm">
                  {isTe ? 'ఆడిట్ లాగ్‌లు' : 'System Audit Logs'}
                </div>
                <div className="divide-y divide-[#EEF2E8] max-h-96 overflow-y-auto text-xs">
                  {auditLogs.length === 0 ? (
                    <div className="p-6 text-center text-[#667B70]">No audit records yet.</div>
                  ) : (
                    auditLogs.map((log) => (
                      <div key={log.id} className="p-3">
                        <div className="font-bold text-[#162E21]">{log.action}</div>
                        <div className="text-[#455B50]">{log.summary}</div>
                        <div className="text-[10px] text-[#667B70] font-mono mt-0.5">
                          Target: {log.targetId} • Role: {log.actorRole}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
