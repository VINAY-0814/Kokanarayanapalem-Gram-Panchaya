import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  Loader2,
  MessageCircle,
  Phone,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  UserCheck,
} from 'lucide-react';
import type { Lang, SmartUserRole } from '../types/portal';
import {
  clearNotificationTestLogs,
  fetchNotificationLogs,
  fetchOfficialContacts,
  retryNotificationLog,
  runNotificationVerificationTest,
  updateOfficialContacts,
  type ContactDirectoryDto,
  type DeliveryStatus,
  type NotificationLogDto,
  type NotificationLogsResponse,
  type VerificationReportDto,
} from '../lib/smartApi';
import { adminUpdateUserRole, type SmartUserProfile } from '../lib/firestoreService';
import { syncWardNameToFirestore } from '../lib/villageStore';

interface AdminNotificationsPanelProps {
  lang: Lang;
  canEditContacts: boolean;
  allUsers?: SmartUserProfile[];
  currentUser?: SmartUserProfile | null;
  onUserRoleSynced?: (uid: string, role: SmartUserRole, ward: number) => void;
  onOpenQRPosters?: () => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

type PanelView = 'sarpanch' | 'ward' | 'citizen' | 'contacts';

const STATUS_BADGE: Record<DeliveryStatus, { bg: string; text: string; border: string; te: string; en: string }> = {
  queued: { bg: '#FFF6EC', text: '#9A3412', border: '#F0CFA6', te: 'క్యూలో ఉంది', en: 'Queued' },
  sent: { bg: '#EBF4F6', text: '#1F5660', border: '#B9D6DC', te: 'పంపబడింది', en: 'Sent' },
  delivered: { bg: '#EFF5EA', text: '#1B6B3A', border: '#CFE0C7', te: 'చేరింది', en: 'Delivered' },
  failed: { bg: '#FCEBE9', text: '#A62B22', border: '#F2C0BC', te: 'విఫలమైంది', en: 'Failed' },
};

export function AdminNotificationsPanel({
  lang,
  canEditContacts,
  allUsers = [],
  currentUser,
  onUserRoleSynced,
  onOpenQRPosters,
  onToast,
}: AdminNotificationsPanelProps) {
  const isTe = lang === 'te';
  const isAdmin = currentUser?.role === 'admin';
  const [view, setView] = useState<PanelView>('sarpanch');
  const [loading, setLoading] = useState(false);
  const [logsData, setLogsData] = useState<NotificationLogsResponse | null>(null);
  const [contacts, setContacts] = useState<ContactDirectoryDto | null>(null);
  const [savingContacts, setSavingContacts] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [runningTest, setRunningTest] = useState(false);
  const [testReport, setTestReport] = useState<VerificationReportDto | null>(null);
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState<'all' | DeliveryStatus>('all');
  const [wardFilter, setWardFilter] = useState<number>(0);
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [search, setSearch] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [l, c] = await Promise.all([
        fetchNotificationLogs({
          status: statusFilter,
          ward: view === 'ward' ? wardFilter : 0,
          urgentOnly,
          search: search.trim(),
          includeTests: true,
        }),
        fetchOfficialContacts(),
      ]);
      setLogsData(l);
      setContacts(c.contacts);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load SMS notification data.', 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, view, wardFilter, urgentOnly, search, onToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveContacts = async () => {
    if (!contacts) return;
    setSavingContacts(true);
    try {
      const res = await updateOfficialContacts({
        sarpanch: contacts.sarpanch,
        wards: contacts.wards,
      });
      setContacts(res.contacts);

      // Sync edited ward names and member names to public Firestore ward cards (NO phone numbers!)
      await Promise.allSettled(
        res.contacts.wards.map((w) =>
          syncWardNameToFirestore({
            ward: w.ward,
            wardNameEn: w.wardNameEn,
            wardNameTe: w.wardNameTe,
            memberNameEn: w.name,
            memberNameTe: w.nameTe,
            memberUid: w.memberUid,
          })
        )
      );

      // Sync linked official Firebase user roles directly from the contact table (admin only)
      let roleUpdates = 0;
      if (isAdmin && currentUser) {
        if (res.contacts.sarpanch.memberUid) {
          const target = allUsers.find((u) => u.uid === res.contacts.sarpanch.memberUid);
          if (target && (target.role !== 'sarpanch' || target.ward !== 0)) {
            await adminUpdateUserRole(target.uid, 'sarpanch', 0, currentUser.uid, currentUser.role);
            onUserRoleSynced?.(target.uid, 'sarpanch', 0);
            roleUpdates++;
          }
        }
        for (const w of res.contacts.wards) {
          if (!w.memberUid) continue;
          const target = allUsers.find((u) => u.uid === w.memberUid);
          if (target && (target.role !== 'ward_member' || target.ward !== w.ward)) {
            await adminUpdateUserRole(target.uid, 'ward_member', w.ward, currentUser.uid, currentUser.role);
            onUserRoleSynced?.(target.uid, 'ward_member', w.ward);
            roleUpdates++;
          }
        }
      }

      onToast(
        isTe
          ? `కాంటాక్ట్ నంబర్లు, వార్డు కార్డులు సేవ్ అయ్యాయి${res.mirroredToFirestore ? ' (Firestore సింక్ అయింది)' : ''}${roleUpdates ? ` • ${roleUpdates} రోల్ అప్‌డేట్‌లు` : ''}!`
          : `Contacts & public ward cards synced${res.mirroredToFirestore ? ' to Firestore' : ''}${roleUpdates ? ` • ${roleUpdates} role link(s) updated` : ''}!`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save contacts.', 'error');
    } finally {
      setSavingContacts(false);
    }
  };

  const handleRetry = async (logId: string) => {
    setRetryingId(logId);
    try {
      const res = await retryNotificationLog(logId);
      onToast(
        isTe
          ? `లాగ్ ${logId} స్థితి: ${res.log.status.toUpperCase()}`
          : `Retry finished for ${logId}: ${res.log.status.toUpperCase()}`,
        res.log.status === 'failed' ? 'error' : 'success'
      );
      await loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Retry failed.', 'error');
    } finally {
      setRetryingId(null);
    }
  };

  const handleRunVerification = async () => {
    setRunningTest(true);
    try {
      const report = await runNotificationVerificationTest();
      setTestReport(report);
      onToast(
        report.ok
          ? isTe
            ? `అన్ని ${report.checks.length} రూటింగ్ పరీక్షలు విజయవంతమయ్యాయి!`
            : `All ${report.checks.length} routing verification checks passed!`
          : isTe
            ? 'కొన్ని రూటింగ్ పరీక్షలు విఫలమయ్యాయి.'
            : 'Some routing checks failed.',
        report.ok ? 'success' : 'error'
      );
      await loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Routing test failed.', 'error');
    } finally {
      setRunningTest(false);
    }
  };

  const handleClearTests = async () => {
    try {
      const { removed } = await clearNotificationTestLogs();
      setTestReport(null);
      onToast(
        isTe ? `${removed} పరీక్ష లాగ్‌లు తొలగించబడ్డాయి.` : `Removed ${removed} dry-run test log(s).`,
        'info'
      );
      await loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not clear test logs.', 'error');
    }
  };

  const activeLogs: NotificationLogDto[] =
    view === 'sarpanch'
      ? logsData?.sarpanchLogs || []
      : view === 'citizen'
        ? logsData?.citizenLogs || []
        : logsData?.wardMemberLogs || [];

  const summary = logsData?.summary;

  return (
    <div className="bg-white rounded-2xl border border-[#DFE3D5] overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3.5 bg-[#FAF9F3] border-b border-[#DFE3D5] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-sm sm:text-base text-[#162E21] flex items-center gap-2">
            <Phone className="w-4 h-4 text-[#1B6B3A]" />
            <span>
              {isTe
                ? 'ద్విభాషా SMS & WhatsApp రూటింగ్, కాంటాక్ట్స్ & లాగ్‌లు'
                : 'Bilingual SMS & WhatsApp Routing, Contacts & Logs'}
            </span>
          </h3>
          <div className="text-[11px] text-[#455B50] mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <span>
              {logsData?.twilioConfigured
                ? isTe ? '● Twilio SMS కనెక్ట్ అయింది' : '● Twilio SMS Connected'
                : isTe ? '○ Twilio SMS కీలు లేవు (క్యూలో)' : '○ Twilio SMS Queued (env not set)'}
            </span>
            <span className="inline-flex items-center gap-1">
              <MessageCircle className="w-3 h-3 text-[#1B6B3A]" />
              {logsData?.whatsappConfigured
                ? isTe ? '● WhatsApp కనెక్ట్ అయింది' : '● WhatsApp Cloud Connected'
                : isTe ? '○ WhatsApp కీలు లేవు (క్యూలో)' : '○ WhatsApp Queued (env not set)'}
            </span>
            <span>
              {isTe ? '• లాగ్‌లు Firestore + JSON లో భద్రం' : '• Mirrored to Firestore + JSON backup'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenQRPosters && (
            <button
              type="button"
              onClick={onOpenQRPosters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1B6B3A] hover:bg-[#14532D] text-white text-xs font-bold cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>{isTe ? 'వార్డు QR పోస్టర్లు' : 'Ward QR Posters'}</span>
            </button>
          )}
          <button
            type="button"
            disabled={runningTest}
            onClick={handleRunVerification}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#223B38] hover:bg-[#162E21] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
          >
            {runningTest ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FlaskConical className="w-3.5 h-3.5" />}
            <span>{isTe ? 'రూటింగ్ పరీక్ష నడపండి' : 'Run Multi-Ward Test'}</span>
          </button>
          <button
            type="button"
            onClick={handleClearTests}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-white text-[#455B50] hover:text-[#A62B22] text-xs font-semibold cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{isTe ? 'టెస్ట్ లాగ్‌లు తొలగించు' : 'Clear Tests'}</span>
          </button>
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-white text-[#162E21] text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{isTe ? 'రిఫ్రెష్' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* KPI Row */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 p-4 border-b border-[#EBEEE4] bg-[#FCFCF8]">
          {[
            { label: isTe ? 'సర్పంచ్' : 'Sarpanch', val: summary.sarpanchTotal, color: '#162E21' },
            { label: isTe ? 'వార్డు' : 'Ward Logs', val: summary.wardTotal, color: '#356E78' },
            { label: isTe ? 'పౌరులు' : 'Citizen SMS', val: summary.citizenTotal ?? 0, color: '#1B6B3A' },
            { label: isTe ? 'క్యూలో' : 'Queued', val: summary.queued, color: '#9A3412' },
            { label: isTe ? 'పంపబడినవి' : 'Sent', val: summary.sent, color: '#1F5660' },
            { label: isTe ? 'చేరినవి' : 'Delivered', val: summary.delivered, color: '#1B6B3A' },
            { label: isTe ? 'విఫలం' : 'Failed', val: summary.failed, color: '#A62B22' },
            { label: isTe ? 'డూప్లికేట్ ఆపు' : 'Deduped 12h', val: summary.duplicatesSuppressed ?? 0, color: '#6B3A10' },
          ].map((k) => (
            <div key={k.label} className="rounded-xl border border-[#DFE3D5] bg-white p-2.5 text-center">
              <div className="text-[10px] font-semibold text-[#667B70]">{k.label}</div>
              <div className="text-lg font-extrabold mt-0.5" style={{ color: k.color }}>
                {k.val}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Verification Report */}
      {testReport && (
        <div
          className={`mx-4 mt-4 rounded-xl border p-3.5 text-xs space-y-2 ${
            testReport.ok ? 'bg-[#EFF5EA] border-[#CFE0C7]' : 'bg-[#FCEBE9] border-[#F2C0BC]'
          }`}
        >
          <div className="font-bold flex items-center justify-between gap-2 text-[#162E21]">
            <span className="inline-flex items-center gap-1.5">
              {testReport.ok ? (
                <CheckCircle2 className="w-4 h-4 text-[#1B6B3A]" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-[#A62B22]" />
              )}
              {isTe ? 'బహుళ వార్డుల SMS/WhatsApp రూటింగ్ పరీక్ష ఫలితాలు' : 'Multi-Ward SMS & WhatsApp Verification Results'}
            </span>
            <span className="text-[10px] font-mono text-[#455B50]">
              {new Date(testReport.executedAt).toLocaleTimeString()}
            </span>
          </div>
          <div className="space-y-1">
            {testReport.checks.map((chk) => (
              <div key={chk.name} className="flex items-start gap-2">
                <span className={chk.passed ? 'text-[#1B6B3A] font-bold' : 'text-[#A62B22] font-bold'}>
                  {chk.passed ? '✓' : '✕'}
                </span>
                <div>
                  <span className="font-semibold text-[#162E21]">{chk.name}</span>
                  <span className="text-[#455B50]"> — {chk.detail}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="px-4 pt-4 flex flex-wrap gap-2">
        {(
          [
            {
              key: 'sarpanch' as const,
              te: `సర్పంచ్ లాగ్‌లు (${summary?.sarpanchTotal ?? 0})`,
              en: `Sarpanch Logs (${summary?.sarpanchTotal ?? 0})`,
            },
            {
              key: 'ward' as const,
              te: `వార్డు సభ్యుల లాగ్‌లు (${summary?.wardTotal ?? 0})`,
              en: `Ward Member Logs (${summary?.wardTotal ?? 0})`,
            },
            {
              key: 'citizen' as const,
              te: `పౌర రసీదు లాగ్‌లు (${summary?.citizenTotal ?? 0})`,
              en: `Citizen Logs (${summary?.citizenTotal ?? 0})`,
            },
            {
              key: 'contacts' as const,
              te: 'అధికారిక ఫోన్లు, వార్డు పేర్లు & రోల్ లింక్',
              en: 'Official Contacts, Ward Names & Role Links',
            },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setView(t.key)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
              view === t.key
                ? 'bg-[#1B6B3A] text-white border-[#1B6B3A]'
                : 'bg-[#FAF9F3] text-[#162E21] border-[#DFE3D5] hover:bg-[#EFF5EA]'
            }`}
          >
            {isTe ? t.te : t.en}
          </button>
        ))}
      </div>

      {/* Logs Views (Separate for Sarpanch, Ward Members, and Citizens) */}
      {view !== 'contacts' ? (
        <div className="p-4 space-y-3">
          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isTe ? 'ఫిర్యాదు ID / వర్గం వెతకండి...' : 'Search Complaint ID / category...'}
              className="px-3 py-1.5 rounded-lg border border-[#DFE3D5] min-w-[200px] flex-1"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | DeliveryStatus)}
              className="px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-white"
            >
              <option value="all">{isTe ? 'అన్ని స్థితులు' : 'All Statuses'}</option>
              <option value="queued">{isTe ? 'క్యూలో ఉంది' : 'Queued'}</option>
              <option value="sent">{isTe ? 'పంపబడింది' : 'Sent'}</option>
              <option value="delivered">{isTe ? 'చేరింది' : 'Delivered'}</option>
              <option value="failed">{isTe ? 'విఫలమైంది' : 'Failed'}</option>
            </select>
            {view === 'ward' && (
              <select
                value={wardFilter}
                onChange={(e) => setWardFilter(Number(e.target.value))}
                className="px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-white"
              >
                <option value={0}>{isTe ? 'అన్ని వార్డులు' : 'All Wards'}</option>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((w) => (
                  <option key={w} value={w}>
                    {isTe ? `వార్డు ${w}` : `Ward ${w}`}
                  </option>
                ))}
              </select>
            )}
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3] font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={urgentOnly}
                onChange={(e) => setUrgentOnly(e.target.checked)}
                className="accent-[#B91C1C]"
              />
              <span className="text-[#9A3412]">{isTe ? 'అత్యవసరం మాత్రమే' : 'Urgent Only'}</span>
            </label>
          </div>

          {loading ? (
            <div className="py-8 flex justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-[#1B6B3A]" />
            </div>
          ) : activeLogs.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#667B70] border border-dashed border-[#DFE3D5] rounded-xl">
              {isTe
                ? 'ఇంకా నోటిఫికేషన్ లాగ్‌లు లేవు. ఫిర్యాదు నమోదు అయిన తర్వాత లేదా "రూటింగ్ పరీక్ష నడపండి" నొక్కిన తర్వాత ఇక్కడ కనిపిస్తాయి.'
                : 'No notification logs yet. Records appear after complaints are saved or when you run the multi-ward routing test.'}
            </div>
          ) : (
            <div className="overflow-x-auto border border-[#DFE3D5] rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF9F3] border-b border-[#DFE3D5] text-[#455B50]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">{isTe ? 'ఫిర్యాదు ID / ఈవెంట్' : 'Complaint / Event'}</th>
                    <th className="py-2.5 px-3 font-semibold">{isTe ? 'గ్రహీత & వార్డు' : 'Recipient & Ward'}</th>
                    <th className="py-2.5 px-3 font-semibold">{isTe ? 'వర్గం / ప్రాధాన్యత' : 'Category / Priority'}</th>
                    <th className="py-2.5 px-3 font-semibold">{isTe ? 'SMS & WhatsApp స్థితి' : 'SMS & WhatsApp Status'}</th>
                    <th className="py-2.5 px-3 font-semibold">{isTe ? 'ప్రయత్నాలు' : 'Attempts'}</th>
                    <th className="py-2.5 px-3 font-semibold text-right">{isTe ? 'చర్యలు' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EBEEE4]">
                  {activeLogs.map((log) => {
                    const badge = STATUS_BADGE[log.status] || STATUS_BADGE.queued;
                    const waBadge = log.whatsappStatus ? STATUS_BADGE[log.whatsappStatus] : null;
                    const expanded = expandedLogId === log.logId;
                    return (
                      <tr key={log.logId} className={log.isUrgent ? 'bg-red-50/35 align-top' : 'align-top'}>
                        <td className="py-2.5 px-3">
                          <div className="font-mono font-bold text-[#1B6B3A] flex items-center gap-1.5 flex-wrap">
                            <span>{log.complaintId}</span>
                            {log.isTest && (
                              <span className="text-[9px] font-sans px-1.5 py-0.5 rounded bg-[#EEF2E8] text-[#455B50] border border-[#DFE3D5]">
                                TEST
                              </span>
                            )}
                            {log.duplicateOfComplaintId && (
                              <span className="text-[9px] font-sans px-1.5 py-0.5 rounded bg-[#FFF6EC] text-[#9A3412] border border-[#F0CFA6]">
                                DUP → {log.duplicateOfComplaintId}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-semibold text-[#162E21]">{log.eventType}</div>
                          <div className="text-[10px] text-[#667B70] font-mono">
                            {new Date(log.createdAt).toLocaleString()}
                          </div>
                          {expanded && (
                            <pre className="mt-2 p-2.5 rounded-lg bg-[#FAF9F3] border border-[#DFE3D5] text-[10px] text-[#162E21] whitespace-pre-wrap font-mono max-w-sm">
                              {log.messageBody}
                              {log.errorMessage ? `\n\n[SMS Note] ${log.errorMessage}` : ''}
                              {log.providerSid ? `\n[Twilio SID] ${log.providerSid}` : ''}
                              {log.whatsappError ? `\n[WhatsApp Note] ${log.whatsappError}` : ''}
                              {log.whatsappSid ? `\n[WhatsApp SID] ${log.whatsappSid}` : ''}
                            </pre>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-[#162E21]">{log.recipientName}</div>
                          <div className="text-[11px] text-[#455B50]">
                            {log.recipientType === 'sarpanch'
                              ? isTe ? `సర్పంచ్ · వార్డు ${log.complaintWard}` : `Sarpanch · Complaint W${log.complaintWard}`
                              : log.recipientType === 'citizen'
                                ? isTe ? `పౌరుడు · వార్డు ${log.complaintWard}` : `Citizen · Ward ${log.complaintWard}`
                                : isTe ? `వార్డు ${log.recipientWard} సభ్యుడు` : `Ward ${log.recipientWard} Member`}
                          </div>
                          <div className="text-[10px] font-mono text-[#667B70]">{log.toPhone || '—'}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-[#162E21]">{log.category}</div>
                          {log.isUrgent ? (
                            <span className="inline-block mt-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-100 text-red-700 border border-red-200">
                              URGENT PRIORITY
                            </span>
                          ) : (
                            <span className="text-[10px] text-[#667B70]">{log.priority}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 space-y-1">
                          <div>
                            <span
                              className="inline-block px-2 py-0.5 rounded border text-[10px] font-bold"
                              style={{ backgroundColor: badge.bg, color: badge.text, borderColor: badge.border }}
                            >
                              SMS: {isTe ? badge.te : badge.en}
                            </span>
                            <div className="text-[10px] text-[#667B70] mt-0.5">{log.providerStatus}</div>
                          </div>
                          {waBadge && (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold"
                              style={{ backgroundColor: waBadge.bg, color: waBadge.text, borderColor: waBadge.border }}
                            >
                              <MessageCircle className="w-2.5 h-2.5" />
                              WA: {isTe ? waBadge.te : waBadge.en}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px]">
                          {log.attempts}/{log.maxAttempts}
                        </td>
                        <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setExpandedLogId(expanded ? null : log.logId)}
                            className="px-2 py-1 rounded border border-[#DFE3D5] text-[10px] font-semibold text-[#162E21] hover:bg-[#FAF9F3] cursor-pointer"
                          >
                            {expanded ? (isTe ? 'దాచు' : 'Hide') : (isTe ? 'మెసేజ్' : 'Text')}
                          </button>
                          {log.status !== 'delivered' && !log.isTest && !log.duplicateOfComplaintId && (
                            <button
                              type="button"
                              disabled={retryingId === log.logId}
                              onClick={() => void handleRetry(log.logId)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#D97724] text-white text-[10px] font-bold disabled:opacity-60 cursor-pointer"
                            >
                              {retryingId === log.logId ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <RotateCcw className="w-3 h-3" />
                              )}
                              <span>{isTe ? 'మళ్లీ పంపు' : 'Retry'}</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        /* Official Contacts, Ward Name Sync & Integrated Role Linking */
        <div className="p-4 space-y-4 text-xs">
          {!contacts ? (
            <div className="py-8 flex justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-[#1B6B3A]" />
            </div>
          ) : (
            <>
              <div className="rounded-xl bg-[#EFF5EA] border border-[#CFE0C7] px-3.5 py-2.5 text-[11px] text-[#162E21] flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[#1B6B3A] shrink-0" />
                <span>
                  {isTe
                    ? 'ఇక్కడ మార్చిన వార్డు పేర్లు & సభ్యుల పేర్లు వెంటనే పబ్లిక్ వార్డు కార్డులకు అప్‌డేట్ అవుతాయి (ఫోన్ నంబర్లు గోప్యంగా ఉంటాయి). అడ్మిన్ లింక్ చేసిన ఖాతాకు ఆటోమేటిక్‌గా అధికారిక రోల్ కేటాయించబడుతుంది.'
                    : 'Saving updates public ward cards immediately (private phone numbers stay hidden). Linking a signed-in user assigns their Sarpanch or Ward Member role automatically.'}
                </span>
              </div>

              {/* Sarpanch Contact */}
              <div className="rounded-xl border border-[#F0CFA6] bg-[#FFF6EC]/50 p-4 space-y-3">
                <div className="font-bold text-sm text-[#6B3A10] flex items-center justify-between gap-2">
                  <span>
                    {isTe ? 'సర్పంచ్ (అన్ని 8 వార్డుల SMS/WhatsApp స్వీకర్త)' : 'Sarpanch (Receives ALL Ward Complaints)'}
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canEditContacts}
                      checked={contacts.sarpanch.active}
                      onChange={(e) =>
                        setContacts({
                          ...contacts,
                          sarpanch: { ...contacts.sarpanch, active: e.target.checked },
                        })
                      }
                      className="accent-[#1B6B3A]"
                    />
                    <span>{isTe ? 'అలర్టులు యాక్టివ్' : 'Alerts Active'}</span>
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <input
                    disabled={!canEditContacts}
                    value={contacts.sarpanch.name}
                    onChange={(e) =>
                      setContacts({ ...contacts, sarpanch: { ...contacts.sarpanch, name: e.target.value } })
                    }
                    placeholder="Sarpanch Name (EN)"
                    className="px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white disabled:opacity-60"
                  />
                  <input
                    disabled={!canEditContacts}
                    value={contacts.sarpanch.nameTe}
                    onChange={(e) =>
                      setContacts({ ...contacts, sarpanch: { ...contacts.sarpanch, nameTe: e.target.value } })
                    }
                    placeholder="సర్పంచ్ పేరు (TE)"
                    className="px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white disabled:opacity-60"
                  />
                  <input
                    disabled={!canEditContacts}
                    value={contacts.sarpanch.phone}
                    onChange={(e) =>
                      setContacts({ ...contacts, sarpanch: { ...contacts.sarpanch, phone: e.target.value } })
                    }
                    placeholder="+91XXXXXXXXXX"
                    className="px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white font-mono disabled:opacity-60"
                  />
                  <select
                    disabled={!isAdmin}
                    value={contacts.sarpanch.memberUid || ''}
                    onChange={(e) =>
                      setContacts({ ...contacts, sarpanch: { ...contacts.sarpanch, memberUid: e.target.value } })
                    }
                    className="px-2.5 py-2 rounded-lg border border-[#DFE3D5] bg-white disabled:opacity-60"
                  >
                    <option value="">{isTe ? 'లింక్ చేసిన ఖాతా లేదు' : 'No linked user account'}</option>
                    {allUsers.map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.displayName} ({u.role})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Ward 1-8 Member Mapping + Ward Names + Role Linking */}
              <div className="rounded-xl border border-[#DFE3D5] overflow-hidden">
                <div className="px-4 py-2.5 bg-[#FAF9F3] border-b border-[#DFE3D5] font-bold text-[#162E21]">
                  {isTe
                    ? 'వార్డు 1–8 సభ్యులు, వార్డు పేర్లు & ఖాతా రోల్ లింకింగ్'
                    : 'Ward 1–8 Members, Public Ward Names & Role Linking'}
                </div>
                <div className="divide-y divide-[#EBEEE4]">
                  {contacts.wards.map((w) => (
                    <div key={w.ward} className="p-3 space-y-2">
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                        <div className="md:col-span-2 font-bold text-[#1B6B3A]">
                          {isTe ? `వార్డు ${w.ward}` : `Ward ${w.ward}`}
                        </div>
                        <input
                          disabled={!canEditContacts}
                          value={w.name}
                          onChange={(e) =>
                            setContacts({
                              ...contacts,
                              wards: contacts.wards.map((x) =>
                                x.ward === w.ward ? { ...x, name: e.target.value } : x
                              ),
                            })
                          }
                          placeholder="Member Name (EN)"
                          className="md:col-span-3 px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] disabled:opacity-60"
                        />
                        <input
                          disabled={!canEditContacts}
                          value={w.nameTe}
                          onChange={(e) =>
                            setContacts({
                              ...contacts,
                              wards: contacts.wards.map((x) =>
                                x.ward === w.ward ? { ...x, nameTe: e.target.value } : x
                              ),
                            })
                          }
                          placeholder="సభ్యుడి పేరు (TE)"
                          className="md:col-span-3 px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] disabled:opacity-60"
                        />
                        <input
                          disabled={!canEditContacts}
                          value={w.phone}
                          onChange={(e) =>
                            setContacts({
                              ...contacts,
                              wards: contacts.wards.map((x) =>
                                x.ward === w.ward ? { ...x, phone: e.target.value } : x
                              ),
                            })
                          }
                          placeholder="+91XXXXXXXXXX"
                          className="md:col-span-3 px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] font-mono disabled:opacity-60"
                        />
                        <label className="md:col-span-1 flex items-center justify-end gap-1 font-semibold cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={!canEditContacts}
                            checked={w.active}
                            onChange={(e) =>
                              setContacts({
                                ...contacts,
                                wards: contacts.wards.map((x) =>
                                  x.ward === w.ward ? { ...x, active: e.target.checked } : x
                                ),
                              })
                            }
                            className="accent-[#1B6B3A]"
                          />
                          <span className="text-[10px]">{isTe ? 'ఆన్' : 'On'}</span>
                        </label>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                        <div className="md:col-span-2 text-[10px] text-[#667B70]">
                          {isTe ? 'పబ్లిక్ పేరు / రోల్ లింక్:' : 'Card name & role:'}
                        </div>
                        <input
                          disabled={!canEditContacts}
                          value={w.wardNameEn}
                          onChange={(e) =>
                            setContacts({
                              ...contacts,
                              wards: contacts.wards.map((x) =>
                                x.ward === w.ward ? { ...x, wardNameEn: e.target.value } : x
                              ),
                            })
                          }
                          placeholder="Ward Area Name (EN)"
                          className="md:col-span-3 px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3] text-[11px] disabled:opacity-60"
                        />
                        <input
                          disabled={!canEditContacts}
                          value={w.wardNameTe}
                          onChange={(e) =>
                            setContacts({
                              ...contacts,
                              wards: contacts.wards.map((x) =>
                                x.ward === w.ward ? { ...x, wardNameTe: e.target.value } : x
                              ),
                            })
                          }
                          placeholder="వార్డు ప్రాంతం పేరు (TE)"
                          className="md:col-span-3 px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3] text-[11px] disabled:opacity-60"
                        />
                        <select
                          disabled={!isAdmin}
                          value={w.memberUid || ''}
                          onChange={(e) =>
                            setContacts({
                              ...contacts,
                              wards: contacts.wards.map((x) =>
                                x.ward === w.ward ? { ...x, memberUid: e.target.value } : x
                              ),
                            })
                          }
                          className="md:col-span-4 px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3] text-[11px] disabled:opacity-60"
                        >
                          <option value="">{isTe ? 'లింక్ చేసిన యూజర్ ఖాతా లేదు' : 'Link Firebase user account...'}</option>
                          {allUsers.map((u) => (
                            <option key={u.uid} value={u.uid}>
                              {u.displayName} ({u.role}{u.ward ? ` W${u.ward}` : ''})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-[#667B70]">
                  {isTe ? 'చివరి మార్పు:' : 'Last updated:'} {new Date(contacts.updatedAt).toLocaleString()}
                  {contacts.updatedBy ? ` • ${contacts.updatedBy}` : ''}
                </span>
                {canEditContacts ? (
                  <button
                    type="button"
                    disabled={savingContacts}
                    onClick={() => void handleSaveContacts()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B6B3A] hover:bg-[#14532D] disabled:opacity-60 text-white font-bold cursor-pointer"
                  >
                    {savingContacts ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    <span>{isTe ? 'సేవ్ చేసి వార్డు కార్డులకు సింక్ చేయండి' : 'Save & Sync Ward Cards'}</span>
                  </button>
                ) : (
                  <span className="text-[11px] text-[#9A3412] font-semibold">
                    {isTe
                      ? 'సవరించడానికి అడ్మిన్ లేదా సర్పంచ్ అనుమతి అవసరం.'
                      : 'Admin or Sarpanch role required to edit contact numbers.'}
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
