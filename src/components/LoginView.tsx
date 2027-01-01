import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { ConfirmationResult, RecaptchaVerifier } from 'firebase/auth';
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Crown,
  Eye,
  EyeOff,
  Info,
  Loader2,
  Lock,
  Mail,
  MailCheck,
  PhoneCall,
  RefreshCw,
  Shield,
  ShieldCheck,
  User as UserIcon,
  Users,
} from 'lucide-react';
import type { Lang, PortalData, TabId } from '../types/portal';
import { PANCHAYAT_LOGO_SRC, VILLAGE_HERO_VIDEO_SRC, normalizePhone } from '../utils/portalHelpers';
import { OtpDigitInput } from './OtpDigitInput';
import {
  auth,
  clearPhoneRecaptcha,
  createPhoneRecaptcha,
  formatFirebaseEmailAuthError,
  formatFirebaseGoogleAuthError,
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
import type { SmartUserProfile } from '../lib/firestoreService';
import { getDefaultRouteForRole, isAccountActive } from '../lib/rbac';

const RECAPTCHA_CONTAINER_ID = 'recaptcha-container';

type LoginPortalRole =
  | 'citizen'
  | 'ward_member'
  | 'sarpanch'
  | 'secretary'
  | 'admin';

const COUNTRY_CODES = [
  { code: '+91', label: 'India (+91)' },
  { code: '+1', label: 'USA/CA (+1)' },
  { code: '+44', label: 'UK (+44)' },
  { code: '+971', label: 'UAE (+971)' },
  { code: '+65', label: 'SG (+65)' },
  { code: '+61', label: 'AU (+61)' },
] as const;

interface LoginViewProps {
  mode: 'login-public' | 'login-ward' | 'login-sarpanch' | 'login-admin';
  lang: Lang;
  data: PortalData;
  onSwitchMode: (tab: TabId) => void;
  onSignInGoogle: () => Promise<SmartUserProfile | null>;
  onPhoneSignedIn: () => Promise<SmartUserProfile | null>;
  onEmailSignedIn: () => Promise<SmartUserProfile | null>;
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
  onToast,
}: LoginViewProps) {
  const isTe = lang === 'te';
  const [roleView, setRoleView] = useState<LoginPortalRole>(() =>
    mode === 'login-admin'
      ? 'admin'
      : mode === 'login-sarpanch'
        ? 'sarpanch'
        : mode === 'login-ward'
          ? 'ward_member'
          : 'citizen'
  );
  const redirectByVerifiedProfile = useCallback(
    (profile: SmartUserProfile | null) => {
      if (!profile) {
        onSwitchMode('home');
        return;
      }
      if (!isAccountActive(profile)) {
        onToast(
          isTe
            ? 'ఈ ఖాతాను అడ్మినిస్ట్రేటర్ నిష్క్రియం చేశారు.'
            : 'This account has been deactivated by the administrator.',
          'error'
        );
        onSwitchMode(getDefaultRouteForRole(profile));
        return;
      }
      onSwitchMode(getDefaultRouteForRole(profile));
    },
    [isTe, onSwitchMode, onToast]
  );
  const [authMethod, setAuthMethod] = useState<'phone' | 'email_password'>('phone');

  // Phone OTP state (Firebase Phone Auth + reCAPTCHA)
  const [countryCode, setCountryCode] = useState('+91');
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

  // Firebase Email / Password state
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
    if (mode === 'login-admin') setRoleView('admin');
    else if (mode === 'login-sarpanch') setRoleView('sarpanch');
    else if (mode === 'login-ward') setRoleView('ward_member');
    else if (roleView !== 'citizen') setRoleView('citizen');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    setFirebaseAuthLanguage(lang);
  }, [lang]);

  useEffect(() => {
    const health = getFirebaseConfigHealth();
    if (!health.configured) {
      setSetupHint(
        isTe
          ? `Firebase కాన్ఫిగరేషన్ అసంపూర్ణంగా ఉంది (${health.missingFields.join(', ')}).`
          : `Firebase configuration is incomplete (${health.missingFields.join(', ')}).`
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
  }, [roleView, resetRecaptcha]);

  useEffect(() => {
    if (authMethod !== 'phone') {
      resetRecaptcha();
      setCaptchaHint('');
    }
    setSetupHint('');
  }, [authMethod, resetRecaptcha]);

  useEffect(() => {
    if (pendingVerifyEmail) {
      setAuthMethod('email_password');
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

    const digits = phone.replace(/\D/g, '');
    const minLen = countryCode === '+91' ? 10 : 7;
    const maxLen = countryCode === '+91' ? 10 : 14;
    if (digits.length < minLen || digits.length > maxLen) {
      onToast(
        countryCode === '+91'
          ? isTe
            ? 'దయచేసి సరైన 10 అంకెల మొబైల్ నంబర్ నమోదు చేయండి.'
            : 'Enter a valid 10-digit Indian mobile number.'
          : isTe
            ? 'దయచేసి సరైన మొబైల్ నంబర్ నమోదు చేయండి.'
            : 'Enter a valid mobile number.',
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
                ? 'reCAPTCHA గడువు ముగిసింది. దయచేసి మళ్లీ పూర్తి చేయండి.'
                : 'reCAPTCHA expired. Please complete the verification checkbox again.'
            );
            resetRecaptcha();
          },
          onError: () => {
            setCaptchaHint(
              isTe
                ? 'reCAPTCHA లోడ్ అవ్వలేదు. నెట్‌వర్క్ లేదా Authorized domains తనిఖీ చేయండి.'
                : 'reCAPTCHA failed to load. Check your connection or Firebase Authorized domains.'
            );
            resetRecaptcha();
          },
        });
      }

      const fullE164 = `${countryCode}${digits}`;
      const result = await sendFirebasePhoneOtp(fullE164, recaptchaRef.current);
      setConfirmation(result);
      setStep('otp');
      setOtpInput('');
      setSecondsLeft(60);
      onToast(
        isTe
          ? `${countryCode} ${digits} కు Firebase SMS OTP పంపబడింది.`
          : `Firebase SMS OTP sent to ${countryCode} ${digits}.`,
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
      onToast(isTe ? 'ముందుగా OTP పంపండి.' : 'Please request an OTP first.', 'error');
      return;
    }
    if (otpInput.trim().length !== 6) {
      onToast(isTe ? '6 అంకెల SMS OTP నమోదు చేయండి.' : 'Enter the 6-digit SMS OTP.', 'error');
      return;
    }
    setVerifying(true);
    try {
      await confirmation.confirm(otpInput.trim());
      const profile = await onPhoneSignedIn();
      resetRecaptcha();
      redirectByVerifiedProfile(profile);
    } catch (err: unknown) {
      const formatted = formatFirebasePhoneAuthError(err, lang);
      onToast(formatted.message, 'error');
    } finally {
      setVerifying(false);
    }
  };

  const handleEmailPasswordSubmit = async (e: FormEvent) => {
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
        const { user, verificationSent } = await signUpWithEmailPassword(trimmedEmail, password, displayName);
        setPendingVerifyEmail(user.email || trimmedEmail);
        if (verificationSent) {
          onToast(
            isTe
              ? `ధృవీకరణ లింక్ ${trimmedEmail} కు పంపబడింది.`
              : `Verification email sent to ${trimmedEmail}. Please check your inbox.`,
            'success'
          );
        } else {
          onToast(
            isTe
              ? 'ఖాతా సృష్టించబడింది, కానీ ధృవీకరణ ఇమెయిల్ పంపడంలో ఆలస్యం అయింది. దయచేసి దిగువ "మళ్లీ పంపండి" నొక్కండి.'
              : 'Account created, but sending the verification email failed. Please click "Resend" below.',
            'info'
          );
        }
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
        const profile = await onEmailSignedIn();
        redirectByVerifiedProfile(profile);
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
          ? 'ముందుగా మీ ఇమెయిల్ నమోదు చేయండి.'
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
      if (formatted.isConfigIssue) setSetupHint(formatted.message);
      else onToast(formatted.message, 'error');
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
          ? 'కొత్త ధృవీకరణ ఇమెయిల్ పంపబడింది.'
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
        const profile = await onEmailSignedIn();
        redirectByVerifiedProfile(profile);
      } else {
        onToast(
          isTe
            ? 'ఇమెయిల్ ఇంకా ధృవీకరించబడలేదు. లింక్ క్లిక్ చేసి మళ్లీ ప్రయత్నించండి.'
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

  const roleConfig: Record<
    LoginPortalRole,
    { labelTe: string; labelEn: string; titleTe: string; titleEn: string; subTe: string; subEn: string; accent: string; icon: typeof Shield }
  > = {
    citizen: {
      labelTe: 'పౌరులు',
      labelEn: 'Citizen',
      titleTe: 'గ్రామ పౌరుల లాగిన్',
      titleEn: 'Citizen Login',
      subTe: 'సమస్యలు నమోదు చేయడానికి, ఫిర్యాదు స్థితి ట్రాక్ చేయడానికి & గ్రామ సభ సూచనల కోసం సైన్ ఇన్ చేయండి.',
      subEn: 'Sign in with verified credentials to submit complaints, track status, and participate in suggestions and polls.',
      accent: '#1B6B3A',
      icon: ShieldCheck,
    },
    ward_member: {
      labelTe: 'వార్డు సభ్యుడు',
      labelEn: 'Ward Member',
      titleTe: 'వార్డు సభ్యుల లాగిన్ (1–8)',
      titleEn: 'Ward Member Login (1–8)',
      subTe: 'అడ్మిన్ ధృవీకరించిన వార్డు సభ్యుల ఖాతా మరియు వార్డు కేటాయింపు ద్వారా మాత్రమే అనుమతులు లభిస్తాయి.',
      subEn: 'Requires an Administrator-approved account with an assigned ward. Selecting this tab never grants permissions.',
      accent: '#356E78',
      icon: Users,
    },
    sarpanch: {
      labelTe: 'సర్పంచ్',
      labelEn: 'Sarpanch',
      titleTe: 'సర్పంచ్ అధికారిక లాగిన్',
      titleEn: 'Sarpanch Login',
      subTe: `${data.meta.sarpanch.nameTe} — అధికారిక పాత్ర సర్వర్/Firestore ధృవీకరణ ద్వారా మాత్రమే వర్తిస్తుంది.`,
      subEn: `${data.meta.sarpanch.name} — Official privileges apply only to the verified Sarpanch account.`,
      accent: '#D97724',
      icon: Crown,
    },
    secretary: {
      labelTe: 'కార్యదర్శి',
      labelEn: 'Secretary',
      titleTe: 'పంచాయతీ కార్యదర్శి లాగిన్',
      titleEn: 'Panchayat Secretary Login',
      subTe: 'అడ్మిన్ ఆమోదించిన పంచాయతీ కార్యదర్శి ఖాతాకు మాత్రమే రికార్డులు & నివేదికల అనుమతి ఉంటుంది.',
      subEn: 'Access is granted only to an Administrator-approved Panchayat Secretary account.',
      accent: '#223B38',
      icon: ClipboardCheck,
    },
    admin: {
      labelTe: 'అడ్మిన్',
      labelEn: 'Admin',
      titleTe: 'సిస్టమ్ అడ్మినిస్ట్రేటర్ లాగిన్',
      titleEn: 'Admin Login',
      subTe: 'వినియోగదారుల పాత్రలు, ఆడిట్ లాగ్‌లు, డేటా బ్యాకప్ & సిస్టమ్ ఆరోగ్య పర్యవేక్షణ. కేవలం అడ్మిన్ ఖాతాకు మాత్రమే.',
      subEn: 'Restricted strictly to authorized Administrator accounts verified by Firebase Auth and Firestore rules.',
      accent: '#A62B22',
      icon: Shield,
    },
  };

  const activeCfg = roleConfig[roleView];
  const RoleIcon = activeCfg.icon;

  return (
    <div id="main-content" className="relative min-h-[calc(100vh-140px)] flex items-center justify-center px-4 sm:px-6 py-10 overflow-hidden bg-[#FAF9F3]">
      <video
        src={VILLAGE_HERO_VIDEO_SRC}
        autoPlay
        loop
        muted
        playsInline
        className="absolute inset-0 w-full h-full object-cover opacity-15 pointer-events-none select-none"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-[#FAF9F3]/85 via-[#FAF9F3]/80 to-[#FAF9F3]/95 pointer-events-none" />

      <div className="relative z-10 w-full max-w-xl space-y-4 fade-in">
        <button
          type="button"
          onClick={() => onSwitchMode('home')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B6B3A] hover:underline cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{isTe ? 'హోమ్ పేజీకి తిరిగి వెళ్లండి' : 'Back to Homepage'}</span>
        </button>

        {/* 5 Separate Role Login Tabs (Display context only — never grants permissions) */}
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-1 p-1 bg-white/95 border border-[#DFE3D5] rounded-xl shadow-xs">
          {(Object.keys(roleConfig) as LoginPortalRole[]).map((rk) => {
            const cfg = roleConfig[rk];
            const active = roleView === rk;
            return (
              <button
                key={rk}
                type="button"
                onClick={() => setRoleView(rk)}
                className={`py-2 px-1.5 rounded-lg text-[11px] font-semibold transition cursor-pointer truncate ${
                  active ? 'bg-[#1B6B3A] text-white' : 'text-[#455B50] hover:text-[#162E21]'
                }`}
              >
                {isTe ? cfg.labelTe : cfg.labelEn}
              </button>
            );
          })}
        </div>

        {/* Main Card */}
        <div className="bg-white/95 backdrop-blur-md border border-[#DFE3D5] rounded-2xl shadow-lg overflow-hidden">
          <div className="h-1.5" style={{ backgroundColor: activeCfg.accent }} />
          <div className="p-6 sm:p-8 space-y-5">
            <div className="flex items-start gap-3.5">
              <img
                src={PANCHAYAT_LOGO_SRC}
                alt="Kokanarayanapalem Gram Panchayat emblem"
                className="w-12 h-12 rounded-full border border-[#DFE3D5] object-cover shrink-0"
              />
              <div>
                <h2 className="text-xl font-bold text-[#162E21] flex items-center gap-2">
                  <RoleIcon className="w-5 h-5 shrink-0" style={{ color: activeCfg.accent }} />
                  <span>{isTe ? activeCfg.titleTe : activeCfg.titleEn}</span>
                </h2>
                <p className="text-xs text-[#455B50] mt-1 leading-relaxed">
                  {isTe ? activeCfg.subTe : activeCfg.subEn}
                </p>
              </div>
            </div>

            {/* Verified Notice */}
            <div className="rounded-xl bg-[#F4F6EE] border border-[#DFE3D5] px-3.5 py-2.5 text-[11px] text-[#3E5549] leading-relaxed">
              {isTe
                ? 'భద్రతా గమనిక: ఇక్కడ పాత్రను ఎంచుకోవడం ద్వారా అధికారం లభించదు. మీ పాత్ర మరియు వార్డు కేటాయింపు అడ్మిన్ ధృవీకరణ ద్వారా Firebase లో నియంత్రించబడతాయి.'
                : 'Security notice: Selecting a login tab does not grant role permissions. Access is strictly verified server-side and in Firestore rules based on your approved account role.'}
            </div>

            {/* Primary Verified Sign-In: Google */}
            <div className="rounded-xl bg-[#EFF5EA] border border-[#CFE0C7] p-3.5 space-y-2">
              <div className="text-xs font-bold text-[#1B6B3A]">
                {isTe ? 'Google ఖాతాతో ధృవీకరించిన సైన్ ఇన్' : 'Verified Google Sign-In'}
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const profile = await onSignInGoogle();
                    redirectByVerifiedProfile(profile);
                  } catch (e) {
                    const formatted = formatFirebaseGoogleAuthError(e, lang);
                    if (formatted.isConfigIssue) setSetupHint(formatted.message);
                    else onToast(formatted.message, 'error');
                  }
                }}
                className="w-full py-2.5 rounded-lg bg-[#1B6B3A] hover:bg-[#14532D] text-white text-xs sm:text-sm font-bold cursor-pointer transition"
              >
                {isTe ? 'Google ఖాతాతో కొనసాగండి' : 'Continue with Google'}
              </button>
            </div>

            {/* Auth Method Switch: Firebase Phone OTP / Email & Password */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#F4F6EE] border border-[#DFE3D5] rounded-xl">
              <button
                type="button"
                onClick={() => setAuthMethod('phone')}
                className={`py-2 px-2 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  authMethod === 'phone'
                    ? 'bg-white text-[#162E21] shadow-xs border border-[#DFE3D5]'
                    : 'text-[#455B50] hover:text-[#162E21]'
                }`}
              >
                <PhoneCall className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isTe ? 'మొబైల్ OTP' : 'Mobile OTP'}</span>
              </button>
              <button
                type="button"
                onClick={() => setAuthMethod('email_password')}
                className={`py-2 px-2 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  authMethod === 'email_password'
                    ? 'bg-white text-[#162E21] shadow-xs border border-[#DFE3D5]'
                    : 'text-[#455B50] hover:text-[#162E21]'
                }`}
              >
                <Mail className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isTe ? 'ఇమెయిల్ & పాస్‌వర్డ్' : 'Email & Password'}</span>
              </button>
            </div>

            {setupHint && (
              <div className="rounded-xl bg-[#FFF6EC] border border-[#F0CFA6] p-3.5 text-xs text-[#6B3A10] flex items-start gap-2 leading-relaxed">
                <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#D97724]" />
                <span>{setupHint}</span>
              </div>
            )}

            {/* METHOD 1: Firebase Real-Time Mobile SMS OTP */}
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
                        {isTe ? 'దేశం కోడ్ & మొబైల్ నంబర్ *' : 'Country Code & Mobile Number *'}
                      </label>
                      <div className="flex gap-2">
                        <select
                          aria-label="Country code"
                          value={countryCode}
                          onChange={(e) => setCountryCode(e.target.value)}
                          className="px-2.5 py-2.5 rounded-lg border border-[#DFE3D5] bg-white text-xs font-semibold text-[#162E21] shrink-0"
                        >
                          {COUNTRY_CODES.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="tel"
                          required
                          value={phone}
                          onChange={(e) =>
                            setPhone(e.target.value.replace(/\D/g, '').slice(0, countryCode === '+91' ? 10 : 14))
                          }
                          placeholder={countryCode === '+91' ? '10-digit mobile number' : 'Mobile number'}
                          className="flex-1 px-3.5 py-2.5 rounded-lg border border-[#DFE3D5] bg-white tabular-nums focus:border-[#1B6B3A] outline-none"
                        />
                      </div>
                    </div>

                    <div id={RECAPTCHA_CONTAINER_ID} className="flex justify-center min-h-[12px]" />

                    {sending && (
                      <p className="text-[11px] font-semibold text-[#1B6B3A] text-center">
                        {isTe
                          ? 'పై "I\'m not a robot" బాక్స్ కనిపిస్తే టిక్ చేసి పూర్తి చేయండి.'
                          : 'If the "I\'m not a robot" checkbox appears above, tick it to continue.'}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={sending}
                      className="w-full py-2.5 rounded-lg text-white text-sm font-semibold transition cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
                      style={{ backgroundColor: activeCfg.accent }}
                    >
                      {sending && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>{isTe ? 'Firebase SMS OTP పంపండి' : 'Send SMS OTP'}</span>
                    </button>

                    <p className="text-[11px] text-[#667B70] leading-relaxed">
                      {isTe
                        ? 'నిజమైన SMS OTP Firebase Phone Authentication ద్వారా మాత్రమే పంపబడుతుంది. OTP కోడ్ ఎక్కడా లాగ్ లేదా నిల్వ చేయబడదు.'
                        : 'Real SMS OTP is delivered exclusively through Firebase Phone Authentication with reCAPTCHA protection. No hardcoded OTPs exist.'}
                    </p>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyOtp} className="space-y-4 text-sm">
                    <div className="bg-[#EFF5EA] border border-[#C8DFBE] rounded-xl p-3.5 text-xs text-[#162E21] flex items-center justify-between gap-2">
                      <span>
                        {isTe
                          ? `${countryCode} ${normalizePhone(phone) || phone} కు OTP పంపబడింది.`
                          : `SMS OTP sent to ${countryCode} ${normalizePhone(phone) || phone}.`}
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

                    <div className="space-y-2">
                      <label className="block text-xs font-semibold text-[#455B50]">
                        {isTe ? '6 అంకెల SMS OTP నమోదు చేయండి' : 'Enter 6-Digit SMS OTP'}
                      </label>
                      <OtpDigitInput
                        value={otpInput}
                        onChange={setOtpInput}
                        disabled={verifying}
                        ariaLabelPrefix="SMS OTP digit"
                      />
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
                        {isTe ? 'నంబర్ మార్చండి' : 'Edit Number'}
                      </button>
                      <button
                        type="submit"
                        disabled={verifying || otpInput.length !== 6}
                        className="flex-1 py-2.5 rounded-lg text-white text-sm font-semibold transition cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
                        style={{ backgroundColor: activeCfg.accent }}
                      >
                        {verifying && <Loader2 className="w-4 h-4 animate-spin" />}
                        <span>{isTe ? 'నిర్ధారించి ప్రవేశించండి' : 'Verify & Sign In'}</span>
                      </button>
                    </div>
                  </form>
                )}
              </>
            ) : pendingVerifyEmail ? (
              /* Pending Firebase email verification link */
              <div className="rounded-xl bg-[#FFF6EC] border border-[#F0CFA6] p-4 space-y-3 text-xs text-[#6B3A10]">
                <div className="flex items-start gap-2.5">
                  <MailCheck className="w-5 h-5 text-[#D97724] shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-bold text-sm text-[#4A2508]">
                      {isTe ? 'మీ ఇమెయిల్‌ను ధృవీకరించండి' : 'Verify Your Email Address'}
                    </div>
                    <p className="leading-relaxed">
                      {isTe
                        ? `${pendingVerifyEmail} కు ధృవీకరణ లింక్ పంపబడింది. లింక్ క్లిక్ చేసిన తర్వాత దిగువ బటన్ నొక్కండి.`
                        : `A verification link was sent to ${pendingVerifyEmail}. Click it in your inbox or spam folder, then press below.`}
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
                    {isTe ? 'మళ్లీ పంపండి' : 'Resend'}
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
              /* METHOD 3: Firebase Email & Password */
              <form onSubmit={handleEmailPasswordSubmit} className="space-y-4 text-sm">
                <div className="flex items-center gap-3 border-b border-[#DFE3D5] pb-2 text-xs font-bold">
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
                        placeholder={isTe ? 'మీ పూర్తి పేరు' : 'Your full name'}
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
                          ? isTe ? 'పంపబడుతోంది...' : 'Sending...'
                          : isTe ? 'పాస్‌వర్డ్ మర్చిపోయారా?' : 'Forgot Password?'}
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
                      placeholder={emailMode === 'signup' ? 'Min 6 characters' : '••••••••'}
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
                  style={{ backgroundColor: activeCfg.accent }}
                >
                  {emailBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {emailMode === 'signup'
                      ? isTe ? 'ఖాతా సృష్టించండి' : 'Create Account'
                      : isTe ? 'ఇమెయిల్‌తో సైన్ ఇన్' : 'Sign In with Email'}
                  </span>
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
