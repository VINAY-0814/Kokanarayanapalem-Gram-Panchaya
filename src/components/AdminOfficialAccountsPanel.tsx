import { useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import type { Lang, OfficialRepresentative, SmartUserRole } from '../types/portal';
import { OFFICIAL_REPRESENTATIVES } from '../data/officialRepresentatives';
import {
  createOfficialAuthAccount,
  formatFirebaseEmailAuthError,
} from '../lib/firebase';
import {
  adminCreateOfficialProfile,
  type SmartUserProfile,
} from '../lib/firestoreService';
import { Modal } from './Modal';

interface AdminOfficialAccountsPanelProps {
  lang: Lang;
  representatives: OfficialRepresentative[];
  allUsers: SmartUserProfile[];
  currentUser: SmartUserProfile;
  onAccountCreated: (profile: SmartUserProfile) => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

interface CreatedCredentials {
  displayName: string;
  role: SmartUserRole;
  ward: number;
  email: string;
  password: string;
  verificationSent: boolean;
}

function generateStrongPassword(length = 12): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$%&*!';
  const all = upper + lower + digits + symbols;
  const pick = (pool: string, buf: Uint32Array, idx: number) => pool[buf[idx] % pool.length];
  const buf = new Uint32Array(length);
  crypto.getRandomValues(buf);
  const chars = [
    pick(upper, buf, 0),
    pick(lower, buf, 1),
    pick(digits, buf, 2),
    pick(symbols, buf, 3),
  ];
  for (let i = 4; i < length; i++) {
    chars.push(pick(all, buf, i));
  }
  // Fisher-Yates shuffle
  const shuffleBuf = new Uint32Array(chars.length);
  crypto.getRandomValues(shuffleBuf);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = shuffleBuf[i] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export function AdminOfficialAccountsPanel({
  lang,
  representatives,
  allUsers,
  currentUser,
  onAccountCreated,
  onToast,
}: AdminOfficialAccountsPanelProps) {
  const isTe = lang === 'te';
  const officialList = representatives.length > 0 ? representatives : OFFICIAL_REPRESENTATIVES;

  const [modalOpen, setModalOpen] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<SmartUserRole>('ward_member');
  const [ward, setWard] = useState(1);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorHint, setErrorHint] = useState('');

  const [createdCreds, setCreatedCreds] = useState<CreatedCredentials | null>(null);
  const [copiedField, setCopiedField] = useState<'email' | 'password' | 'all' | null>(null);

  const seatStatus = useMemo(() => {
    const map = new Map<string, SmartUserProfile>();
    for (const rep of officialList) {
      const match =
        (rep.linkedUid ? allUsers.find((u) => u.uid === rep.linkedUid) : undefined) ||
        allUsers.find(
          (u) =>
            u.isActive !== false &&
            ((rep.role === 'sarpanch' && u.role === 'sarpanch') ||
              (rep.role === 'ward_member' && u.role === 'ward_member' && u.ward === rep.wardNumber))
        );
      if (match) map.set(rep.id, match);
    }
    return map;
  }, [officialList, allUsers]);

  const openForPreset = (preset?: OfficialRepresentative) => {
    setErrorHint('');
    if (preset) {
      setDisplayName(preset.fullName);
      setRole(preset.role);
      setWard(preset.role === 'ward_member' ? Math.max(1, preset.wardNumber) : 0);
    } else {
      setDisplayName('');
      setRole('secretary');
      setWard(0);
    }
    setEmail('');
    setPassword(generateStrongPassword(12));
    setShowPwd(true);
    setModalOpen(true);
  };

  const copyText = async (value: string, field: 'email' | 'password' | 'all') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
      onToast(isTe ? 'కాపీ చేయబడింది!' : 'Copied to clipboard!', 'success');
    } catch {
      onToast(isTe ? 'కాపీ చేయడం విఫలమైంది.' : 'Unable to copy automatically.', 'error');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorHint('');

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      onToast(isTe ? 'దయచేసి సరైన ఇమెయిల్ నమోదు చేయండి.' : 'Enter a valid email address.', 'error');
      return;
    }
    if (password.length < 8) {
      onToast(
        isTe ? 'పాస్‌వర్డ్ కనీసం 8 అక్షరాలు ఉండాలి.' : 'Password must be at least 8 characters.',
        'error'
      );
      return;
    }
    const finalWard = role === 'ward_member' ? Math.max(1, Math.min(8, Number(ward) || 1)) : 0;

    setBusy(true);
    try {
      const created = await createOfficialAuthAccount({
        email: cleanEmail,
        password,
        displayName: displayName.trim() || 'Official',
        lang,
      });

      const profile = await adminCreateOfficialProfile({
        uid: created.uid,
        email: created.email,
        displayName: displayName.trim() || 'Official',
        role,
        ward: finalWard,
        preferredLang: lang,
        actorUid: currentUser.uid,
        actorRole: currentUser.role,
      });

      onAccountCreated(profile);
      setModalOpen(false);
      setCreatedCreds({
        displayName: profile.displayName,
        role: profile.role,
        ward: profile.ward,
        email: created.email,
        password,
        verificationSent: created.verificationSent,
      });
      setPassword('');
      onToast(
        isTe
          ? `${profile.displayName} కు ప్రత్యేక లాగిన్ ఖాతా సృష్టించబడింది!`
          : `Login account created for ${profile.displayName}!`,
        'success'
      );
    } catch (err) {
      const formatted = formatFirebaseEmailAuthError(err, lang);
      if (formatted.isConfigIssue) {
        setErrorHint(formatted.message);
      } else {
        setErrorHint(formatted.message);
      }
      onToast(formatted.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-[#DFE3D5] overflow-hidden">
      <div className="px-4 sm:px-5 py-4 bg-[#FAF9F3] border-b border-[#DFE3D5] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-sm sm:text-base text-[#162E21] flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#1B6B3A]" />
            <span>
              {isTe
                ? 'అధికారిక లాగిన్ ఖాతాలు (సర్పంచ్, వార్డు సభ్యులు & అడ్మిన్)'
                : 'Official Login Accounts (Sarpanch, Ward Members & Admin)'}
            </span>
          </h3>
          <p className="text-[11px] text-[#5C7065] mt-0.5 max-w-2xl">
            {isTe
              ? 'ప్రతి వార్డు సభ్యుడు, సర్పంచ్, కార్యదర్శి లేదా అడ్మిన్‌కు ప్రత్యేక ఇమెయిల్ & పాస్‌వర్డ్ ఖాతా సృష్టించండి. పాస్‌వర్డ్‌లు Firebase Auth లో సురక్షితంగా నిల్వ చేయబడతాయి; అవి ఎప్పుడూ డేటాబేస్‌లో సేవ్ చేయబడవు.'
              : 'Create dedicated email & password logins for each Ward Member, Sarpanch, Secretary, or Admin without signing out. Passwords are stored securely in Firebase Auth—never saved in Firestore.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => openForPreset()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1B6B3A] hover:bg-[#14532D] text-white text-xs font-bold cursor-pointer"
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span>{isTe ? '+ కొత్త అధికారిక లాగిన్' : '+ Create Custom Login'}</span>
        </button>
      </div>

      <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
        {officialList.map((rep) => {
          const linked = seatStatus.get(rep.id);
          return (
            <div
              key={rep.id}
              className={`rounded-xl border p-3 flex items-center justify-between gap-2 ${
                linked ? 'bg-[#F4F9F1] border-[#CFE0C7]' : 'bg-[#FAF9F3] border-[#DFE3D5]'
              }`}
            >
              <div className="min-w-0">
                <div className="font-bold text-[#162E21] truncate">
                  {rep.role === 'sarpanch'
                    ? isTe ? 'సర్పంచ్' : 'Sarpanch'
                    : isTe ? `వార్డు ${rep.wardNumber}` : `Ward ${rep.wardNumber}`}
                </div>
                <div className="text-[11px] text-[#455B50] truncate">
                  {isTe ? rep.fullNameTe : rep.fullName}
                </div>
                {linked ? (
                  <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#1B6B3A] mt-1">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>{isTe ? 'లాగిన్ సక్రియం' : 'Account Ready'}</span>
                  </div>
                ) : (
                  <div className="text-[10px] text-[#9A3412] font-semibold mt-1">
                    {isTe ? 'లాగిన్ ఇంకా లేదు' : 'No login yet'}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => openForPreset(rep)}
                className="shrink-0 px-2.5 py-1.5 rounded-lg border border-[#1B6B3A]/40 bg-white hover:bg-[#EFF5EA] text-[#1B6B3A] text-[11px] font-bold cursor-pointer"
              >
                {linked ? (isTe ? 'కొత్త ఖాతా' : 'Add Login') : (isTe ? 'సృష్టించు' : 'Create Login')}
              </button>
            </div>
          );
        })}
      </div>

      {/* Create Official Account Modal */}
      <Modal
        open={modalOpen}
        onClose={() => !busy && setModalOpen(false)}
        title={isTe ? 'ప్రత్యేక అధికారిక లాగిన్ సృష్టించండి' : 'Create Official Login Account'}
      >
        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <div className="rounded-xl bg-[#EFF5EA] border border-[#CFE0C7] px-3 py-2 text-[11px] text-[#1F4A2E] flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#1B6B3A]" />
            <span>
              {isTe
                ? 'దయచేసి ఆ అధికారి ఉపయోగించగల నిజమైన ఇమెయిల్ నమోదు చేయండి. ఖాతా సృష్టించగానే Firebase ధృవీకరణ లింక్ పంపబడుతుంది.'
                : 'Use a real email address the official can open—Firebase will send a verification link for first-time sign-in and password resets.'}
            </span>
          </div>

          {errorHint && (
            <div className="rounded-xl bg-[#FCEBE9] border border-[#F1C5C1] px-3 py-2 text-[11px] text-[#A62B22]">
              {errorHint}
            </div>
          )}

          <div>
            <label className="block font-semibold text-[#455B50] mb-1">
              {isTe ? 'పూర్తి పేరు *' : 'Official Display Name *'}
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={isTe ? 'ఉదా: దాసరి కామేశ్వరి' : 'e.g. Dasari Kameswari'}
              className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#455B50] mb-1">
                {isTe ? 'పాత్ర *' : 'Role *'}
              </label>
              <select
                value={role}
                onChange={(e) => {
                  const next = e.target.value as SmartUserRole;
                  setRole(next);
                  if (next === 'ward_member' && ward < 1) setWard(1);
                  if (next !== 'ward_member') setWard(0);
                }}
                className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white"
              >
                <option value="ward_member">{isTe ? 'వార్డు సభ్యుడు (ward_member)' : 'Ward Member (ward_member)'}</option>
                <option value="sarpanch">{isTe ? 'సర్పంచ్ (sarpanch)' : 'Sarpanch (sarpanch)'}</option>
                <option value="secretary">{isTe ? 'కార్యదర్శి (secretary)' : 'Secretary (secretary)'}</option>
                <option value="admin">{isTe ? 'అడ్మినిస్ట్రేటర్ (admin)' : 'Administrator (admin)'}</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#455B50] mb-1">
                {isTe ? 'వార్డు కేటాయింపు' : 'Assigned Ward'}
              </label>
              <select
                disabled={role !== 'ward_member'}
                value={role === 'ward_member' ? ward : 0}
                onChange={(e) => setWard(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white disabled:bg-[#F4F6EE]"
              >
                {role !== 'ward_member' ? (
                  <option value={0}>{isTe ? 'గ్రామం మొత్తం (All)' : 'Village-wide (All)'}</option>
                ) : (
                  [1, 2, 3, 4, 5, 6, 7, 8].map((w) => (
                    <option key={w} value={w}>
                      {isTe ? `వార్డు ${w}` : `Ward ${w}`}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#455B50] mb-1">
              {isTe ? 'లాగిన్ ఇమెయిల్ *' : 'Login Email Address *'}
            </label>
            <input
              type="email"
              required
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="official.name@gmail.com"
              className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-semibold text-[#455B50]">
                {isTe ? 'ప్రారంభ పాస్‌వర్డ్ (కనీసం 8 అక్షరాలు) *' : 'Initial Password (min 8 chars) *'}
              </label>
              <button
                type="button"
                onClick={() => setPassword(generateStrongPassword(12))}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1B6B3A] hover:underline cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>{isTe ? 'కొత్త పాస్‌వర్డ్' : 'Generate Strong'}</span>
              </button>
            </div>
            <div className="relative">
              <input
                type={showPwd ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-3 pr-10 py-2 rounded-lg border border-[#DFE3D5] bg-white font-mono"
              />
              <button
                type="button"
                onClick={() => setShowPwd((v) => !v)}
                aria-label={showPwd ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#667B70] cursor-pointer"
              >
                {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-[#DFE3D5] font-semibold cursor-pointer"
            >
              {isTe ? 'రద్దు' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1B6B3A] hover:bg-[#14532D] text-white font-bold cursor-pointer disabled:opacity-60"
            >
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{isTe ? 'లాగిన్ ఖాతా సృష్టించు' : 'Create Account'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* One-Time Credentials Handover Modal */}
      <Modal
        open={Boolean(createdCreds)}
        onClose={() => setCreatedCreds(null)}
        title={isTe ? 'ఖాతా సిద్ధం — లాగిన్ వివరాలు' : 'Account Ready — Share Login Privately'}
      >
        {createdCreds && (
          <div className="space-y-3.5 text-xs">
            <div className="rounded-xl bg-[#FFF6EC] border border-[#F0CFA6] p-3 text-[#6B3A10] leading-relaxed">
              {isTe
                ? 'ముఖ్య గమనిక: ఈ పాస్‌వర్డ్ ఒక్కసారే చూపించబడుతుంది మరియు డేటాబేస్‌లో సేవ్ చేయబడదు. ఇప్పుడే కాపీ చేసి ఆ అధికారికి సురక్షితంగా పంపండి.'
                : 'Important: This password is shown only once and is NOT stored in Firestore. Copy and share it privately with the official now. Later, use "Reset Password" to send a reset link.'}
            </div>

            <div className="rounded-xl border border-[#DFE3D5] bg-[#FAF9F3] p-3.5 space-y-2.5">
              <div>
                <div className="text-[10px] font-semibold uppercase text-[#667B70]">
                  {isTe ? 'పేరు & పాత్ర' : 'Name & Role'}
                </div>
                <div className="font-bold text-[#162E21]">
                  {createdCreds.displayName} — {createdCreds.role}
                  {createdCreds.ward > 0 ? ` (Ward ${createdCreds.ward})` : ''}
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase text-[#667B70]">Email</div>
                  <div className="font-mono font-bold text-[#162E21] break-all">{createdCreds.email}</div>
                </div>
                <button
                  type="button"
                  onClick={() => copyText(createdCreds.email, 'email')}
                  className="shrink-0 p-1.5 rounded border border-[#DFE3D5] bg-white cursor-pointer"
                >
                  {copiedField === 'email' ? <Check className="w-3.5 h-3.5 text-[#1B6B3A]" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase text-[#667B70]">
                    {isTe ? 'ప్రారంభ పాస్‌వర్డ్' : 'Initial Password'}
                  </div>
                  <div className="font-mono font-bold text-[#1B6B3A] break-all">{createdCreds.password}</div>
                </div>
                <button
                  type="button"
                  onClick={() => copyText(createdCreds.password, 'password')}
                  className="shrink-0 p-1.5 rounded border border-[#DFE3D5] bg-white cursor-pointer"
                >
                  {copiedField === 'password' ? <Check className="w-3.5 h-3.5 text-[#1B6B3A]" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
              <div className="text-[11px] text-[#455B50] pt-1 border-t border-[#E5E8DC]">
                {createdCreds.verificationSent
                  ? isTe
                    ? '✓ ధృవీకరణ ఇమెయిల్ పంపబడింది. మొదటి లాగిన్‌కు ముందు ఇన్‌బాక్స్‌లోని లింక్‌పై క్లిక్ చేయాలి.'
                    : '✓ Verification email sent. Ask the official to click that inbox link before signing in.'
                  : isTe
                    ? '⚠ ధృవీకరణ ఇమెయిల్ పంపలేకపోయాం. మొదటి లాగిన్ సమయంలో కొత్త లింక్ పంపబడుతుంది.'
                    : 'Verification email could not be sent right now; they will receive a resend option when signing in.'}
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const text = [
                    `Kokanarayanapalem Gram Panchayat Portal`,
                    `Name: ${createdCreds.displayName}`,
                    `Role: ${createdCreds.role}${createdCreds.ward > 0 ? ` (Ward ${createdCreds.ward})` : ''}`,
                    `Portal: ${window.location.origin}/#/login-ward`,
                    `Email: ${createdCreds.email}`,
                    `Initial Password: ${createdCreds.password}`,
                    `Note: Click the verification link in your email inbox before signing in, and change your password after login.`,
                  ].join('\n');
                  void copyText(text, 'all');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1B6B3A] text-white font-bold cursor-pointer"
              >
                {copiedField === 'all' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{isTe ? 'అన్ని వివరాలు కాపీ చేయండి' : 'Copy Full Instructions'}</span>
              </button>
              <button
                type="button"
                onClick={() => setCreatedCreds(null)}
                className="px-4 py-2 rounded-lg border border-[#DFE3D5] font-semibold cursor-pointer"
              >
                {isTe ? 'పూర్తయింది' : 'Done'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
