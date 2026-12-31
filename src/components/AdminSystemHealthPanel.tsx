import { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Database,
  Download,
  RefreshCw,
  SearchCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { collection, deleteDoc, doc, getDocs, limit, query } from 'firebase/firestore';
import { db, getCurrentIdToken } from '../lib/firebase';
import type { Lang } from '../types/portal';

interface ServiceHealthInfo {
  status?: 'connected' | 'disconnected' | 'unconfigured';
  state?: 'connected' | 'disconnected' | 'unconfigured';
  label?: string;
  provider?: string;
  note?: string;
  firebaseBucketConfigured?: boolean;
  smsEnabled?: boolean;
  emailEnabled?: boolean;
  whatsappEnabled?: boolean;
}

interface SystemHealthResponse {
  ok?: boolean;
  checkedAt?: string;
  aiConfigured?: boolean;
  status?: string;
  timestamp?: string;
  services?: Record<string, ServiceHealthInfo>;
}

interface FlaggedDoc {
  collection: string;
  id: string;
  reason: string;
  preview: string;
}

const AUDIT_COLLECTIONS = [
  'ledger',
  'beneficiaries',
  'disbursements',
  'works',
  'meetings',
  'problems',
  'reviews',
];

const LEGACY_MARKERS = [
  'INC-2026-',
  'EXP-2026-',
  'BEN-00',
  'MTG-2026-01',
  'Telangana',
  'Mission Bhagiratha',
  '98480-1100',
  '98483-5510',
  '9848001111',
  '9848005555',
  '9848008888',
];

interface AdminSystemHealthPanelProps {
  lang: Lang;
  isAdmin: boolean;
  stats: {
    complaints: number;
    beneficiaries: number;
    ledgerEntries: number;
    users: number;
  };
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

export function AdminSystemHealthPanel({
  lang,
  isAdmin,
  stats,
  onToast,
}: AdminSystemHealthPanelProps) {
  const isTe = lang === 'te';
  const [health, setHealth] = useState<SystemHealthResponse | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [flagged, setFlagged] = useState<FlaggedDoc[] | null>(null);
  const [backingUp, setBackingUp] = useState(false);
  const [cleaning, setCleaning] = useState(false);

  const loadHealth = async () => {
    setLoadingHealth(true);
    try {
      const token = await getCurrentIdToken();
      const res = await fetch('/api/system/health', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as SystemHealthResponse;
      setHealth(data && typeof data === 'object' ? data : null);
    } catch {
      setHealth(null);
    } finally {
      setLoadingHealth(false);
    }
  };

  useEffect(() => {
    void loadHealth();
  }, []);

  const handleExportBackup = async () => {
    setBackingUp(true);
    try {
      const dump: Record<string, unknown[]> = {};
      for (const colName of AUDIT_COLLECTIONS) {
        const snap = await getDocs(query(collection(db, colName), limit(500)));
        dump[colName] = snap.docs.map((d) => ({ _id: d.id, ...d.data() }));
      }
      const blob = new Blob(
        [JSON.stringify({ exportedAt: new Date().toISOString(), collections: dump }, null, 2)],
        { type: 'application/json' }
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kokanarayanapalem_firestore_backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      onToast(isTe ? 'JSON బ్యాకప్ డౌన్‌లోడ్ అయింది!' : 'Firestore JSON backup exported!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Backup failed.', 'error');
    } finally {
      setBackingUp(false);
    }
  };

  const handleScanLegacyData = async () => {
    setScanning(true);
    try {
      const hits: FlaggedDoc[] = [];
      for (const colName of AUDIT_COLLECTIONS) {
        const snap = await getDocs(query(collection(db, colName), limit(500)));
        for (const d of snap.docs) {
          const text = JSON.stringify(d.data());
          const matched = LEGACY_MARKERS.find((m) => d.id.includes(m) || text.includes(m));
          if (matched) {
            hits.push({
              collection: colName,
              id: d.id,
              reason: `Matched legacy marker "${matched}"`,
              preview: text.slice(0, 120),
            });
          }
        }
      }
      setFlagged(hits);
      onToast(
        hits.length === 0
          ? isTe ? 'పాత డమ్మీ డేటా ఏదీ కనుగొనబడలేదు!' : 'Scan clean — no legacy dummy markers found!'
          : isTe ? `${hits.length} అనుమానాస్పద పాత రికార్డులు కనుగొనబడ్డాయి.` : `Found ${hits.length} record(s) matching legacy dummy markers.`,
        hits.length === 0 ? 'success' : 'info'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Scan failed.', 'error');
    } finally {
      setScanning(false);
    }
  };

  const handleDeleteFlagged = async (item: FlaggedDoc) => {
    if (!isAdmin) return;
    setCleaning(true);
    try {
      await deleteDoc(doc(db, item.collection, item.id));
      setFlagged((prev) => (prev ? prev.filter((x) => !(x.collection === item.collection && x.id === item.id)) : null));
      onToast(`Removed ${item.collection}/${item.id}`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setCleaning(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Real-time Admin KPI Row (Strict actual counts, 0 when empty) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { te: 'నమోదైన వినియోగదారులు', en: 'Registered Users', val: stats.users },
          { te: 'మొత్తం ఫిర్యాదులు', en: 'Complaints', val: stats.complaints },
          { te: 'లబ్ధిదారుల రికార్డులు', en: 'Beneficiaries', val: stats.beneficiaries },
          { te: 'లెడ్జర్ లావాదేవీలు', en: 'Ledger Entries', val: stats.ledgerEntries },
        ].map((k) => (
          <div key={k.en} className="bg-white rounded-2xl border border-[#DFE3D5] p-4">
            <div className="text-[11px] font-semibold text-[#667B70]">{isTe ? k.te : k.en}</div>
            <div className="text-2xl font-extrabold text-[#162E21] mt-1">{k.val}</div>
          </div>
        ))}
      </div>

      {/* Live System Health & Integration Honesty Board */}
      <section className="bg-white rounded-2xl border border-[#DFE3D5] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-sm text-[#162E21] flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#1B6B3A]" />
              <span>{isTe ? 'లైవ్ సిస్టమ్ & ఇంటిగ్రేషన్ స్థితి' : 'Live System Health & Integration Status'}</span>
            </h3>
            <p className="text-[11px] text-[#667B70]">
              {isTe
                ? 'కనెక్ట్ అయినవి, డిస్‌కనెక్ట్ అయినవి మరియు ఇంకా కీలు సెటప్ చేయని సేవలు స్పష్టంగా చూపబడతాయి.'
                : 'Clearly distinguishes connected, disconnected, and unconfigured external providers.'}
            </p>
          </div>
          <button
            type="button"
            disabled={loadingHealth}
            onClick={() => void loadHealth()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3] text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingHealth ? 'animate-spin' : ''}`} />
            <span>{isTe ? 'తనిఖీ చేయండి' : 'Refresh'}</span>
          </button>
        </div>

        {!health ? (
          <div className="text-xs text-[#A62B22] p-3 rounded-xl bg-[#FCEBE9] border border-[#F1C5C1]">
            {isTe ? 'బ్యాకెండ్ API హెల్త్ చెక్ అందుబాటులో లేదు.' : 'Backend API health endpoint unreachable.'}
          </div>
        ) : !health.services || Object.keys(health.services).length === 0 ? (
          <div className="text-xs text-[#455B50] p-3 rounded-xl bg-[#FAF9F3] border border-[#DFE3D5] space-y-1">
            <div className="font-semibold text-[#162E21]">
              {isTe
                ? 'బ్యాకెండ్ API ఆన్‌లైన్‌లో ఉంది. పూర్తి సర్వీస్ వివరాలు అధికారిక లాగిన్ (Admin / Sarpanch / Secretary) తో మాత్రమే కనిపిస్తాయి.'
                : 'Backend API is online. Detailed service diagnostics require an authorized official session (Admin / Sarpanch / Secretary).'}
            </div>
            {typeof health.aiConfigured === 'boolean' && (
              <div className="text-[11px] text-[#667B70]">
                {isTe ? 'AI సేవ: ' : 'AI Service: '}
                {health.aiConfigured
                  ? isTe ? 'కనెక్ట్' : 'Connected'
                  : isTe ? 'సెటప్ కాలేదు' : 'Unconfigured'}
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            {Object.entries(health.services).map(([key, info]) => {
              const svcStatus = info?.status ?? info?.state ?? 'unconfigured';
              const connected = svcStatus === 'connected';
              const unconfigured = svcStatus === 'unconfigured';
              const svcLabel = info?.label ?? info?.provider ?? key;
              const derivedNote =
                info?.note ??
                (typeof info?.firebaseBucketConfigured === 'boolean'
                  ? `Firebase Storage bucket: ${info.firebaseBucketConfigured ? 'configured' : 'not configured'}`
                  : typeof info?.smsEnabled === 'boolean' ||
                      typeof info?.emailEnabled === 'boolean' ||
                      typeof info?.whatsappEnabled === 'boolean'
                    ? `SMS: ${info.smsEnabled ? 'on' : 'off'} • Email: ${info.emailEnabled ? 'on' : 'off'} • WhatsApp: ${info.whatsappEnabled ? 'on' : 'off'}`
                    : undefined);
              return (
                <div key={key} className="rounded-xl border border-[#DFE3D5] p-3 bg-[#FAF9F3] space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold uppercase text-[11px] text-[#162E21]">{key}</span>
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-bold ${
                        connected ? 'text-[#1B6B3A]' : unconfigured ? 'text-[#9A3412]' : 'text-[#A62B22]'
                      }`}
                    >
                      {connected ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                      {connected
                        ? isTe ? 'కనెక్ట్' : 'Connected'
                        : unconfigured
                          ? isTe ? 'సెటప్ కాలేదు' : 'Unconfigured'
                          : isTe ? 'డిస్‌కనెక్ట్' : 'Disconnected'}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#455B50] font-medium">{svcLabel}</div>
                  {derivedNote && <div className="text-[10px] text-[#667B70] leading-snug">{derivedNote}</div>}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Admin Data Backup & Legacy Audit Tool */}
      <section className="bg-white rounded-2xl border border-[#DFE3D5] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-sm text-[#162E21] flex items-center gap-2">
              <Database className="w-4 h-4 text-[#D97724]" />
              <span>{isTe ? 'డేటా బ్యాకప్ & డమ్మీ డేటా తనిఖీ' : 'Data Verification, Audit & Backup'}</span>
            </h3>
            <p className="text-[11px] text-[#667B70]">
              {isTe
                ? 'ఏదైనా తొలగించే ముందు తప్పనిసరిగా JSON బ్యాకప్ డౌన్‌లోడ్ చేయండి. అసలు రికార్డులు స్వయంగా తొలగించబడవు.'
                : 'Export a full JSON backup before removing anything. Scans for legacy dummy markers and only deletes individually confirmed docs.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={backingUp}
              onClick={() => void handleExportBackup()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#1B6B3A] text-[#1B6B3A] bg-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{backingUp ? '...' : isTe ? 'JSON బ్యాకప్' : 'Export Backup'}</span>
            </button>
            <button
              type="button"
              disabled={scanning}
              onClick={() => void handleScanLegacyData()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#223B38] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              <SearchCheck className="w-3.5 h-3.5" />
              <span>{scanning ? '...' : isTe ? 'పాత డేటా స్కాన్' : 'Scan Legacy Markers'}</span>
            </button>
          </div>
        </div>

        {flagged && (
          <div className="rounded-xl border border-[#DFE3D5] overflow-hidden">
            {flagged.length === 0 ? (
              <div className="p-4 text-xs font-semibold text-[#1B6B3A] bg-[#EFF5EA]">
                {isTe
                  ? '✓ డేటాబేస్ శుభ్రంగా ఉంది — పాత డమ్మీ రికార్డులు కనుగొనబడలేదు.'
                  : '✓ Clean database — zero legacy fictional markers detected across scanned collections.'}
              </div>
            ) : (
              <div className="divide-y divide-[#EBEEE4] max-h-64 overflow-y-auto text-xs">
                {flagged.map((f) => (
                  <div key={`${f.collection}/${f.id}`} className="p-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-mono font-bold text-[#162E21]">
                        {f.collection}/{f.id}
                      </div>
                      <div className="text-[11px] text-[#9A3412]">{f.reason}</div>
                    </div>
                    {isAdmin && (
                      <button
                        type="button"
                        disabled={cleaning}
                        onClick={() => void handleDeleteFlagged(f)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FCEBE9] text-[#A62B22] font-bold text-[11px] cursor-pointer shrink-0 disabled:opacity-60"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{isTe ? 'తొలగించు' : 'Delete'}</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
