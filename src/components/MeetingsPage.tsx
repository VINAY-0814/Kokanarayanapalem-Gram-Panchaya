import { useMemo, useState, type FormEvent } from 'react';
import { Calendar, Clock, MapPin, Download, Plus, MessageSquarePlus, FileEdit, Sparkles, Loader2, Share2 } from 'lucide-react';
import type { Lang, MeetingInput, MeetingRecord, PortalData, SessionRole } from '../types/portal';
import { downloadMeetingsCSV, downloadSingleMeetingCSV, getWardColor } from '../utils/portalHelpers';
import {
  getOfficialWardMember,
  OFFICIAL_REPRESENTATIVES,
  OFFICIAL_SARPANCH,
} from '../data/officialRepresentatives';
import { generateMeetingMinutesWithAi } from '../lib/smartApi';
import { Modal } from './Modal';
import { GramSabhaSmartPanel } from './GramSabhaSmartPanel';
import { RepresentativeAvatar } from './RepresentativeAvatar';
import type {
  SmartAnnouncement,
  SmartPoll,
  SmartUserProfile,
} from '../lib/firestoreService';

interface MeetingsPageProps {
  lang: Lang;
  data: PortalData;
  role: SessionRole;
  sessionVerified: boolean;
  onAddMeeting: (m: MeetingRecord) => void;
  onAddInput: (meetingId: string, input: MeetingInput) => void;
  onUpdateMinutes: (
    meetingId: string,
    decisions: string,
    attendance: string,
    status: string,
    decisionsTe?: string,
    attendanceTe?: string
  ) => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
  onShareMeeting?: (m: MeetingRecord) => void;
  smartUser: SmartUserProfile | null;
  smartAnnouncements: SmartAnnouncement[];
  smartPolls: SmartPoll[];
  onSignInGoogle: () => Promise<void>;
}

export function MeetingsPage({
  lang,
  data,
  role,
  sessionVerified,
  onAddMeeting,
  onAddInput,
  onUpdateMinutes,
  onToast,
  onShareMeeting,
  smartUser,
  smartAnnouncements,
  smartPolls,
  onSignInGoogle,
}: MeetingsPageProps) {
  const isTe = lang === 'te';
  const isSarpanch = sessionVerified && role.type === 'sarpanch';
  const canExportCsv =
    isSarpanch ||
    Boolean(smartUser && smartUser.isActive !== false && ['admin', 'sarpanch', 'secretary'].includes(smartUser.role));
  const isWardOrSarpanch = sessionVerified && (role.type === 'sarpanch' || role.type === 'ward');

  const [filter, setFilter] = useState<'all' | 'gram_sabha' | 'ward_meeting'>('all');
  const [showNew, setShowNew] = useState(false);
  const [inputTarget, setInputTarget] = useState<MeetingRecord | null>(null);
  const [editTarget, setEditTarget] = useState<MeetingRecord | null>(null);

  // New Meeting Form
  const [mType, setMType] = useState<'gram_sabha' | 'ward_meeting'>('gram_sabha');
  const [mWard, setMWard] = useState('0');
  const [mTitle, setMTitle] = useState('');
  const [mDate, setMDate] = useState('2027-01-12');
  const [mTime, setMTime] = useState('10:30 AM');
  const [mVenue, setMVenue] = useState('Gram Panchayat Open Yard');
  const [mAgenda, setMAgenda] = useState('');

  // Member Input Form
  const [inputNote, setInputNote] = useState('');

  // Edit Minutes Form
  const [edDec, setEdDec] = useState('');
  const [edDecTe, setEdDecTe] = useState('');
  const [edAtt, setEdAtt] = useState('');
  const [edAttTe, setEdAttTe] = useState('');
  const [edStatus, setEdStatus] = useState('Completed');
  const [generatingAi, setGeneratingAi] = useState(false);
  // Official attendance MUST be manually ticked — never auto-marked attending
  const [checkedRepIds, setCheckedRepIds] = useState<string[]>([]);

  const filtered = useMemo(
    () =>
      data.meetings.filter((m) => filter === 'all' || m.type === filter),
    [data.meetings, filter]
  );

  const handleAddMeeting = (e: FormEvent) => {
    e.preventDefault();
    if (!mTitle.trim() || !mAgenda.trim()) return;
    const id = `MTG-2026-${String(data.meetings.length + 15).padStart(3, '0')}`;
    onAddMeeting({
      id,
      type: mType,
      ward: Number(mWard),
      title: mTitle.trim(),
      titleTe: mTitle.trim(),
      date: mDate,
      time: mTime,
      venue: mVenue.trim(),
      venueTe: mVenue.trim(),
      status: 'Upcoming',
      participants:
        mType === 'gram_sabha'
          ? `Villagers + Sarpanch ${OFFICIAL_SARPANCH.fullName} + 8 Official Ward Members`
          : `Ward ${mWard} Residents + ${getOfficialWardMember(Number(mWard))?.fullName || `Ward ${mWard} Member`}`,
      participantsTe:
        mType === 'gram_sabha'
          ? `గ్రామస్తులు + సర్పంచ్ ${OFFICIAL_SARPANCH.fullNameTe} + 8 వార్డు సభ్యులు`
          : `వార్డు ${mWard} ప్రజలు + ${getOfficialWardMember(Number(mWard))?.fullNameTe || `వార్డు ${mWard} సభ్యులు`}`,
      agenda: mAgenda.trim(),
      agendaTe: mAgenda.trim(),
      decisions: 'Pending meeting.',
      decisionsTe: 'సమావేశం తర్వాత నమోదు చేయబడుతుంది.',
      attendance: 'Expected',
      attendanceTe: 'అంచనా',
      inputs: [],
    });
    setShowNew(false);
    setMTitle('');
    setMAgenda('');
    onToast(isTe ? `${id} సమావేశం షెడ్యూల్ అయింది!` : `${id} meeting scheduled!`, 'success');
  };

  const handleAddInput = (e: FormEvent) => {
    e.preventDefault();
    if (!inputTarget || !inputNote.trim()) return;
    onAddInput(inputTarget.id, {
      id: `INP-${Date.now()}`,
      ward: role.ward || 0,
      member: role.name || 'Ward Member',
      date: new Date().toISOString().slice(0, 10),
      note: inputNote.trim(),
    });
    setInputTarget(null);
    setInputNote('');
    onToast(isTe ? 'మీ ఇన్‌పుట్ సమావేశంలో జోడించబడింది!' : 'Meeting input added!', 'success');
  };

  const handleGenerateAiMinutes = async () => {
    if (!editTarget) return;
    if (!smartUser) {
      onToast(
        isTe ? 'AI తీర్మానాల కోసం ముందుగా Google/OTP తో సైన్ ఇన్ చేయండి.' : 'Sign in first to generate AI minutes.',
        'info'
      );
      return;
    }
    setGeneratingAi(true);
    try {
      const result = await generateMeetingMinutesWithAi({
        title: editTarget.title || editTarget.titleTe,
        agenda: `${editTarget.agenda}\n${editTarget.agendaTe || ''}`.trim(),
        existingNotes: edDec || edDecTe,
        attendance: edAtt || editTarget.attendance || '',
        inputs: editTarget.inputs || [],
      });
      const combinedEn = [result.decisionsEn, result.actionItemsEn ? `\nAction Items:\n${result.actionItemsEn}` : '']
        .filter(Boolean)
        .join('\n');
      const combinedTe = [result.decisionsTe, result.actionItemsTe ? `\nతదుపరి చర్యలు:\n${result.actionItemsTe}` : '']
        .filter(Boolean)
        .join('\n');
      setEdDec(combinedEn);
      setEdDecTe(combinedTe);
      if (result.attendanceEn) setEdAtt(result.attendanceEn);
      if (result.attendanceTe) setEdAttTe(result.attendanceTe);
      setEdStatus('Completed');
      onToast(
        isTe ? 'AI తెలుగు & ఇంగ్లీష్ తీర్మానాలు సిద్ధమయ్యాయి!' : 'AI bilingual meeting minutes generated!',
        'success'
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : isTe ? 'AI తీర్మానాలు రూపొందించలేకపోయాము.' : 'Could not generate AI minutes.',
        'error'
      );
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleUpdateMinutes = (e: FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    onUpdateMinutes(
      editTarget.id,
      edDec.trim(),
      edAtt.trim(),
      edStatus,
      (edDecTe || edDec).trim(),
      (edAttTe || edAtt).trim()
    );
    setEditTarget(null);
    onToast(isTe ? 'తీర్మానాలు సేవ్ చేయబడ్డాయి!' : 'Minutes saved!', 'success');
  };

  return (
    <div id="main-content" className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Live Voice Announcements & Authenticated Duplicate-Locked Polls */}
      <GramSabhaSmartPanel
        lang={lang}
        user={smartUser}
        announcements={smartAnnouncements}
        polls={smartPolls}
        onSignInGoogle={onSignInGoogle}
        onToast={onToast}
      />

      {/* Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-white border border-[#DFE3D5] rounded-lg">
          {([
            { k: 'all', label: isTe ? 'అన్నీ' : 'All' },
            { k: 'gram_sabha', label: isTe ? 'గ్రామ సభ' : 'Gram Sabha' },
            { k: 'ward_meeting', label: isTe ? 'వార్డు సమావేశం' : 'Ward Meetings' },
          ] as const).map((item) => (
            <button
              key={item.k}
              type="button"
              onClick={() => setFilter(item.k)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                filter === item.k
                  ? 'bg-[#1B6B3A] text-white'
                  : 'text-[#455B50] hover:text-[#162E21]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canExportCsv && (
            <button
              type="button"
              onClick={() => downloadMeetingsCSV(data.meetings)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-[#DFE3D5] text-[#162E21] hover:border-[#1B6B3A] text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isTe ? 'CSV డౌన్‌లోడ్' : 'Export CSV'}</span>
            </button>
          )}
          {isSarpanch && (
            <button
              type="button"
              onClick={() => setShowNew(true)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D97724] hover:bg-[#B85D12] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isTe ? 'కొత్త సమావేశం' : 'Schedule Meeting'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Meetings Cards */}
      <section className="space-y-4">
        {filtered.map((m) => (
          <article
            key={m.id}
            className="print-card bg-white border border-[#DFE3D5] rounded-2xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono text-[#667B70]">{m.id}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-bold" style={{ color: getWardColor(m.ward) }}>
                    {m.type === 'gram_sabha'
                      ? isTe ? 'గ్రామ సభ' : 'Gram Sabha'
                      : isTe ? `వార్డు ${m.ward} సమావేశం` : `Ward ${m.ward} Meeting`}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`font-semibold ${
                      m.status === 'Upcoming' ? 'text-[#D97724]' : 'text-[#1B6B3A]'
                    }`}
                  >
                    {m.status}
                  </span>
                </div>
                <h3 className="text-lg sm:text-xl font-bold text-[#162E21] mt-1">
                  {isTe ? m.titleTe || m.title : m.title}
                </h3>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#455B50] mt-2">
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Calendar className="w-3.5 h-3.5" />
                    {m.date}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    {m.time}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" />
                    {isTe ? m.venueTe || m.venue : m.venue}
                  </span>
                </div>
              </div>

              <div className="no-print flex flex-wrap items-center gap-2">
                {isWardOrSarpanch && (
                  <button
                    type="button"
                    onClick={() => {
                      setInputTarget(m);
                      setInputNote('');
                    }}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#E4F2DD] border border-[#B8D7AD] text-[#14532D] text-xs font-semibold cursor-pointer"
                  >
                    <MessageSquarePlus className="w-3.5 h-3.5" />
                    <span>{isTe ? 'ఇన్‌పుట్ జోడించండి' : 'Add Input'}</span>
                  </button>
                )}
                {isSarpanch && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditTarget(m);
                      setEdDec(m.decisions);
                      setEdDecTe(m.decisionsTe || m.decisions);
                      setEdAtt(m.attendance);
                      setEdAttTe(m.attendanceTe || m.attendance);
                      setEdStatus(m.status);
                    }}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FDEFE0] border border-[#E7C7A3] text-[#B85D12] text-xs font-semibold cursor-pointer"
                  >
                    <FileEdit className="w-3.5 h-3.5" />
                    <span>{isTe ? 'తీర్మానాలు' : 'Edit Minutes'}</span>
                  </button>
                )}
                {onShareMeeting && (
                  <button
                    type="button"
                    onClick={() => onShareMeeting(m)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1FB658] text-[#0B3B1E] text-xs font-extrabold cursor-pointer"
                    title={isTe ? 'WhatsApp లో షేర్ చేయండి' : 'Share on WhatsApp'}
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{isTe ? 'షేర్' : 'Share'}</span>
                  </button>
                )}
                {canExportCsv && (
                  <button
                    type="button"
                    onClick={() => {
                      downloadSingleMeetingCSV(m);
                      onToast(`${m.id} CSV downloaded`, 'success');
                    }}
                    className="p-2 rounded-lg border border-[#DFE3D5] bg-white hover:border-[#1B6B3A] text-[#455B50] cursor-pointer"
                    title="Download Meeting CSV"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs sm:text-sm">
              <div className="bg-[#FAF9F3] border border-[#DFE3D5] rounded-xl p-4 space-y-1">
                <div className="text-xs font-semibold text-[#1B6B3A]">
                  {isTe ? 'ఎజెండా (Agenda)' : 'Agenda'}
                </div>
                <p className="text-[#2E4237] leading-relaxed">
                  {isTe ? m.agendaTe || m.agenda : m.agenda}
                </p>
              </div>
              <div className="bg-[#EFF5EA] border border-[#D4E3CD] rounded-xl p-4 space-y-1">
                <div className="text-xs font-semibold text-[#1B6B3A]">
                  {isTe ? 'తీర్మానాలు & నిర్ణయాలు' : 'Decisions & Minutes'}
                </div>
                <p className="text-[#2E4237] leading-relaxed">
                  {isTe ? m.decisionsTe || m.decisions : m.decisions}
                </p>
                <div className="text-[11px] text-[#455B50] pt-1">
                  {isTe ? m.attendanceTe || m.attendance : m.attendance}
                </div>
              </div>
            </div>

            {m.inputs && m.inputs.length > 0 && (
              <div className="pt-2 border-t border-[#EBEEE4] space-y-2">
                <div className="text-xs font-semibold text-[#223B38]">
                  {isTe ? 'వార్డు సభ్యుల ఇన్‌పుట్‌లు:' : 'Ward Member Inputs:'}
                </div>
                {m.inputs.map((inp) => (
                  <div
                    key={inp.id}
                    className="text-xs bg-[#F5F1E5] rounded-lg px-3.5 py-2 flex flex-wrap items-start justify-between gap-2"
                  >
                    <span className="text-[#162E21]">
                      <strong>{inp.member}</strong> (W{inp.ward}): {inp.note}
                    </span>
                    <span className="text-[#667B70] tabular-nums">{inp.date}</span>
                  </div>
                ))}
              </div>
            )}
          </article>
        ))}
      </section>

      {/* Schedule Meeting Modal */}
      <Modal
        open={showNew}
        onClose={() => setShowNew(false)}
        title={isTe ? 'కొత్త సమావేశం షెడ్యూల్' : 'Schedule Meeting'}
      >
        <form onSubmit={handleAddMeeting} className="space-y-3.5 text-xs sm:text-sm">
          <div className="grid grid-cols-2 gap-3">
            <select value={mType} onChange={(e) => setMType(e.target.value as 'gram_sabha' | 'ward_meeting')} className="px-3 py-2 rounded-lg border border-[#DFE3D5]">
              <option value="gram_sabha">{isTe ? 'గ్రామ సభ' : 'Gram Sabha'}</option>
              <option value="ward_meeting">{isTe ? 'వార్డు సమావేశం' : 'Ward Meeting'}</option>
            </select>
            <select value={mWard} onChange={(e) => setMWard(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]">
              <option value="0">{isTe ? 'అన్ని వార్డులు' : 'All Wards'}</option>
              {data.wards.map((w) => <option key={w.id} value={String(w.id)}>{isTe ? `వార్డు ${w.id}` : `Ward ${w.id}`}</option>)}
            </select>
          </div>
          <input required placeholder={isTe ? 'సమావేశం శీర్షిక *' : 'Meeting Title *'} value={mTitle} onChange={(e) => setMTitle(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <div className="grid grid-cols-2 gap-3">
            <input type="date" required value={mDate} onChange={(e) => setMDate(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]" />
            <input placeholder="10:30 AM" value={mTime} onChange={(e) => setMTime(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          </div>
          <input placeholder={isTe ? 'స్థలం' : 'Venue'} value={mVenue} onChange={(e) => setMVenue(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <textarea required rows={3} placeholder={isTe ? 'ఎజెండా *' : 'Agenda *'} value={mAgenda} onChange={(e) => setMAgenda(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowNew(false)} className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer">{isTe ? 'రద్దు' : 'Cancel'}</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#D97724] text-white text-xs font-semibold cursor-pointer">{isTe ? 'సేవ్' : 'Schedule'}</button>
          </div>
        </form>
      </Modal>

      {/* Ward Member Input Modal */}
      <Modal
        open={!!inputTarget}
        onClose={() => setInputTarget(null)}
        title={isTe ? 'వార్డు సభ్యుల ఇన్‌పుట్' : 'Add Ward Member Input'}
      >
        <form onSubmit={handleAddInput} className="space-y-3.5 text-xs sm:text-sm">
          <p className="text-xs text-[#455B50]">
            {inputTarget ? (isTe ? inputTarget.titleTe || inputTarget.title : inputTarget.title) : ''}
          </p>
          <textarea
            required
            rows={4}
            placeholder={isTe ? 'మీ వార్డు సూచన / సమస్య ఇక్కడ రాయండి...' : 'Share ward request, priority work, or suggestion...'}
            value={inputNote}
            onChange={(e) => setInputNote(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setInputTarget(null)} className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer">{isTe ? 'రద్దు' : 'Cancel'}</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#1B6B3A] text-white text-xs font-semibold cursor-pointer">{isTe ? 'జోడించండి' : 'Submit Input'}</button>
          </div>
        </form>
      </Modal>

      {/* Edit Minutes Modal */}
      <Modal
        open={!!editTarget}
        onClose={() => setEditTarget(null)}
        title={isTe ? 'సమావేశ తీర్మానాలు అప్‌డేట్' : 'Edit Meeting Minutes'}
        wide
      >
        <form onSubmit={handleUpdateMinutes} className="space-y-3.5 text-xs sm:text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#EFF5EA] border border-[#CFE0C7] rounded-xl p-3">
            <span className="text-xs text-[#162E21] font-medium">
              {isTe
                ? 'ఎజెండా మరియు వార్డు ఇన్‌పుట్ల నుండి AI తో తెలుగు & ఇంగ్లీష్ తీర్మానాలు రూపొందించండి.'
                : 'Auto-draft formal Telugu & English resolutions from the agenda and ward member inputs.'}
            </span>
            <button
              type="button"
              disabled={generatingAi}
              onClick={() => {
                handleGenerateAiMinutes().catch(() => undefined);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1B6B3A] hover:bg-[#14532D] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer shrink-0"
            >
              {generatingAi ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>{generatingAi ? (isTe ? 'రూపొందిస్తోంది...' : 'Drafting...') : (isTe ? 'AI తీర్మానాలు రూపొందించండి' : 'Generate AI Minutes')}</span>
            </button>
          </div>
          <select value={edStatus} onChange={(e) => setEdStatus(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]">
            <option value="Upcoming">Upcoming</option>
            <option value="Completed">Completed</option>
          </select>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#455B50] mb-1">
                {isTe ? 'తెలుగు తీర్మానాలు *' : 'Telugu Resolutions *'}
              </label>
              <textarea required rows={4} placeholder="తెలుగు తీర్మానాలు / నిర్ణయాలు" value={edDecTe} onChange={(e) => setEdDecTe(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#455B50] mb-1">
                {isTe ? 'ఇంగ్లీష్ తీర్మానాలు *' : 'English Resolutions *'}
              </label>
              <textarea required rows={4} placeholder="Decisions / resolutions" value={edDec} onChange={(e) => setEdDec(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
            </div>
          </div>
          {/* Manual Official Representative Attendance Checklist (Never Auto-Marked) */}
          <div className="rounded-xl bg-[#FAF9F3] border border-[#DFE3D5] p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#162E21]">
                {isTe
                  ? 'ప్రజాప్రతినిధుల హాజరు నమోదు (చేతితో టిక్ చేయండి)'
                  : 'Record Official Representative Attendance (Manual Only)'}
              </div>
              <button
                type="button"
                onClick={() => {
                  const chosen = OFFICIAL_REPRESENTATIVES.filter((r) => checkedRepIds.includes(r.id));
                  if (chosen.length === 0) {
                    onToast(isTe ? 'హాజరైన వారిని ముందుగా టిక్ చేయండి.' : 'Tick attendees present first.', 'info');
                    return;
                  }
                  setEdAtt(
                    `Present (${chosen.length}/9): ${chosen
                      .map((r) => (r.role === 'sarpanch' ? `${r.fullName} (Sarpanch)` : `${r.fullName} (W${r.wardNumber})`))
                      .join(', ')}`
                  );
                  setEdAttTe(
                    `హాజరు (${chosen.length}/9): ${chosen
                      .map((r) => (r.role === 'sarpanch' ? `${r.fullNameTe} (సర్పంచ్)` : `${r.fullNameTe} (వా.${r.wardNumber})`))
                      .join(', ')}`
                  );
                }}
                className="px-2.5 py-1 rounded-lg bg-[#1B6B3A] text-white text-[11px] font-bold cursor-pointer"
              >
                {isTe ? 'హాజరు సారాంశంలో జతచేయి' : 'Apply Selected to Attendance'}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
              {OFFICIAL_REPRESENTATIVES.map((r) => {
                const checked = checkedRepIds.includes(r.id);
                return (
                  <label
                    key={r.id}
                    className={`flex items-center gap-2 px-2 py-1.5 rounded-lg border text-[11px] cursor-pointer ${
                      checked
                        ? 'bg-[#EFF5EA] border-[#1B6B3A] text-[#162E21] font-bold'
                        : 'bg-white border-[#DFE3D5] text-[#455B50]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setCheckedRepIds((prev) =>
                          prev.includes(r.id) ? prev.filter((id) => id !== r.id) : [...prev, r.id]
                        )
                      }
                      className="accent-[#1B6B3A]"
                    />
                    <RepresentativeAvatar src={r.photoURL} name={r.fullName} size="xs" className="w-6 h-6" />
                    <span className="truncate">
                      {r.role === 'sarpanch'
                        ? isTe ? `సర్పంచ్ · ${r.fullNameTe}` : `Sarpanch · ${r.fullName}`
                        : isTe ? `వా.${r.wardNumber} · ${r.fullNameTe}` : `W${r.wardNumber} · ${r.fullName}`}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input placeholder={isTe ? 'హాజరు వివరాలు (తెలుగు)' : 'Attendance summary (Telugu)'} value={edAttTe} onChange={(e) => setEdAttTe(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
            <input placeholder={isTe ? 'హాజరు వివరాలు (English)' : 'Attendance summary (English)'} value={edAtt} onChange={(e) => setEdAtt(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditTarget(null)} className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer">{isTe ? 'రద్దు' : 'Cancel'}</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#1B6B3A] text-white text-xs font-semibold cursor-pointer">{isTe ? 'సేవ్' : 'Save Minutes'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
