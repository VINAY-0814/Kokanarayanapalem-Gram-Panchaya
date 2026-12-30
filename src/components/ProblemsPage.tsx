import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Camera, Download, Plus, ZoomIn } from 'lucide-react';
import type { Lang, PortalData, ProblemReport, SessionRole } from '../types/portal';
import {
  WORK_PHOTOS,
  canEditWard,
  compressImage,
  downloadProblemsCSV,
  getWardColor,
} from '../utils/portalHelpers';
import { uploadMediaFile } from '../lib/smartApi';
import { Modal } from './Modal';
import { SmartComplaintsSection } from './SmartComplaintsSection';
import type { SmartComplaint, SmartUserProfile } from '../lib/firestoreService';
import type { OfflineVoiceDraft } from '../lib/offlineQueue';

interface ProblemsPageProps {
  lang: Lang;
  data: PortalData;
  role: SessionRole;
  sessionVerified: boolean;
  isDemoSandbox?: boolean;
  openReportSignal: number;
  onConsumeReportSignal: () => void;
  onAddProblem: (p: ProblemReport) => void;
  onUpdateProblem: (id: string, status: string, note: string, resPhoto: string | null) => void;
  onZoomPhoto: (src: string, caption: string) => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
  smartComplaints: SmartComplaint[];
  smartUser: SmartUserProfile | null;
  offlineDrafts?: OfflineVoiceDraft[];
  onRetryDraft?: (draft: OfflineVoiceDraft) => Promise<void>;
  onDeleteDraft?: (id: string) => Promise<void>;
  onOpenVoiceComplaint: () => void;
  focusComplaintId?: string | null;
}

export function ProblemsPage({
  lang,
  data,
  role,
  sessionVerified,
  isDemoSandbox = false,
  openReportSignal,
  onConsumeReportSignal,
  onAddProblem,
  onUpdateProblem,
  onZoomPhoto,
  onToast,
  smartComplaints,
  smartUser,
  offlineDrafts,
  onRetryDraft,
  onDeleteDraft,
  onOpenVoiceComplaint,
  focusComplaintId,
}: ProblemsPageProps) {
  const isTe = lang === 'te';
  const [wardFilter, setWardFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showReport, setShowReport] = useState(false);
  const [resolving, setResolving] = useState<ProblemReport | null>(null);

  useEffect(() => {
    if (openReportSignal > 0) {
      setShowReport(true);
      onConsumeReportSignal();
    }
  }, [openReportSignal, onConsumeReportSignal]);

  // Report Form
  const [rWard, setRWard] = useState('1');
  const [rCat, setRCat] = useState('water');
  const [rLandmark, setRLandmark] = useState('');
  const [rDesc, setRDesc] = useState('');
  const [rName, setRName] = useState(role.name || '');
  const [rPhone, setRPhone] = useState(role.phone || '');
  const [rPhoto, setRPhoto] = useState<string | null>(null);

  // Resolve Form
  const [resStatus, setResStatus] = useState('Resolved');
  const [resNote, setResNote] = useState('');
  const [resPhoto, setResPhoto] = useState<string | null>(null);
  const [resError, setResError] = useState('');

  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const isAuthorizedOfficial =
    (sessionVerified && role.type === 'sarpanch') ||
    Boolean(smartUser && ['admin', 'sarpanch', 'secretary'].includes(smartUser.role));

  const filtered = useMemo(() => {
    return data.problems.filter((p) => {
      if (wardFilter !== 'all' && String(p.ward) !== wardFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      return true;
    });
  }, [data.problems, wardFilter, statusFilter]);

  const handlePickPhoto = async (file: File | undefined, target: 'report' | 'res') => {
    if (!file) return;
    setUploadingPhoto(true);
    setResError('');
    try {
      if (isDemoSandbox) {
        const preview = await compressImage(file, 800, 0.72);
        if (target === 'report') setRPhoto(preview);
        else setResPhoto(preview);
        onToast(
          isTe ? 'డెమో సాండ్‌బాక్స్‌లో ఫోటో జోడించబడింది (లోకల్ మాత్రమే).' : 'Photo attached locally in Demo Sandbox.',
          'success'
        );
        return;
      }
      const uploaded = await uploadMediaFile(file, file.name || 'problem.jpg', 'image');
      if (target === 'report') setRPhoto(uploaded.url);
      else setResPhoto(uploaded.url);
      onToast(isTe ? 'ఫోటో సురక్షితంగా అప్‌లోడ్ అయింది!' : 'Photo uploaded to Storage!', 'success');
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : isTe ? 'ఫోటో అప్‌లోడ్ కాలేదు' : 'Failed to upload photo',
        'error'
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmitReport = (e: FormEvent) => {
    e.preventDefault();
    if (!rDesc.trim() || !rLandmark.trim()) return;
    const id = `GRV-2026-${String(data.problems.length + 32).padStart(3, '0')}`;
    const newProb: ProblemReport = {
      id,
      date: new Date().toISOString().slice(0, 10),
      ward: Number(rWard),
      category: rCat,
      landmark: rLandmark.trim(),
      landmarkTe: rLandmark.trim(),
      desc: rDesc.trim(),
      descTe: rDesc.trim(),
      reporter: rName.trim() || (isTe ? 'గ్రామస్తుడు' : 'Villager'),
      reporterTe: rName.trim() || (isTe ? 'గ్రామస్తుడు' : 'Villager'),
      phone: rPhone.trim(),
      status: 'Open',
      note: isTe ? 'వార్డు సభ్యుడు త్వరలో పరిశీలిస్తారు.' : 'Queued for ward member review.',
      noteTe: isTe ? 'వార్డు సభ్యుడు త్వరలో పరిశీలిస్తారు.' : 'Queued for ward member review.',
      photo: rPhoto || WORK_PHOTOS.probRoad,
      resPhoto: null,
    };
    onAddProblem(newProb);
    setShowReport(false);
    setRLandmark('');
    setRDesc('');
    setRPhoto(null);
    onToast(
      isTe ? `సమస్య నమోదైంది! ట్రాకింగ్ ID: ${id}` : `Problem submitted! Tracking ID: ${id}`,
      'success'
    );
  };

  const handleSubmitResolve = (e: FormEvent) => {
    e.preventDefault();
    if (!resolving) return;
    if (resStatus === 'Resolved' && !resPhoto) {
      const msg = isTe
        ? 'సమస్యను "పరిష్కారమైంది (Resolved)" గా మార్చడానికి ముందు పని పూర్తయిన ఫోటో తప్పనిసరిగా అప్‌లోడ్ చేయాలి.'
        : 'A resolution proof photo is required before marking this problem as Resolved.';
      setResError(msg);
      onToast(msg, 'error');
      return;
    }
    setResError('');
    onUpdateProblem(resolving.id, resStatus, resNote.trim(), resPhoto);
    setResolving(null);
    setResPhoto(null);
    onToast(isTe ? 'సమస్య స్థితి అప్‌డేట్ చేయబడింది!' : 'Problem status updated!', 'success');
  };

  return (
    <div id="main-content" className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* AI Voice Complaints, Ward Routing, Tracking & Privacy-Safe Map */}
      <SmartComplaintsSection
        lang={lang}
        complaints={smartComplaints}
        user={smartUser}
        offlineDrafts={offlineDrafts}
        onRetryDraft={onRetryDraft}
        onDeleteDraft={onDeleteDraft}
        onOpenVoiceComplaint={onOpenVoiceComplaint}
        onZoomPhoto={onZoomPhoto}
        onToast={onToast}
        focusComplaintId={focusComplaintId}
      />

      <div className="border-t border-[#DFE3D5] pt-6">
        <h3 className="text-base sm:text-lg font-bold text-[#162E21] mb-4">
          {isTe ? 'గ్రామ ఫోటో ఫిర్యాదుల ఆర్కైవ్' : 'Village Photo Problem Archive'}
        </h3>
        {/* Toolbar */}
        <section className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={wardFilter}
            onChange={(e) => setWardFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white text-xs font-medium"
          >
            <option value="all">{isTe ? 'అన్ని వార్డులు' : 'All Wards'}</option>
            {data.wards.map((w) => (
              <option key={w.id} value={String(w.id)}>
                {isTe ? `వార్డు ${w.id}` : `Ward ${w.id}`}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white text-xs font-medium"
          >
            <option value="all">{isTe ? 'అన్ని స్థితులు' : 'All Statuses'}</option>
            <option value="Open">{isTe ? 'ఓపెన్' : 'Open'}</option>
            <option value="In Progress">{isTe ? 'పరిష్కారంలో' : 'In Progress'}</option>
            <option value="Resolved">{isTe ? 'పరిష్కారమైంది' : 'Resolved'}</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => downloadProblemsCSV(data.problems, !isAuthorizedOfficial)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-[#DFE3D5] text-[#162E21] hover:border-[#1B6B3A] text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isTe ? 'CSV డౌన్‌లోడ్' : 'Export CSV'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowReport(true)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D97724] hover:bg-[#B85D12] text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isTe ? 'ఫోటోతో సమస్య తెలపండి' : 'Report Problem w/ Photo'}</span>
          </button>
        </div>
      </section>

      {/* Problem Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((p) => {
          const thumb = p.photo || WORK_PHOTOS.probRoad;
          const color = getWardColor(p.ward);
          return (
            <article
              key={p.id}
              className="print-card bg-white border border-[#DFE3D5] rounded-2xl overflow-hidden flex flex-col"
            >
              <button
                type="button"
                onClick={() => onZoomPhoto(thumb, `${p.id} · ${isTe ? p.landmarkTe : p.landmark}`)}
                className="relative h-44 w-full overflow-hidden group cursor-pointer bg-[#FAF9F3]"
              >
                <img
                  src={thumb}
                  alt={isTe ? p.landmarkTe : p.landmark}
                  className="w-full h-full object-cover group-hover:scale-105 transition"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-3 py-2 flex items-center justify-between text-xs text-white font-medium">
                  <span className="font-mono">{p.id}</span>
                  <ZoomIn className="w-3.5 h-3.5" />
                </div>
              </button>

              <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold" style={{ color }}>
                      {isTe ? `వార్డు ${p.ward}` : `Ward ${p.ward}`} · {p.category}
                    </span>
                    <span
                      className={`font-semibold ${
                        p.status === 'Resolved'
                          ? 'text-[#1B6B3A]'
                          : p.status === 'In Progress'
                            ? 'text-[#D97724]'
                            : 'text-[#A62B22]'
                      }`}
                    >
                      {p.status}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-[#162E21]">
                    {isTe ? p.landmarkTe || p.landmark : p.landmark}
                  </div>
                  <p className="text-xs text-[#455B50] leading-relaxed">
                    {isTe ? p.descTe || p.desc : p.desc}
                  </p>
                </div>

                <div className="pt-3 border-t border-[#EBEEE4] space-y-2 text-[11px]">
                  <div className="text-[#3E5549]">
                    <span className="font-semibold">{isTe ? 'గమనిక:' : 'Note:'}</span>{' '}
                    {isTe ? p.noteTe || p.note : p.note}
                  </div>
                  <div className="flex items-center justify-between text-[#667B70]">
                    <span>
                      {isTe ? p.reporterTe || p.reporter : p.reporter} · {p.date}
                    </span>
                    {canEditWard(role, sessionVerified || isDemoSandbox, p.ward) && (
                      <button
                        type="button"
                        onClick={() => {
                          setResolving(p);
                          setResStatus(p.status === 'Resolved' ? 'Resolved' : 'In Progress');
                          setResNote(p.note || '');
                          setResPhoto(p.resPhoto || null);
                          setResError('');
                        }}
                        className="font-semibold text-[#1B6B3A] hover:underline cursor-pointer"
                      >
                        {isTe ? 'అప్‌డేట్' : 'Update'}
                      </button>
                    )}
                  </div>
                  {p.resPhoto && (
                    <button
                      type="button"
                      onClick={() => onZoomPhoto(p.resPhoto!, `${p.id} — Resolution Photo`)}
                      className="text-[#1B6B3A] font-semibold hover:underline cursor-pointer block"
                    >
                      {isTe ? 'పరిష్కార ఫోటో చూడండి →' : 'View Resolution Photo →'}
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </section>
      </div>

      {/* Report Problem Modal */}
      <Modal
        open={showReport}
        onClose={() => setShowReport(false)}
        title={isTe ? 'ఫోటోతో సమస్య నమోదు చేయండి' : 'Report a Problem with Photo'}
      >
        <form onSubmit={handleSubmitReport} className="space-y-3.5 text-xs sm:text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#455B50] mb-1">{isTe ? 'వార్డు' : 'Ward'}</label>
              <select value={rWard} onChange={(e) => setRWard(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]">
                {data.wards.map((w) => <option key={w.id} value={String(w.id)}>{isTe ? `వార్డు ${w.id}` : `Ward ${w.id}`}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#455B50] mb-1">{isTe ? 'విభాగం' : 'Category'}</label>
              <select value={rCat} onChange={(e) => setRCat(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]">
                <option value="water">{isTe ? 'తాగునీరు' : 'Drinking Water'}</option>
                <option value="roads">{isTe ? 'రోడ్లు & కాలువలు' : 'Roads & Drains'}</option>
                <option value="lights">{isTe ? 'వీధి దీపాలు' : 'Streetlights'}</option>
                <option value="sanitation">{isTe ? 'పారిశుధ్యం' : 'Sanitation'}</option>
                <option value="other">{isTe ? 'ఇతర' : 'Other'}</option>
              </select>
            </div>
          </div>
          <input required placeholder={isTe ? 'స్థలం / గుర్తు *' : 'Landmark / Street *'} value={rLandmark} onChange={(e) => setRLandmark(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <textarea required rows={3} placeholder={isTe ? 'సమస్య వివరాలు *' : 'Describe the problem *'} value={rDesc} onChange={(e) => setRDesc(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <div className="grid grid-cols-2 gap-3">
            <input placeholder={isTe ? 'మీ పేరు' : 'Your Name'} value={rName} onChange={(e) => setRName(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]" />
            <input placeholder={isTe ? 'ఫోన్ నంబర్' : 'Phone Number'} value={rPhone} onChange={(e) => setRPhone(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          </div>
          <label className="flex items-center gap-3 p-3.5 rounded-xl border border-dashed border-[#BFC9B4] bg-[#FAF9F3] cursor-pointer hover:bg-[#EFF5EA] transition">
            <Camera className="w-5 h-5 text-[#1B6B3A] shrink-0" />
            <div className="text-xs">
              <span className="font-semibold text-[#162E21] block">
                {isTe ? 'ఫోటో తీయండి లేదా ఎంచుకోండి' : 'Upload or Capture Problem Photo'}
              </span>
              <input type="file" accept="image/*" onChange={(e) => handlePickPhoto(e.target.files?.[0], 'report')} className="mt-1 text-xs" />
            </div>
          </label>
          {rPhoto && <img src={rPhoto} alt="preview" className="h-32 rounded-lg object-cover border border-[#DFE3D5]" />}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowReport(false)} className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer">{isTe ? 'రద్దు' : 'Cancel'}</button>
            <button type="submit" disabled={uploadingPhoto} className="px-4 py-2 rounded-lg bg-[#D97724] hover:bg-[#B85D12] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer">{uploadingPhoto ? (isTe ? 'అప్‌లోడ్ అవుతోంది...' : 'Uploading...') : (isTe ? 'సమస్య పంపండి' : 'Submit Report')}</button>
          </div>
        </form>
      </Modal>

      {/* Resolve / Update Problem Modal */}
      <Modal
        open={!!resolving}
        onClose={() => {
          setResolving(null);
          setResError('');
        }}
        title={resolving ? `${resolving.id} · ${isTe ? 'స్థితి అప్‌డేట్' : 'Update Status'}` : ''}
      >
        <form onSubmit={handleSubmitResolve} className="space-y-3.5 text-xs sm:text-sm">
          <select
            value={resStatus}
            onChange={(e) => {
              setResStatus(e.target.value);
              setResError('');
            }}
            className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
          >
            <option value="Open">Open</option>
            <option value="In Progress">In Progress</option>
            <option value="Resolved">Resolved ({isTe ? 'ఫోటో తప్పనిసరి' : 'Photo Required'})</option>
          </select>
          <textarea rows={3} placeholder={isTe ? 'చర్య గమనిక...' : 'Action / resolution note...'} value={resNote} onChange={(e) => setResNote(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <label
            className={`block p-3.5 rounded-xl border-2 border-dashed text-xs cursor-pointer transition ${
              resStatus === 'Resolved' && !resPhoto
                ? 'border-[#D97724] bg-[#FFF6EC]'
                : 'border-[#BFC9B4] bg-[#FAF9F3] hover:bg-[#EFF5EA]'
            }`}
          >
            <span className="font-bold flex items-center gap-1.5 mb-1 text-[#162E21]">
              <Camera className="w-4 h-4 text-[#1B6B3A]" />
              <span>
                {resStatus === 'Resolved'
                  ? isTe ? 'పరిష్కార ఫోటో (తప్పనిసరి) *' : 'Resolution Proof Photo (Required) *'
                  : isTe ? 'పరిష్కార ఫోటో (ఐచ్ఛికం)' : 'Resolution Proof Photo (Optional)'}
              </span>
            </span>
            <input type="file" accept="image/*" onChange={(e) => handlePickPhoto(e.target.files?.[0], 'res')} />
          </label>
          {resError && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">
              {resError}
            </div>
          )}
          {resPhoto && <img src={resPhoto} alt="resolution preview" className="h-32 rounded-lg object-cover border border-[#DFE3D5]" />}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setResolving(null);
                setResError('');
              }}
              className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer"
            >
              {isTe ? 'రద్దు' : 'Cancel'}
            </button>
            <button type="submit" disabled={uploadingPhoto} className="px-4 py-2 rounded-lg bg-[#1B6B3A] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer">{uploadingPhoto ? (isTe ? 'అప్‌లోడ్ అవుతోంది...' : 'Uploading...') : (isTe ? 'సేవ్' : 'Save Update')}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
