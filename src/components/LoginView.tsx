import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { ConfirmationResult, RecaptchaVerifier } from 'firebase/auth';
import {
  ArrowLeft,
  Crown,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  MailCheck,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
  Users,
} from 'lucide-react';
import type { Lang, PortalData, SessionRole, TabId } from '../types/portal';
import { PANCHAYAT_LOGO_SRC, VILLAGE_HERO_VIDEO_SRC, normalizePhone } from '../utils/portalHelpers';
import {
  auth,
  clearPhoneRecaptcha,
  createPhoneRecaptcha,
  formatFirebaseEmailAuthError,
  formatFirebasePhoneAuthError,
  getFirebaseConfigHealth,
  refreshAuthVerification,
  resendVerificationEmail,
  sendFirebasePhoneOtp,
  sendPasswordReset,
  setFirebaseAuthLanguage,
  signInWithEmailPassword,
  signOutFirebase,
  signUpWithEmailPassword,
} from '../lib/firebase';

const RECAPTCHA_CONTAINER_ID = 'recaptcha-container';

interface LoginViewProps {
  mode: 'login-public' | 'login-ward' | 'login-sarpanch';
  lang: Lang;
  data: PortalData;
  onSwitchMode: (tab: TabId) => void;
  onSignInGoogle: () => Promise<void>;
  onPhoneSignedIn: () => Promise<void>;
  onEmailSignedIn: () => Promise<void>;
  onEnterDemoRole: (demoRole: SessionRole) => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

export function LoginView({
  mode,
  lang,
  data,
  onSwitchMode,
  onSignInGoogle,
  onPhoneSignedIn,
  onEmailSignedIn,
  onEnterDemoRole,
  onToast,
}: LoginViewProps) {
  const isTe = lang === 'te';
  const [authMethod, setAuthMethod] = useState<'phone' | 'email'>('email');
  const [phone, setPhone] = useState('');
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [otpInput, setOtpInput] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [setupHint, setSetupHint] = useState('');
  const [captchaHint, setCaptchaHint] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

  // Email / Password state
  const [emailMode, setEmailMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailBusy, setEmailBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState<string | null>(() => {
    const u = auth.currentUser;
    return u && u.email && !u.emailVerified && !u.phoneNumber ? u.email : null;
  });

  const resetRecaptcha = useCallback(() => {
    clearPhoneRecaptcha(recaptchaRef.current, RECAPTCHA_CONTAINER_ID);
    recaptchaRef.current = null;
  }, []);

  useEffect(() => {
    setFirebaseAuthLanguage(lang);
  }, [lang]);

  useEffect(() => {
    const health = getFirebaseConfigHealth();
    if (!health.configured) {
      setSetupHint(
        isTe
          ? `Firebase కాన్ఫిగరేషన్ అసంపూర్ణంగా ఉంది (${health.missingFields.join(', ')}). ప్రస్తుతం ఫోన్ OTP అందుబాటులో లేదు.`
          : `Firebase configuration is incomplete (${health.missingFields.join(', ')}). Phone OTP is currently unavailable.`
      );
    }
  }, [isTe]);

  useEffect(() => {
    setStep('phone');
    setOtpInput('');
    setSecondsLeft(0);
    setSetupHint('');
    setCaptchaHint('');
    setConfirmation(null);
    resetRecaptcha();
  }, [mode, resetRecaptcha]);

  useEffect(() => {
    if (authMethod !== 'phone') {
      resetRecaptcha();
      setCaptchaHint('');
    }
    setSetupHint('');
  }, [authMethod, resetRecaptcha]);

  useEffect(() => {
    if (pendingVerifyEmail) {
      setAuthMethod('email');
    }
  }, [pendingVerifyEmail]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const t = window.setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(t);
  }, [secondsLeft]);

  useEffect(() => {
    return () => {
      resetRecaptcha();
    };
  }, [resetRecaptcha]);

  const matchedWard = data.wards.find(
    (w) => normalizePhone(w.phone) === normalizePhone(phone)
  );
  const isSarpanchPhone =
    normalizePhone(phone) === normalizePhone(data.meta.sarpanch.phone);

  const handleSendOtp = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    setSetupHint('');
    setCaptchaHint('');

    const health = getFirebaseConfigHealth();
    if (!health.configured) {
      setSetupHint(
        isTe
          ? `Firebase కాన్ఫిగరేషన్ అసంపూర్ణంగా ఉంది (${health.missingFields.join(', ')}).`
          : `Firebase configuration is incomplete (${health.missingFields.join(', ')}).`
      );
      return;
    }

    const digits = normalizePhone(phone);
    if (digits.length !== 10) {
      onToast(
        isTe ? 'దయచేసి సరైన 10 అంకెల మొబైల్ నంబర్ నమోదు చేయండి' : 'Enter a valid 10-digit mobile number',
        'error'
      );
      return;
    }

    setSending(true);
    try {
      setFirebaseAuthLanguage(lang);
      if (!recaptchaRef.current) {
        recaptchaRef.current = await createPhoneRecaptcha(RECAPTCHA_CONTAINER_ID, {
          onSolved: () => setCaptchaHint(''),
          onExpired: () => {
            setCaptchaHint(
              isTe
                ? 'reCAPTCHA గడువు ముగిసింది. దయచేసి మళ్లీ "I\'m not a robot" పూర్తి చేసి ప్రయత్నించండి.'
                : 'reCAPTCHA expired. Please complete the verification checkbox again.'
            );
            resetRecaptcha();
          },
          onError: () => {
            setCaptchaHint(
              isTe
                ? 'reCAPTCHA లోడ్ అవ్వలేదు. నెట్‌వర్క్ లేదా Authorized domains తనిఖీ చేసి మళ్లీ ప్రయత్నించండి.'
                : 'reCAPTCHA failed to load. Check your connection or Firebase Authorized domains and retry.'
            );
            resetRecaptcha();
          },
        });
      }

      const result = await sendFirebasePhoneOtp(`+91${digits}`, recaptchaRef.current);
      setConfirmation(result);
      setStep('otp');
      setOtpInput('');
      setSecondsLeft(120);
      onToast(
        isTe
          ? `+91 ${digits} కు Firebase SMS OTP పంపబడింది.`
          : `Firebase SMS OTP sent to +91 ${digits}.`,
        'success'
      );
    } catch (err: unknown) {
      resetRecaptcha();
      const formatted = formatFirebasePhoneAuthError(err, lang);
      if (formatted.isConfigIssue) {
        setSetupHint(formatted.message);
      } else {
        onToast(formatted.message, 'error');
      }
    } finally {
      setSending(false);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (!confirmation) {
      onToast(
        isTe ? 'ముందుగా OTP ను మళ్లీ పంపండి.' : 'Please request an OTP first.',
        'error'
      );
      return;
    }
    if (otpInput.trim().length !== 6) {
      onToast(
        isTe ? '6 అంకెల SMS OTP నమోదు చేయండి.' : 'Enter the 6-digit SMS OTP.',
        'error'
      );
      return;
    }
    setVerifying(true);
    try {
      await confirmation.confirm(otpInput.trim());
      await onPhoneSignedIn();
      resetRecaptcha();
      onSwitchMode('home');
    } catch (err: unknown) {
      const formatted = formatFirebasePhoneAuthError(err, lang);
      onToast(formatted.message, 'error');
    } finally {
      setVerifying(false);
    }
  };

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSetupHint('');

    const health = getFirebaseConfigHealth();
    if (!health.configured) {
      setSetupHint(
        isTe
          ? `Firebase కాన్ఫిగరేషన్ అసంపూర్ణంగా ఉంది (${health.missingFields.join(', ')}).`
          : `Firebase configuration is incomplete (${health.missingFields.join(', ')}).`
      );
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      onToast(
        isTe ? 'దయచేసి సరైన ఇమెయిల్ చిరునామాను నమోదు చేయండి.' : 'Please enter a valid email address.',
        'error'
      );
      return;
    }
    if (emailMode === 'signup' && password.length < 6) {
      onToast(
        isTe ? 'పాస్‌వర్డ్ కనీసం 6 అక్షరాలు ఉండాలి.' : 'Password must be at least 6 characters.',
        'error'
      );
      return;
    }

    setEmailBusy(true);
    try {
      setFirebaseAuthLanguage(lang);
      if (emailMode === 'signup') {
        const user = await signUpWithEmailPassword(trimmedEmail, password, displayName);
        setPendingVerifyEmail(user.email || trimmedEmail);
        onToast(
          isTe
            ? `ధృవీకరణ లింక్ ${trimmedEmail} కు పంపబడింది. ఇన్‌బాక్స్ తనిఖీ చేయండి.`
            : `Verification email sent to ${trimmedEmail}. Please check your inbox.`,
          'success'
        );
      } else {
        const user = await signInWithEmailPassword(trimmedEmail, password);
        if (!user.emailVerified) {
          setPendingVerifyEmail(user.email || trimmedEmail);
          onToast(
            isTe
              ? 'సైన్ ఇన్ కొనసాగించడానికి ముందు మీ ఇమెయిల్‌ను ధృవీకరించండి.'
              : 'Please verify your email address before continuing.',
            'info'
          );
          return;
        }
        setPendingVerifyEmail(null);
        await onEmailSignedIn();
        onSwitchMode('home');
      }
    } catch (err: unknown) {
      const formatted = formatFirebaseEmailAuthError(err, lang);
      if (formatted.isConfigIssue) {
        setSetupHint(formatted.message);
      } else {
        onToast(formatted.message, 'error');
      }
    } finally {
      setEmailBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    setSetupHint('');
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      onToast(
        isTe
          ? 'పాస్‌వర్డ్ రీసెట్ చేయడానికి ముందుగా మీ ఇమెయిల్ నమోదు చేయండి.'
          : 'Enter your email address above first to receive a reset link.',
        'error'
      );
      return;
    }
    setResetBusy(true);
    try {
      setFirebaseAuthLanguage(lang);
      await sendPasswordReset(trimmedEmail);
      onToast(
        isTe
          ? `పాస్‌వర్డ్ రీసెట్ లింక్ ${trimmedEmail} కు పంపబడింది.`
          : `Password reset email sent to ${trimmedEmail}.`,
        'success'
      );
    } catch (err: unknown) {
      const formatted = formatFirebaseEmailAuthError(err, lang);
      if (formatted.isConfigIssue) {
        setSetupHint(formatted.message);
      } else {
        onToast(formatted.message, 'error');
      }
    } finally {
      setResetBusy(false);
    }
  };

  const handleResendVerification = async () => {
    setVerifyBusy(true);
    try {
      setFirebaseAuthLanguage(lang);
      await resendVerificationEmail();
      onToast(
        isTe
          ? 'కొత్త ధృవీకరణ ఇమెయిల్ పంపబడింది. మీ ఇన్‌బాక్స్/స్పామ్ తనిఖీ చేయండి.'
          : 'Verification email resent. Please check your inbox or spam folder.',
        'success'
      );
    } catch (err: unknown) {
      const formatted = formatFirebaseEmailAuthError(err, lang);
      onToast(formatted.message, 'error');
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleCheckVerified = async () => {
    setVerifyBusy(true);
    try {
      const refreshed = await refreshAuthVerification();
      if (refreshed && refreshed.emailVerified) {
        setPendingVerifyEmail(null);
        await onEmailSignedIn();
        onSwitchMode('home');
      } else {
        onToast(
          isTe
            ? 'ఇమెయిల్ ఇంకా ధృవీకరించబడలేదు. మీ ఇన్‌బాక్స్‌లోని లింక్‌ను క్లిక్ చేసి మళ్లీ ప్రయత్నించండి.'
            : 'Email is not verified yet. Click the link in your inbox, then try again.',
          'info'
        );
      }
    } catch (err: unknown) {
      const formatted = formatFirebaseEmailAuthError(err, lang);
      onToast(formatted.message, 'error');
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleCancelPendingVerify = async () => {
    try {
      await signOutFirebase();
    } catch {
      // non-fatal
    }
    setPendingVerifyEmail(null);
    setPassword('');
  };

  const roleHeader =
    mode === 'login-sarpanch'
      ? {
          title: isTe ? 'సర్పంచ్ ప్రధాన లాగిన్' : 'Sarpanch Head Login',
          sub: isTe
            ? 'నిధులు, ₹3,000 పథకం, గ్రామ సభ మరియు ప్రకటనల పూర్తి నిర్వహణ. (అడ్మిన్ పాత్ర కేటాయింపు ఆధారంగా)'
            : 'Full management access to funds, ₹3,000 welfare, meetings, and notices (role assigned by admin).',
          accent: '#D97724',
          icon: Crown,
        }
      : mode === 'login-ward'
        ? {
            title: isTe ? 'వార్డు సభ్యుడి లాగిన్' : 'Ward Member Login',
            sub: isTe
              ? 'మీ వార్డు పనులు, ఫిర్యాదుల పరిష్కారం & గ్రామ సభ ఇన్‌పుట్‌ల కోసం సైన్ ఇన్.'
              : 'Update your ward works, resolve complaints, and submit Gram Sabha inputs.',
            accent: '#356E78',
            icon: Users,
          }
        : {
            title: isTe ? 'గ్రామ ప్రజల లాగిన్' : 'Citizen Public Login',
            sub: isTe
              ? 'వాయిస్ ఫిర్యాదులు నమోదు చేయడానికి, రియల్-టైమ్ అలర్ట్లు పొందడానికి మరియు ఓటు వేయడానికి సైన్ ఇన్ చేయండి.'
              : 'Sign in to submit routed voice complaints, track status, and vote in Gram Sabha polls.',
            accent: '#1B6B3A',
            icon: ShieldCheck,
          };

  const RoleIcon = roleHeader.icon;

  return (
    <div id="main-content" className="relative min-h-[calc(100vh-140px)] flex items-center justify-center px-4 sm:px-6 py-10 overflow-hidden bg-[#FAF9F3]">
      <video
        src={VILLAGE_HERO_VIDEO_SRC}
        autoPlay
        loop
        muted
        playsInline
        className="absolute inset-0 w-full h-full object-cover opacity-20 pointer-events-none select-none"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-[#FAF9F3]/80 via-[#FAF9F3]/75 to-[#FAF9F3]/90 pointer-events-none" />

      <div className="relative z-10 w-full max-w-lg space-y-4 fade-in">
        <button
          type="button"
          onClick={() => onSwitchMode('home')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B6B3A] hover:underline cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{isTe ? 'హోమ్ పేజీకి తిరిగి వెళ్లండి' : 'Back to Homepage'}</span>
        </button>

        {/* Role Context Tabs */}
        <div className="grid grid-cols-3 gap-1 p-1 bg-white/95 border border-[#DFE3D5] rounded-xl shadow-xs">
          {([
            { id: 'login-public', label: isTe ? 'ప్రజలు' : 'Public' },
            { id: 'login-ward', label: isTe ? 'వార్డు సభ్యుడు' : 'Ward Member' },
            { id: 'login-sarpanch', label: isTe ? 'సర్పంచ్' : 'Sarpanch' },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onSwitchMode(t.id)}
              className={`py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                mode === t.id
                  ? 'bg-[#1B6B3A] text-white'
                  : 'text-[#455B50] hover:text-[#162E21]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Main Card */}
        <div className="bg-white/95 backdrop-blur-md border border-[#DFE3D5] rounded-2xl shadow-lg overflow-hidden">
          <div className="h-1.5" style={{ backgroundColor: roleHeader.accent }} />
          <div className="p-6 sm:p-8 space-y-5">
            <div className="flex items-start gap-3.5">
              <img
                src={PANCHAYAT_LOGO_SRC}
                alt="Logo"
                className="w-12 h-12 rounded-full border border-[#DFE3D5] object-cover shrink-0"
              />
              <div>
                <h2 className="text-xl font-bold text-[#162E21] flex items-center gap-2">
                  <RoleIcon className="w-5 h-5" style={{ color: roleHeader.accent }} />
                  <span>{roleHeader.title}</span>
                </h2>
                <p className="text-xs text-[#455B50] mt-1 leading-relaxed">{roleHeader.sub}</p>
              </div>
            </div>

            {/* Primary Verified Sign-In: Google */}
            <div className="rounded-xl bg-[#EFF5EA] border border-[#CFE0C7] p-3.5 space-y-2">
              <div className="text-xs font-bold text-[#1B6B3A]">
                {isTe
                  ? 'అధికారిక స్మార్ట్ పంచాయతీ సైన్ ఇన్ (Google)'
                  : 'Official Smart Panchayat Sign-In (Google)'}
              </div>
              <p className="text-[11px] text-[#455B50]">
                {isTe
                  ? 'తక్షణ ధృవీకరణతో వాయిస్ ఫిర్యాదులు, రియల్-టైమ్ అలర్ట్లు, గ్రామ సభ ఓటింగ్ మరియు వార్డు/సర్పంచ్ డ్యాష్‌బోర్డులు తెరుచుకుంటాయి.'
                  : 'Instant verified sign-in for routed voice complaints, real-time notifications, one-vote polls, and official dashboards.'}
              </p>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await onSignInGoogle();
                    onSwitchMode('home');
                  } catch (e) {
                    const formatted = formatFirebasePhoneAuthError(e, lang);
                    if (formatted.isConfigIssue) {
                      setSetupHint(formatted.message);
                    } else {
                      onToast(e instanceof Error ? e.message : 'Sign-in cancelled.', 'error');
                    }
                  }
                }}
                className="w-full py-2.5 rounded-lg bg-[#1B6B3A] hover:bg-[#14532D] text-white text-xs sm:text-sm font-bold cursor-pointer transition"
              >
                {isTe ? 'Google ఖాతాతో కొనసాగండి' : 'Continue with Google'}
              </button>
            </div>

            <div className="relative flex items-center justify-center">
              <div className="border-t border-[#DFE3D5] w-full" />
              <span className="bg-white px-2 text-[10px] text-[#667B70] uppercase tracking-wider shrink-0">
                {isTe ? 'లేదా ఇమెయిల్ / ఫోన్ OTP' : 'OR PHONE OTP / EMAIL'}
              </span>
              <div className="border-t border-[#DFE3D5] w-full" />
            </div>

            {/* Auth Method Switch */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#F4F6EE] border border-[#DFE3D5] rounded-xl">
              <button
                type="button"
                onClick={() => setAuthMethod('email')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  authMethod === 'email'
                    ? 'bg-white text-[#162E21] shadow-xs border border-[#DFE3D5]'
                    : 'text-[#455B50] hover:text-[#162E21]'
                }`}
              >
                <Mail className="w-3.5 h-3.5" />
                <span>{isTe ? 'ఇమెయిల్ & పాస్‌వర్డ్' : 'Email & Password'}</span>
              </button>
              <button
                type="button"
                onClick={() => setAuthMethod('phone')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  authMethod === 'phone'
                    ? 'bg-white text-[#162E21] shadow-xs border border-[#DFE3D5]'
                    : 'text-[#455B50] hover:text-[#162E21]'
                }`}
              >
                <PhoneCall className="w-3.5 h-3.5" />
                <span>{isTe ? 'ఫోన్ OTP' : 'Phone OTP'}</span>
              </button>
            </div>

            {setupHint && (
              <div className="rounded-xl bg-[#FFF6EC] border border-[#F0CFA6] p-3.5 text-xs text-[#6B3A10] flex items-start gap-2 leading-relaxed">
                <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#D97724]" />
                <span>{setupHint}</span>
              </div>
            )}

            {authMethod === 'phone' ? (
              <>
                {captchaHint && (
                  <div className="rounded-xl bg-[#FCEBE9] border border-[#F2C0BC] p-3 text-xs text-[#A62B22] flex items-start gap-2 leading-relaxed">
                    <Info className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{captchaHint}</span>
                  </div>
                )}

                {step === 'phone' ? (
                  <form onSubmit={handleSendOtp} className="space-y-4 text-sm">
                    <div>
                      <label className="block text-xs font-semibold text-[#455B50] mb-1">
                        {isTe ? 'మొబైల్ నంబర్ (+91, 10 అంకెలు) *' : 'Mobile Number (+91, 10 Digits) *'}
                      </label>
                      <div className="relative">
                        <PhoneCall className="w-4 h-4 text-[#667B70] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="tel"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                          placeholder="9848011001"
                          className="w-full pl-9 pr-3.5 py-2.5 rounded-lg border border-[#DFE3D5] bg-white tabular-nums focus:border-[#1B6B3A] outline-none"
                        />
                      </div>
                    </div>

                    {mode === 'login-ward' && matchedWard && (
                      <div className="text-xs font-semibold text-[#1B6B3A] bg-[#EFF5EA] border border-[#CFE0C7] rounded-lg px-3 py-2">
                        {isTe
                          ? `గుర్తించబడిన వార్డు: వార్డు ${matchedWard.id} — ${matchedWard.memberTe}`
                          : `Matched Ward: Ward ${matchedWard.id} — ${matchedWard.member}`}
                      </div>
                    )}

                    {mode === 'login-sarpanch' && isSarpanchPhone && (
                      <div className="text-xs font-semibold text-[#9A3412] bg-[#FFF6EC] border border-[#F0CFA6] rounded-lg px-3 py-2">
                        {isTe
                          ? 'నమోదిత సర్పంచ్ నంబర్ గుర్తించబడింది. అధికారిక పాత్ర అడ్మిన్ ధృవీకరణ తర్వాత వర్తిస్తుంది.'
                          : 'Registered Sarpanch number recognized. Official role applies once verified by Admin.'}
                      </div>
                    )}

                    <div id={RECAPTCHA_CONTAINER_ID} className="flex justify-center min-h-[12px]" />

                    <button
                      type="submit"
                      disabled={sending}
                      className="w-full py-2.5 rounded-lg text-white text-sm font-semibold transition cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
                      style={{ backgroundColor: roleHeader.accent }}
                    >
                      {sending && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>{isTe ? 'SMS OTP పంపండి' : 'Send SMS OTP'}</span>
                    </button>

                    <p className="text-[11px] text-[#667B70] leading-relaxed">
                      {isTe
                        ? 'గమనిక: నిజమైన SMS OTP కోసం Firebase Console లో Phone Sign-In ఎనేబుల్ చేసి ఉండాలి. వార్డు/సర్పంచ్ అధికారిక అనుమతులు అడ్మిన్ కేటాయింపు ద్వారా మాత్రమే మంజూరవుతాయి.'
                        : 'Note: Real SMS OTP requires Phone Sign-In enabled in Firebase Console. Ward Member and Sarpanch privileges are strictly enforced by Admin role mapping.'}
                    </p>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyOtp} className="space-y-4 text-sm">
                    <div className="bg-[#EFF5EA] border border-[#C8DFBE] rounded-xl p-3.5 text-xs text-[#162E21] flex items-center justify-between gap-2">
                      <span>
                        {isTe
                          ? `+91 ${normalizePhone(phone)} కు SMS OTP పంపబడింది.`
                          : `SMS OTP sent to +91 ${normalizePhone(phone)}.`}
                      </span>
                      {secondsLeft > 0 ? (
                        <span className="tabular-nums text-[#455B50] font-semibold">
                          {secondsLeft}s
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setStep('phone');
                            setConfirmation(null);
                            setOtpInput('');
                            resetRecaptcha();
                          }}
                          className="inline-flex items-center gap-1 text-[#1B6B3A] font-bold hover:underline cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>{isTe ? 'మళ్లీ పంపండి' : 'Resend OTP'}</span>
                        </button>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#455B50] mb-1">
                        {isTe ? '6 అంకెల SMS OTP నమోదు చేయండి' : 'Enter 6-Digit SMS OTP'}
                      </label>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-[#667B70] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={6}
                          required
                          value={otpInput}
                          onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[#DFE3D5] font-mono text-base tracking-[0.25em] focus:border-[#1B6B3A] outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setStep('phone');
                          setConfirmation(null);
                          setOtpInput('');
                          resetRecaptcha();
                        }}
                        className="px-4 py-2.5 rounded-lg border border-[#DFE3D5] text-xs font-semibold text-[#455B50] cursor-pointer"
                      >
                        {isTe ? 'వెనుకకు' : 'Back'}
                      </button>
                      <button
                        type="submit"
                        disabled={verifying}
                        className="flex-1 py-2.5 rounded-lg text-white text-sm font-semibold transition cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
                        style={{ backgroundColor: roleHeader.accent }}
                      >
                        {verifying && <Loader2 className="w-4 h-4 animate-spin" />}
                        <span>{isTe ? 'నిర్ధారించి ప్రవేశించండి' : 'Verify & Sign In'}</span>
                      </button>
                    </div>
                  </form>
                )}
              </>
            ) : pendingVerifyEmail ? (
              <div className="rounded-xl bg-[#FFF6EC] border border-[#F0CFA6] p-4 space-y-3 text-xs text-[#6B3A10]">
                <div className="flex items-start gap-2.5">
                  <MailCheck className="w-5 h-5 text-[#D97724] shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-bold text-sm text-[#4A2508]">
                      {isTe ? 'మీ ఇమెయిల్‌ను ధృవీకరించండి' : 'Verify Your Email Address'}
                    </div>
                    <p className="leading-relaxed">
                      {isTe
                        ? `${pendingVerifyEmail} కు ధృవీకరణ లింక్ పంపబడింది. మీ ఇన్‌బాక్స్ (లేదా స్పామ్ ఫోల్డర్) లోని లింక్‌ను క్లిక్ చేసిన తర్వాత దిగువ బటన్ నొక్కండి.`
                        : `A verification link was sent to ${pendingVerifyEmail}. Click the link in your inbox (or spam folder), then press the button below to continue.`}
                    </p>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    disabled={verifyBusy}
                    onClick={handleCheckVerified}
                    className="flex-1 py-2.5 px-3 rounded-lg bg-[#1B6B3A] hover:bg-[#14532D] text-white font-bold cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1.5"
                  >
                    {verifyBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{isTe ? 'ధృవీకరించాను — కొనసాగండి' : "I've Verified — Continue"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={verifyBusy}
                    onClick={handleResendVerification}
                    className="py-2.5 px-3 rounded-lg bg-white border border-[#E6B882] text-[#6B3A10] font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {isTe ? 'మళ్లీ పంపండి' : 'Resend Email'}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleCancelPendingVerify}
                  className="text-[11px] font-semibold text-[#6B3A10] underline cursor-pointer"
                >
                  {isTe ? 'వేరే ఖాతా ఉపయోగించండి' : 'Use a different account'}
                </button>
              </div>
            ) : (
              <form onSubmit={handleEmailSubmit} className="space-y-4 text-sm">
                <div className="flex items-center justify-between border-b border-[#DFE3D5] pb-2">
                  <div className="flex items-center gap-3 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setEmailMode('signin')}
                      className={`pb-1 border-b-2 transition cursor-pointer ${
                        emailMode === 'signin'
                          ? 'border-[#1B6B3A] text-[#1B6B3A]'
                          : 'border-transparent text-[#667B70] hover:text-[#162E21]'
                      }`}
                    >
                      {isTe ? 'సైన్ ఇన్' : 'Sign In'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEmailMode('signup')}
                      className={`pb-1 border-b-2 transition cursor-pointer ${
                        emailMode === 'signup'
                          ? 'border-[#1B6B3A] text-[#1B6B3A]'
                          : 'border-transparent text-[#667B70] hover:text-[#162E21]'
                      }`}
                    >
                      {isTe ? 'కొత్త ఖాతా' : 'Create Account'}
                    </button>
                  </div>
                </div>

                {emailMode === 'signup' && (
                  <div>
                    <label className="block text-xs font-semibold text-[#455B50] mb-1">
                      {isTe ? 'మీ పూర్తి పేరు' : 'Full Name'}
                    </label>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-[#667B70] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        autoComplete="name"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder={isTe ? 'ఉదా: రమేష్ కుమార్' : 'e.g. Ramesh Kumar'}
                        className="w-full pl-9 pr-3.5 py-2.5 rounded-lg border border-[#DFE3D5] bg-white focus:border-[#1B6B3A] outline-none"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#455B50] mb-1">
                    {isTe ? 'ఇమెయిల్ చిరునామా *' : 'Email Address *'}
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#667B70] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full pl-9 pr-3.5 py-2.5 rounded-lg border border-[#DFE3D5] bg-white focus:border-[#1B6B3A] outline-none"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-[#455B50]">
                      {isTe ? 'పాస్‌వర్డ్ *' : 'Password *'}
                    </label>
                    {emailMode === 'signin' && (
                      <button
                        type="button"
                        disabled={resetBusy}
                        onClick={handleForgotPassword}
                        className="text-[11px] font-semibold text-[#1B6B3A] hover:underline cursor-pointer disabled:opacity-60"
                      >
                        {resetBusy
                          ? (isTe ? 'పంపబడుతోంది...' : 'Sending...')
                          : (isTe ? 'పాస్‌వర్డ్ మర్చిపోయారా?' : 'Forgot Password?')}
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#667B70] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={emailMode === 'signup' ? 'new-password' : 'current-password'}
                      minLength={emailMode === 'signup' ? 6 : undefined}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={emailMode === 'signup' ? (isTe ? 'కనీసం 6 అక్షరాలు' : 'Min 6 characters') : '••••••••'}
                      className="w-full pl-9 pr-10 py-2.5 rounded-lg border border-[#DFE3D5] bg-white focus:border-[#1B6B3A] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#667B70] hover:text-[#162E21] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={emailBusy}
                  className="w-full py-2.5 rounded-lg text-white text-sm font-semibold transition cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
                  style={{ backgroundColor: roleHeader.accent }}
                >
                  {emailBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {emailMode === 'signup'
                      ? (isTe ? 'ఖాతా సృష్టించండి' : 'Create Account')
                      : (isTe ? 'ఇమెయిల్‌తో సైన్ ఇన్' : 'Sign In with Email')}
                  </span>
                </button>

                <p className="text-[11px] text-[#667B70] leading-relaxed">
                  {isTe
                    ? 'కొత్త ఖాతా కోసం ఇమెయిల్ ధృవీకరణ తప్పనిసరి. వార్డు/సర్పంచ్ అనుమతులు అడ్మిన్ కేటాయింపు ద్వారా మాత్రమే మంజూరవుతాయి.'
                    : 'Email verification is required before accessing protected Gram Panchayat actions. Official Ward Member and Sarpanch roles are assigned by Admin.'}
                </p>
              </form>
            )}

            {/* Quick Demo Role Preview (Read-Only Safe Sandbox) */}
            <div className="pt-4 border-t border-[#DFE3D5] space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-[#162E21] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#D97724]" />
                    <span>
                      {isTe
                        ? 'త్వరిత డెమో రోల్ ప్రివ్యూ (10 ఖాతాలు)'
                        : 'Quick Demo Role Preview (10 Accounts)'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#667B70] mt-0.5 leading-snug">
                    {isTe
                      ? 'ప్రతి పాత్ర యొక్క డ్యాష్‌బోర్డును తక్షణమే పరీక్షించండి. ఇది సురక్షిత రీడ్-ఓన్లీ ప్రివ్యూ — అసలు డేటా మార్పులు మరియు వ్యక్తిగత రికార్డులకు Firebase సైన్-ఇన్ తప్పనిసరి.'
                      : 'Preview each role-based dashboard instantly. Read-only sandbox — real saves and private records stay protected by Firebase Auth.'}
                  </p>
                </div>
              </div>

              {/* Public Villager & Sarpanch */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onEnterDemoRole({
                      type: 'public',
                      ward: 1,
                      name: isTe ? 'డెమో గ్రామస్తుడు' : 'Demo Villager',
                      phone: '',
                    });
                  }}
                  className="p-2.5 rounded-xl border border-[#CFE0C7] bg-[#EFF5EA] hover:bg-[#E1EDE0] text-left transition cursor-pointer flex items-center gap-2.5"
                >
                  <div className="w-8 h-8 rounded-lg bg-[#1B6B3A] text-white flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#162E21] truncate">
                      {isTe ? 'ప్రజలు / గ్రామస్తుడు' : 'Public Villager'}
                    </div>
                    <div className="text-[10px] text-[#455B50] truncate">
                      {isTe ? 'డెమో ప్రివ్యూ' : 'Citizen view'}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onEnterDemoRole({
                      type: 'sarpanch',
                      ward: null,
                      name: isTe ? data.meta.sarpanch.nameTe : data.meta.sarpanch.name,
                      phone: '',
                    });
                  }}
                  className="p-2.5 rounded-xl border border-[#F0CFA6] bg-[#FFF6EC] hover:bg-[#FDEBD6] text-left transition cursor-pointer flex items-center gap-2.5"
                >
                  <div className="w-8 h-8 rounded-lg bg-[#D97724] text-white flex items-center justify-center shrink-0">
                    <Crown className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#6B3A10] truncate">
                      {isTe ? 'సర్పంచ్ (అన్ని వార్డులు)' : 'Sarpanch (All Wards)'}
                    </div>
                    <div className="text-[10px] text-[#9A3412] truncate">
                      {isTe ? data.meta.sarpanch.nameTe : data.meta.sarpanch.name}
                    </div>
                  </div>
                </button>
              </div>

              {/* All 8 Ward Members */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#455B50] flex items-center gap-1">
                  <Users className="w-3 h-3 text-[#356E78]" />
                  <span>{isTe ? '8 వార్డు సభ్యుల ప్రివ్యూ' : '8 Ward Members'}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {data.wards.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => {
                        onEnterDemoRole({
                          type: 'ward',
                          ward: w.id,
                          name: isTe ? w.memberTe || w.member : w.member,
                          phone: '',
                        });
                      }}
                      className="px-2.5 py-2 rounded-lg border border-[#D4E2E5] bg-[#F4F8F9] hover:bg-[#E4EEF0] hover:border-[#356E78] text-left transition cursor-pointer"
                    >
                      <div className="text-[11px] font-bold text-[#223B38]">
                        {isTe ? `వార్డు ${w.id}` : `Ward ${w.id}`}
                      </div>
                      <div className="text-[10px] text-[#455B50] truncate">
                        {isTe ? w.memberTe || w.te : w.member || w.name}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

