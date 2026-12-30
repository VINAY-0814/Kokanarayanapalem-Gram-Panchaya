import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import type { Lang } from '../types/portal';
import {
  getPublicReporterLabel,
  type SmartComplaint,
  type SmartUserProfile,
} from '../lib/firestoreService';
import {
  WARD_MAP_ZONES,
  getCategoryLabel,
  getStatusLabel,
} from '../lib/smartData';
import { AudioPlayer } from './AudioPlayer';

interface PublicComplaintMapProps {
  lang: Lang;
  complaints: SmartComplaint[];
  viewer?: SmartUserProfile | null;
  onSelectComplaint?: (c: SmartComplaint) => void;
}

function markerColor(c: SmartComplaint): string {
  if (c.priority === 'Emergency' && c.status !== 'Resolved') return '#DC2626';
  if (c.status === 'Resolved') return '#1B6B3A';
  if (c.status === 'Work Started' || c.status === 'Work In Progress' || c.status === 'Assigned') {
    return '#D97724';
  }
  if (c.status === 'Rejected') return '#6B7280';
  return '#0284C7';
}

export function PublicComplaintMap({
  lang,
  complaints,
  viewer = null,
  onSelectComplaint,
}: PublicComplaintMapProps) {
  const isTe = lang === 'te';
  const [selected, setSelected] = useState<SmartComplaint | null>(null);
  const [wardFilter, setWardFilter] = useState<number>(0);

  const visible = complaints.filter((c) => (wardFilter === 0 ? true : c.ward === wardFilter));

  return (
    <div className="bg-white rounded-2xl border border-[#DFE3D5] shadow-sm overflow-hidden">
      <div className="px-4 py-3 bg-[#EFF5EA] border-b border-[#CFE0C7] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-sm text-[#162E21]">
            {isTe ? 'ప్రజా ఫిర్యాదుల గ్రామ మ్యాప్ (8 వార్డులు)' : 'Public Village Complaint Map (8 Wards)'}
          </h3>
          <p className="text-[11px] text-[#455B50] flex items-center gap-1 mt-0.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#1B6B3A]" />
            <span>
              {isTe
                ? 'గోప్యత సురక్షితం: ఫోన్ నంబర్లు లేదా ఇంటి చిరునామాలు ఇక్కడ కనిపించవు.'
                : 'Privacy protected: phone numbers and exact household addresses are never shown.'}
            </span>
          </p>
        </div>
        <select
          value={wardFilter}
          onChange={(e) => setWardFilter(Number(e.target.value))}
          className="px-3 py-1.5 rounded-lg border border-[#CFE0C7] bg-white text-xs font-semibold text-[#162E21]"
        >
          <option value={0}>{isTe ? 'అన్ని వార్డులు (1–8)' : 'All Wards (1–8)'}</option>
          {[1, 2, 3, 4, 5, 6, 7, 8].map((w) => (
            <option key={w} value={w}>
              {isTe ? `వార్డు ${w}` : `Ward ${w}`}
            </option>
          ))}
        </select>
      </div>

      {/* Legend */}
      <div className="px-4 py-2 border-b border-[#EEF2E8] flex flex-wrap gap-3 text-[11px] font-semibold text-[#455B50]">
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#0284C7]" />
          {isTe ? 'పెండింగ్' : 'Pending'}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#D97724]" />
          {isTe ? 'పని జరుగుతోంది' : 'In Progress'}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#1B6B3A]" />
          {isTe ? 'పరిష్కారమైంది' : 'Resolved'}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626] animate-pulse" />
          {isTe ? 'అత్యవసరం' : 'Emergency'}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3">
        <div className="lg:col-span-2 p-3 bg-[#FAF9F3]">
          <svg
            viewBox="0 0 100 100"
            className="w-full h-[300px] sm:h-[360px] rounded-xl border border-[#DFE3D5] bg-[#F3F6EC]"
            role="img"
            aria-label="Kokanarayanapalem 8-ward public complaint map"
          >
            {/* Subtle irrigation canal line */}
            <path d="M2,38 Q50,35 98,38" fill="none" stroke="#9EC5AB" strokeWidth="1.2" strokeDasharray="2 1.5" />
            <path d="M52,4 L52,96" fill="none" stroke="#C49A5C" strokeWidth="0.9" opacity="0.55" />

            {WARD_MAP_ZONES.map((z) => {
              const isActive = wardFilter === z.ward;
              const count = complaints.filter((c) => c.ward === z.ward).length;
              return (
                <g
                  key={z.ward}
                  className="cursor-pointer"
                  onClick={() => setWardFilter((prev) => (prev === z.ward ? 0 : z.ward))}
                >
                  <path
                    d={z.path}
                    fill={isActive ? '#DCEBD7' : '#FFFFFF'}
                    fillOpacity={isActive ? 0.95 : 0.78}
                    stroke={isActive ? '#1B6B3A' : '#B7C7B2'}
                    strokeWidth={isActive ? 0.9 : 0.45}
                  />
                  <text
                    x={z.cx}
                    y={z.cy - 2}
                    textAnchor="middle"
                    fontSize="3.4"
                    fontWeight="700"
                    fill="#223B38"
                  >
                    {isTe ? z.labelTe : z.labelEn}
                  </text>
                  <text
                    x={z.cx}
                    y={z.cy + 2.5}
                    textAnchor="middle"
                    fontSize="2.5"
                    fill="#455B50"
                  >
                    {count} {isTe ? 'ఫిర్యాదులు' : 'issues'}
                  </text>
                </g>
              );
            })}

            {/* Privacy-safe markers (approximate ward-zone positions only) */}
            {visible.map((c) => {
              const x = typeof c.mapX === 'number' ? c.mapX : 50;
              const y = typeof c.mapY === 'number' ? c.mapY : 50;
              const color = markerColor(c);
              const isSel = selected?.complaintId === c.complaintId;
              return (
                <g
                  key={c.complaintId}
                  className="cursor-pointer"
                  onClick={() => {
                    setSelected(c);
                    onSelectComplaint?.(c);
                  }}
                >
                  {c.priority === 'Emergency' && c.status !== 'Resolved' && (
                    <circle cx={x} cy={y} r="3.6" fill={color} opacity="0.25">
                      <animate attributeName="r" values="2.5;5;2.5" dur="1.8s" repeatCount="indefinite" />
                    </circle>
                  )}
                  <circle
                    cx={x}
                    cy={y}
                    r={isSel ? 2.8 : 2.1}
                    fill={color}
                    stroke="#FFFFFF"
                    strokeWidth="0.65"
                  />
                </g>
              );
            })}
          </svg>
        </div>

        {/* Selected Complaint Inspector */}
        <div className="p-4 border-t lg:border-t-0 lg:border-l border-[#DFE3D5] flex flex-col justify-between">
          {selected ? (
            <div className="space-y-3 text-xs">
              <div>
                <div className="text-[10px] font-mono text-[#667B70]">{selected.complaintId}</div>
                <div className="text-sm font-bold text-[#162E21] mt-0.5">
                  {getCategoryLabel(selected.category, lang)} — {isTe ? `వార్డు ${selected.ward}` : `Ward ${selected.ward}`}
                </div>
                <div className="mt-1 inline-flex items-center gap-1.5 font-semibold text-[#455B50]">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: markerColor(selected) }}
                  />
                  <span>{getStatusLabel(selected.status, lang)}</span>
                </div>
              </div>
              <p className="text-[#455B50] leading-relaxed bg-[#FAF9F3] p-2.5 rounded-xl border border-[#EEF2E8]">
                {isTe ? selected.descriptionTe : selected.descriptionEn}
              </p>
              {(selected.audioUrl || selected.audioMediaId) && (
                <AudioPlayer
                  compact
                  src={selected.audioUrl || `/api/media/${selected.audioMediaId}`}
                  label={isTe ? 'వాయిస్ ఫిర్యాదు' : 'Voice Recording'}
                />
              )}
              <div className="text-[11px] text-[#667B70] space-y-0.5">
                <div>
                  {isTe ? 'నమోదు చేసినవారు:' : 'Reported by:'}{' '}
                  <strong className="text-[#162E21]">
                    {getPublicReporterLabel(selected, viewer, lang)}
                  </strong>
                </div>
                <div>
                  {isTe ? 'కేటాయించిన వారు:' : 'Assigned to:'}{' '}
                  <strong className="text-[#162E21]">{selected.assignedWardMemberName || `Ward ${selected.ward}`}</strong>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-xs text-[#667B70] my-auto text-center py-6">
              {isTe
                ? 'వివరాలు చూడటానికి మ్యాప్‌లోని ఏదైనా గుర్తుపై క్లిక్ చేయండి.'
                : 'Tap any marker on the village map to inspect its status and voice note.'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
