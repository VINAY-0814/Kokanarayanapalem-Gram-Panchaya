import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  Download,
  FileSpreadsheet,
  Loader2,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type { Beneficiary, Lang, LedgerEntry, TaxType, Ward } from '../types/portal';
import type { SmartUserProfile } from '../lib/firestoreService';
import {
  batchVerifyBeneficiariesInFirestore,
  extractAadhaarLast4,
  formatMaskedAadhaar,
  saveBulkBeneficiariesToFirestore,
  saveBulkLedgerToFirestore,
  saveBulkWardsToFirestore,
} from '../lib/villageStore';
import {
  lookupCitizenByContact,
  saveBulkTaxReceiptsToFirestore,
} from '../lib/servicesStore';

interface DataImportPanelProps {
  lang: Lang;
  beneficiaries: Beneficiary[];
  existingLedgerIds: string[];
  actorName: string;
  actorUser?: SmartUserProfile | null;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

type ImportKind = 'beneficiaries' | 'ledger' | 'wards' | 'taxes';

interface PreviewTaxRow {
  rowNum: number;
  id: string;
  houseId: string;
  ownerName: string;
  ownerNameTe?: string;
  ward: number;
  taxType: TaxType;
  assessmentYear: string;
  amount: number;
  citizenContact: string;
  matchedUid?: string;
  matchedLabel?: string;
  lookupDone: boolean;
  warnings: string[];
  selected: boolean;
}

interface PreviewBeneficiaryRow {
  rowNum: number;
  data: Beneficiary;
  maskedAadhaar: string;
  duplicate: boolean;
  warnings: string[];
  selected: boolean;
}

interface PreviewLedgerRow {
  rowNum: number;
  data: LedgerEntry;
  duplicate: boolean;
  warnings: string[];
  selected: boolean;
}

interface PreviewWardRow {
  rowNum: number;
  data: Ward;
  warnings: string[];
  selected: boolean;
}

function getStr(row: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    const found = Object.keys(row).find((rk) => rk.trim().toLowerCase() === k.toLowerCase());
    if (found !== undefined && row[found] !== null && row[found] !== undefined) {
      const val = String(row[found]).trim();
      if (val) return val;
    }
  }
  return '';
}

function sanitizeCsvCell(v: string): string {
  const s = String(v ?? '');
  // Neutralize spreadsheet formula injection when opened in Excel/Sheets
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadCsvTemplate(filename: string, headers: string[], sampleRow: string[]): void {
  const bom = '\uFEFF';
  const csv = `${bom}${headers.map(sanitizeCsvCell).join(',')}\n${sampleRow.map(sanitizeCsvCell).join(',')}\n`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// Safe RFC-4180 CSV parser (handles UTF-8 BOM, quoted fields, escaped quotes, CRLF/LF)
function parseCsvRows(text: string): Record<string, string>[] {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  const nonEmpty = rows.filter((r) => r.some((cell) => cell.trim() !== ''));
  if (nonEmpty.length < 2) return [];
  const headers = nonEmpty[0].map((h) => h.trim());
  return nonEmpty.slice(1).map((cols) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = (cols[idx] ?? '').trim();
    });
    return obj;
  });
}

export function DataImportPanel({
  lang,
  beneficiaries,
  existingLedgerIds,
  actorName,
  actorUser = null,
  onToast,
}: DataImportPanelProps) {
  const isTe = lang === 'te';
  const [subTab, setSubTab] = useState<'import' | 'verify'>('import');
  const [importKind, setImportKind] = useState<ImportKind>('beneficiaries');
  const [fileName, setFileName] = useState('');
  const [benRows, setBenRows] = useState<PreviewBeneficiaryRow[]>([]);
  const [ledgerRows, setLedgerRows] = useState<PreviewLedgerRow[]>([]);
  const [wardRows, setWardRows] = useState<PreviewWardRow[]>([]);
  const [taxRows, setTaxRows] = useState<PreviewTaxRow[]>([]);
  const [taxLinkingBusy, setTaxLinkingBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Bulk verification tab state
  const [wardFilter, setWardFilter] = useState<number>(0);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [verifying, setVerifying] = useState(false);

  const existingBenIds = useMemo(
    () => new Set(beneficiaries.map((b) => b.id.toUpperCase())),
    [beneficiaries]
  );
  const existingLedgerSet = useMemo(
    () => new Set(existingLedgerIds.map((id) => id.toUpperCase())),
    [existingLedgerIds]
  );

  const filteredBeneficiaries = useMemo(() => {
    return beneficiaries.filter((b) => {
      if (wardFilter > 0 && b.ward !== wardFilter) return false;
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      return true;
    });
  }, [beneficiaries, wardFilter, statusFilter]);

  const handleDownloadTemplate = () => {
    if (importKind === 'beneficiaries') {
      downloadCsvTemplate(
        'kokanarayanapalem_beneficiaries_template.csv',
        ['id', 'name', 'nameTe', 'ward', 'category', 'houseId', 'rationId', 'aadhaar', 'age', 'guardian', 'phone', 'status'],
        ['BEN-101', 'Lakshmi Devi', 'లక్ష్మీ దేవి', '1', 'Senior Citizen', 'H-1-45', 'WAP1234567', '123456789012', '64', 'Rama Rao', '9848001122', 'Pending Verification']
      );
    } else if (importKind === 'ledger') {
      downloadCsvTemplate(
        'kokanarayanapalem_ledger_template.csv',
        ['id', 'date', 'type', 'category', 'desc', 'descTe', 'reason', 'benefit', 'ward', 'party', 'amount', 'by'],
        ['TXN-501', '2026-12-29', 'expense', 'Water Supply', 'Borewell motor repair', 'బోరువెల్ మోటార్ మరమ్మత్తు', 'Pump failure', '240 households', '3', 'Sri Venkateswara Electricals', '18500', 'Sarpanch']
      );
    } else if (importKind === 'taxes') {
      downloadCsvTemplate(
        'kokanarayanapalem_tax_roll_template.csv',
        ['id', 'houseId', 'ownerName', 'ownerNameTe', 'ward', 'taxType', 'assessmentYear', 'amount', 'citizenContact'],
        ['TAX-2026-001', 'H-1-045', 'Rama Rao', 'రామారావు', '1', 'House Tax', '2026-27', '450', '9848001122']
      );
    } else {
      downloadCsvTemplate(
        'kokanarayanapalem_wards_template.csv',
        ['id', 'name', 'te', 'member', 'memberTe', 'households', 'budget'],
        ['1', 'East Main Road', 'తూర్పు ప్రధాన రహదారి', 'Ward 1 Member', 'వార్డు 1 సభ్యుడు', '118', '250000']
      );
    }
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setFileName(file.name);
    setBenRows([]);
    setLedgerRows([]);
    setWardRows([]);
    setTaxRows([]);

    if (!file.name.toLowerCase().endsWith('.csv')) {
      onToast(
        isTe
          ? 'భద్రత కోసం దయచేసి CSV (.csv UTF-8) ఫైల్‌ను మాత్రమే అప్‌లోడ్ చేయండి. Excel ఫైల్‌ను ముందుగా CSV గా సేవ్ చేయండి.'
          : 'For security, please upload a UTF-8 .csv file. Save Excel sheets as CSV first.',
        'error'
      );
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      onToast(
        isTe ? 'CSV ఫైల్ 2 MB కంటే తక్కువగా ఉండాలి.' : 'CSV file must be smaller than 2 MB.',
        'error'
      );
      return;
    }

    try {
      const text = await file.text();
      const rawRows = parseCsvRows(text);
      if (!rawRows.length) {
        onToast(isTe ? 'ఫైల్ ఖాళీగా ఉంది లేదా సరైన CSV హెడర్ లేదు.' : 'No data rows found in CSV file.', 'error');
        return;
      }
      const limited = rawRows.slice(0, 300);

      if (importKind === 'beneficiaries') {
        const seenIds = new Set<string>();
        const parsed: PreviewBeneficiaryRow[] = limited.map((r, idx) => {
          const rawId = getStr(r, ['id', 'beneficiaryid', 'beneficiary_id']) || `BEN-IMP-${Date.now().toString().slice(-4)}-${idx + 1}`;
          const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 60);
          const name = getStr(r, ['name', 'fullname', 'beneficiary_name']);
          const nameTe = getStr(r, ['namete', 'name_te', 'teluguname']) || name;
          const wardRaw = Number(getStr(r, ['ward', 'wardno', 'ward_no'])) || 0;
          const ward = wardRaw >= 1 && wardRaw <= 8 ? wardRaw : 1;
          const rawAadhaar = getStr(r, ['aadhaar', 'aadhar', 'aadhaar4', 'uid']);
          const last4 = extractAadhaarLast4(rawAadhaar);
          const phone = getStr(r, ['phone', 'mobile', 'contact']).replace(/\D/g, '').slice(-10);
          const warnings: string[] = [];
          if (!name) warnings.push(isTe ? 'పేరు లేదు' : 'Missing name');
          if (wardRaw < 1 || wardRaw > 8) warnings.push(isTe ? 'వార్డు 1–8 మధ్య ఉండాలి' : 'Ward defaulted to 1');
          if (!last4) warnings.push(isTe ? 'ఆధార్ అంకెలు తప్పు' : 'Invalid Aadhaar digits');
          const duplicate = existingBenIds.has(safeId.toUpperCase()) || seenIds.has(safeId.toUpperCase());
          seenIds.add(safeId.toUpperCase());
          const status = getStr(r, ['status']) || 'Pending Verification';

          return {
            rowNum: idx + 2,
            data: {
              id: safeId,
              name,
              nameTe,
              ward,
              category: getStr(r, ['category', 'type']) || 'Eligible Family',
              houseId: getStr(r, ['houseid', 'house_id', 'house']),
              rationId: getStr(r, ['rationid', 'ration_id', 'ration', 'card']),
              aadhaar4: last4,
              age: Number(getStr(r, ['age'])) || 0,
              guardian: getStr(r, ['guardian', 'relation', 'spouse']) || 'Self',
              guardianTe: getStr(r, ['guardiante', 'guardian_te']) || getStr(r, ['guardian', 'relation']) || 'Self',
              phone,
              status,
              verifiedBy: actorName || 'Admin Import',
            },
            maskedAadhaar: formatMaskedAadhaar(rawAadhaar),
            duplicate,
            warnings,
            selected: Boolean(name) && !duplicate,
          };
        });
        setBenRows(parsed);
        onToast(
          isTe
            ? `${parsed.length} లబ్ధిదారుల వరుసలు చదవబడ్డాయి. ఆధార్ నంబర్లు స్వయంచాలకంగా మాస్క్ చేయబడ్డాయి.`
            : `Loaded ${parsed.length} beneficiary rows. All Aadhaar numbers are masked automatically.`,
          'success'
        );
      } else if (importKind === 'ledger') {
        const seenIds = new Set<string>();
        const parsed: PreviewLedgerRow[] = limited.map((r, idx) => {
          const rawId = getStr(r, ['id', 'txnid', 'txn_id']) || `TXN-IMP-${Date.now().toString().slice(-4)}-${idx + 1}`;
          const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 60);
          const typeRaw = getStr(r, ['type', 'kind']).toLowerCase();
          const type: 'income' | 'expense' = typeRaw === 'income' || typeRaw === 'grant' ? 'income' : 'expense';
          const amount = Number(getStr(r, ['amount', 'value', 'inr']).replace(/[^0-9.]/g, '')) || 0;
          const desc = getStr(r, ['desc', 'description', 'title']);
          const wardRaw = Number(getStr(r, ['ward', 'wardno'])) || 0;
          const warnings: string[] = [];
          if (!desc) warnings.push(isTe ? 'వివరణ లేదు' : 'Missing description');
          if (amount <= 0) warnings.push(isTe ? 'మొత్తం 0' : 'Amount is 0');
          const duplicate = existingLedgerSet.has(safeId.toUpperCase()) || seenIds.has(safeId.toUpperCase());
          seenIds.add(safeId.toUpperCase());
          return {
            rowNum: idx + 2,
            data: {
              id: safeId,
              date: getStr(r, ['date']) || new Date().toISOString().slice(0, 10),
              type,
              category: getStr(r, ['category']) || (type === 'income' ? 'Grant' : 'Development'),
              catTe: getStr(r, ['catte', 'cat_te']) || getStr(r, ['category']) || (type === 'income' ? 'గ్రాంట్' : 'అభివృద్ధి'),
              desc,
              descTe: getStr(r, ['descte', 'desc_te']) || desc,
              reason: getStr(r, ['reason']) || desc,
              reasonTe: getStr(r, ['reasonte', 'reason_te']) || getStr(r, ['reason']) || desc,
              benefit: getStr(r, ['benefit']) || 'Village benefit',
              benefitTe: getStr(r, ['benefitte', 'benefit_te']) || getStr(r, ['benefit']) || 'గ్రామ ప్రయోజనం',
              ward: wardRaw >= 0 && wardRaw <= 8 ? wardRaw : 0,
              party: getStr(r, ['party', 'vendor', 'payee']) || 'Gram Panchayat',
              partyTe: getStr(r, ['partyte', 'party_te']) || getStr(r, ['party']) || 'గ్రామ పంచాయతీ',
              amount,
              by: getStr(r, ['by', 'enteredby']) || actorName || 'Admin Import',
            },
            duplicate,
            warnings,
            selected: Boolean(desc) && amount > 0 && !duplicate,
          };
        });
        setLedgerRows(parsed);
        onToast(
          isTe ? `${parsed.length} లెడ్జర్ వరుసలు ప్రివ్యూలో ఉన్నాయి.` : `Loaded ${parsed.length} ledger rows for preview.`,
          'success'
        );
      } else if (importKind === 'taxes') {
        const seenIds = new Set<string>();
        const parsed: PreviewTaxRow[] = limited.map((r, idx) => {
          const rawId =
            getStr(r, ['id', 'billid', 'taxid', 'receiptid']) ||
            `TAX-${Date.now().toString(36).toUpperCase().slice(-5)}-${idx + 1}`;
          const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 64);
          const houseId = getStr(r, ['houseid', 'house_id', 'houseno', 'doorno']).toUpperCase();
          const ownerName = getStr(r, ['ownername', 'owner_name', 'owner', 'name']);
          const ownerNameTe = getStr(r, ['ownernamete', 'owner_name_te', 'namete']);
          const wardRaw = Number(getStr(r, ['ward', 'wardno', 'ward_no'])) || 0;
          const ward = wardRaw >= 1 && wardRaw <= 8 ? wardRaw : 1;
          const typeRaw = getStr(r, ['taxtype', 'tax_type', 'type']).toLowerCase();
          const taxType: TaxType = typeRaw.includes('water') || typeRaw.includes('నీటి') ? 'Water Tax' : 'House Tax';
          const assessmentYear = getStr(r, ['assessmentyear', 'year', 'fy']) || '2026-27';
          const amount = Math.max(0, Math.round(Number(getStr(r, ['amount', 'tax', 'due']).replace(/[^0-9.]/g, '')) || 0));
          const citizenContact = getStr(r, ['citizencontact', 'contact', 'phone', 'mobile', 'email']);
          const warnings: string[] = [];
          if (!houseId) warnings.push(isTe ? 'ఇంటి ID లేదు' : 'Missing House ID');
          if (!ownerName) warnings.push(isTe ? 'యజమాని పేరు లేదు' : 'Missing owner');
          if (amount <= 0) warnings.push(isTe ? 'మొత్తం 0' : 'Amount is 0');
          if (seenIds.has(safeId.toUpperCase())) warnings.push(isTe ? 'డూప్లికేట్ ID' : 'Duplicate ID');
          seenIds.add(safeId.toUpperCase());

          return {
            rowNum: idx + 2,
            id: safeId,
            houseId,
            ownerName,
            ownerNameTe,
            ward,
            taxType,
            assessmentYear,
            amount,
            citizenContact,
            lookupDone: !citizenContact,
            warnings,
            selected: Boolean(houseId) && Boolean(ownerName) && amount > 0 && !warnings.includes(isTe ? 'డూప్లికేట్ ID' : 'Duplicate ID'),
          };
        });
        setTaxRows(parsed);

        // Automatically look up verified citizen accounts for rows that supplied phone/email (capped at 60 to be gentle on quota)
        const toLookup = parsed
          .map((row, idx) => ({ row, idx }))
          .filter((x) => Boolean(x.row.citizenContact))
          .slice(0, 60);

        if (toLookup.length > 0) {
          setTaxLinkingBusy(true);
          try {
            const cache = new Map<string, { uid: string; label: string } | null>();
            const updates = await Promise.all(
              toLookup.map(async ({ row, idx }) => {
                const key = row.citizenContact.trim().toLowerCase();
                if (!cache.has(key)) {
                  const hit = await lookupCitizenByContact(row.citizenContact);
                  cache.set(key, hit ? { uid: hit.uid, label: hit.label } : null);
                }
                return { idx, hit: cache.get(key) || null };
              })
            );
            let linkedCount = 0;
            setTaxRows((prev) =>
              prev.map((r, i) => {
                const u = updates.find((x) => x.idx === i);
                if (!u) return r;
                if (u.hit) linkedCount += 1;
                return {
                  ...r,
                  lookupDone: true,
                  matchedUid: u.hit?.uid,
                  matchedLabel: u.hit?.label,
                };
              })
            );
            onToast(
              isTe
                ? `${parsed.length} పన్ను బిల్లులు లోడ్ అయ్యాయి (${linkedCount} పౌర ఖాతాలకు ఆటో-లింక్ అయింది).`
                : `Loaded ${parsed.length} tax rows (${linkedCount} auto-linked to verified citizen accounts).`,
              'success'
            );
          } finally {
            setTaxLinkingBusy(false);
          }
        } else {
          onToast(
            isTe
              ? `${parsed.length} పన్ను బిల్లులు ప్రివ్యూలో ఉన్నాయి.`
              : `Loaded ${parsed.length} tax roll rows for preview.`,
            'success'
          );
        }
      } else {
        const parsed: PreviewWardRow[] = limited
          .map((r, idx) => {
            const id = Number(getStr(r, ['id', 'ward', 'wardno'])) || idx + 1;
            const warnings: string[] = [];
            if (id < 1 || id > 8) warnings.push(isTe ? 'వార్డు 1–8 మాత్రమే' : 'Ward ID must be 1–8');
            return {
              rowNum: idx + 2,
              data: {
                id,
                name: getStr(r, ['name', 'nameen', 'wardname']) || `Ward ${id}`,
                te: getStr(r, ['te', 'namete']) || `వార్డు ${id}`,
                member: getStr(r, ['member', 'membername', 'memberen']) || `Ward ${id} Member`,
                memberTe: getStr(r, ['memberte', 'membernamete']) || getStr(r, ['member']) || `వార్డు ${id} సభ్యుడు`,
                phone: '',
                pin: '',
                households: Math.max(0, Math.round(Number(getStr(r, ['households', 'houses'])) || 0)),
                budget: Math.max(0, Number(getStr(r, ['budget']).replace(/[^0-9.]/g, '')) || 0),
              },
              warnings,
              selected: id >= 1 && id <= 8,
            };
          })
          .filter((r) => r.data.id >= 1 && r.data.id <= 8);
        setWardRows(parsed);
        onToast(
          isTe ? `${parsed.length} వార్డు రికార్డులు సిద్ధంగా ఉన్నాయి.` : `Loaded ${parsed.length} ward records for preview.`,
          'success'
        );
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not parse spreadsheet.', 'error');
    }
  };

  const handleCommitImport = async () => {
    setImporting(true);
    try {
      if (importKind === 'beneficiaries') {
        const chosen = benRows.filter((r) => r.selected && r.data.name).map((r) => r.data);
        if (!chosen.length) {
          onToast(isTe ? 'దిగుమతి కోసం కనీసం ఒక వరుసను ఎంచుకోండి.' : 'Select at least one row to import.', 'info');
          return;
        }
        const n = await saveBulkBeneficiariesToFirestore(chosen);
        setBenRows([]);
        setFileName('');
        onToast(
          isTe
            ? `${n} లబ్ధిదారులు ఆధార్ మాస్కింగ్‌తో Firestore కు సేవ్ అయ్యారు!`
            : `Imported ${n} beneficiaries to Firestore with Aadhaar masking enforced!`,
          'success'
        );
      } else if (importKind === 'ledger') {
        const chosen = ledgerRows.filter((r) => r.selected).map((r) => r.data);
        if (!chosen.length) {
          onToast(isTe ? 'కనీసం ఒక లెడ్జర్ వరుసను ఎంచుకోండి.' : 'Select at least one ledger row.', 'info');
          return;
        }
        const n = await saveBulkLedgerToFirestore(chosen);
        setLedgerRows([]);
        setFileName('');
        onToast(
          isTe ? `${n} లెడ్జర్ రికార్డులు Firestore లో సేవ్ అయ్యాయి!` : `Imported ${n} ledger entries to Firestore!`,
          'success'
        );
      } else if (importKind === 'taxes') {
        if (!actorUser) {
          onToast(isTe ? 'పన్ను రికార్డుల దిగుమతికి అధికారిక లాగిన్ అవసరం.' : 'Official sign-in required for tax import.', 'error');
          return;
        }
        const chosen = taxRows.filter((r) => r.selected && r.houseId && r.ownerName && r.amount > 0);
        if (!chosen.length) {
          onToast(isTe ? 'కనీసం ఒక పన్ను బిల్లు వరుసను ఎంచుకోండి.' : 'Select at least one valid tax row.', 'info');
          return;
        }
        const n = await saveBulkTaxReceiptsToFirestore(
          chosen.map((r) => ({
            id: r.id,
            houseId: r.houseId,
            ownerName: r.ownerName,
            ownerNameTe: r.ownerNameTe,
            ownerUid: r.matchedUid,
            ward: r.ward,
            taxType: r.taxType,
            assessmentYear: r.assessmentYear,
            amount: r.amount,
            status: 'Pending',
          })),
          actorUser
        );
        const linkedCount = chosen.filter((r) => Boolean(r.matchedUid)).length;
        setTaxRows([]);
        setFileName('');
        onToast(
          isTe
            ? `${n} పన్ను బిల్లులు Firestore లో సేవ్ అయ్యాయి (${linkedCount} పౌర ఖాతాలకు లింక్ అయ్యాయి)!`
            : `Imported ${n} tax assessments to Firestore (${linkedCount} linked to citizens)!`,
          'success'
        );
      } else {
        const chosen = wardRows.filter((r) => r.selected).map((r) => r.data);
        if (!chosen.length) return;
        const n = await saveBulkWardsToFirestore(chosen);
        setWardRows([]);
        setFileName('');
        onToast(
          isTe ? `${n} వార్డు వివరాలు అప్‌డేట్ చేయబడ్డాయి!` : `Updated ${n} ward records in Firestore!`,
          'success'
        );
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Bulk import failed.', 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleBulkVerify = async (newStatus: 'Verified' | 'Pending Verification' | 'Flagged') => {
    const targets = filteredBeneficiaries.filter((b) => selectedIds.has(b.id));
    if (!targets.length) {
      onToast(isTe ? 'ముందుగా లబ్ధిదారులను ఎంచుకోండి.' : 'Select at least one beneficiary first.', 'info');
      return;
    }
    setVerifying(true);
    try {
      const n = await batchVerifyBeneficiariesInFirestore(targets, newStatus, actorName || 'Official');
      setSelectedIds(new Set());
      onToast(
        isTe
          ? `${n} మంది లబ్ధిదారుల స్థితి "${newStatus}" గా మార్చబడింది.`
          : `Updated ${n} beneficiary record(s) to "${newStatus}".`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Batch update failed.', 'error');
    } finally {
      setVerifying(false);
    }
  };

  const allSelected =
    filteredBeneficiaries.length > 0 && filteredBeneficiaries.every((b) => selectedIds.has(b.id));

  return (
    <div className="bg-white rounded-2xl border border-[#DFE3D5] overflow-hidden">
      <div className="px-4 py-3.5 bg-[#FAF9F3] border-b border-[#DFE3D5] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="w-4 h-4 text-[#1B6B3A]" />
          <div>
            <h3 className="font-bold text-sm text-[#162E21]">
              {isTe
                ? 'రియల్ డేటా దిగుమతి (CSV) & లబ్ధిదారుల ధృవీకరణ'
                : 'Real Village Data Import (CSV) & Bulk Verification'}
            </h3>
            <p className="text-[11px] text-[#455B50]">
              {isTe
                ? 'ఆధార్ సంఖ్యలు ఎప్పటికీ పూర్తిగా సేవ్ చేయబడవు (XXXX-XXXX-1234 మాస్కింగ్ తప్పనిసరి).'
                : 'Raw 12-digit Aadhaar numbers are automatically stripped; only masked references are stored.'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 p-1 bg-white border border-[#DFE3D5] rounded-xl text-xs font-semibold">
          <button
            type="button"
            onClick={() => setSubTab('import')}
            className={`px-3 py-1.5 rounded-lg cursor-pointer transition ${
              subTab === 'import' ? 'bg-[#1B6B3A] text-white' : 'text-[#455B50]'
            }`}
          >
            {isTe ? 'CSV దిగుమతి' : 'Import CSV'}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('verify')}
            className={`px-3 py-1.5 rounded-lg cursor-pointer transition ${
              subTab === 'verify' ? 'bg-[#1B6B3A] text-white' : 'text-[#455B50]'
            }`}
          >
            {isTe ? `బల్క్ ధృవీకరణ (${beneficiaries.length})` : `Bulk Verify (${beneficiaries.length})`}
          </button>
        </div>
      </div>

      {subTab === 'import' ? (
        <div className="p-4 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              {([
                { id: 'beneficiaries', label: isTe ? '₹3,000 లబ్ధిదారులు' : 'Beneficiaries (₹3,000)' },
                { id: 'taxes', label: isTe ? 'ఇంటి/నీటి పన్ను రోల్' : 'House & Water Tax Roll' },
                { id: 'ledger', label: isTe ? 'నిధుల లెడ్జర్' : 'Funds Ledger' },
                { id: 'wards', label: isTe ? '8 వార్డులు' : 'Wards' },
              ] as const).map((k) => (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => {
                    setImportKind(k.id);
                    setBenRows([]);
                    setLedgerRows([]);
                    setWardRows([]);
                    setTaxRows([]);
                    setFileName('');
                  }}
                  className={`px-3 py-1.5 rounded-lg font-semibold border cursor-pointer ${
                    importKind === k.id
                      ? 'bg-[#EFF5EA] border-[#1B6B3A] text-[#1B6B3A]'
                      : 'bg-white border-[#DFE3D5] text-[#455B50]'
                  }`}
                >
                  {k.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#CFE0C7] bg-[#EFF5EA] text-[#1B6B3A] font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isTe ? 'CSV నమూనా డౌన్‌లోడ్' : 'Download CSV Template'}</span>
            </button>
          </div>

          <div className="rounded-xl border-2 border-dashed border-[#CFE0C7] bg-[#FAF9F3] p-5 text-center space-y-2">
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
            />
            <Upload className="w-6 h-6 text-[#1B6B3A] mx-auto" />
            <div className="font-semibold text-[#162E21]">
              {fileName || (isTe ? 'UTF-8 .csv ఫైల్‌ను ఎంచుకోండి (Excel అయితే ముందుగా CSV గా సేవ్ చేయండి)' : 'Choose a UTF-8 .csv file (export Excel sheets as CSV first)')}
            </div>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="px-4 py-2 rounded-lg bg-[#1B6B3A] hover:bg-[#14532D] text-white font-bold cursor-pointer"
            >
              {isTe ? 'CSV ఫైల్ ఎంచుకోండి' : 'Select CSV File'}
            </button>
          </div>

          {importKind === 'beneficiaries' && benRows.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2 text-[#1B6B3A] font-semibold">
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    {isTe
                      ? `${benRows.filter((r) => r.selected).length}/${benRows.length} ఎంచుకోబడ్డాయి (ఆధార్ పూర్తిగా మాస్క్ చేయబడింది)`
                      : `${benRows.filter((r) => r.selected).length}/${benRows.length} selected (Aadhaar masked)`}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={importing}
                  onClick={handleCommitImport}
                  className="px-4 py-2 rounded-lg bg-[#D97724] hover:bg-[#B85D12] disabled:opacity-60 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {importing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isTe ? 'Firestore లో సేవ్ చేయండి' : 'Import Selected to Firestore'}</span>
                </button>
              </div>
              <div className="overflow-x-auto border border-[#DFE3D5] rounded-xl max-h-72 overflow-y-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="bg-[#FAF9F3] sticky top-0 border-b border-[#DFE3D5]">
                    <tr>
                      <th className="p-2 w-8" />
                      <th className="p-2">ID</th>
                      <th className="p-2">{isTe ? 'పేరు' : 'Name'}</th>
                      <th className="p-2">{isTe ? 'వార్డు' : 'Ward'}</th>
                      <th className="p-2">Aadhaar (Masked)</th>
                      <th className="p-2">{isTe ? 'తనిఖీ' : 'Checks'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2E8]">
                    {benRows.map((row, idx) => (
                      <tr key={`${row.data.id}-${idx}`} className={row.duplicate ? 'bg-amber-50/70' : ''}>
                        <td className="p-2">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) =>
                              setBenRows((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, selected: e.target.checked } : r))
                              )
                            }
                          />
                        </td>
                        <td className="p-2 font-mono">{row.data.id}</td>
                        <td className="p-2 font-semibold text-[#162E21]">{row.data.name || '—'}</td>
                        <td className="p-2">W{row.data.ward}</td>
                        <td className="p-2 font-mono">{row.maskedAadhaar}</td>
                        <td className="p-2">
                          {row.duplicate ? (
                            <span className="text-amber-700 font-semibold flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" /> {isTe ? 'డూప్లికేట్' : 'Duplicate'}
                            </span>
                          ) : row.warnings.length > 0 ? (
                            <span className="text-[#9A3412]">{row.warnings.join(', ')}</span>
                          ) : (
                            <span className="text-[#1B6B3A] font-semibold flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" /> OK
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {importKind === 'ledger' && ledgerRows.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="font-semibold text-[#1B6B3A]">
                  {ledgerRows.filter((r) => r.selected).length}/{ledgerRows.length}{' '}
                  {isTe ? 'వరుసలు ఎంచుకోబడ్డాయి' : 'rows selected'}
                </span>
                <button
                  type="button"
                  disabled={importing}
                  onClick={handleCommitImport}
                  className="px-4 py-2 rounded-lg bg-[#D97724] hover:bg-[#B85D12] disabled:opacity-60 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {importing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isTe ? 'లెడ్జర్ సేవ్ చేయండి' : 'Import Ledger Rows'}</span>
                </button>
              </div>
              <div className="overflow-x-auto border border-[#DFE3D5] rounded-xl max-h-64 overflow-y-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="bg-[#FAF9F3] sticky top-0 border-b border-[#DFE3D5]">
                    <tr>
                      <th className="p-2 w-8" />
                      <th className="p-2">ID</th>
                      <th className="p-2">{isTe ? 'తేదీ' : 'Date'}</th>
                      <th className="p-2">{isTe ? 'వివరణ' : 'Description'}</th>
                      <th className="p-2">₹</th>
                      <th className="p-2">{isTe ? 'స్థితి' : 'Status'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2E8]">
                    {ledgerRows.map((row, idx) => (
                      <tr key={`${row.data.id}-${idx}`}>
                        <td className="p-2">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) =>
                              setLedgerRows((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, selected: e.target.checked } : r))
                              )
                            }
                          />
                        </td>
                        <td className="p-2 font-mono">{row.data.id}</td>
                        <td className="p-2">{row.data.date}</td>
                        <td className="p-2">{row.data.desc}</td>
                        <td className="p-2 tabular-nums font-bold">₹{row.data.amount.toLocaleString('en-IN')}</td>
                        <td className="p-2">{row.duplicate ? 'Duplicate' : row.warnings[0] || 'OK'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {importKind === 'taxes' && taxRows.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2 text-[#1B6B3A] font-semibold">
                  {taxLinkingBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="w-4 h-4" />
                  )}
                  <span>
                    {taxLinkingBusy
                      ? isTe
                        ? 'పౌర ఖాతాలు ఫోన్/ఇమెయిల్ ద్వారా తనిఖీ అవుతున్నాయి...'
                        : 'Matching citizen accounts by phone/email…'
                      : isTe
                        ? `${taxRows.filter((r) => r.selected).length}/${taxRows.length} ఎంచుకోబడ్డాయి · ${taxRows.filter((r) => r.matchedUid).length} ఆటో-లింక్ అయ్యాయి`
                        : `${taxRows.filter((r) => r.selected).length}/${taxRows.length} selected · ${taxRows.filter((r) => r.matchedUid).length} auto-linked`}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={importing || taxLinkingBusy}
                  onClick={handleCommitImport}
                  className="px-4 py-2 rounded-lg bg-[#D97724] hover:bg-[#B85D12] disabled:opacity-60 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {importing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isTe ? 'పన్ను బిల్లులు సేవ్ చేయండి' : 'Import Tax Bills'}</span>
                </button>
              </div>
              <div className="overflow-x-auto border border-[#DFE3D5] rounded-xl max-h-72 overflow-y-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="bg-[#FAF9F3] sticky top-0 border-b border-[#DFE3D5]">
                    <tr>
                      <th className="p-2 w-8" />
                      <th className="p-2">{isTe ? 'ఇంటి ID' : 'House ID'}</th>
                      <th className="p-2">{isTe ? 'యజమాని' : 'Owner'}</th>
                      <th className="p-2">{isTe ? 'వార్డు/రకం' : 'Ward / Type'}</th>
                      <th className="p-2">₹</th>
                      <th className="p-2">{isTe ? 'పౌర ఖాతా లింక్' : 'Citizen Link'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2E8]">
                    {taxRows.map((row, idx) => (
                      <tr key={`${row.id}-${idx}`}>
                        <td className="p-2">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) =>
                              setTaxRows((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, selected: e.target.checked } : r))
                              )
                            }
                          />
                        </td>
                        <td className="p-2 font-mono font-bold text-[#162E21]">{row.houseId || '—'}</td>
                        <td className="p-2">{row.ownerName || '—'}</td>
                        <td className="p-2">
                          W{row.ward} · {row.taxType === 'House Tax' ? (isTe ? 'ఇంటి' : 'House') : (isTe ? 'నీటి' : 'Water')}
                        </td>
                        <td className="p-2 tabular-nums font-bold">₹{row.amount.toLocaleString('en-IN')}</td>
                        <td className="p-2">
                          {row.warnings.length > 0 ? (
                            <span className="text-[#9A3412] font-semibold">{row.warnings.join(', ')}</span>
                          ) : row.matchedUid ? (
                            <span className="text-[#1B6B3A] font-semibold">
                              {isTe ? `లింక్: ${row.matchedLabel}` : `Linked (${row.matchedLabel})`}
                            </span>
                          ) : (
                            <span className="text-[#667B70]">
                              {isTe ? 'తర్వాత స్వయంగా క్లెయిమ్ చేయవచ్చు' : 'Unlinked (self-claimable)'}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {importKind === 'wards' && wardRows.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#1B6B3A]">{wardRows.length} wards ready</span>
                <button
                  type="button"
                  disabled={importing}
                  onClick={handleCommitImport}
                  className="px-4 py-2 rounded-lg bg-[#D97724] text-white font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {importing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isTe ? 'వార్డులు అప్‌డేట్ చేయండి' : 'Update Wards'}</span>
                </button>
              </div>
              <div className="overflow-x-auto border border-[#DFE3D5] rounded-xl">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="bg-[#FAF9F3] border-b border-[#DFE3D5]">
                    <tr>
                      <th className="p-2">Ward</th>
                      <th className="p-2">Name</th>
                      <th className="p-2">Member</th>
                      <th className="p-2">Houses</th>
                      <th className="p-2">Budget</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2E8]">
                    {wardRows.map((row) => (
                      <tr key={row.data.id}>
                        <td className="p-2 font-bold">W{row.data.id}</td>
                        <td className="p-2">{row.data.name} / {row.data.te}</td>
                        <td className="p-2">{row.data.member}</td>
                        <td className="p-2 tabular-nums">{row.data.households}</td>
                        <td className="p-2 tabular-nums">₹{row.data.budget.toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={wardFilter}
                onChange={(e) => setWardFilter(Number(e.target.value))}
                className="px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-white"
              >
                <option value={0}>{isTe ? 'అన్ని వార్డులు' : 'All Wards'}</option>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((w) => (
                  <option key={w} value={w}>{isTe ? `వార్డు ${w}` : `Ward ${w}`}</option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-white"
              >
                <option value="all">{isTe ? 'అన్ని స్థితులు' : 'All Statuses'}</option>
                <option value="Verified">Verified</option>
                <option value="Pending Verification">Pending Verification</option>
                <option value="Flagged">Flagged</option>
              </select>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                disabled={verifying || selectedIds.size === 0}
                onClick={() => handleBulkVerify('Verified')}
                className="px-3 py-1.5 rounded-lg bg-[#1B6B3A] disabled:opacity-50 text-white font-bold flex items-center gap-1 cursor-pointer"
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span>{isTe ? 'ధృవీకరించబడింది' : 'Mark Verified'} ({selectedIds.size})</span>
              </button>
              <button
                type="button"
                disabled={verifying || selectedIds.size === 0}
                onClick={() => handleBulkVerify('Flagged')}
                className="px-3 py-1.5 rounded-lg bg-amber-600 disabled:opacity-50 text-white font-bold cursor-pointer"
              >
                {isTe ? 'ఫ్లాగ్ చేయండి' : 'Flag Selected'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-[#DFE3D5] rounded-xl max-h-80 overflow-y-auto">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead className="bg-[#FAF9F3] sticky top-0 border-b border-[#DFE3D5]">
                <tr>
                  <th className="p-2 w-8">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedIds(new Set(filteredBeneficiaries.map((b) => b.id)));
                        } else {
                          setSelectedIds(new Set());
                        }
                      }}
                    />
                  </th>
                  <th className="p-2">ID</th>
                  <th className="p-2">{isTe ? 'పేరు' : 'Name'}</th>
                  <th className="p-2">{isTe ? 'వార్డు' : 'Ward'}</th>
                  <th className="p-2">Aadhaar</th>
                  <th className="p-2">{isTe ? 'స్థితి' : 'Status'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2E8]">
                {filteredBeneficiaries.map((b) => (
                  <tr key={b.id}>
                    <td className="p-2">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(b.id)}
                        onChange={(e) => {
                          setSelectedIds((prev) => {
                            const next = new Set(prev);
                            if (e.target.checked) next.add(b.id);
                            else next.delete(b.id);
                            return next;
                          });
                        }}
                      />
                    </td>
                    <td className="p-2 font-mono">{b.id}</td>
                    <td className="p-2 font-semibold text-[#162E21]">{isTe ? b.nameTe || b.name : b.name}</td>
                    <td className="p-2">W{b.ward}</td>
                    <td className="p-2 font-mono text-[#667B70]">XXXX-XXXX-{b.aadhaar4 || 'XXXX'}</td>
                    <td className="p-2">
                      <span
                        className={`px-2 py-0.5 rounded font-bold ${
                          b.status === 'Verified'
                            ? 'bg-[#EFF5EA] text-[#1B6B3A]'
                            : b.status === 'Flagged'
                              ? 'bg-red-50 text-red-700'
                              : 'bg-[#FFF6EC] text-[#9A3412]'
                        }`}
                      >
                        {b.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
