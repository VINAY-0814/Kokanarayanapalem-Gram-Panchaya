import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import type { Lang, TabId } from '../types/portal';
import { getCurrentIdToken } from '../lib/firebase';
import type { SmartUserProfile } from '../lib/firestoreService';
import {
  subscribeOfficialUpiConfig,
  subscribeTaxClaims,
  subscribeTaxReceipts,
} from '../lib/servicesStore';

interface LaunchChecklistCardProps {
  lang: Lang;
  smartUser: SmartUserProfile;
  onSwitchTab: (tab: TabId) => void;
}

interface HealthService {
  status?: string;
  label?: string;
  configured?: boolean;
}

interface HealthResponse {
  ok?: boolean;
  aiConfigured?: boolean;
  services?: Record<string, HealthService>;
}

const STORAGE_ACK_KEY = 'knp_storage_rules_published_ack_v1';

export function LaunchChecklistCard({
  lang,
  smartUser,
  onSwitchTab,
}: LaunchChecklistCardProps) {
  const isTe = lang === 'te';
  const [loading, setLoading] = useState(true);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [upiReady, setUpiReady] = useState(false);
  const [taxCount, setTaxCount] = useState(0);
  const [pendingClaims, setPendingClaims] = useState(0);
  const [storageAck, setStorageAck] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_ACK_KEY) === '1';
    } catch {
      return false;
    }
  });

  const mapsKeyConfigured = Boolean(String(import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim());

  const loadHealth = async () => {
    setLoading(true);
    try {
      const token = await getCurrentIdToken();
      const res = await fetch('/api/system/health', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const json = (await res.json()) as HealthResponse;
        setHealth(json);
      }
    } catch {
      setHealth(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadHealth();
    const unsubUpi = subscribeOfficialUpiConfig((cfg) => {
      setUpiReady(Boolean(cfg.upiId && cfg.upiId.includes('@')));
    });
    const unsubTax = subscribeTaxReceipts(smartUser, (items) => setTaxCount(items.length));
    const unsubClaims = subscribeTaxClaims(smartUser, (items) => {
      setPendingClaims(items.filter((c) => c.status === 'Pending').length);
    });
    return () => {
      unsubUpi();
      unsubTax();
      unsubClaims();
    };
  }, [smartUser]);

  const toggleStorageAck = () => {
    const next = !storageAck;
    setStorageAck(next);
    try {
      localStorage.setItem(STORAGE_ACK_KEY, next ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  };

  const svc = health?.services || {};
  const firebaseOk = svc.firebase?.status === 'connected';
  const smsOk = svc.sms?.status === 'connected' || svc.twilio?.status === 'connected';
  const waOk = svc.whatsapp?.status === 'connected';
  const emailOk = svc.email?.status === 'connected';
  const anyExternalChannel = smsOk || waOk || emailOk;

  const items: Array<{
    id: string;
    ok: boolean;
    optional?: boolean;
    titleTe: string;
    titleEn: string;
    descTe: string;
    descEn: string;
    actionLabelTe?: string;
    actionLabelEn?: string;
    onAction?: () => void;
  }> = [
    {
      id: 'firebase',
      ok: firebaseOk,
      titleTe: 'Firebase డేటాబేస్ & లాగిన్ సిద్ధం',
      titleEn: 'Firebase Database & Sign-In Connected',
      descTe: firebaseOk
        ? 'రియల్-టైమ్ Firestore మరియు Firebase Auth కనెక్ట్ అయ్యాయి.'
        : 'Firebase కాన్ఫిగరేషన్ తనిఖీ చేయండి.',
      descEn: firebaseOk
        ? 'Live Firestore database and Firebase Authentication are connected.'
        : 'Check Firebase configuration before publishing.',
    },
    {
      id: 'storage-rules',
      ok: storageAck,
      titleTe: 'Firebase Storage భద్రతా నియమాలు (storage.rules)',
      titleEn: 'Publish Firebase Storage Rules (storage.rules)',
      descTe:
        'Firebase Console → Storage → Rules లో storage.rules అప్‌లోడ్ చేసి Publish చేశారని నిర్ధారించండి.',
      descEn:
        'Confirm you pasted and published the hardened storage.rules in Firebase Console → Storage → Rules.',
      actionLabelTe: storageAck ? 'పూర్తి (మార్చు)' : 'పూర్తయిందని గుర్తించు',
      actionLabelEn: storageAck ? 'Confirmed' : 'Mark Published',
      onAction: toggleStorageAck,
    },
    {
      id: 'maps',
      ok: mapsKeyConfigured,
      optional: true,
      titleTe: 'లైవ్ Google Maps శాటిలైట్ వ్యూ',
      titleEn: 'Live Google Maps Satellite View',
      descTe: mapsKeyConfigured
        ? 'VITE_GOOGLE_MAPS_API_KEY అందుబాటులో ఉంది. మ్యాప్ మరియు శాటిలైట్ వ్యూ పనిచేస్తున్నాయి.'
        : 'ప్రస్తుతం ఫాస్ట్ 2G SVG మ్యాప్ నడుస్తోంది. శాటిలైట్ వ్యూ కోసం VITE_GOOGLE_MAPS_API_KEY సెట్ చేయండి.',
      descEn: mapsKeyConfigured
        ? 'VITE_GOOGLE_MAPS_API_KEY is configured for live roadmap & satellite views.'
        : 'Currently using the fast Lite SVG map. Add VITE_GOOGLE_MAPS_API_KEY to enable satellite tiles.',
      actionLabelTe: 'మ్యాప్ చూడండి',
      actionLabelEn: 'Open Map',
      onAction: () => onSwitchTab('problems'),
    },
    {
      id: 'notifications',
      ok: anyExternalChannel,
      optional: true,
      titleTe: 'SMS / WhatsApp / Email అలర్ట్ ఛానెల్స్',
      titleEn: 'SMS / WhatsApp / Email Alert Channels',
      descTe: anyExternalChannel
        ? `యాక్టివ్: ${[smsOk && 'SMS', waOk && 'WhatsApp', emailOk && 'Email'].filter(Boolean).join(', ')}.`
        : 'ఇన్-యాప్ అలర్ట్‌లు పనిచేస్తున్నాయి. బయటి SMS/WhatsApp కోసం Twilio / Meta / Resend కీలు జోడించండి.',
      descEn: anyExternalChannel
        ? `Active channels: ${[smsOk && 'SMS', waOk && 'WhatsApp', emailOk && 'Email'].filter(Boolean).join(', ')}.`
        : 'In-app alerts are live. Add Twilio / Meta / Resend server env vars for external SMS/WhatsApp/Email.',
      actionLabelTe: 'డాష్‌బోర్డ్',
      actionLabelEn: 'Admin Console',
      onAction: () => onSwitchTab('dashboard'),
    },
    {
      id: 'upi',
      ok: upiReady,
      optional: true,
      titleTe: 'అధికారిక పంచాయతీ UPI QR',
      titleEn: 'Official Panchayat UPI QR',
      descTe: upiReady
        ? 'అధికారిక UPI ID సెట్ చేయబడింది.'
        : 'ఇంటి/నీటి పన్ను చెల్లింపు QR చూపించడానికి సేవలు → పన్ను రసీదులు లో అధికారిక UPI ID సెట్ చేయండి.',
      descEn: upiReady
        ? 'Official Panchayat UPI ID is configured.'
        : 'Optional: set your verified Gram Panchayat bank UPI ID under Services → Tax Receipts.',
      actionLabelTe: 'UPI సెట్ చేయండి',
      actionLabelEn: 'Configure UPI',
      onAction: () => onSwitchTab('services'),
    },
    {
      id: 'taxes',
      ok: taxCount > 0,
      titleTe: 'ఇంటి & నీటి పన్ను రోల్ దిగుమతి',
      titleEn: 'House & Water Tax Roll Imported',
      descTe:
        taxCount > 0
          ? `ప్రస్తుతం ${taxCount} పన్ను రికార్డులు Firestore లో ఉన్నాయి.`
          : 'అధికారుల డాష్‌బోర్డ్ → CSV దిగుమతి → House & Water Tax Roll ద్వారా బల్క్ దిగుమతి చేయండి.',
      descEn:
        taxCount > 0
          ? `${taxCount} tax assessment record(s) are live in Firestore.`
          : 'Upload your village tax sheet via Dashboard → Import CSV → House & Water Tax Roll.',
      actionLabelTe: 'CSV దిగుమతి',
      actionLabelEn: 'Import CSV',
      onAction: () => onSwitchTab('dashboard'),
    },
    {
      id: 'claims',
      ok: pendingClaims === 0,
      titleTe: 'పెండింగ్ ఇంటి ID క్లెయిమ్‌లు',
      titleEn: 'Pending House ID Self-Claims',
      descTe:
        pendingClaims === 0
          ? 'పెండింగ్‌లో ఉన్న క్లెయిమ్‌లు ఏవీ లేవు.'
          : `${pendingClaims} పౌర ఇంటి ID క్లెయిమ్‌లు మీ ఆమోదం కోసం వేచి ఉన్నాయి.`,
      descEn:
        pendingClaims === 0
          ? 'All citizen House ID link requests are cleared.'
          : `${pendingClaims} citizen House ID claim(s) are awaiting review.`,
      actionLabelTe: 'సమీక్షించండి',
      actionLabelEn: 'Review',
      onAction: () => onSwitchTab('services'),
    },
  ];

  const completed = items.filter((i) => i.ok).length;
  const pct = Math.round((completed / items.length) * 100);

  return (
    <section className="bg-white border border-[#DFE3D5] rounded-2xl overflow-hidden">
      <div className="px-5 py-4 bg-[#EFF5EA] border-b border-[#CFE0C7] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <ClipboardCheck className="w-5 h-5 text-[#1B6B3A] mt-0.5 shrink-0" />
          <div>
            <h3 className="text-base font-bold text-[#162E21]">
              {isTe
                ? 'గ్రామ పంచాయతీ లాంచ్ సిద్ధత చెక్‌లిస్ట్'
                : 'Gram Panchayat Launch Readiness Checklist'}
            </h3>
            <p className="text-[11px] text-[#3E5549] mt-0.5">
              {isTe
                ? `పూర్తయినవి: ${completed}/${items.length} (${pct}%) · అధికారులకు మాత్రమే కనిపిస్తుంది.`
                : `${completed}/${items.length} checks ready (${pct}%) · Visible to Panchayat officials only.`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadHealth()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#CFE0C7] bg-white text-[#1B6B3A] text-xs font-bold cursor-pointer disabled:opacity-60"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          <span>{isTe ? 'మళ్లీ తనిఖీ' : 'Refresh'}</span>
        </button>
      </div>

      {/* Progress Bar */}
      <div className="h-1.5 bg-[#E5EAE0] w-full">
        <div
          className="h-full bg-[#1B6B3A] transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="divide-y divide-[#EBEEE4]">
        {items.map((item) => (
          <div
            key={item.id}
            className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5">
              {item.ok ? (
                <CheckCircle2 className="w-4 h-4 text-[#1B6B3A] mt-0.5 shrink-0" />
              ) : (
                <AlertCircle
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    item.optional ? 'text-[#D97724]' : 'text-[#A62B22]'
                  }`}
                />
              )}
              <div>
                <div className="text-xs sm:text-sm font-bold text-[#162E21] flex flex-wrap items-center gap-2">
                  <span>{isTe ? item.titleTe : item.titleEn}</span>
                  {item.optional && !item.ok && (
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#FFF6EC] text-[#9A3412] border border-[#F0CFA6]">
                      {isTe ? 'ఐచ్ఛికం' : 'Optional'}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[#455B50] mt-0.5 leading-relaxed">
                  {isTe ? item.descTe : item.descEn}
                </p>
              </div>
            </div>

            {item.onAction && (
              <button
                type="button"
                onClick={item.onAction}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold border shrink-0 self-start sm:self-center cursor-pointer ${
                  item.ok
                    ? 'border-[#CFE0C7] bg-[#EFF5EA] text-[#1B6B3A]'
                    : 'border-[#1B6B3A] bg-white hover:bg-[#EFF5EA] text-[#1B6B3A]'
                }`}
              >
                <span>{isTe ? item.actionLabelTe : item.actionLabelEn}</span>
                {item.id !== 'storage-rules' && <ArrowRight className="w-3 h-3" />}
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
