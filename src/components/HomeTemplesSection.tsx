import { ArrowRight, Calendar } from 'lucide-react';
import type { Lang } from '../types/portal';
import type { TempleEvent, TempleId, TempleProfile } from '../types/temple';
import { OFFICIAL_TEMPLES } from '../data/officialTemples';

interface HomeTemplesSectionProps {
  lang: Lang;
  temples?: TempleProfile[];
  events?: TempleEvent[];
  onOpenTemple: (templeId: TempleId) => void;
  onOpenAllTemples: () => void;
}

export function HomeTemplesSection({
  lang,
  temples,
  events = [],
  onOpenTemple,
  onOpenAllTemples,
}: HomeTemplesSectionProps) {
  const isTe = lang === 'te';
  const list = temples && temples.length === 3 ? temples : OFFICIAL_TEMPLES;
  const today = new Date().toISOString().slice(0, 10);

  return (
    <section className="w-full py-14 px-4 sm:px-6 bg-[#FAF9F3] border-b border-[#DFE3D5]">
      <div className="max-w-7xl mx-auto space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <div className="text-xs font-semibold text-[#D97724]">
              {isTe ? 'కొకనారాయణపాలెం ధార్మిక & పారదర్శకత' : 'Kokanarayanapalem Spiritual Heritage'}
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#1B6B3A] mt-0.5 text-balance">
              {isTe ? 'మన గ్రామ దేవాలయాలు — Our Village Temples' : 'Our Village Temples — మన గ్రామ దేవాలయాలు'}
            </h2>
            <p className="text-sm text-[#455B50] mt-1.5 leading-relaxed">
              {isTe
                ? 'ప్రతి దేవాలయ నిధులు గ్రామ పంచాయతీ నిధుల నుండి మరియు ఇతర ఆలయాల నుండి పూర్తిగా వేరుగా పారదర్శకంగా నిర్వహించబడతాయి.'
                : 'Each temple maintains its own separate, transparent financial account — independent from other temples and Gram Panchayat government funds.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAllTemples}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1B6B3A] hover:bg-[#14532D] text-white text-xs sm:text-sm font-semibold transition cursor-pointer whitespace-nowrap"
          >
            <span>{isTe ? 'ఆలయాల నిర్వహణ' : 'Open Temple Management'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {list.map((temple) => {
            const nextEvent = events
              .filter((e) => e.templeId === temple.id && e.status === 'Upcoming' && e.date >= today)
              .sort((a, b) => a.date.localeCompare(b.date))[0];

            return (
              <article
                key={temple.id}
                className="bg-white border border-[#DFE3D5] rounded-xl overflow-hidden flex flex-col hover:border-[#1B6B3A] transition-colors"
              >
                <div className="relative aspect-[4/3] bg-[#EFF5EA] overflow-hidden">
                  <img
                    src={temple.photoURL}
                    alt={`${temple.name} — Kokanarayanapalem`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  {temple.isIllustrativePhoto && (
                    <div className="absolute bottom-2 left-2 right-2 text-[10px] text-white/95 bg-[#162E21]/70 backdrop-blur-xs rounded px-2 py-0.5 truncate">
                      {isTe ? 'ప్రతినిధి చిత్రం · అడ్మిన్ మార్చవచ్చు' : 'Illustrative photo · Admin can replace'}
                    </div>
                  )}
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="text-xs text-[#5C7065]">
                      {isTe ? temple.deityTe : temple.deity}
                    </div>
                    <h3 className="text-lg font-bold text-[#162E21] leading-snug">
                      {isTe ? temple.nameTe : temple.name}
                    </h3>
                    <div className="text-xs text-[#455B50]">
                      {isTe ? temple.name : temple.nameTe}
                    </div>
                    <p className="text-xs text-[#455B50] leading-relaxed pt-1 line-clamp-2">
                      {isTe ? temple.descriptionTe : temple.description}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[#ECEFE6] space-y-3">
                    <div className="flex items-center gap-2 text-xs text-[#455B50]">
                      <Calendar className="w-3.5 h-3.5 text-[#D97724] shrink-0" />
                      <span className="truncate">
                        {nextEvent
                          ? `${isTe ? nextEvent.nameTe || nextEvent.name : nextEvent.name} · ${nextEvent.date}`
                          : isTe
                            ? 'రాబోయే ఉత్సవాలు త్వరలో ప్రకటించబడతాయి'
                            : 'Upcoming festivals will appear here'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenTemple(temple.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B6B3A] hover:text-[#14532D] cursor-pointer"
                    >
                      <span>{isTe ? 'వివరాలు & పారదర్శకత చూడండి' : 'View Details'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
