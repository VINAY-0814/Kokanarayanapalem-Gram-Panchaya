import { useEffect, useMemo, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
} from '@vis.gl/react-google-maps';
import { Layers, Map as MapIcon, ShieldCheck, WifiOff } from 'lucide-react';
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
import { ReadAloudButton } from './ReadAloudButton';

interface PublicComplaintMapProps {
  lang: Lang;
  complaints: SmartComplaint[];
  viewer?: SmartUserProfile | null;
  onSelectComplaint?: (c: SmartComplaint) => void;
}

// Verified approximate center of Kokanarayanapalem, Guduru Mandal, Krishna District, AP (source: Mapcarta)
const VILLAGE_CENTER = { lat: 16.21497, lng: 81.09998 };
const MAPS_API_KEY = String(import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
const ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

function markerColor(c: SmartComplaint): string {
  if (c.priority === 'Emergency' && c.status !== 'Resolved') return '#DC2626';
  if (c.status === 'Resolved') return '#1B6B3A';
  if (
    c.status === 'Work Started' ||
    c.status === 'Work In Progress' ||
    c.status === 'Assigned'
  ) {
    return '#D97724';
  }
  if (c.status === 'Rejected') return '#6B7280';
  return '#0284C7';
}

// Privacy-safe projection: maps approximate schematic ward-zone coords (0..100) into gentle offsets
// around the village center so exact household coordinates are never revealed on the public map.
function toApproxLatLng(c: SmartComplaint): { lat: number; lng: number } {
  const x = typeof c.mapX === 'number' ? c.mapX : 50;
  const y = typeof c.mapY === 'number' ? c.mapY : 50;
  const dLng = ((x - 50) / 50) * 0.0055;
  const dLat = ((50 - y) / 50) * 0.0042;
  return {
    lat: VILLAGE_CENTER.lat + dLat,
    lng: VILLAGE_CENTER.lng + dLng,
  };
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
  const [quotaBlocked, setQuotaBlocked] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [viewMode, setViewMode] = useState<'roadmap' | 'hybrid' | 'svg'>(
    MAPS_API_KEY && (typeof navigator === 'undefined' || navigator.onLine) ? 'roadmap' : 'svg'
  );

  useEffect(() => {
    const onQuota = () => {
      setQuotaBlocked(true);
      setViewMode('svg');
    };
    const onOnline = () => setIsOnline(true);
    const onOffline = () => {
      setIsOnline(false);
      setViewMode('svg');
    };
    window.addEventListener('gmp-quota-exceeded', onQuota);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', onQuota);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const canUseLiveMaps = Boolean(MAPS_API_KEY) && isOnline && !quotaBlocked;
  const showGoogleMap = canUseLiveMaps && (viewMode === 'roadmap' || viewMode === 'hybrid');

  const visible = useMemo(
    () => complaints.filter((c) => (wardFilter === 0 ? true : c.ward === wardFilter)),
    [complaints, wardFilter]
  );

  const selectedReadAloud = useMemo(() => {
    if (!selected) return '';
    const cat = getCategoryLabel(selected.category, lang);
    const st = getStatusLabel(selected.status, lang);
    const desc = isTe ? selected.descriptionTe : selected.descriptionEn;
    if (isTe) {
      return `ఫిర్యాదు సంఖ్య ${selected.complaintId}. వార్డు ${selected.ward}, ${cat}. స్థితి: ${st}. వివరాలు: ${desc}`;
    }
    return `Complaint ${selected.complaintId}, Ward ${selected.ward}, ${cat}. Status: ${st}. Details: ${desc}`;
  }, [selected, lang, isTe]);

  return (
    <div className="bg-white rounded-2xl border border-[#DFE3D5] shadow-sm overflow-hidden">
      <div className="px-4 py-3 bg-[#EFF5EA] border-b border-[#CFE0C7] flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div>
          <h3 className="font-bold text-sm text-[#162E21]">
            {isTe
              ? 'ప్రజా ఫిర్యాదుల గ్రామ మ్యాప్ (8 వార్డులు)'
              : 'Public Village Complaint Map (8 Wards)'}
          </h3>
          <p className="text-[11px] text-[#455B50] flex items-center gap-1 mt-0.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#1B6B3A] shrink-0" />
            <span>
              {isTe
                ? 'గోప్యత సురక్షితం: ఫోన్ నంబర్లు లేదా ఖచ్చితమైన ఇంటి చిరునామాలు ఇక్కడ కనిపించవు.'
                : 'Privacy protected: phone numbers and exact household coordinates are never shown.'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Map / Satellite / Lite 2G toggle */}
          <div className="inline-flex rounded-lg border border-[#CFE0C7] bg-white p-0.5 text-[11px] font-bold">
            <button
              type="button"
              disabled={!canUseLiveMaps}
              onClick={() => setViewMode('roadmap')}
              title={!canUseLiveMaps ? (isTe ? 'Google Maps కీ అవసరం' : 'Requires live Maps key & internet') : undefined}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                showGoogleMap && viewMode === 'roadmap'
                  ? 'bg-[#1B6B3A] text-white'
                  : 'text-[#162E21] hover:bg-[#EFF5EA]'
              }`}
            >
              <MapIcon className="w-3 h-3" />
              <span>{isTe ? 'మ్యాప్' : 'Map'}</span>
            </button>
            <button
              type="button"
              disabled={!canUseLiveMaps}
              onClick={() => setViewMode('hybrid')}
              title={!canUseLiveMaps ? (isTe ? 'Google Maps కీ అవసరం' : 'Requires live Maps key & internet') : undefined}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                showGoogleMap && viewMode === 'hybrid'
                  ? 'bg-[#1B6B3A] text-white'
                  : 'text-[#162E21] hover:bg-[#EFF5EA]'
              }`}
            >
              <Layers className="w-3 h-3" />
              <span>{isTe ? 'శాటిలైట్' : 'Satellite'}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('svg')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer ${
                !showGoogleMap
                  ? 'bg-[#223B38] text-white'
                  : 'text-[#162E21] hover:bg-[#EFF5EA]'
              }`}
            >
              {!isOnline && <WifiOff className="w-3 h-3" />}
              <span>{isTe ? 'లైట్ (2G)' : 'Lite SVG'}</span>
            </button>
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
      </div>

      {/* Legend + Optional Setup Hint */}
      <div className="px-4 py-2 border-b border-[#EEF2E8] flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[#455B50]">
        <div className="flex flex-wrap gap-3">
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
        {!MAPS_API_KEY && (
          <span className="text-[10px] font-medium text-[#667B70]">
            {isTe
              ? 'లైవ్ శాటిలైట్ మ్యాప్ కోసం VITE_GOOGLE_MAPS_API_KEY సెట్ చేయండి.'
              : 'Set VITE_GOOGLE_MAPS_API_KEY to enable live satellite view.'}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3">
        <div className="lg:col-span-2 p-3 bg-[#FAF9F3]">
          {showGoogleMap ? (
            <div className="w-full h-[340px] sm:h-[400px] rounded-xl overflow-hidden border border-[#DFE3D5]">
              <APIProvider
                apiKey={MAPS_API_KEY}
                libraries={['marker']}
                language={isTe ? 'te' : 'en'}
                region="IN"
              >
                <GoogleMap
                  mapId="DEMO_MAP_ID"
                  defaultCenter={VILLAGE_CENTER}
                  defaultZoom={16}
                  mapTypeId={viewMode === 'hybrid' ? 'hybrid' : 'roadmap'}
                  gestureHandling="greedy"
                  mapTypeControl={false}
                  streetViewControl={false}
                  fullscreenControl={true}
                  internalUsageAttributionIds={ATTRIBUTION_IDS}
                  style={{ width: '100%', height: '100%' }}
                >
                  {visible.map((c) => {
                    const pos = toApproxLatLng(c);
                    const color = markerColor(c);
                    const isSel = selected?.complaintId === c.complaintId;
                    return (
                      <AdvancedMarker
                        key={c.complaintId}
                        position={pos}
                        title={`${c.complaintId} · Ward ${c.ward}`}
                        onClick={() => {
                          setSelected(c);
                          onSelectComplaint?.(c);
                        }}
                      >
                        <Pin
                          background={color}
                          borderColor={isSel ? '#162E21' : '#FFFFFF'}
                          glyphColor="#FFFFFF"
                          scale={isSel ? 1.25 : 0.95}
                        />
                      </AdvancedMarker>
                    );
                  })}

                  {selected && (
                    <InfoWindow
                      position={toApproxLatLng(selected)}
                      onCloseClick={() => setSelected(null)}
                      maxWidth={240}
                    >
                      <div className="text-[11px] text-[#162E21] space-y-1 p-0.5">
                        <div className="font-mono text-[10px] text-[#667B70]">
                          {selected.complaintId}
                        </div>
                        <div className="font-bold">
                          {getCategoryLabel(selected.category, lang)} —{' '}
                          {isTe ? `వార్డు ${selected.ward}` : `Ward ${selected.ward}`}
                        </div>
                        <div className="text-[#455B50] font-semibold">
                          {getStatusLabel(selected.status, lang)}
                        </div>
                      </div>
                    </InfoWindow>
                  )}
                </GoogleMap>
              </APIProvider>
            </div>
          ) : (
            <svg
              viewBox="0 0 100 100"
              className="w-full h-[320px] sm:h-[380px] rounded-xl border border-[#DFE3D5] bg-[#F3F6EC]"
              role="img"
              aria-label="Kokanarayanapalem 8-ward public complaint map"
            >
              {/* Subtle irrigation canal & main road schematic */}
              <path
                d="M2,38 Q50,35 98,38"
                fill="none"
                stroke="#9EC5AB"
                strokeWidth="1.2"
                strokeDasharray="2 1.5"
              />
              <path
                d="M52,4 L52,96"
                fill="none"
                stroke="#C49A5C"
                strokeWidth="0.9"
                opacity="0.55"
              />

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
                        <animate
                          attributeName="r"
                          values="2.5;5;2.5"
                          dur="1.8s"
                          repeatCount="indefinite"
                        />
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
          )}
        </div>

        {/* Selected Complaint Inspector */}
        <div className="p-4 border-t lg:border-t-0 lg:border-l border-[#DFE3D5] flex flex-col justify-between">
          {selected ? (
            <div className="space-y-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[10px] font-mono text-[#667B70]">
                    {selected.complaintId}
                  </div>
                  <div className="text-sm font-bold text-[#162E21] mt-0.5">
                    {getCategoryLabel(selected.category, lang)} —{' '}
                    {isTe ? `వార్డు ${selected.ward}` : `Ward ${selected.ward}`}
                  </div>
                  <div className="mt-1 inline-flex items-center gap-1.5 font-semibold text-[#455B50]">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: markerColor(selected) }}
                    />
                    <span>{getStatusLabel(selected.status, lang)}</span>
                  </div>
                </div>
                <ReadAloudButton
                  lang={lang}
                  text={selectedReadAloud}
                  labelTe="వినండి"
                  labelEn="Listen"
                />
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
                  <strong className="text-[#162E21]">
                    {selected.assignedWardMemberName || `Ward ${selected.ward}`}
                  </strong>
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
