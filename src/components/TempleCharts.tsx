import { useState } from 'react';
import type { Lang } from '../types/portal';
import type { TempleFinancialSummary } from '../types/temple';
import { fmtINR } from '../utils/portalHelpers';

interface TempleChartsProps {
  lang: Lang;
  summary: TempleFinancialSummary;
  granularity: 'monthly' | 'quarterly' | 'yearly';
}

const CAT_COLORS = ['#1B6B3A', '#D97724', '#356E78', '#8C3B2B', '#C49A5C', '#223B38', '#4A993A', '#A62B22'];

function EmptyChart({ text }: { text: string }) {
  return (
    <div className="h-44 flex items-center justify-center rounded-lg border border-dashed border-[#DFE3D5] bg-[#FAF9F3] text-xs text-[#5C7065] px-4 text-center">
      {text}
    </div>
  );
}

export function TempleCharts({ lang, summary, granularity }: TempleChartsProps) {
  const isTe = lang === 'te';
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [catHover, setCatHover] = useState<number | null>(null);

  const series =
    granularity === 'monthly'
      ? summary.monthlySeries
      : granularity === 'quarterly'
        ? summary.quarterlySeries
        : summary.yearlySeries;

  const maxPeriodVal = Math.max(
    1,
    ...series.flatMap((s) => [s.income, s.expense])
  );

  // Cumulative balance progression starting from Opening Balance
  let running = summary.openingBalance;
  const balancePoints = [
    { label: isTe ? 'ప్రారంభం' : 'Open', value: running },
    ...series.map((s) => {
      running += s.net;
      return { label: s.label, value: running };
    }),
  ];
  const minBal = Math.min(0, ...balancePoints.map((b) => b.value));
  const maxBal = Math.max(1, ...balancePoints.map((b) => b.value));
  const balRange = Math.max(1, maxBal - minBal);

  const totalCatExpense = summary.expenseByCategory.reduce((s, c) => s + c.amount, 0);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* 1. Donations / Income Over Time */}
      <div className="bg-white border border-[#DFE3D5] rounded-xl p-5 space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h4 className="text-sm font-bold text-[#162E21]">
            {isTe ? 'కాలక్రమేణా విరాళాలు & ఆదాయం' : 'Donations Received Over Time'}
          </h4>
          <span className="text-xs text-[#5C7065] tabular-nums">
            {fmtINR(summary.totalIncome)}
          </span>
        </div>
        {series.length === 0 ? (
          <EmptyChart
            text={
              isTe
                ? 'ఇంకా విరాళాల నమోదు లేదు. ధృవీకరించిన విరాళాలు నమోదు చేసిన తర్వాత గ్రాఫ్ కనిపిస్తుంది.'
                : 'No donations recorded yet for this temple. Add verified entries to view trends.'
            }
          />
        ) : (
          <div className="relative h-48">
            <svg viewBox="0 0 420 180" className="w-full h-full overflow-visible">
              {[0.25, 0.5, 0.75, 1].map((f) => (
                <line
                  key={f}
                  x1="36"
                  x2="412"
                  y1={145 - f * 120}
                  y2={145 - f * 120}
                  stroke="#ECEFE6"
                  strokeDasharray="3 3"
                />
              ))}
              <line x1="36" x2="412" y1="145" y2="145" stroke="#CBD2C0" />
              {(() => {
                const step = series.length === 1 ? 0 : 352 / (series.length - 1);
                const pts = series.map((s, i) => ({
                  x: series.length === 1 ? 224 : 48 + i * step,
                  y: 145 - (s.income / maxPeriodVal) * 120,
                  s,
                }));
                const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
                const areaPath = `${linePath} L ${pts[pts.length - 1].x} 145 L ${pts[0].x} 145 Z`;
                return (
                  <>
                    <path d={areaPath} fill="#1B6B3A" opacity="0.12" />
                    <path d={linePath} fill="none" stroke="#1B6B3A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                    {pts.map((p, i) => (
                      <g
                        key={p.s.label}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoverIdx(i)}
                        onMouseLeave={() => setHoverIdx(null)}
                      >
                        <circle
                          cx={p.x}
                          cy={p.y}
                          r={hoverIdx === i ? 6 : 4}
                          fill="#1B6B3A"
                          stroke="#FFFFFF"
                          strokeWidth="2"
                        />
                        <text
                          x={p.x}
                          y="165"
                          textAnchor="middle"
                          fontSize="10"
                          fill="#455B50"
                        >
                          {p.s.label.slice(-5)}
                        </text>
                      </g>
                    ))}
                  </>
                );
              })()}
            </svg>
            {hoverIdx !== null && series[hoverIdx] && (
              <div className="pointer-events-none absolute top-2 right-2 bg-[#223B38] text-white text-[11px] rounded-md px-2.5 py-1.5 shadow-sm tabular-nums">
                <div className="font-semibold">{series[hoverIdx].label}</div>
                <div className="text-[#F4C44E]">{fmtINR(series[hoverIdx].income)}</div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. Income vs Expenditure */}
      <div className="bg-white border border-[#DFE3D5] rounded-xl p-5 space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h4 className="text-sm font-bold text-[#162E21]">
            {isTe ? 'ఆదాయం vs ఖర్చు' : 'Income vs Expenditure'}
          </h4>
          <div className="flex items-center gap-3 text-[11px] text-[#455B50]">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#1B6B3A]" />
              {isTe ? 'ఆదాయం' : 'Income'}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#D97724]" />
              {isTe ? 'ఖర్చు' : 'Expense'}
            </span>
          </div>
        </div>
        {series.length === 0 ? (
          <EmptyChart
            text={
              isTe
                ? 'ఆదాయం మరియు ఆమోదించిన ఖర్చుల పోలిక కోసం డేటా లేదు.'
                : 'No income or approved expense data yet to compare.'
            }
          />
        ) : (
          <div className="relative h-48">
            <svg viewBox="0 0 420 180" className="w-full h-full">
              <line x1="28" x2="412" y1="145" y2="145" stroke="#CBD2C0" />
              {series.slice(-8).map((s, i, arr) => {
                const slot = 376 / Math.max(1, arr.length);
                const barW = Math.min(20, slot * 0.34);
                const cx = 32 + i * slot + slot / 2;
                const incH = (s.income / maxPeriodVal) * 118;
                const expH = (s.expense / maxPeriodVal) * 118;
                return (
                  <g key={s.label}>
                    <rect
                      x={cx - barW - 1}
                      y={145 - incH}
                      width={barW}
                      height={Math.max(0, incH)}
                      rx="2"
                      fill="#1B6B3A"
                    >
                      <title>{`${s.label} Income: ${fmtINR(s.income)}`}</title>
                    </rect>
                    <rect
                      x={cx + 1}
                      y={145 - expH}
                      width={barW}
                      height={Math.max(0, expH)}
                      rx="2"
                      fill="#D97724"
                    >
                      <title>{`${s.label} Expense: ${fmtINR(s.expense)}`}</title>
                    </rect>
                    <text x={cx} y="165" textAnchor="middle" fontSize="10" fill="#455B50">
                      {s.label.slice(-5)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </div>

      {/* 3. Temple Expenses by Category */}
      <div className="bg-white border border-[#DFE3D5] rounded-xl p-5 space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h4 className="text-sm font-bold text-[#162E21]">
            {isTe ? 'విభాగాల వారీగా ఖర్చులు' : 'Expenses by Category'}
          </h4>
          <span className="text-xs text-[#5C7065] tabular-nums">
            {fmtINR(summary.totalExpenses)}
          </span>
        </div>
        {summary.expenseByCategory.length === 0 ? (
          <EmptyChart
            text={
              isTe
                ? 'ఆమోదించిన ఖర్చులు నమోదు కాలేదు.'
                : 'No approved expenses recorded yet for this temple.'
            }
          />
        ) : (
          <div className="space-y-2.5 max-h-52 overflow-y-auto pr-1">
            {summary.expenseByCategory.map((item, idx) => {
              const pct = totalCatExpense > 0 ? (item.amount / totalCatExpense) * 100 : 0;
              const color = CAT_COLORS[idx % CAT_COLORS.length];
              return (
                <div
                  key={item.category}
                  className="space-y-1 cursor-default"
                  onMouseEnter={() => setCatHover(idx)}
                  onMouseLeave={() => setCatHover(null)}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#162E21] font-medium truncate">{item.category}</span>
                    <span className="text-[#455B50] tabular-nums whitespace-nowrap">
                      {fmtINR(item.amount)} ({pct.toFixed(0)}%)
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-[#EFF2E8] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-200"
                      style={{
                        width: `${Math.max(2, pct)}%`,
                        backgroundColor: color,
                        opacity: catHover === null || catHover === idx ? 1 : 0.45,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. Available Balance Trend */}
      <div className="bg-white border border-[#DFE3D5] rounded-xl p-5 space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h4 className="text-sm font-bold text-[#162E21]">
            {isTe ? 'అందుబాటులో ఉన్న నిల్వ పురోగతి' : 'Available Balance Trend'}
          </h4>
          <span
            className={`text-xs font-semibold tabular-nums ${
              summary.availableBalance < 0 ? 'text-[#A62B22]' : 'text-[#1B6B3A]'
            }`}
          >
            {fmtINR(summary.availableBalance)}
          </span>
        </div>
        {balancePoints.length <= 1 && summary.openingBalance === 0 ? (
          <EmptyChart
            text={
              isTe
                ? 'ప్రారంభ నిల్వ లేదా లావాదేవీలు నమోదు అయిన తర్వాత నిల్వ రేఖ కనిపిస్తుంది.'
                : 'Balance progression appears once an opening balance or transaction is recorded.'
            }
          />
        ) : (
          <div className="h-48">
            <svg viewBox="0 0 420 180" className="w-full h-full">
              <line x1="28" x2="412" y1="145" y2="145" stroke="#CBD2C0" />
              {(() => {
                const step = balancePoints.length <= 1 ? 0 : 352 / (balancePoints.length - 1);
                const pts = balancePoints.map((b, i) => ({
                  x: balancePoints.length <= 1 ? 224 : 42 + i * step,
                  y: 145 - ((b.value - minBal) / balRange) * 115,
                  b,
                }));
                const path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
                return (
                  <>
                    <path d={path} fill="none" stroke="#356E78" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
                    {pts.map((p) => (
                      <g key={p.b.label}>
                        <circle cx={p.x} cy={p.y} r="4" fill="#356E78" stroke="#FFFFFF" strokeWidth="1.5">
                          <title>{`${p.b.label}: ${fmtINR(p.b.value)}`}</title>
                        </circle>
                        <text x={p.x} y="165" textAnchor="middle" fontSize="9.5" fill="#455B50">
                          {p.b.label.slice(-5)}
                        </text>
                      </g>
                    ))}
                  </>
                );
              })()}
            </svg>
          </div>
        )}
      </div>

      {/* 5. Festival-wise Donations & Expenses */}
      <div className="lg:col-span-2 bg-white border border-[#DFE3D5] rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h4 className="text-sm font-bold text-[#162E21]">
            {isTe ? 'పండుగల వారీగా విరాళాలు & ఖర్చులు' : 'Festival-wise Donations & Expenses'}
          </h4>
          <div className="flex items-center gap-3 text-[11px] text-[#455B50]">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#1B6B3A]" />
              {isTe ? 'విరాళాలు' : 'Donations'}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#8C3B2B]" />
              {isTe ? 'ఖర్చులు' : 'Expenses'}
            </span>
          </div>
        </div>
        {summary.festivalSummary.length === 0 ? (
          <EmptyChart
            text={
              isTe
                ? 'ఇంకా పండుగలు లేదా ప్రత్యేక ఉత్సవాలు నమోదు కాలేదు.'
                : 'No festival budgets or linked transactions recorded yet for this temple.'
            }
          />
        ) : (
          <div className="space-y-3">
            {summary.festivalSummary.map((f) => {
              const maxF = Math.max(
                1,
                ...summary.festivalSummary.flatMap((item) => [item.donations, item.expenses])
              );
              return (
                <div key={f.festivalId} className="space-y-1.5 pb-2 border-b border-[#F0F2EA] last:border-b-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#162E21]">{f.name}</span>
                    <span className="tabular-nums text-[#455B50]">
                      {fmtINR(f.donations)} / {fmtINR(f.expenses)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    <div className="h-2.5 rounded-full bg-[#EFF2E8] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#1B6B3A]"
                        style={{ width: `${Math.min(100, (f.donations / maxF) * 100)}%` }}
                      />
                    </div>
                    <div className="h-2.5 rounded-full bg-[#F5ECEA] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#8C3B2B]"
                        style={{ width: `${Math.min(100, (f.expenses / maxF) * 100)}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
