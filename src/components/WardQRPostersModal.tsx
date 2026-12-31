import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Mic, PhoneCall, Printer, QrCode, ShieldAlert, X } from 'lucide-react';
import type { Lang, Ward } from '../types/portal';
import { getRepresentativePhotoUrl } from '../data/officialRepresentatives';
import { VERIFIED_NATIONAL_HELPLINES } from '../lib/civicStore';
import { getWardColor } from '../utils/portalHelpers';
import { RepresentativeAvatar } from './RepresentativeAvatar';

interface WardQRPostersModalProps {
  open: boolean;
  onClose: () => void;
  lang: Lang;
  wards: Ward[];
  initialWard?: number;
}

export function WardQRPostersModal({
  open,
  onClose,
  lang,
  wards,
  initialWard = 1,
}: WardQRPostersModalProps) {
  const isTe = lang === 'te';
  const [mode, setMode] = useState<'single' | 'all' | 'emergency'>('single');
  const [selectedWard, setSelectedWard] = useState<number>(initialWard);

  if (!open) return null;

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://kokanarayanapalem.gp.gov.in';

  const displayedWards =
    mode === 'all' ? wards : wards.filter((w) => w.id === selectedWard);

  const handlePrint = () => {
    if (typeof window !== 'undefined') window.print();
  };

  return (
    <div className="fixed inset-0 z-[80] bg-[#102017]/80 flex items-center justify-center p-2 sm:p-6 overflow-y-auto print:static print:bg-white print:p-0">
      <div className="bg-white rounded-2xl border border-[#DFE3D5] shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden print:max-w-none print:max-h-none print:border-0 print:shadow-none print:rounded-none">
        {/* Toolbar (hidden when printing) */}
        <div className="no-print px-5 py-3.5 bg-[#FAF9F3] border-b border-[#DFE3D5] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <QrCode className="w-5 h-5 text-[#1B6B3A]" />
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#162E21]">
                {mode === 'emergency'
                  ? isTe
                    ? 'గ్రామ అత్యవసర నంబర్లు & కమ్యూనిటీ QR పోస్టర్'
                    : 'Village Emergency & Community QR Poster'
                  : isTe
                    ? 'ముద్రణయోగ్య వార్డు QR పోస్టర్లు'
                    : 'Printable Ward QR Posters'}
              </h2>
              <p className="text-[11px] text-[#455B50]">
                {mode === 'emergency'
                  ? isTe
                    ? 'సచివాలయం, పాఠశాలలు & ఆలయాల వద్ద అతికించేందుకు ధృవీకరించిన అత్యవసర నంబర్ల పోస్టర్.'
                    : 'Printable A4 poster with verified 24x7 national helplines and Community Hub QR code.'
                  : isTe
                    ? 'స్కాన్ చేస్తే ఆ వార్డు కోసం నేరుగా తెలుగు వాయిస్ ఫిర్యాదు తెరుచుకుంటుంది.'
                    : 'Scanning opens Voice Complaint pre-tagged to that exact ward.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-[#DFE3D5] overflow-hidden text-xs font-bold">
              <button
                type="button"
                onClick={() => setMode('single')}
                className={`px-3 py-1.5 cursor-pointer ${
                  mode === 'single' ? 'bg-[#1B6B3A] text-white' : 'bg-white text-[#162E21]'
                }`}
              >
                {isTe ? 'ఒక్క వార్డు' : 'Single Ward'}
              </button>
              <button
                type="button"
                onClick={() => setMode('all')}
                className={`px-3 py-1.5 cursor-pointer ${
                  mode === 'all' ? 'bg-[#1B6B3A] text-white' : 'bg-white text-[#162E21]'
                }`}
              >
                {isTe ? 'అన్ని 8 వార్డులు' : 'All 8 Wards'}
              </button>
              <button
                type="button"
                onClick={() => setMode('emergency')}
                className={`px-3 py-1.5 cursor-pointer inline-flex items-center gap-1 ${
                  mode === 'emergency' ? 'bg-[#A62B22] text-white' : 'bg-white text-[#A62B22]'
                }`}
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>{isTe ? 'అత్యవసర పోస్టర్' : 'Emergency QR'}</span>
              </button>
            </div>

            {mode === 'single' && (
              <select
                value={selectedWard}
                onChange={(e) => setSelectedWard(Number(e.target.value))}
                className="px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-white text-xs font-semibold"
              >
                {wards.map((w) => (
                  <option key={w.id} value={w.id}>
                    {isTe ? `వార్డు ${w.id} - ${w.te}` : `Ward ${w.id} - ${w.name}`}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#D97724] hover:bg-[#B85D12] text-white text-xs font-bold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isTe ? 'ప్రింట్ చేయండి' : 'Print Poster'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="p-1.5 rounded-lg border border-[#DFE3D5] bg-white text-[#455B50] hover:text-[#162E21] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Poster Sheet */}
        <div className="p-5 sm:p-8 overflow-y-auto bg-[#F5F3EC] print:bg-white print:p-0">
          {mode === 'emergency' ? (
            <article className="max-w-2xl mx-auto bg-white rounded-2xl border-4 border-[#A62B22] p-6 sm:p-8 space-y-5 shadow-sm print:shadow-none print:max-w-none print:rounded-none">
              <div className="text-center space-y-1.5 border-b-2 border-[#DFE3D5] pb-4">
                <div className="text-xs font-bold tracking-wider uppercase text-[#1B6B3A]">
                  కొకనారాయణపాలెం గ్రామ పంచాయతీ · Kokanarayanapalem Gram Panchayat
                </div>
                <div className="inline-flex items-center gap-1.5 px-4 py-1 rounded-full bg-[#A62B22] text-white text-sm font-extrabold">
                  <ShieldAlert className="w-4 h-4" />
                  <span>అత్యవసర హెల్ప్‌లైన్ నంబర్లు · EMERGENCY HELPLINES (24x7)</span>
                </div>
                <p className="text-xs text-[#455B50]">
                  గూడూరు మండలం, కృష్ణా జిల్లా, ఆంధ్రప్రదేశ్ · Guduru Mandal, Krishna District, AP
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {VERIFIED_NATIONAL_HELPLINES.map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between gap-3 rounded-xl border-2 border-[#E5EAE0] bg-[#FAF9F3] p-3.5"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-[#162E21]">{h.nameTe}</div>
                      <div className="text-[11px] font-semibold text-[#455B50]">{h.nameEn}</div>
                      <div className="text-[10px] text-[#667B70] mt-0.5">{h.hours} · Toll-free / Official</div>
                    </div>
                    <div className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#A62B22] text-white font-mono text-lg font-black shrink-0">
                      <PhoneCall className="w-4 h-4" />
                      <span>{h.phone}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t-2 border-[#DFE3D5]">
                <div className="rounded-xl bg-[#EFF5EA] border border-[#CFE0C7] p-4 flex items-center gap-3">
                  <div className="p-2 bg-white rounded-xl border border-[#DFE3D5] shrink-0">
                    <QRCodeSVG
                      value={`${origin}/?tab=community`}
                      size={92}
                      level="M"
                      fgColor="#162E21"
                      bgColor="#FFFFFF"
                    />
                  </div>
                  <div className="text-xs space-y-1">
                    <div className="font-extrabold text-[#1B6B3A]">గ్రామ హబ్ / Community Hub</div>
                    <p className="text-[11px] text-[#3E5549] leading-snug">
                      అభివృద్ధి సూచనలు, ప్రజా ఆస్తుల స్థితి &amp; అత్యవసర నంబర్ల కోసం స్కాన్ చేయండి.
                    </p>
                  </div>
                </div>

                <div className="rounded-xl bg-[#FFF6EC] border border-[#F0CFA6] p-4 flex items-center gap-3">
                  <div className="p-2 bg-white rounded-xl border border-[#DFE3D5] shrink-0">
                    <QRCodeSVG
                      value={`${origin}/?action=voice&ward=1`}
                      size={92}
                      level="M"
                      fgColor="#162E21"
                      bgColor="#FFFFFF"
                    />
                  </div>
                  <div className="text-xs space-y-1">
                    <div className="font-extrabold text-[#B85D12]">తెలుగు వాయిస్ ఫిర్యాదు</div>
                    <p className="text-[11px] text-[#6B3A10] leading-snug">
                      రోడ్డు, నీరు లేదా వీధి దీపాల సమస్యలను మాట్లాడి వెంటనే నమోదు చేయండి.
                    </p>
                  </div>
                </div>
              </div>

              <div className="text-center text-[10px] text-[#667B70] pt-1">
                Verified National &amp; AP 24x7 Helplines · Display at Gram Sachivalayam, Schools, Anganwadi &amp; Temples
              </div>
            </article>
          ) : (
            <div
              className={
                mode === 'all'
                  ? 'grid grid-cols-1 md:grid-cols-2 gap-6 print:grid-cols-2 print:gap-4'
                  : 'max-w-lg mx-auto print:max-w-xl'
              }
            >
              {displayedWards.map((w) => {
                const color = getWardColor(w.id);
                const deepLink = `${origin}/?action=voice&ward=${w.id}`;
                return (
                  <article
                    key={w.id}
                    className="bg-white rounded-2xl border-2 p-6 text-center space-y-4 shadow-sm print:shadow-none print:break-inside-avoid"
                    style={{ borderColor: color }}
                  >
                    <div className="space-y-1">
                      <div className="text-[11px] font-bold tracking-wider uppercase text-[#455B50]">
                        కొకనారాయణపాలెం గ్రామ పంచాయతీ · Kokanarayanapalem GP
                      </div>
                      <div
                        className="inline-block px-4 py-1 rounded-full text-white text-lg font-extrabold"
                        style={{ backgroundColor: color }}
                      >
                        వార్డు {w.id} · WARD {w.id}
                      </div>
                      <h3 className="text-xl font-bold text-[#162E21] pt-1">
                        {w.te} / {w.name}
                      </h3>
                      {(w.memberTe || w.member) && (
                        <div className="flex items-center justify-center gap-2.5 pt-2">
                          <RepresentativeAvatar
                            src={w.photoURL || getRepresentativePhotoUrl(w.id)}
                            name={w.member || w.memberTe}
                            size="md"
                            ringColor={color}
                          />
                          <div className="text-left">
                            <div className="text-[10px] uppercase tracking-wider font-bold text-[#667B70]">
                              వార్డు సభ్యులు / Ward Member
                            </div>
                            <div className="text-xs font-extrabold text-[#162E21]">
                              {w.memberTe || w.member}
                            </div>
                            <div className="text-[11px] text-[#455B50] font-semibold">
                              {w.member}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex justify-center py-2">
                      <div className="p-4 rounded-2xl bg-[#FAF9F3] border-2 border-[#DFE3D5] inline-flex flex-col items-center gap-2">
                        <QRCodeSVG
                          value={deepLink}
                          size={mode === 'all' ? 168 : 220}
                          level="M"
                          includeMargin={false}
                          fgColor="#162E21"
                          bgColor="#FAF9F3"
                        />
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1B6B3A]">
                          <Mic className="w-3.5 h-3.5" />
                          <span>మాట్లాడి ఫిర్యాదు చేయండి · Scan &amp; Speak</span>
                        </span>
                      </div>
                    </div>

                    <div className="rounded-xl bg-[#EFF5EA] border border-[#CFE0C7] px-4 py-3 text-left text-xs space-y-1 text-[#162E21]">
                      <div className="font-bold text-[#1B6B3A]">
                        ఫిర్యాదు చేయడం చాలా సులభం / How to Report:
                      </div>
                      <ol className="list-decimal list-inside space-y-0.5 text-[11px] leading-relaxed">
                        <li>ఫోన్ కెమెరాతో ఈ QR కోడ్‌ను స్కాన్ చేయండి. (Scan QR with phone camera)</li>
                        <li>మైక్ బటన్ నొక్కి తెలుగులో సమస్య చెప్పండి. (Tap mic &amp; speak in Telugu)</li>
                        <li>సమస్య నేరుగా వార్డు {w.id} సభ్యుడు &amp; సర్పంచ్‌కు చేరుతుంది.</li>
                      </ol>
                    </div>

                    <div className="text-[10px] font-mono text-[#667B70] break-all">
                      {deepLink}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
