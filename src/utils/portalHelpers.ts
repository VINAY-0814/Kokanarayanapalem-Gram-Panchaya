import type {
  Beneficiary,
  Disbursement,
  DuplicateAuditResult,
  FinancialsSummary,
  LedgerEntry,
  MeetingRecord,
  PortalData,
  ProblemReport,
  SessionRole,
  Ward,
  WorkItem,
} from '../types/portal';

// Official circular logo & looping video animation assets
export const PANCHAYAT_LOGO_SRC = '/assets/extracted_img_1.jpg';
export const VILLAGE_HERO_VIDEO_SRC =
  '/assets/aistudio/Village_illustration_animation_l__928f14be_0fb0bd4a.mp4';

// Work & problem fallback photos extracted from the reference portal
export const WORK_PHOTOS = {
  workRoad: '/assets/extracted_img_6.jpg',
  workWater: '/assets/extracted_img_7.jpg',
  workLight: '/assets/extracted_img_8.jpg',
  workSchool: '/assets/extracted_img_9.jpg',
  probRoad: '/assets/extracted_img_10.jpg',
  workWelfare: '/assets/extracted_img_11.jpg',
};

export const GALLERY_IMAGES = {
  hero: '/assets/extracted_img_2.jpg',
  sabha: '/assets/extracted_img_3.jpg',
  school: '/assets/extracted_img_4.jpg',
};

// Harmonized ward colors inspired by the video's watercolor illustration palette
// (slate-teal chalkboard, paddy green, marigold saffron, ochre lane, misty blue hill, earth terracotta)
export const WARD_COLORS: Record<number, string> = {
  0: '#223B38', // Common Village — Chalkboard Slate Teal
  1: '#1B6B3A', // Ward 1 — Paddy Forest Green
  2: '#D97724', // Ward 2 — Marigold Saffron
  3: '#4A993A', // Ward 3 — Meadow Leaf Green
  4: '#8C3B2B', // Ward 4 — Warm Clay Terracotta
  5: '#356E78', // Ward 5 — Misty Canal Blue-Teal
  6: '#6A5B47', // Ward 6 — Bullock Cart Timber Umber
  7: '#B57B20', // Ward 7 — Sunlit Harvest Ochre
  8: '#2E5947', // Ward 8 — Banyan Canopy Green
};

export function getWardColor(wardId: number): string {
  return WARD_COLORS[Number(wardId)] || '#223B38';
}

export function fmtINR(val: number): string {
  const n = Number(val || 0);
  return '₹' + n.toLocaleString('en-IN');
}

export function normalizePhone(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return digits.slice(-10);
}

export function formatPhoneDisplay(raw: string): string {
  const d = normalizePhone(raw);
  if (d.length !== 10) return raw;
  return `${d.slice(0, 5)}-${d.slice(5)}`;
}

export function canEditWard(role: SessionRole, sessionVerified: boolean, wardNum: number): boolean {
  if (!sessionVerified) return false;
  if (role.type === 'sarpanch') return true;
  return role.type === 'ward' && Number(role.ward) === Number(wardNum);
}

export function computeFinancials(data: PortalData): FinancialsSummary {
  const opening = Number(data.meta.openingBalance || 0);
  let grantsIncome = 0;
  let totalSpent = 0;
  let welfareSpent = 0;
  const byCategory: Record<string, number> = {};
  const byWard: Record<number, number> = {};

  data.ledger.forEach((tx) => {
    const amt = Number(tx.amount || 0);
    if (tx.type === 'income') {
      grantsIncome += amt;
    } else {
      totalSpent += amt;
      const cat = tx.category || 'Other';
      byCategory[cat] = (byCategory[cat] || 0) + amt;
      const w = Number(tx.ward || 0);
      byWard[w] = (byWard[w] || 0) + amt;
      if (cat.toLowerCase().includes('3,000') || cat.toLowerCase().includes('welfare')) {
        welfareSpent += amt;
      }
    }
  });

  return {
    opening,
    grantsIncome,
    totalAvailable: opening + grantsIncome,
    totalSpent,
    welfareSpent,
    remaining: opening + grantsIncome - totalSpent,
    byCategory,
    byWard,
  };
}

export function runDuplicateAudit(
  beneficiaries: Beneficiary[],
  disbursements: Disbursement[]
): DuplicateAuditResult {
  const byHouse: Record<string, Beneficiary[]> = {};
  const byRation: Record<string, Beneficiary[]> = {};
  const byAadhaar: Record<string, Beneficiary[]> = {};

  beneficiaries.forEach((b) => {
    const h = (b.houseId || '').trim().toUpperCase();
    const r = (b.rationId || '').trim().toUpperCase();
    const a = (b.aadhaar4 || '').trim();
    if (h) (byHouse[h] = byHouse[h] || []).push(b);
    if (r) (byRation[r] = byRation[r] || []).push(b);
    if (a) (byAadhaar[a] = byAadhaar[a] || []).push(b);
  });

  const byPayKey: Record<string, Disbursement[]> = {};
  disbursements.forEach((d) => {
    const k = `${d.beneficiaryId}::${d.month}`;
    (byPayKey[k] = byPayKey[k] || []).push(d);
  });

  const houseDupes = Object.entries(byHouse).filter(([, arr]) => arr.length > 1);
  const rationDupes = Object.entries(byRation).filter(([, arr]) => arr.length > 1);
  const aadhaarDupes = Object.entries(byAadhaar).filter(([, arr]) => arr.length > 1);
  const payDupes = Object.entries(byPayKey).filter(([, arr]) => arr.length > 1);

  return {
    clean:
      houseDupes.length === 0 &&
      rationDupes.length === 0 &&
      aadhaarDupes.length === 0 &&
      payDupes.length === 0,
    houseDupes,
    rationDupes,
    aadhaarDupes,
    payDupes,
  };
}

export function getBillPhotos(tx: LedgerEntry): { prob: string | null; work: string | null } {
  if (tx.problemPhoto || tx.workPhoto) {
    return {
      prob: tx.problemPhoto || WORK_PHOTOS.probRoad,
      work: tx.workPhoto || WORK_PHOTOS.workRoad,
    };
  }
  if (tx.type !== 'expense') return { prob: null, work: null };
  const cat = (tx.category || '').toLowerCase();
  if (cat.includes('road') || cat.includes('drain')) {
    return { prob: WORK_PHOTOS.probRoad, work: WORK_PHOTOS.workRoad };
  }
  if (cat.includes('water')) {
    return { prob: WORK_PHOTOS.probRoad, work: WORK_PHOTOS.workWater };
  }
  if (cat.includes('light')) {
    return { prob: WORK_PHOTOS.probRoad, work: WORK_PHOTOS.workLight };
  }
  if (cat.includes('sanit') || cat.includes('school') || cat.includes('health')) {
    return { prob: WORK_PHOTOS.probRoad, work: WORK_PHOTOS.workSchool };
  }
  if (cat.includes('3,000') || cat.includes('welfare')) {
    return { prob: WORK_PHOTOS.workWelfare, work: WORK_PHOTOS.workWelfare };
  }
  return { prob: WORK_PHOTOS.probRoad, work: WORK_PHOTOS.workRoad };
}

export function getWardLabel(wards: Ward[], wardId: number, isTe: boolean): string {
  if (!wardId || Number(wardId) === 0) return isTe ? 'సాధారణ గ్రామం' : 'Common Village';
  const w = wards.find((x) => x.id === Number(wardId));
  if (!w) return isTe ? `వార్డు ${wardId}` : `Ward ${wardId}`;
  return isTe ? `వార్డు ${w.id} · ${w.te}` : `Ward ${w.id} · ${w.name}`;
}

export function getSchemeCategoryLabel(cat: string, isTe: boolean): string {
  const map: Record<string, { en: string; te: string }> = {
    orphan: { en: 'Orphan Child / Student', te: 'తల్లిదండ్రులు లేని పిల్లలు' },
    single_parent: { en: 'Single Parent Household', te: 'ఒంటరి తల్లి / తండ్రి కుటుంబం' },
    elderly: { en: 'Elderly Living Alone', te: 'ఒంటరిగా ఉన్న వృద్ధులు' },
    widow: { en: 'Destitute Widow', te: 'నిరాశ్రయ వితంతువు' },
  };
  const m = map[cat] || { en: cat, te: cat };
  return isTe ? m.te : m.en;
}

export function compressImage(file: File, maxW = 860, quality = 0.72): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable'));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function escapeCSVCell(val: unknown): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function downloadCSV(filename: string, headers: string[], rows: unknown[][]): void {
  const lines = [headers.map(escapeCSVCell).join(',')];
  rows.forEach((row) => lines.push(row.map(escapeCSVCell).join(',')));
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadSingleBillCSV(tx: LedgerEntry): void {
  downloadCSV(
    `${tx.id}_bill.csv`,
    [
      'Bill ID',
      'Date',
      'Type',
      'Category',
      'Ward',
      'Description',
      'Reason Used',
      'Community Benefit',
      'Party / Vendor',
      'Amount (INR)',
      'Entered By',
    ],
    [
      [
        tx.id,
        tx.date,
        tx.type,
        tx.category,
        tx.ward === 0 ? 'Common Village' : `Ward ${tx.ward}`,
        tx.desc,
        tx.reason,
        tx.benefit,
        tx.party,
        tx.amount,
        tx.by,
      ],
    ]
  );
}

export function downloadLedgerCSV(data: PortalData): void {
  downloadCSV(
    'kokanarayanapalem_funds_ledger.csv',
    [
      'ID',
      'Date',
      'Type',
      'Category',
      'Ward',
      'Description',
      'Reason',
      'Community Benefit',
      'Party',
      'Amount (INR)',
      'Entered By',
    ],
    data.ledger.map((tx) => [
      tx.id,
      tx.date,
      tx.type,
      tx.category,
      tx.ward === 0 ? 'Common Village' : `Ward ${tx.ward}`,
      tx.desc,
      tx.reason,
      tx.benefit,
      tx.party,
      tx.amount,
      tx.by,
    ])
  );
}

export function downloadEligibilityCSV(beneficiaries: Beneficiary[], masked = false): void {
  const maskPhone = (p: string) => {
    const d = (p || '').replace(/\D/g, '');
    return d.length < 4 ? '••••' : `••••••${d.slice(-4)}`;
  };
  const maskRation = (r: string) => {
    const c = (r || '').trim();
    return c.length <= 4 ? '••••' : `${c.slice(0, 3)}••••${c.slice(-2)}`;
  };
  downloadCSV(
    'kokanarayanapalem_3000_eligibility.csv',
    ['ID', 'Name', 'Name (Telugu)', 'Ward', 'Category', 'House ID', 'Ration Card', 'Aadhaar Last 4', 'Age', 'Guardian', 'Phone', 'Status', 'Verified By'],
    beneficiaries.map((b) => [
      b.id,
      b.name,
      b.nameTe,
      b.ward,
      b.category,
      b.houseId,
      masked ? maskRation(b.rationId) : b.rationId,
      masked ? 'XXXX' : b.aadhaar4,
      b.age,
      b.guardian,
      masked ? maskPhone(b.phone) : b.phone,
      b.status,
      b.verifiedBy,
    ])
  );
}

export function downloadDisbursedCSV(
  disbursements: Disbursement[],
  beneficiaries: Beneficiary[],
  monthFilter = 'all'
): void {
  const bMap = new Map(beneficiaries.map((b) => [b.id, b]));
  const rows = disbursements
    .filter((d) => monthFilter === 'all' || d.month === monthFilter)
    .map((d) => {
      const b = bMap.get(d.beneficiaryId);
      return [
        d.id,
        d.month,
        d.date,
        d.beneficiaryId,
        b?.name || '',
        b?.ward || '',
        d.amount,
        d.method,
        d.txnId,
        d.by,
      ];
    });
  downloadCSV(
    `kokanarayanapalem_3000_disbursed_${monthFilter}.csv`,
    ['Payment ID', 'Month', 'Date', 'Beneficiary ID', 'Name', 'Ward', 'Amount (INR)', 'Method', 'Transaction Ref', 'By'],
    rows
  );
}

export function downloadWardsCSV(data: PortalData): void {
  const f = computeFinancials(data);
  downloadCSV(
    'kokanarayanapalem_wards.csv',
    ['Ward', 'Name', 'Name (Telugu)', 'Member', 'Phone', 'Households', 'Budget (INR)', 'Spent (INR)', 'Open Problems', 'Active Works', 'Welfare Families'],
    data.wards.map((w) => [
      w.id,
      w.name,
      w.te,
      w.member,
      w.phone,
      w.households,
      w.budget,
      f.byWard[w.id] || 0,
      data.problems.filter((p) => p.ward === w.id && p.status !== 'Resolved').length,
      data.works.filter((wk) => wk.ward === w.id).length,
      data.beneficiaries.filter((b) => b.ward === w.id).length,
    ])
  );
}

export function downloadWorksCSV(works: WorkItem[]): void {
  downloadCSV(
    'kokanarayanapalem_works.csv',
    ['ID', 'Title', 'Title (Telugu)', 'Ward', 'Category', 'Budget (INR)', 'Spent (INR)', 'Progress (%)', 'Status', 'Contractor', 'Target Date'],
    works.map((wk) => [
      wk.id,
      wk.title,
      wk.titleTe,
      wk.ward,
      wk.category,
      wk.budget,
      wk.spent,
      wk.progress,
      wk.status,
      wk.contractor,
      wk.end,
    ])
  );
}

export function downloadProblemsCSV(problems: ProblemReport[], masked = false): void {
  const maskPhone = (p: string) => {
    const d = (p || '').replace(/\D/g, '');
    return d.length < 4 ? '••••' : `••••••${d.slice(-4)}`;
  };
  downloadCSV(
    'kokanarayanapalem_problems.csv',
    ['ID', 'Date', 'Ward', 'Category', 'Landmark', 'Description', 'Reporter', 'Phone', 'Status', 'Note'],
    problems.map((p) => [
      p.id,
      p.date,
      p.ward,
      p.category,
      p.landmark,
      p.desc,
      p.reporter,
      masked ? maskPhone(p.phone) : p.phone,
      p.status,
      p.note,
    ])
  );
}

export function downloadMeetingsCSV(meetings: MeetingRecord[]): void {
  downloadCSV(
    'kokanarayanapalem_meetings.csv',
    ['ID', 'Type', 'Ward', 'Title', 'Date', 'Time', 'Venue', 'Status', 'Participants', 'Agenda', 'Decisions', 'Attendance'],
    meetings.map((m) => [
      m.id,
      m.type,
      m.ward === 0 ? 'All Wards' : `Ward ${m.ward}`,
      m.title,
      m.date,
      m.time,
      m.venue,
      m.status,
      m.participants,
      m.agenda,
      m.decisions,
      m.attendance,
    ])
  );
}

export function downloadSingleMeetingCSV(m: MeetingRecord): void {
  downloadCSV(
    `${m.id}_minutes.csv`,
    ['ID', 'Type', 'Ward', 'Title', 'Date', 'Time', 'Venue', 'Status', 'Participants', 'Agenda', 'Decisions', 'Attendance'],
    [[
      m.id,
      m.type,
      m.ward === 0 ? 'All Wards' : `Ward ${m.ward}`,
      m.title,
      m.date,
      m.time,
      m.venue,
      m.status,
      m.participants,
      m.agenda,
      m.decisions,
      m.attendance,
    ]]
  );
}

export function downloadFullJSON(data: PortalData): void {
  // Never export legacy PIN fields inside JSON backups
  const sanitized = {
    ...data,
    meta: {
      ...data.meta,
      sarpanch: {
        name: data.meta.sarpanch.name,
        nameTe: data.meta.sarpanch.nameTe,
        phone: data.meta.sarpanch.phone,
      },
    },
    wards: data.wards.map(({ pin: _pin, ...rest }) => rest),
  };
  const blob = new Blob([JSON.stringify(sanitized, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `kokanarayanapalem_portal_backup_${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
