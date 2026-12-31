import { MapPin, Phone, ShieldCheck, ArrowRight } from 'lucide-react';
import type { Lang, OfficialRepresentative, Ward } from '../types/portal';
import {
  getOfficialSarpanch,
  getOfficialWardMember,
  VILLAGE_LOCATION,
} from '../data/officialRepresentatives';
import { getWardColor } from '../utils/portalHelpers';
import { RepresentativeAvatar } from './RepresentativeAvatar';

interface VillageRepresentativesSectionProps {
  lang: Lang;
  representatives?: OfficialRepresentative[];
  wards?: Ward[];
  onSelectWard?: (wardNumber: number) => void;
}

export function VillageRepresentativesSection({
  lang,
  representatives,
  wards,
  onSelectWard,
}: VillageRepresentativesSectionProps) {
  const isTe = lang === 'te';
  const sarpanch = getOfficialSarpanch(representatives);
  const wardNums = [1, 2, 3, 4, 5, 6, 7, 8];

  const cleanPhone = (raw?: string) => (raw || '').replace(/[^\d+]/g, '');

  return (
    <section
      id="official-representatives"
      className="py-14 px-4 sm:px-6 bg-[#FAF9F3] border-y border-[#DFE3D5]"
    >
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Section Heading */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#D97724]">
              <ShieldCheck className="w-4 h-4" />
              <span>
                {isTe
                  ? `${VILLAGE_LOCATION.mandalTe}, ${VILLAGE_LOCATION.districtTe}`
                  : `${VILLAGE_LOCATION.mandal}, ${VILLAGE_LOCATION.district}, ${VILLAGE_LOCATION.state}`}
              </span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#1B6B3A] mt-1 leading-snug">
              {isTe
                ? 'మన గ్రామ ప్రజాప్రతినిధులు — Our Village Representatives'
                : 'Our Village Representatives — మన గ్రామ ప్రజాప్రతినిధులు'}
            </h2>
            <p className="text-sm text-[#455B50] mt-1 max-w-2xl">
              {isTe
                ? 'కొకనారాయణపాలెం గ్రామ పంచాయతీ ఎన్నికైన సర్పంచ్ మరియు 8 వార్డుల అధికారిక ప్రజాప్రతినిధులు.'
                : 'Official elected Sarpanch and all eight Ward Members serving Kokanarayanapalem Gram Panchayat.'}
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#DFE3D5] text-xs font-bold text-[#1B6B3A]">
            <MapPin className="w-3.5 h-3.5 text-[#D97724]" />
            <span>
              {isTe
                ? `${VILLAGE_LOCATION.villageTe} గ్రామ పంచాయతీ`
                : `${VILLAGE_LOCATION.village} Gram Panchayat`}
            </span>
          </div>
        </div>

        {/* Featured Sarpanch Card */}
        <article className="relative overflow-hidden rounded-3xl bg-white border-2 border-[#D97724]/40 shadow-sm p-6 sm:p-8">
          <div className="pointer-events-none absolute inset-y-0 right-0 w-48 bg-gradient-to-l from-[#FFF6EC] to-transparent" />
          <div className="relative flex flex-col sm:flex-row items-center sm:items-center gap-6 sm:gap-8">
            <div className="relative shrink-0">
              <RepresentativeAvatar
                src={sarpanch.photoURL}
                name={sarpanch.fullName}
                alt={
                  isTe
                    ? `${sarpanch.fullNameTe} - ${sarpanch.designationTe}`
                    : `${sarpanch.fullName} - ${sarpanch.designation}`
                }
                size="hero"
                ringColor="#D97724"
                className="border-4 shadow-md"
              />
            </div>

            <div className="flex-1 text-center sm:text-left space-y-2 min-w-0">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFF6EC] border border-[#F0CFA6] text-[#9A3412] text-xs font-extrabold">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{isTe ? 'గ్రామ సర్పంచ్ · Sarpanch' : 'Village Sarpanch'}</span>
              </div>

              <h3 className="text-2xl sm:text-3xl font-extrabold text-[#162E21] leading-tight">
                {isTe ? sarpanch.fullNameTe : sarpanch.fullName}
              </h3>
              <div className="text-sm sm:text-base font-semibold text-[#1B6B3A]">
                {isTe ? sarpanch.fullName : sarpanch.fullNameTe}
              </div>

              <p className="text-sm text-[#455B50] font-medium">
                {isTe ? sarpanch.designationTe : sarpanch.designation}
              </p>
              <p className="text-xs text-[#667B70]">
                {isTe
                  ? `${VILLAGE_LOCATION.villageTe} · ${VILLAGE_LOCATION.mandalTe} · ${VILLAGE_LOCATION.districtTe}, ${VILLAGE_LOCATION.stateTe}`
                  : `${VILLAGE_LOCATION.village} · ${VILLAGE_LOCATION.mandal} · ${VILLAGE_LOCATION.district}, ${VILLAGE_LOCATION.state}`}
              </p>

              {sarpanch.publicOfficePhone && cleanPhone(sarpanch.publicOfficePhone).length >= 8 && (
                <div className="pt-2">
                  <a
                    href={`tel:${cleanPhone(sarpanch.publicOfficePhone)}`}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1B6B3A] hover:bg-[#14532D] text-white text-xs font-bold transition"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>{sarpanch.publicOfficePhone}</span>
                  </a>
                </div>
              )}
            </div>
          </div>
        </article>

        {/* All 8 Official Ward Members Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
          {wardNums.map((wardNum) => {
            const rep = getOfficialWardMember(wardNum, representatives);
            if (!rep) return null;
            const wardMeta = wards?.find((w) => w.id === wardNum);
            const color = getWardColor(wardNum);
            const hasVerifiedPhone =
              Boolean(rep.publicOfficePhone) && cleanPhone(rep.publicOfficePhone).length >= 8;

            return (
              <article
                key={rep.id}
                className="group bg-white rounded-2xl border border-[#DFE3D5] hover:border-[#4A993A] shadow-xs hover:shadow-md transition p-5 flex flex-col items-center text-center gap-3"
              >
                <div
                  className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full text-white"
                  style={{ backgroundColor: color }}
                >
                  {isTe ? `వార్డు ${wardNum}` : `Ward ${wardNum}`}
                </div>

                <RepresentativeAvatar
                  src={rep.photoURL}
                  name={rep.fullName}
                  alt={
                    isTe
                      ? `${rep.fullNameTe} - వార్డు ${wardNum} సభ్యులు`
                      : `${rep.fullName} - Ward ${wardNum} Member`
                  }
                  size="xl"
                  ringColor={color}
                  className="border-[3px] group-hover:scale-[1.03] transition-transform"
                />

                <div className="space-y-0.5 min-w-0 w-full">
                  <h4 className="text-sm sm:text-base font-extrabold text-[#162E21] leading-snug">
                    {isTe ? rep.fullNameTe : rep.fullName}
                  </h4>
                  <div className="text-xs font-medium text-[#5A6F64]">
                    {isTe ? rep.fullName : rep.fullNameTe}
                  </div>
                  <div className="text-[11px] font-semibold text-[#1B6B3A] pt-1">
                    {isTe ? rep.designationTe : rep.designation}
                  </div>
                  {wardMeta && (
                    <div className="text-[11px] text-[#667B70] truncate">
                      {isTe ? wardMeta.te : wardMeta.name}
                    </div>
                  )}
                </div>

                <div className="mt-auto pt-2 flex flex-wrap items-center justify-center gap-2 w-full">
                  {hasVerifiedPhone && (
                    <a
                      href={`tel:${cleanPhone(rep.publicOfficePhone)}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#EFF5EA] hover:bg-[#DCEBD7] text-[#1B6B3A] text-[11px] font-bold transition"
                    >
                      <Phone className="w-3 h-3" />
                      <span>{rep.publicOfficePhone}</span>
                    </a>
                  )}
                  {onSelectWard && (
                    <button
                      type="button"
                      onClick={() => onSelectWard(wardNum)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#DFE3D5] hover:border-[#1B6B3A] text-[#162E21] hover:text-[#1B6B3A] text-[11px] font-bold transition cursor-pointer"
                    >
                      <span>{isTe ? 'వార్డు చూడండి' : 'View Ward'}</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
