import { ArrowLeft, Ban, Lock, LogOut, ShieldAlert } from 'lucide-react';
import type { Lang, TabId } from '../types/portal';
import type { RouteAccessResult } from '../lib/navigation';
import { getRoleDisplayLabel, type AuthPrincipal } from '../lib/rbac';

interface AccessDeniedViewProps {
  lang: Lang;
  reason: Extract<RouteAccessResult, { allowed: false }>['reason'];
  attemptedTab: TabId;
  user: AuthPrincipal | null;
  onGoHome: () => void;
  onGoLogin: () => void;
  onGoWorkspace?: () => void;
  onLogout?: () => void;
}

export function AccessDeniedView({
  lang,
  reason,
  attemptedTab,
  user,
  onGoHome,
  onGoLogin,
  onGoWorkspace,
  onLogout,
}: AccessDeniedViewProps) {
  const isTe = lang === 'te';

  const copy = (() => {
    if (reason === 'deactivated') {
      return {
        Icon: Ban,
        accent: '#A62B22',
        bg: '#FCEBE9',
        border: '#F1C5C1',
        title: isTe ? 'మీ ఖాతా నిలిపివేయబడింది' : 'Account Deactivated',
        body: isTe
          ? 'ఈ ఖాతా ప్రస్తుతం అడ్మినిస్ట్రేటర్ ద్వారా నిలిపివేయబడింది. దయచేసి గ్రామ పంచాయతీ అడ్మినిస్ట్రేటర్‌ను సంప్రదించండి.'
          : 'This account has been deactivated by an Administrator. Please contact the Gram Panchayat office to restore access.',
      };
    }
    if (reason === 'no_ward') {
      return {
        Icon: ShieldAlert,
        accent: '#9A3412',
        bg: '#FFF6EC',
        border: '#F0CFA6',
        title: isTe ? 'వార్డు కేటాయింపు ఇంకా జరగలేదు' : 'Ward Assignment Pending',
        body: isTe
          ? 'మీ వార్డు సభ్యుడి ఖాతాకు ఇంకా వార్డు (1–8) కేటాయించబడలేదు. అడ్మిన్ వార్డు కేటాయించిన తర్వాత ఈ డ్యాష్‌బోర్డ్ అందుబాటులోకి వస్తుంది.'
          : 'Your Ward Member account does not yet have an assigned ward (1–8). Ask an Administrator to assign your ward before opening this workspace.',
      };
    }
    if (reason === 'unauthenticated') {
      return {
        Icon: Lock,
        accent: '#1B6B3A',
        bg: '#EFF5EA',
        border: '#CFE0C7',
        title: isTe ? 'సైన్ ఇన్ అవసరం' : 'Sign In Required',
        body: isTe
          ? `"${attemptedTab}" పేజీని తెరవడానికి దయచేసి మీ ధృవీకరించిన ఖాతాతో సైన్ ఇన్ చేయండి.`
          : `Please sign in with an authorized account to open the "${attemptedTab}" workspace.`,
      };
    }
    return {
      Icon: ShieldAlert,
      accent: '#A62B22',
      bg: '#FCEBE9',
      border: '#F1C5C1',
      title: isTe ? 'అనుమతి నిరాకరించబడింది (403)' : 'Access Denied (403)',
      body: isTe
        ? `మీ ప్రస్తుత పాత్ర (${user ? getRoleDisplayLabel(user.role, lang, user.ward) : 'Public'}) కి "${attemptedTab}" పేజీకి అనుమతి లేదు.`
        : `Your current role (${user ? getRoleDisplayLabel(user.role, lang, user.ward) : 'Public'}) does not have permission to access the "${attemptedTab}" dashboard.`,
    };
  })();

  const Icon = copy.Icon;

  return (
    <div id="main-content" className="max-w-2xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
      <div
        className="rounded-2xl border p-6 sm:p-8 text-center space-y-4 shadow-sm"
        style={{ backgroundColor: copy.bg, borderColor: copy.border }}
      >
        <div
          className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center text-white shadow-sm"
          style={{ backgroundColor: copy.accent }}
        >
          <Icon className="w-7 h-7" />
        </div>
        <h2 className="text-xl sm:text-2xl font-extrabold text-[#162E21]">{copy.title}</h2>
        <p className="text-sm text-[#334A3E] leading-relaxed max-w-lg mx-auto">{copy.body}</p>

        <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
          {reason === 'unauthenticated' && (
            <button
              type="button"
              onClick={onGoLogin}
              className="px-5 py-2.5 rounded-xl bg-[#1B6B3A] hover:bg-[#14532D] text-white text-sm font-bold cursor-pointer"
            >
              {isTe ? 'సైన్ ఇన్ చేయండి' : 'Go to Sign In'}
            </button>
          )}
          {reason === 'forbidden' && onGoWorkspace && (
            <button
              type="button"
              onClick={onGoWorkspace}
              className="px-5 py-2.5 rounded-xl bg-[#1B6B3A] hover:bg-[#14532D] text-white text-sm font-bold cursor-pointer"
            >
              {isTe ? 'నా డ్యాష్‌బోర్డ్‌కు వెళ్లండి' : 'Open My Workspace'}
            </button>
          )}
          {reason === 'deactivated' && onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#A62B22] text-white text-sm font-bold cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>{isTe ? 'సైన్ అవుట్' : 'Sign Out'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onGoHome}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-[#DFE3D5] text-[#162E21] text-sm font-semibold cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{isTe ? 'హోమ్ పేజీకి' : 'Back to Home'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
