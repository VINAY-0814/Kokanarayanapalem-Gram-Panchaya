export type Lang = 'te' | 'en';
export type TeFont = 'royal' | 'noto' | 'anek';
export type TextSize = 'sm' | 'md' | 'lg';
export type TabId =
  | 'home'
  | 'funds'
  | 'scheme'
  | 'community'
  | 'temples'
  | 'wards'
  | 'problems'
  | 'meetings'
  | 'downloads'
  | 'settings'
  | 'dashboard'
  | 'ward'
  | 'sarpanch'
  | 'admin'
  | 'login-public'
  | 'login-ward'
  | 'login-sarpanch'
  | 'login-admin';

export type RoleType = 'public' | 'ward' | 'sarpanch' | 'secretary' | 'admin';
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
    photoURL?: string;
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
  photoURL?: string;
}

export interface OfficialRepresentative {
  id: string;
  fullName: string;
  fullNameTe: string;
  designation: string;
  designationTe: string;
  wardNumber: number; // 0 for Sarpanch, 1..8 for Ward Members
  photoURL: string;
  role: 'sarpanch' | 'ward_member';
  village: string;
  mandal: string;
  district: string;
  state: string;
  isActive: boolean;
  linkedUid?: string;
  publicOfficePhone?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface RepresentativePrivateContact {
  id: string;
  verifiedPhone?: string;
  verifiedEmail?: string;
  notes?: string;
  updatedAt?: string;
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
  ownerUid?: string;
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
  ownerUid?: string;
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

export type TaxClaimStatus = 'Pending' | 'Approved' | 'Rejected';

export interface TaxClaim {
  id: string;
  claimantUid: string;
  claimantName: string;
  houseId: string;
  ward: number;
  ownerNameOnBill: string;
  phoneMasked: string;
  note?: string;
  status: TaxClaimStatus;
  reviewedBy?: string;
  reviewNote?: string;
  matchedCount?: number;
  createdAt: string;
  updatedAt: string;
}

export type SuggestionCategory =
  | 'Roads & Drains'
  | 'Water Supply'
  | 'Sanitation & Waste'
  | 'Streetlights & Power'
  | 'Schools & Anganwadi'
  | 'Health & Nutrition'
  | 'Digital Services'
  | 'Greening & Environment';

export type SuggestionStatus = 'Open' | 'Under Review' | 'Planned' | 'In Progress' | 'Completed' | 'Declined';

export interface VillageSuggestion {
  id: string;
  title: string;
  description: string;
  category: SuggestionCategory;
  ward: number;
  authorUid: string;
  authorName: string;
  status: SuggestionStatus;
  votesCount: number;
  officialNote?: string;
  date: string;
  createdAt?: string;
  updatedAt?: string;
}

export type PublicAssetCategory =
  | 'Roads'
  | 'Streetlights'
  | 'Water Tanks'
  | 'Drains'
  | 'Community Buildings'
  | 'Public Toilets'
  | 'Sanitation Equipment'
  | 'Public Spaces';

export type PublicAssetCondition = 'Good' | 'Fair' | 'Needs Repair' | 'Out of Service';

export interface PublicAsset {
  id: string;
  name: string;
  nameTe?: string;
  category: PublicAssetCategory;
  ward: number;
  location: string;
  condition: PublicAssetCondition;
  lastInspectionDate?: string;
  lastInspectionNote?: string;
  nextMaintenanceDate?: string;
  updatedAt?: string;
}

export interface EmergencyContact {
  id: string;
  category: string;
  nameEn: string;
  nameTe: string;
  phone: string;
  descriptionEn?: string;
  descriptionTe?: string;
  hours?: string;
  isNationalVerified: boolean;
  updatedAt?: string;
}

export interface ToastItem {
  id: number;
  message: string;
  type: 'info' | 'success' | 'error';
}
