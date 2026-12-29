import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, KeyRound, ShieldCheck, Users, Crown } from 'lucide-react';
import type { Lang, PortalData, SessionRole, TabId } from '../types/portal';
import { PANCHAYAT_LOGO_SRC, VILLAGE_HERO_VIDEO_SRC, normalizePhone } from '../utils/portalHelpers';

interface LoginViewProps {
  mode: 'login-public' | 'login-ward' | 'login-sarpanch';
  lang: Lang;
  data: PortalData;
  onSwitchMode: (tab: TabId) => void;
  onVerifiedLogin: (role: SessionRole) => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

export function LoginView({
  mode,
  lang,
  data,
  onSwitchMode,
  onVerifiedLogin,
  onToast,
}: LoginViewProps) {
  const isTe = lang === 'te';
  const [phone, setPhone] = useState(
    mode === 'login-sarpanch' ? '9848011000' : mode === 'login-ward' ? '9848011001' : '9848112345'
  );
  const [citizenName, setCitizenName] = useState('');
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [demoOtp, setDemoOtp] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => {
    setStep('phone');
    setOtpInput('');
    setDemoOtp('');
    setSecondsLeft(0);
    setPhone(
      mode === 'login-sarpanch'
        ? '9848011000'
        : mode === 'login-ward'
          ? '9848011001'
          : '9848112345'
    );
  }, [mode]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const t = window.setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(t);
  }, [secondsLeft]);

  const matchedWard = data.wards.find(
    (w) => normalizePhone(w.phone) === normalizePhone(phone)
  );
  const isSarpanchPhone =
    normalizePhone(phone) === normalizePhone(data.meta.sarpanch.phone);

  const handleSendOtp = (e: FormEvent) => {
    e.preventDefault();
    const digits = normalizePhone(phone);
    if (digits.length !== 10) {
      onToast(
        isTe ? 'దయచేసి సరైన 10 అంకెల మొబైల్ నంబర్ నమోదు చేయండి' : 'Enter a valid 10-digit mobile number',
        'error'
      );
      return;
    }
    if (mode === 'login-ward' && !matchedWard) {
      onToast(
        isTe ? 'ఈ నంబర్ ఏ వార్డు సభ్యునితోనూ నమోదు కాలేదు' : 'Phone number does not match any Ward Member',
        'error'
      );
      return;
    }
    if (mode === 'login-sarpanch' && !isSarpanchPhone) {
      onToast(
        isTe ? 'సర్పంచ్ నమోదిత మొబైల్ నంబర్‌ను ఉపయోగించండి (98480-11000)' : 'Please enter the Sarpanch phone number (98480-11000)',
        'error'
      );
      return;
    }

    const code = String(Math.floor(100000 + Math.random() * 900000));
    setDemoOtp(code);
    setOtpInput(code);
    setStep('otp');
    setSecondsLeft(120);
    onToast(
      isTe ? `డెమో OTP పంపబడింది: ${code}` : `Demo OTP sent: ${code}`,
      'info'
    );
  };

  const handleVerifyOtp = (e: FormEvent) => {
    e.preventDefault();
    if (otpInput.trim() !== demoOtp) {
      onToast(
        isTe ? 'తప్పు OTP. దయచేసి మళ్లీ తనిఖీ చేయండి.' : 'Incorrect OTP. Please try again.',
        'error'
      );
      return;
    }

    if (mode === 'login-sarpanch') {
      onVerifiedLogin({
        type: 'sarpanch',
        ward: null,
        name: isTe ? data.meta.sarpanch.nameTe : data.meta.sarpanch.name,
        phone: data.meta.sarpanch.phone,
      });
    } else if (mode === 'login-ward' && matchedWard) {
      onVerifiedLogin({
        type: 'ward',
        ward: matchedWard.id,
        name: isTe ? matchedWard.memberTe : matchedWard.member,
        phone: matchedWard.phone,
      });
    } else {
      onVerifiedLogin({
        type: 'public',
        ward: null,
        name: citizenName.trim() || (isTe ? 'గ్రామస్తుడు' : 'Citizen'),
        phone: normalizePhone(phone),
      });
    }
  };

  const roleHeader =
    mode === 'login-sarpanch'
      ? {
          title: isTe ? 'సర్పంచ్ ప్రధాన లాగిన్' : 'Sarpanch Head Login',
          sub: isTe
            ? 'నిధులు, ₹3,000 పథకం, గ్రామ సభ మరియు ప్రకటనల పూర్తి నిర్వహణ.'
            : 'Full management access to funds, bills, ₹3,000 welfare, meetings, and notices.',
          accent: '#D97724',
          icon: Crown,
        }
      : mode === 'login-ward'
        ? {
            title: isTe ? 'వార్డు సభ్యుడి లాగిన్' : 'Ward Member Login',
            sub: isTe
              ? 'మీ వార్డు పనులు, సమస్యల పరిష్కారం & గ్రామ సభ ఇన్‌పుట్‌ల కోసం సైన్ ఇన్.'
              : 'Update your ward works, resolve photo reports, and submit Gram Sabha inputs.',
            accent: '#356E78',
            icon: Users,
          }
        : {
            title: isTe ? 'గ్రామ ప్రజల లాగిన్' : 'Citizen Public Login',
            sub: isTe
              ? 'పారదర్శక లెక్కలు, ₹3,000 జాబితా చూడండి మరియు ఫోటోతో సమస్యలు తెలపండి.'
              : 'Verify transparent funds, browse ₹3,000 welfare lists, and submit photo reports.',
            accent: '#1B6B3A',
            icon: ShieldCheck,
          };

  const RoleIcon = roleHeader.icon;

  return (
    <div id="main-content" className="relative min-h-[calc(100vh-140px)] flex items-center justify-center px-4 sm:px-6 py-10 overflow-hidden bg-[#FAF9F3]">
      {/* Subtle looping village illustration video backdrop */}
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

        {/* Role Switch Tabs */}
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

            {step === 'phone' ? (
              <form onSubmit={handleSendOtp} className="space-y-4 text-sm">
                {mode === 'login-public' && (
                  <div>
                    <label className="block text-xs font-semibold text-[#455B50] mb-1">
                      {isTe ? 'మీ పేరు (ఐచ్ఛికం)' : 'Your Name (Optional)'}
                    </label>
                    <input
                      type="text"
                      value={citizenName}
                      onChange={(e) => setCitizenName(e.target.value)}
                      placeholder={isTe ? 'ఉదా: రమేష్' : 'e.g., Ramesh'}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#DFE3D5] bg-white focus:border-[#1B6B3A] outline-none"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#455B50] mb-1">
                    {isTe ? 'మొబైల్ నంబర్ (10 అంకెలు) *' : 'Mobile Number (10 Digits) *'}
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="9848011001"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#DFE3D5] bg-white tabular-nums focus:border-[#1B6B3A] outline-none"
                  />
                </div>

                {mode === 'login-ward' && (
                  <div className="space-y-2">
                    <div className="text-xs text-[#455B50]">
                      {matchedWard ? (
                        <span className="font-semibold text-[#1B6B3A]">
                          {isTe
                            ? `గుర్తించబడింది: వార్డు ${matchedWard.id} — ${matchedWard.memberTe}`
                            : `Matched: Ward ${matchedWard.id} — ${matchedWard.member}`}
                        </span>
                      ) : (
                        <span className="text-[#A62B22]">
                          {isTe ? 'నమోదు చేయబడిన వార్డు నంబర్‌ను ఎంచుకోండి' : 'Select a registered ward phone below'}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {data.wards.slice(0, 4).map((w) => (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => setPhone(w.phone.replace(/\D/g, ''))}
                          className="px-2.5 py-1 rounded-md border border-[#DFE3D5] bg-[#FAF9F3] hover:border-[#356E78] text-[11px] font-medium cursor-pointer"
                        >
                          W{w.id}: {w.phone}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {mode === 'login-sarpanch' && (
                  <div className="text-xs text-[#455B50] bg-[#FDEFE0] border border-[#ECCBA8] rounded-lg px-3.5 py-2.5">
                    {isTe ? 'డెమో సర్పంచ్ నంబర్: ' : 'Demo Sarpanch phone: '}
                    <strong className="tabular-nums text-[#162E21]">{data.meta.sarpanch.phone}</strong>
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full py-2.5 rounded-lg text-white text-sm font-semibold transition cursor-pointer"
                  style={{ backgroundColor: roleHeader.accent }}
                >
                  {isTe ? 'డెమో OTP పంపండి' : 'Send Demo OTP'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-4 text-sm">
                <div className="bg-[#EFF5EA] border border-[#C8DFBE] rounded-xl p-3.5 text-xs text-[#162E21] flex items-center justify-between gap-2">
                  <span>
                    {isTe ? 'మీ డెమో OTP కోడ్:' : 'Your Demo OTP Code:'}{' '}
                    <strong className="font-mono text-base text-[#1B6B3A]">{demoOtp}</strong>
                  </span>
                  <span className="tabular-nums text-[#455B50]">
                    {secondsLeft}s
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#455B50] mb-1">
                    {isTe ? '6 అంకెల OTP నమోదు చేయండి' : 'Enter 6-Digit OTP'}
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[#667B70] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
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
                    onClick={() => setStep('phone')}
                    className="px-4 py-2.5 rounded-lg border border-[#DFE3D5] text-xs font-semibold text-[#455B50] cursor-pointer"
                  >
                    {isTe ? 'వెనుకకు' : 'Back'}
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-2.5 rounded-lg text-white text-sm font-semibold transition cursor-pointer"
                    style={{ backgroundColor: roleHeader.accent }}
                  >
                    {isTe ? 'నిర్ధారించి ప్రవేశించండి' : 'Verify & Enter'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
