export type Lang = 'te' | 'en';
export type TeFont = 'royal' | 'noto' | 'anek';
export type TextSize = 'sm' | 'md' | 'lg';
export type TabId =
  | 'home'
  | 'funds'
  | 'scheme'
  | 'services'
  | 'wards'
  | 'problems'
  | 'meetings'
  | 'downloads'
  | 'settings'
  | 'dashboard'
  | 'login-public'
  | 'login-ward'
  | 'login-sarpanch';

export type RoleType = 'public' | 'ward' | 'sarpanch';
export type SmartUserRole = 'citizen' | 'ward_member' | 'sarpanch' | 'secretary' | 'admin';

export interface SessionRole {
  type: RoleType;
  ward: number | null;
  name: string;
  phone: string;
}

export interface VillageMeta {
  village: string;
  villageTe: string;
  sarpanch: {
    name: string;
    nameTe: string;
    phone: string;
    pin: string;
  };
  openingBalance: number;
  lastUpdated: string;
}

export interface Ward {
  id: number;
  name: string;
  te: string;
  member: string;
  memberTe: string;
  phone: string;
  pin: string;
  households: number;
  budget: number;
}

export interface LedgerEntry {
  id: string;
  date: string;
  type: 'income' | 'expense';
  category: string;
  catTe: string;
  desc: string;
  descTe: string;
  reason: string;
  reasonTe: string;
  benefit: string;
  benefitTe: string;
  ward: number;
  party: string;
  partyTe: string;
  amount: number;
  by: string;
  receipt?: string | null;
  problemPhoto?: string | null;
  workPhoto?: string | null;
}

export interface Beneficiary {
  id: string;
  name: string;
  nameTe: string;
  ward: number;
  category: string;
  houseId: string;
  rationId: string;
  aadhaar4: string;
  age: number;
  guardian: string;
  guardianTe: string;
  phone: string;
  status: string;
  verifiedBy: string;
}

export interface Disbursement {
  id: string;
  beneficiaryId: string;
  month: string;
  amount: number;
  date: string;
  method: string;
  txnId: string;
  by: string;
}

export interface WorkItem {
  id: string;
  title: string;
  titleTe: string;
  ward: number;
  category: string;
  catTe: string;
  budget: number;
  spent: number;
  progress: number;
  status: string;
  contractor: string;
  end: string;
  beforePhoto?: string | null;
  afterPhoto?: string | null;
}

export interface ProblemReport {
  id: string;
  date: string;
  ward: number;
  category: string;
  landmark: string;
  landmarkTe: string;
  desc: string;
  descTe: string;
  reporter: string;
  reporterTe: string;
  phone: string;
  status: string;
  note: string;
  noteTe: string;
  photo: string | null;
  resPhoto: string | null;
}

export interface MeetingInput {
  id: string;
  ward: number;
  member: string;
  date: string;
  note: string;
}

export interface MeetingRecord {
  id: string;
  type: 'gram_sabha' | 'ward_meeting' | string;
  ward: number;
  title: string;
  titleTe: string;
  date: string;
  time: string;
  venue: string;
  venueTe: string;
  status: string;
  participants: string;
  participantsTe: string;
  agenda: string;
  agendaTe: string;
  decisions: string;
  decisionsTe: string;
  attendance: string;
  attendanceTe: string;
  inputs?: MeetingInput[];
}

export interface PushService {
  key: string;
  color: string;
  titleEn: string;
  titleTe: string;
  statusEn: string;
  statusTe: string;
  timing: string;
  timingTe: string;
  contact: string;
  contactTe: string;
  details: string;
  detailsTe: string;
}

export interface Announcement {
  id: string;
  date: string;
  priority: 'urgent' | 'normal';
  title: string;
  titleTe: string;
  body: string;
  bodyTe: string;
  postedBy: string;
  postedByTe: string;
  ward: number;
}

export interface ReviewItem {
  id: string;
  name: string;
  role: string;
  stars: number;
  date: string;
  text: string;
}

export type SchemeApplicationStatus = 'Submitted' | 'Under Review' | 'Approved' | 'Rejected';

export interface SchemeApplication {
  id: string;
  applicantUid: string;
  name: string;
  nameTe?: string;
  ward: number;
  category: string;
  houseId: string;
  rationId: string;
  aadhaar4: string;
  age: number;
  guardian: string;
  phone: string;
  note?: string;
  docPhotoUrl?: string | null;
  status: SchemeApplicationStatus;
  reviewerNote?: string;
  reviewedBy?: string;
  date: string;
  updatedAt?: string;
}

export interface PortalData {
  meta: VillageMeta;
  wards: Ward[];
  ledger: LedgerEntry[];
  beneficiaries: Beneficiary[];
  disbursements: Disbursement[];
  works: WorkItem[];
  problems: ProblemReport[];
  meetings: MeetingRecord[];
  notice: string;
  noticeTe: string;
  pushServices: PushService[];
  announcements: Announcement[];
  reviews: ReviewItem[];
}

export interface FinancialsSummary {
  opening: number;
  grantsIncome: number;
  totalAvailable: number;
  totalSpent: number;
  welfareSpent: number;
  remaining: number;
  byCategory: Record<string, number>;
  byWard: Record<number, number>;
}

export interface DuplicateAuditResult {
  clean: boolean;
  houseDupes: Array<[string, Beneficiary[]]>;
  rationDupes: Array<[string, Beneficiary[]]>;
  aadhaarDupes: Array<[string, Beneficiary[]]>;
  payDupes: Array<[string, Disbursement[]]>;
}

export type CertificateType = 'Birth' | 'Death' | 'Residence' | 'Income' | 'Trade/NOC';
export type CertificateStatus = 'Submitted' | 'Under Review' | 'Ready for Pickup' | 'Issued' | 'Rejected';

export interface CertificateRequest {
  id: string;
  type: CertificateType;
  applicantName: string;
  applicantNameTe?: string;
  ward: number;
  houseId: string;
  phoneMasked: string;
  purpose: string;
  feeAmount: number;
  feeReceiptRef?: string;
  status: CertificateStatus;
  officialNote?: string;
  reviewedBy?: string;
  submittedAt: string;
  updatedAt: string;
}

export type TaxType = 'House Tax' | 'Water Tax';
export type TaxStatus = 'Pending' | 'Paid';
export type PaymentMode = 'Cash' | 'UPI Ref' | 'Cheque/DD';

export interface TaxReceiptRecord {
  id: string;
  houseId: string;
  ownerName: string;
  ownerNameTe?: string;
  ward: number;
  taxType: TaxType;
  assessmentYear: string;
  amount: number;
  status: TaxStatus;
  paymentMode?: PaymentMode;
  receiptRef?: string;
  paidDate?: string;
  recordedBy?: string;
}

export interface ToastItem {
  id: number;
  message: string;
  type: 'info' | 'success' | 'error';
}
