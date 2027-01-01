import { useState } from 'react';
import { Bell, BellOff, Check, CheckCheck, Volume2, X } from 'lucide-react';
import type { Lang } from '../types/portal';
import type { SmartNotification } from '../lib/firestoreService';
import {
  PRIORITY_META,
  getBrowserPushStatus,
  readAloudText,
  requestBrowserPushPermission,
  showBrowserNotification,
} from '../lib/smartData';

interface NotificationCenterProps {
  lang: Lang;
  notifications: SmartNotification[];
  soundEnabled: boolean;
  onToggleSound: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead?: (ids: string[]) => void;
  onOpenComplaint?: (complaintId: string) => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

export function NotificationCenter({
  lang,
  notifications,
  soundEnabled,
  onToggleSound,
  onMarkRead,
  onMarkAllRead,
  onOpenComplaint,
  onToast,
}: NotificationCenterProps) {
  const isTe = lang === 'te';
  const [open, setOpen] = useState(false);
  const [pushPerm, setPushPerm] = useState(() => getBrowserPushStatus());
  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleEnablePush = async () => {
    const res = await requestBrowserPushPermission();
    setPushPerm(res);
    if (res === 'granted') {
      showBrowserNotification(
        isTe ? 'కొకనారాయణపాలెం పోర్టల్' : 'Kokanarayanapalem Portal',
        isTe
          ? 'ఫిర్యాదులు మరియు గ్రామ ప్రకటనల పుష్ అలర్ట్‌లు ఇప్పుడు ఆన్‌లో ఉన్నాయి!'
          : 'Push alerts for complaints, SLA reminders, and notices are now active!',
        'knp-push-enabled'
      );
      onToast(isTe ? 'బ్రౌజర్ నోటిఫికేషన్లు ఆన్ చేయబడ్డాయి!' : 'Browser notifications enabled!', 'success');
    } else if (res === 'unsupported') {
      onToast(isTe ? 'ఈ బ్రౌజర్ పుష్ నోటిఫికేషన్లకు మద్దతు ఇవ్వదు.' : 'Browser push is not supported here.', 'info');
    } else {
      onToast(isTe ? 'నోటిఫికేషన్ అనుమతి నిరాకరించబడింది.' : 'Notification permission denied.', 'info');
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={isTe ? 'నోటిఫికేషన్లు' : 'Notifications'}
        className="relative flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-lg border border-[#CFE0C7] bg-[#EFF5EA] hover:bg-[#E1EDE0] text-[#1B6B3A] cursor-pointer transition-colors"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D97724] text-white text-[10px] font-bold flex items-center justify-center shadow-sm">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute right-2 sm:right-0 top-14 sm:top-11 w-[calc(100vw-16px)] sm:w-96 max-h-[75vh] flex flex-col bg-white rounded-2xl border border-[#DFE3D5] shadow-2xl z-[65] overflow-hidden">
          <div className="px-4 py-3 bg-[#1B6B3A] text-white flex items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold flex items-center gap-1.5">
                <Bell className="w-4 h-4 text-[#F3D19C]" />
                <span>{isTe ? 'నోటిఫికేషన్లు' : 'Notifications'}</span>
                {unreadCount > 0 && (
                  <span className="text-[10px] bg-[#D97724] px-1.5 py-0.5 rounded-full">
                    {unreadCount}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-[#DCEBD7]">
                {isTe ? 'రియల్-టైమ్ గ్రామ పంచాయతీ హెచ్చరికలు' : 'Real-time Gram Panchayat alerts'}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onToggleSound}
                title={soundEnabled ? 'Mute alert sound' : 'Unmute alert sound'}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notifications"
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="px-3 py-2 bg-[#FAF9F3] border-b border-[#DFE3D5] flex items-center justify-between gap-2 text-[11px]">
            {pushPerm === 'granted' ? (
              <span className="font-semibold text-[#1B6B3A]">
                {isTe ? '● పుష్ అలర్ట్‌లు ఆన్‌లో ఉన్నాయి' : '● Push alerts active'}
              </span>
            ) : (
              <button
                type="button"
                onClick={handleEnablePush}
                className="font-semibold text-[#1B6B3A] hover:underline cursor-pointer"
              >
                {isTe ? 'పుష్ అలర్ట్‌లను ఆన్ చేయండి' : 'Enable browser push alerts'}
              </button>
            )}
            <div className="flex items-center gap-2">
              {unreadCount > 0 && onMarkAllRead && (
                <button
                  type="button"
                  onClick={() => onMarkAllRead(notifications.filter((n) => !n.read).map((n) => n.id))}
                  className="inline-flex items-center gap-1 font-semibold text-[#1B6B3A] hover:underline cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>{isTe ? 'అన్నీ చదివాను' : 'Mark all read'}</span>
                </button>
              )}
              <span className="text-[#667B70]">
                {isTe ? `${notifications.length} మొత్తం` : `${notifications.length} total`}
              </span>
            </div>
          </div>

          <div className="overflow-y-auto divide-y divide-[#EEF2E8] flex-1">
            {notifications.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#667B70]">
                {isTe ? 'ప్రస్తుతం కొత్త నోటిఫికేషన్లు లేవు.' : 'No notifications yet.'}
              </div>
            ) : (
              notifications.map((n) => {
                const p = PRIORITY_META[n.priority] || PRIORITY_META.Medium;
                const title = isTe ? n.titleTe : n.titleEn;
                const body = isTe ? n.bodyTe : n.bodyEn;
                return (
                  <div
                    key={n.id}
                    className={`p-3.5 transition-colors ${
                      n.read ? 'bg-white' : 'bg-[#EFF5EA]/70'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap mb-1">
                          <span
                            className="text-[10px] font-bold px-1.5 py-0.5 rounded border"
                            style={{ backgroundColor: p.bg, color: p.text, borderColor: p.border }}
                          >
                            {isTe ? p.labelTe : p.labelEn}
                          </span>
                          <span className="text-[10px] text-[#667B70]">
                            {n.recipientWard ? (isTe ? `వార్డు ${n.recipientWard}` : `Ward ${n.recipientWard}`) : ''}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-[#162E21]">{title}</div>
                        <p className="text-[11px] text-[#455B50] mt-0.5 leading-relaxed">{body}</p>
                      </div>
                      {!n.read && (
                        <button
                          type="button"
                          onClick={() => onMarkRead(n.id)}
                          title={isTe ? 'చదివినట్లు గుర్తించు' : 'Mark as read'}
                          className="p-1 rounded-md bg-white border border-[#CFE0C7] text-[#1B6B3A] hover:bg-[#EFF5EA] cursor-pointer shrink-0"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2 mt-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => readAloudText(`${title}. ${body}`, lang)}
                        className="flex items-center gap-1 font-semibold text-[#D97724] hover:underline cursor-pointer"
                      >
                        <Volume2 className="w-3 h-3" />
                        <span>{isTe ? 'వినిపించండి' : 'Read aloud'}</span>
                      </button>
                      {n.complaintId && onOpenComplaint && (
                        <button
                          type="button"
                          onClick={() => {
                            onMarkRead(n.id);
                            setOpen(false);
                            onOpenComplaint(n.complaintId!);
                          }}
                          className="font-semibold text-[#1B6B3A] hover:underline cursor-pointer ml-auto"
                        >
                          {isTe ? 'ఫిర్యాదు చూడండి →' : 'View complaint →'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
