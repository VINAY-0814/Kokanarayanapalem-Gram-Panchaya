import { useState, type FormEvent } from 'react';
import { Camera, Download, Plus, Phone, Users, Hammer, QrCode, CheckCircle2 } from 'lucide-react';
import type {
  FinancialsSummary,
  Lang,
  PortalData,
  SessionRole,
  WorkItem,
} from '../types/portal';
import {
  canEditWard,
  downloadWardsCSV,
  downloadWorksCSV,
  fmtINR,
  getWardColor,
} from '../utils/portalHelpers';
import { getRepresentativePhotoUrl } from '../data/officialRepresentatives';
import { uploadMediaFile } from '../lib/smartApi';
import { Modal } from './Modal';
import { RepresentativeAvatar } from './RepresentativeAvatar';
import { WardQRPostersModal } from './WardQRPostersModal';

interface WardsPageProps {
  lang: Lang;
  data: PortalData;
  financials: FinancialsSummary;
  role: SessionRole;
  sessionVerified: boolean;
  onAddWork: (w: WorkItem) => void;
  onUpdateWork: (
    id: string,
    progress: number,
    spent: number,
    status: string,
    beforePhoto?: string | null,
    afterPhoto?: string | null
  ) => void;
  onZoomPhoto?: (src: string, caption: string) => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
  canExportCsv?: boolean;
}

export function WardsPage({
  lang,
  data,
  financials,
  role,
  sessionVerified,
  onAddWork,
  onUpdateWork,
  onZoomPhoto,
  onToast,
  canExportCsv = false,
}: WardsPageProps) {
  const isTe = lang === 'te';
  const [selectedWardId, setSelectedWardId] = useState<number>(1);
  const [showAddWork, setShowAddWork] = useState(false);
  const [editingWork, setEditingWork] = useState<WorkItem | null>(null);
  const [showQr, setShowQr] = useState(false);

  // Add Work Form
  const [wTitle, setWTitle] = useState('');
  const [wWard, setWWard] = useState('1');
  const [wCat, setWCat] = useState('Roads & Drains');
  const [wBudget, setWBudget] = useState('');
  const [wContractor, setWContractor] = useState('');
  const [wEnd, setWEnd] = useState('2027-03-31');

  // Update Work Form
  const [uProg, setUProg] = useState(0);
  const [uSpent, setUSpent] = useState(0);
  const [uStatus, setUStatus] = useState('In Progress');
  const [uBeforePhoto, setUBeforePhoto] = useState<string | null>(null);
  const [uAfterPhoto, setUAfterPhoto] = useState<string | null>(null);
  const [uError, setUError] = useState('');
  const [uploadingWorkPhoto, setUploadingWorkPhoto] = useState(false);

  const sw = data.wards.find((w) => w.id === selectedWardId) || data.wards[0];
  const swSpent = financials.byWard[sw.id] || 0;
  const swWorks = data.works.filter((wk) => wk.ward === sw.id);
  const swProblems = data.problems.filter((p) => p.ward === sw.id);
  const swFamilies = data.beneficiaries.filter((b) => b.ward === sw.id);
  const swColor = getWardColor(sw.id);

  const canAddWork =
    sessionVerified && (role.type === 'sarpanch' || role.type === 'ward');

  const handleAddWork = (e: FormEvent) => {
    e.preventDefault();
    const budget = Number(wBudget);
    if (!wTitle.trim() || !budget) return;
    const id = `WRK-${String(data.works.length + 1).padStart(3, '0')}`;
    onAddWork({
      id,
      title: wTitle.trim(),
      titleTe: wTitle.trim(),
      ward: Number(wWard),
      category: wCat,
      catTe: wCat,
      budget,
      spent: 0,
      progress: 0,
      status: 'In Progress',
      contractor: wContractor.trim() || 'Panchayat Committee',
      end: wEnd,
    });
    setShowAddWork(false);
    setWTitle('');
    setWBudget('');
    setWContractor('');
    onToast(isTe ? `${id} పని జోడించబడింది` : `${id} added!`, 'success');
  };

  const openEditWork = (wk: WorkItem) => {
    setEditingWork(wk);
    setUProg(wk.progress);
    setUSpent(wk.spent);
    setUStatus(wk.status);
    setUBeforePhoto(wk.beforePhoto || null);
    setUAfterPhoto(wk.afterPhoto || null);
    setUError('');
  };

  const handlePickWorkPhoto = async (file: File | undefined, slot: 'before' | 'after') => {
    if (!file) return;
    setUploadingWorkPhoto(true);
    setUError('');
    try {
      const up = await uploadMediaFile(file, file.name || `work_${slot}.jpg`, 'image');
      if (slot === 'before') setUBeforePhoto(up.url);
      else setUAfterPhoto(up.url);
      onToast(isTe ? 'పని ఫోటో అప్‌లోడ్ అయింది!' : 'Work proof photo uploaded!', 'success');
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : isTe ? 'ఫోటో అప్‌లోడ్ విఫలమైంది.' : 'Photo upload failed.',
        'error'
      );
    } finally {
      setUploadingWorkPhoto(false);
    }
  };

  const handleUpdateWork = (e: FormEvent) => {
    e.preventDefault();
    if (!editingWork) return;
    if (uStatus === 'Completed' && !uAfterPhoto) {
      const msg = isTe
        ? 'పనిని "పూర్తయింది (Completed)" గా మార్చడానికి ముందు పూర్తయిన (After) ఫోటో తప్పనిసరి.'
        : 'Please upload an After-work proof photo before marking this work Completed.';
      setUError(msg);
      onToast(msg, 'error');
      return;
    }
    setUError('');
    onUpdateWork(
      editingWork.id,
      Number(uProg),
      Number(uSpent),
      uStatus,
      uBeforePhoto,
      uAfterPhoto
    );
    setEditingWork(null);
    onToast(isTe ? 'పని పురోగతి & ఫోటోలు అప్‌డేట్ చేయబడ్డాయి!' : 'Work progress & photos updated!', 'success');
  };

  return (
    <div id="main-content" className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Top Action Strip */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {canExportCsv && (
            <>
              <button
                type="button"
                onClick={() => downloadWardsCSV(data)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-[#DFE3D5] text-[#162E21] hover:border-[#1B6B3A] text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isTe ? 'వార్డుల CSV' : 'Wards CSV'}</span>
              </button>
              <button
                type="button"
                onClick={() => downloadWorksCSV(data.works)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-[#DFE3D5] text-[#162E21] hover:border-[#1B6B3A] text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isTe ? 'పనుల CSV' : 'Works CSV'}</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setShowQr(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#EFF5EA] border border-[#CFE0C7] text-[#1B6B3A] hover:bg-[#1B6B3A] hover:text-white text-xs font-bold cursor-pointer transition-colors"
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>{isTe ? 'వార్డు QR పోస్టర్లు' : 'Ward QR Posters'}</span>
          </button>
        </div>

        {canAddWork && (
          <button
            type="button"
            onClick={() => {
              setWWard(role.type === 'ward' && role.ward ? String(role.ward) : String(sw.id));
              setShowAddWork(true);
            }}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1B6B3A] hover:bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isTe ? 'కొత్త అభివృద్ధి పని' : 'Add Work'}</span>
          </button>
        )}
      </div>

      {/* 8 Wards Selector Grid */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {data.wards.map((w) => {
          const active = w.id === sw.id;
          const color = getWardColor(w.id);
          const openP = data.problems.filter((p) => p.ward === w.id && p.status !== 'Resolved').length;
          const spent = financials.byWard[w.id] || 0;
          return (
            <button
              key={w.id}
              type="button"
              onClick={() => setSelectedWardId(w.id)}
              className={`text-left rounded-xl p-4 border transition cursor-pointer ${
                active
                  ? 'bg-white shadow-md'
                  : 'bg-[#FAF9F3] hover:bg-white border-[#DFE3D5]'
              }`}
              style={active ? { borderColor: color, borderWidth: 2 } : undefined}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold" style={{ color }}>
                  {isTe ? `వార్డు ${w.id}` : `Ward ${w.id}`}
                </span>
                <span className="text-[11px] text-[#667B70] tabular-nums">
                  {w.households} {isTe ? 'ఇళ్లు' : 'homes'}
                </span>
              </div>
              <div className="flex items-center gap-3 mt-1.5">
                <RepresentativeAvatar
                  src={w.photoURL || getRepresentativePhotoUrl(w.id)}
                  name={w.member}
                  alt={isTe ? `${w.memberTe} - వార్డు ${w.id} సభ్యులు` : `${w.member} - Ward ${w.id} Member`}
                  size="md"
                  ringColor={color}
                />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#162E21] truncate">
                    {isTe ? w.te : w.name}
                  </div>
                  <div className="text-xs text-[#455B50] font-medium truncate">
                    {isTe ? w.memberTe : w.member}
                  </div>
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-[#EBEEE4] flex items-center justify-between text-[11px]">
                <span className="tabular-nums font-semibold text-[#162E21]">{fmtINR(spent)}</span>
                <span className={openP > 0 ? 'text-[#B85D12] font-semibold' : 'text-[#1B6B3A]'}>
                  {openP} {isTe ? 'సమస్యలు' : 'open'}
                </span>
              </div>
            </button>
          );
        })}
      </section>

      {/* Expanded Ward Detail Panel */}
      <section
        className="print-card bg-white rounded-2xl p-5 sm:p-6 space-y-5 border-2 fade-in"
        style={{ borderColor: swColor }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#DFE3D5]">
          <div className="flex items-start gap-4">
            <RepresentativeAvatar
              src={sw.photoURL || getRepresentativePhotoUrl(sw.id)}
              name={sw.member}
              alt={isTe ? `${sw.memberTe} - వార్డు ${sw.id} సభ్యులు` : `${sw.member} - Ward ${sw.id} Member`}
              size="xl"
              ringColor={swColor}
              className="border-[3px]"
            />
            <div>
              <div className="text-xs font-bold" style={{ color: swColor }}>
                {isTe ? `వార్డు ${sw.id} పూర్తి వివరాలు` : `Ward ${sw.id} Detail Panel`}
              </div>
              <h3 className="text-2xl font-bold text-[#162E21] mt-0.5">
                {isTe ? sw.te : sw.name}
              </h3>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#455B50] mt-2">
                <span className="inline-flex items-center gap-1 font-bold text-[#162E21]">
                  <Users className="w-3.5 h-3.5 text-[#1B6B3A]" />
                  {isTe ? `${sw.memberTe} (${sw.member})` : `${sw.member} (${sw.memberTe})`}
                </span>
                {sw.phone && sw.phone.replace(/\D/g, '').length >= 8 && (
                  <a
                    href={`tel:${sw.phone.replace(/[^\d+]/g, '')}`}
                    className="inline-flex items-center gap-1 tabular-nums text-[#1B6B3A] font-semibold hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    {sw.phone}
                  </a>
                )}
                <span className="tabular-nums">
                  {sw.households} {isTe ? 'ఇళ్లు' : 'households'}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 text-center bg-[#FAF9F3] border border-[#DFE3D5] rounded-xl px-4 py-3 text-xs">
            <div>
              <div className="font-bold text-base tabular-nums text-[#162E21]">{fmtINR(sw.budget)}</div>
              <div className="text-[#667B70]">{isTe ? 'బడ్జెట్' : 'Budget'}</div>
            </div>
            <div>
              <div className="font-bold text-base tabular-nums text-[#8C3B2B]">{fmtINR(swSpent)}</div>
              <div className="text-[#667B70]">{isTe ? 'ఖర్చు' : 'Spent'}</div>
            </div>
            <div>
              <div className="font-bold text-base tabular-nums text-[#1B6B3A]">{swFamilies.length}</div>
              <div className="text-[#667B70]">{isTe ? '₹3,000' : 'Families'}</div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs sm:text-sm">
          <div className="space-y-2.5">
            <h4 className="font-bold text-[#162E21] flex items-center gap-1.5">
              <Hammer className="w-4 h-4 text-[#1B6B3A]" />
              {isTe ? `వార్డు పనులు (${swWorks.length})` : `Ward Works (${swWorks.length})`}
            </h4>
            {swWorks.map((wk) => (
              <div key={wk.id} className="bg-[#FAF9F3] border border-[#DFE3D5] rounded-xl p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-[#162E21]">
                      {isTe ? wk.titleTe || wk.title : wk.title}
                    </div>
                    <div className="text-[11px] text-[#667B70]">
                      {wk.status} · {isTe ? 'లక్ష్యం:' : 'Due:'} {wk.end}
                    </div>
                  </div>
                  <span className="font-bold tabular-nums text-[#1B6B3A]">{wk.progress}%</span>
                </div>
                <div className="h-2 rounded-full bg-[#DFE3D5] overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${wk.progress}%`, backgroundColor: swColor }}
                  />
                </div>
                {(wk.beforePhoto || wk.afterPhoto) && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    {wk.beforePhoto ? (
                      <button
                        type="button"
                        onClick={() =>
                          onZoomPhoto?.(wk.beforePhoto!, `${wk.id} — ${isTe ? 'ముందు ఫోటో (Before)' : 'Before Photo'}`)
                        }
                        className="relative rounded-lg overflow-hidden border border-[#DFE3D5] h-24 bg-white cursor-pointer group"
                      >
                        <img src={wk.beforePhoto} alt="Before work" className="w-full h-full object-cover group-hover:scale-105 transition" />
                        <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/70 text-white text-[9px] font-bold">
                          {isTe ? 'ముందు (Before)' : 'BEFORE'}
                        </span>
                      </button>
                    ) : (
                      <div className="h-24 rounded-lg border border-dashed border-[#DFE3D5] flex items-center justify-center text-[10px] text-[#667B70]">
                        {isTe ? 'ముందు ఫోటో లేదు' : 'No Before'}
                      </div>
                    )}
                    {wk.afterPhoto ? (
                      <button
                        type="button"
                        onClick={() =>
                          onZoomPhoto?.(wk.afterPhoto!, `${wk.id} — ${isTe ? 'తర్వాత ఫోటో (After)' : 'After Photo'}`)
                        }
                        className="relative rounded-lg overflow-hidden border border-[#CFE0C7] h-24 bg-white cursor-pointer group"
                      >
                        <img src={wk.afterPhoto} alt="After work" className="w-full h-full object-cover group-hover:scale-105 transition" />
                        <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-[#1B6B3A]/90 text-white text-[9px] font-bold">
                          {isTe ? 'తర్వాత (After)' : 'AFTER'}
                        </span>
                      </button>
                    ) : (
                      <div className="h-24 rounded-lg border border-dashed border-[#DFE3D5] flex items-center justify-center text-[10px] text-[#667B70]">
                        {isTe ? 'తర్వాత ఫోటో లేదు' : 'No After'}
                      </div>
                    )}
                  </div>
                )}
                <div className="flex items-center justify-between text-[11px] text-[#455B50]">
                  <span className="tabular-nums">
                    {fmtINR(wk.spent)} / {fmtINR(wk.budget)}
                  </span>
                  {canEditWard(role, sessionVerified, wk.ward) && (
                    <button
                      type="button"
                      onClick={() => openEditWork(wk)}
                      className="font-semibold text-[#1B6B3A] hover:underline cursor-pointer"
                    >
                      {isTe ? 'అప్‌డేట్ & ఫోటోలు' : 'Update / Photos'}
                    </button>
                  )}
                </div>
              </div>
            ))}
            {swWorks.length === 0 && (
              <p className="text-xs text-[#667B70] py-3">
                {isTe ? 'ఈ వార్డులో ప్రస్తుతం పనులు నమోదు కాలేదు.' : 'No works recorded for this ward yet.'}
              </p>
            )}
          </div>

          <div className="space-y-2.5">
            <h4 className="font-bold text-[#162E21]">
              {isTe ? `సమస్యలు (${swProblems.length})` : `Reported Problems (${swProblems.length})`}
            </h4>
            {swProblems.map((p) => (
              <div key={p.id} className="bg-[#FAF9F3] border border-[#DFE3D5] rounded-xl p-3.5 space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#162E21]">{p.id}</span>
                  <span
                    className={`font-semibold ${
                      p.status === 'Resolved' ? 'text-[#1B6B3A]' : 'text-[#D97724]'
                    }`}
                  >
                    {p.status}
                  </span>
                </div>
                <p className="text-xs text-[#3E5549]">{isTe ? p.descTe || p.desc : p.desc}</p>
                <div className="text-[11px] text-[#667B70]">
                  {isTe ? p.landmarkTe || p.landmark : p.landmark} · {p.date}
                </div>
              </div>
            ))}
            {swProblems.length === 0 && (
              <p className="text-xs text-[#667B70] py-3">
                {isTe ? 'ఈ వార్డులో పెండింగ్ సమస్యలు లేవు.' : 'No problems reported in this ward.'}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* All Works Tracker Table */}
      <section className="print-card bg-white border border-[#DFE3D5] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 bg-[#FAF9F3] border-b border-[#DFE3D5]">
          <h3 className="text-base font-bold text-[#162E21]">
            {isTe ? 'అన్ని గ్రామ అభివృద్ధి పనులు' : 'All Village Works Tracker'}
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-[#F5F1E5] border-b border-[#DFE3D5] text-[#3E5549] text-xs font-semibold">
                <th className="py-3 px-4">{isTe ? 'పని' : 'Work'}</th>
                <th className="py-3 px-4">{isTe ? 'వార్డు' : 'Ward'}</th>
                <th className="py-3 px-4">{isTe ? 'ఖర్చు / బడ్జెట్' : 'Spent / Budget'}</th>
                <th className="py-3 px-4">{isTe ? 'పురోగతి' : 'Progress'}</th>
                <th className="py-3 px-4 text-right no-print">{isTe ? 'చర్య' : 'Action'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EBEEE4]">
              {data.works.map((wk) => (
                <tr key={wk.id} className="hover:bg-[#FAF9F3]">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-[#162E21]">
                      {isTe ? wk.titleTe || wk.title : wk.title}
                    </div>
                    <div className="text-[11px] text-[#667B70] flex flex-wrap items-center gap-1.5">
                      <span>{wk.id} · {wk.contractor} · {wk.end}</span>
                      {(wk.beforePhoto || wk.afterPhoto) && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#1B6B3A]">
                          <CheckCircle2 className="w-3 h-3" />
                          {wk.beforePhoto && wk.afterPhoto
                            ? isTe ? 'ముందు & తర్వాత ఫోటో' : 'Before & After'
                            : wk.afterPhoto
                              ? isTe ? 'తర్వాత ఫోటో' : 'After Photo'
                              : isTe ? 'ముందు ఫోటో' : 'Before Photo'}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap font-semibold" style={{ color: getWardColor(wk.ward) }}>
                    {isTe ? `వార్డు ${wk.ward}` : `Ward ${wk.ward}`}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap tabular-nums text-xs">
                    {fmtINR(wk.spent)} / {fmtINR(wk.budget)}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <div className="w-20 h-2 rounded-full bg-[#EFF5EA] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#1B6B3A]"
                          style={{ width: `${wk.progress}%` }}
                        />
                      </div>
                      <span className="text-xs font-semibold tabular-nums">{wk.progress}%</span>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right no-print">
                    {canEditWard(role, sessionVerified, wk.ward) ? (
                      <button
                        type="button"
                        onClick={() => openEditWork(wk)}
                        className="text-xs font-semibold text-[#1B6B3A] hover:underline cursor-pointer"
                      >
                        {isTe ? 'అప్‌డేట్' : 'Update'}
                      </button>
                    ) : (
                      <span className="text-[11px] text-[#667B70]">{wk.status}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add Work Modal */}
      <Modal
        open={showAddWork}
        onClose={() => setShowAddWork(false)}
        title={isTe ? 'కొత్త అభివృద్ధి పని నమోదు' : 'Add Development Work'}
      >
        <form onSubmit={handleAddWork} className="space-y-3.5 text-xs sm:text-sm">
          <input required placeholder={isTe ? 'పని పేరు *' : 'Work Title *'} value={wTitle} onChange={(e) => setWTitle(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <div className="grid grid-cols-2 gap-3">
            <select value={wWard} onChange={(e) => setWWard(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]">
              {data.wards.map((w) => <option key={w.id} value={String(w.id)}>{isTe ? `వార్డు ${w.id}` : `Ward ${w.id}`}</option>)}
            </select>
            <input required type="number" min="1" placeholder={isTe ? 'బడ్జెట్ (₹) *' : 'Budget (₹) *'} value={wBudget} onChange={(e) => setWBudget(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input placeholder={isTe ? 'విభాగం' : 'Category'} value={wCat} onChange={(e) => setWCat(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]" />
            <input type="date" value={wEnd} onChange={(e) => setWEnd(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          </div>
          <input placeholder={isTe ? 'కాంట్రాక్టర్ / కమిటీ' : 'Contractor / Committee'} value={wContractor} onChange={(e) => setWContractor(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowAddWork(false)} className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer">{isTe ? 'రద్దు' : 'Cancel'}</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#1B6B3A] text-white text-xs font-semibold cursor-pointer">{isTe ? 'సేవ్' : 'Add Work'}</button>
          </div>
        </form>
      </Modal>

      {/* Update Work Modal */}
      <Modal
        open={!!editingWork}
        onClose={() => {
          setEditingWork(null);
          setUError('');
        }}
        title={editingWork ? `${editingWork.id} · ${isTe ? editingWork.titleTe || editingWork.title : editingWork.title}` : ''}
      >
        <form onSubmit={handleUpdateWork} className="space-y-4 text-xs sm:text-sm">
          <div>
            <label className="block text-xs font-semibold text-[#455B50] mb-1">
              {isTe ? `పురోగతి: ${uProg}%` : `Progress: ${uProg}%`}
            </label>
            <input
              type="range"
              min="0"
              max="100"
              value={uProg}
              onChange={(e) => setUProg(Number(e.target.value))}
              className="w-full accent-[#1B6B3A]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#455B50] mb-1">{isTe ? 'ఖర్చు (₹)' : 'Spent (₹)'}</label>
              <input type="number" min="0" value={uSpent} onChange={(e) => setUSpent(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#455B50] mb-1">{isTe ? 'స్థితి' : 'Status'}</label>
              <select
                value={uStatus}
                onChange={(e) => {
                  setUStatus(e.target.value);
                  setUError('');
                }}
                className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
              >
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed ({isTe ? 'After ఫోటో తప్పనిసరి' : 'After Photo Req.'})</option>
                <option value="Planned">Planned</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block p-3 rounded-xl border border-dashed border-[#BFC9B4] bg-[#FAF9F3] hover:bg-[#EFF5EA] text-xs cursor-pointer space-y-1.5">
              <span className="font-bold text-[#162E21] flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-[#356E78]" />
                <span>{isTe ? 'పనికి ముందు ఫోటో (Before)' : 'Before Photo (Optional)'}</span>
              </span>
              <input type="file" accept="image/*" onChange={(e) => handlePickWorkPhoto(e.target.files?.[0], 'before')} className="text-[11px] w-full" />
              {uBeforePhoto && <img src={uBeforePhoto} alt="Before preview" className="h-24 w-full rounded-lg object-cover border border-[#DFE3D5]" />}
            </label>

            <label
              className={`block p-3 rounded-xl border-2 border-dashed text-xs cursor-pointer space-y-1.5 ${
                uStatus === 'Completed' && !uAfterPhoto
                  ? 'border-[#D97724] bg-[#FFF6EC]'
                  : 'border-[#BFC9B4] bg-[#FAF9F3] hover:bg-[#EFF5EA]'
              }`}
            >
              <span className="font-bold text-[#162E21] flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-[#1B6B3A]" />
                <span>
                  {uStatus === 'Completed'
                    ? isTe ? 'పని పూర్తయిన ఫోటో (తప్పనిసరి) *' : 'After Photo (Required) *'
                    : isTe ? 'పని పూర్తయిన ఫోటో (After)' : 'After Photo'}
                </span>
              </span>
              <input type="file" accept="image/*" onChange={(e) => handlePickWorkPhoto(e.target.files?.[0], 'after')} className="text-[11px] w-full" />
              {uAfterPhoto && <img src={uAfterPhoto} alt="After preview" className="h-24 w-full rounded-lg object-cover border border-[#CFE0C7]" />}
            </label>
          </div>

          {uError && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">
              {uError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setEditingWork(null);
                setUError('');
              }}
              className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer"
            >
              {isTe ? 'రద్దు' : 'Cancel'}
            </button>
            <button type="submit" disabled={uploadingWorkPhoto} className="px-4 py-2 rounded-lg bg-[#1B6B3A] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer">
              {uploadingWorkPhoto ? (isTe ? 'అప్‌లోడ్ అవుతోంది...' : 'Uploading...') : (isTe ? 'అప్‌డేట్' : 'Save Update')}
            </button>
          </div>
        </form>
      </Modal>

      <WardQRPostersModal
        open={showQr}
        onClose={() => setShowQr(false)}
        lang={lang}
        wards={data.wards}
        initialWard={sw.id}
      />
    </div>
  );
}
