import type {
  TempleDonation,
  TempleEvent,
  TempleExpense,
  TempleFinancialSummary,
  TempleId,
  TempleMaintenanceRequest,
  TemplePeriodSummary,
  TempleProfile,
} from '../types/temple';

export function computeTempleFinancialSummary(
  temple: TempleProfile,
  donations: TempleDonation[],
  expenses: TempleExpense[],
  events: TempleEvent[]
): TempleFinancialSummary {
  const templeId: TempleId = temple.id;
  // Strictly isolate by templeId — never mix across temples!
  const tDonations = donations.filter((d) => d.templeId === templeId);
  const tExpenses = expenses.filter((e) => e.templeId === templeId);
  const tEvents = events.filter((ev) => ev.templeId === templeId);

  let totalDonations = 0;
  let totalOtherIncome = 0;
  for (const d of tDonations) {
    const amt = Number(d.amount) || 0;
    if (d.category === 'Other Temple Income') {
      totalOtherIncome += amt;
    } else {
      totalDonations += amt;
    }
  }

  let totalExpenses = 0;
  let pendingExpenses = 0;
  const catMap = new Map<string, number>();

  for (const e of tExpenses) {
    const amt = Number(e.amount) || 0;
    if (e.approvalStatus === 'Approved') {
      totalExpenses += amt;
      catMap.set(e.category, (catMap.get(e.category) || 0) + amt);
    } else if (e.approvalStatus === 'Pending') {
      pendingExpenses += amt;
    }
  }

  const openingBalance = Number(temple.openingBalance) || 0;
  const totalIncome = totalDonations + totalOtherIncome;
  const availableBalance = openingBalance + totalIncome - totalExpenses;

  const now = new Date();
  const curMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const curYearPrefix = `${now.getFullYear()}`;

  const monthlyIncome = tDonations
    .filter((d) => d.date?.startsWith(curMonthPrefix))
    .reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
  const monthlyExpense = tExpenses
    .filter((e) => e.approvalStatus === 'Approved' && e.date?.startsWith(curMonthPrefix))
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

  const yearlyIncome = tDonations
    .filter((d) => d.date?.startsWith(curYearPrefix))
    .reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
  const yearlyExpense = tExpenses
    .filter((e) => e.approvalStatus === 'Approved' && e.date?.startsWith(curYearPrefix))
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

  // Monthly, Quarterly, Yearly period rollups
  const monthBuckets = new Map<string, { income: number; expense: number }>();
  const quarterBuckets = new Map<string, { income: number; expense: number }>();
  const yearBuckets = new Map<string, { income: number; expense: number }>();

  const toQuarterKey = (dateStr: string): string => {
    const y = dateStr.slice(0, 4);
    const m = Number(dateStr.slice(5, 7));
    if (!y || !m || Number.isNaN(m)) return '';
    return `${y}-Q${Math.ceil(m / 3)}`;
  };

  for (const d of tDonations) {
    if (!d.date || d.date.length < 7) continue;
    const amt = Number(d.amount) || 0;
    const mk = d.date.slice(0, 7);
    const qk = toQuarterKey(d.date);
    const yk = d.date.slice(0, 4);
    const mb = monthBuckets.get(mk) || { income: 0, expense: 0 };
    mb.income += amt;
    monthBuckets.set(mk, mb);
    if (qk) {
      const qb = quarterBuckets.get(qk) || { income: 0, expense: 0 };
      qb.income += amt;
      quarterBuckets.set(qk, qb);
    }
    const yb = yearBuckets.get(yk) || { income: 0, expense: 0 };
    yb.income += amt;
    yearBuckets.set(yk, yb);
  }

  for (const e of tExpenses) {
    if (e.approvalStatus !== 'Approved' || !e.date || e.date.length < 7) continue;
    const amt = Number(e.amount) || 0;
    const mk = e.date.slice(0, 7);
    const qk = toQuarterKey(e.date);
    const yk = e.date.slice(0, 4);
    const mb = monthBuckets.get(mk) || { income: 0, expense: 0 };
    mb.expense += amt;
    monthBuckets.set(mk, mb);
    if (qk) {
      const qb = quarterBuckets.get(qk) || { income: 0, expense: 0 };
      qb.expense += amt;
      quarterBuckets.set(qk, qb);
    }
    const yb = yearBuckets.get(yk) || { income: 0, expense: 0 };
    yb.expense += amt;
    yearBuckets.set(yk, yb);
  }

  const toSeries = (map: Map<string, { income: number; expense: number }>): TemplePeriodSummary[] =>
    Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, v]) => ({
        label,
        income: v.income,
        expense: v.expense,
        net: v.income - v.expense,
      }));

  const expenseByCategory = Array.from(catMap.entries())
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);

  // Festival-wise summary (linked via festivalId or matching event record)
  const festMap = new Map<string, { festivalId: string; name: string; donations: number; expenses: number }>();
  for (const ev of tEvents) {
    festMap.set(ev.id, {
      festivalId: ev.id,
      name: ev.name,
      donations: Number(ev.donationsCollected) || 0,
      expenses: Number(ev.actualExpenditure) || 0,
    });
  }
  for (const d of tDonations) {
    if (d.festivalId) {
      const existing = festMap.get(d.festivalId) || {
        festivalId: d.festivalId,
        name: d.festivalName || d.festivalId,
        donations: 0,
        expenses: 0,
      };
      existing.donations += Number(d.amount) || 0;
      festMap.set(d.festivalId, existing);
    }
  }
  for (const e of tExpenses) {
    if (e.approvalStatus === 'Approved' && e.festivalId) {
      const existing = festMap.get(e.festivalId) || {
        festivalId: e.festivalId,
        name: e.festivalName || e.festivalId,
        donations: 0,
        expenses: 0,
      };
      existing.expenses += Number(e.amount) || 0;
      festMap.set(e.festivalId, existing);
    }
  }

  return {
    templeId,
    openingBalance,
    totalDonations,
    totalOtherIncome,
    totalIncome,
    totalExpenses,
    pendingExpenses,
    availableBalance,
    monthlyIncome,
    monthlyExpense,
    yearlyIncome,
    yearlyExpense,
    monthlySeries: toSeries(monthBuckets),
    quarterlySeries: toSeries(quarterBuckets),
    yearlySeries: toSeries(yearBuckets),
    expenseByCategory,
    festivalSummary: Array.from(festMap.values()),
  };
}

function csvSafeCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  // Protect Excel / Sheets against formula injection
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\n\r]/.test(s)) {
    s = `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function downloadTempleCSV(filename: string, headers: string[], rows: Array<Array<unknown>>): void {
  const lines = [
    headers.map(csvSafeCell).join(','),
    ...rows.map((r) => r.map(csvSafeCell).join(',')),
  ];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportTempleDonationsCSV(
  temple: TempleProfile,
  donations: TempleDonation[],
  period: 'daily' | 'monthly' | 'annual' | 'all',
  filterValue?: string
): void {
  const rows = donations
    .filter((d) => {
      if (d.templeId !== temple.id) return false;
      if (period === 'daily' && filterValue) return d.date === filterValue;
      if (period === 'monthly' && filterValue) return d.date.startsWith(filterValue);
      if (period === 'annual' && filterValue) return d.date.startsWith(filterValue);
      return true;
    })
    .map((d) => [
      d.id,
      d.receiptNumber,
      temple.name,
      d.date,
      d.category,
      d.amount,
      d.paymentMethod,
      d.donorConsentPublic ? d.donorPublicLabel : 'Anonymous Devotee (Private)',
      d.festivalName || '',
      d.verified ? 'Verified' : 'Pending',
      d.recordedByName,
      d.remarks,
    ]);
  downloadTempleCSV(
    `${temple.id}_donations_${period}_${new Date().toISOString().slice(0, 10)}.csv`,
    [
      'Transaction ID',
      'Receipt Number',
      'Temple',
      'Date',
      'Category',
      'Amount (INR)',
      'Payment Method',
      'Donor (Public Consent Only)',
      'Festival',
      'Status',
      'Recorded By',
      'Remarks',
    ],
    rows
  );
}

export function exportTempleExpensesCSV(temple: TempleProfile, expenses: TempleExpense[]): void {
  const rows = expenses
    .filter((e) => e.templeId === temple.id)
    .map((e) => [
      e.id,
      temple.name,
      e.date,
      e.category,
      e.amount,
      e.description,
      e.vendorName,
      e.approvalStatus,
      e.submittedByName,
      e.approvedByName || '',
      e.festivalName || '',
      e.remarks,
    ]);
  downloadTempleCSV(
    `${temple.id}_expenses_${new Date().toISOString().slice(0, 10)}.csv`,
    [
      'Expense ID',
      'Temple',
      'Date',
      'Category',
      'Amount (INR)',
      'Description',
      'Vendor / Recipient',
      'Approval Status',
      'Submitted By',
      'Approved By',
      'Festival',
      'Remarks',
    ],
    rows
  );
}

export function exportTempleMaintenanceCSV(
  temple: TempleProfile,
  requests: TempleMaintenanceRequest[]
): void {
  const rows = requests
    .filter((m) => m.templeId === temple.id)
    .map((m) => [
      m.id,
      temple.name,
      m.submissionDate,
      m.title,
      m.priority,
      m.status,
      m.estimatedCost,
      m.actualCost ?? '',
      m.assignedPerson || '',
      m.submittedByName,
      m.resolutionRemarks || '',
    ]);
  downloadTempleCSV(
    `${temple.id}_maintenance_${new Date().toISOString().slice(0, 10)}.csv`,
    [
      'Request ID',
      'Temple',
      'Submitted Date',
      'Title',
      'Priority',
      'Status',
      'Estimated Cost (INR)',
      'Actual Cost (INR)',
      'Assigned Person',
      'Submitted By',
      'Resolution Remarks',
    ],
    rows
  );
}
