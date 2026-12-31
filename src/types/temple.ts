export type TempleId = 'shivalayam' | 'ramalayam' | 'anjaneya';

export type DonationCategory =
  | 'Devotee Donation'
  | 'Hundi Collection'
  | 'Festival Donation'
  | 'Special Pooja Contribution'
  | 'Annadanam Donation'
  | 'Monthly Contribution'
  | 'Annual Contribution'
  | 'Other Temple Income';

export type TemplePaymentMethod = 'Cash' | 'UPI' | 'Bank Transfer' | 'Other';

export type TempleExpenseCategory =
  | 'Daily Temple Maintenance'
  | 'Cleaning Expenses'
  | 'Electricity Bills'
  | 'Water Bills'
  | 'Pooja Materials'
  | 'Flowers and Decorations'
  | 'Priest Remuneration'
  | 'Temple Repairs'
  | 'Painting and Renovation'
  | 'Festival Arrangements'
  | 'Annadanam Expenses'
  | 'Sound System and Lighting'
  | 'Security Expenses'
  | 'Other Miscellaneous Expenses';

export type ExpenseApprovalStatus = 'Pending' | 'Approved' | 'Rejected';

export type MaintenancePriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export type MaintenanceStatus =
  | 'Submitted'
  | 'Under Review'
  | 'Approved'
  | 'Work Assigned'
  | 'In Progress'
  | 'Completed'
  | 'Rejected';

export type CommitteeDesignation =
  | 'Temple Committee President'
  | 'Secretary'
  | 'Treasurer'
  | 'Committee Member'
  | 'Authorized Temple Representative';

export type TempleEventType =
  | 'Temple Festival'
  | 'Annual Celebration'
  | 'Special Pooja'
  | 'Rathotsavam'
  | 'Annadanam Programme'
  | 'Special Darshan'
  | 'Community Religious Event';

export type TempleEventStatus = 'Upcoming' | 'Ongoing' | 'Completed' | 'Cancelled';

export interface TemplePermissions {
  canViewFinance: boolean;
  canRecordDonations: boolean;
  canSubmitExpenses: boolean;
  canApproveExpenses: boolean;
  canManageMaintenance: boolean;
  canManageEvents: boolean;
}

export interface TempleProfile {
  id: TempleId;
  name: string;
  nameTe: string;
  deity: string;
  deityTe: string;
  photoURL: string;
  isIllustrativePhoto?: boolean;
  location: string; // Blank until verified by Admin
  locationTe: string;
  description: string;
  descriptionTe: string;
  maintenanceInfo: string;
  maintenanceInfoTe: string;
  contactVerified: string; // Blank until verified by Admin
  timings: string; // Blank until verified by Admin
  timingsTe: string;
  donationInstructions: string;
  donationInstructionsTe: string;
  taxExemptionVerified: boolean;
  taxExemptionRef?: string;
  lowBalanceAlertThreshold: number;
  // Independent per-temple accounting balances (strictly never mixed)
  openingBalance: number;
  totalDonations: number;
  totalOtherIncome: number;
  totalExpenses: number;
  pendingExpenses: number;
  availableBalance: number;
  updatedAt?: string;
  updatedBy?: string;
}

export interface TempleDonation {
  id: string; // Stable unique txn ID, e.g. TDN-SHV-...
  templeId: TempleId;
  templeName: string;
  amount: number;
  category: DonationCategory;
  date: string; // YYYY-MM-DD
  paymentMethod: TemplePaymentMethod;
  donorConsentPublic: boolean;
  donorPublicLabel: string; // "Anonymous Devotee" unless consent explicitly checked
  receiptNumber: string; // Unique e.g. RCP-SHV-2026-0001
  festivalId?: string;
  festivalName?: string;
  recordedByUid: string;
  recordedByName: string;
  remarks: string;
  verified: boolean;
  idempotencyKey?: string;
  createdAt?: string;
}

export interface TempleDonationPrivate {
  id: string; // Same ID as TempleDonation
  templeId: TempleId;
  donorName?: string;
  donorContact?: string;
  paymentRef?: string;
  createdAt?: string;
}

export interface TempleExpense {
  id: string; // e.g. TEX-SHV-...
  templeId: TempleId;
  templeName: string;
  category: TempleExpenseCategory;
  amount: number;
  date: string; // YYYY-MM-DD
  description: string;
  descriptionTe?: string;
  vendorName: string;
  billUrl?: string;
  billFileName?: string;
  billStoragePath?: string;
  festivalId?: string;
  festivalName?: string;
  submittedByUid: string;
  submittedByName: string;
  approvalStatus: ExpenseApprovalStatus;
  approvedByUid?: string;
  approvedByName?: string;
  approvedAt?: string;
  rejectionReason?: string;
  remarks: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface TempleMaintenanceRequest {
  id: string;
  templeId: TempleId;
  templeName: string;
  title: string;
  titleTe?: string;
  description: string;
  mediaUrls: string[];
  priority: MaintenancePriority;
  estimatedCost: number;
  submissionDate: string; // YYYY-MM-DD
  assignedPerson?: string;
  status: MaintenanceStatus;
  completionPhotoUrls: string[];
  actualCost?: number;
  resolutionRemarks?: string;
  submittedByUid: string;
  submittedByName: string;
  updatedAt?: string;
}

export interface TempleCommitteeMember {
  id: string;
  templeId: TempleId;
  name: string;
  nameTe?: string;
  photoURL?: string;
  designation: CommitteeDesignation;
  responsibilities: string;
  linkedUid?: string;
  isActive: boolean;
  publishPublic: boolean;
  verified: boolean;
  permissions: TemplePermissions;
  createdAt?: string;
  updatedAt?: string;
}

export interface TempleCommitteePrivate {
  id: string;
  templeId: TempleId;
  verifiedPhone?: string;
  verifiedEmail?: string;
  notes?: string;
  updatedAt?: string;
}

export interface TempleEvent {
  id: string;
  templeId: TempleId;
  templeName: string;
  name: string;
  nameTe?: string;
  type: TempleEventType;
  date: string; // YYYY-MM-DD
  startTime: string;
  endTime: string;
  description: string;
  descriptionTe?: string;
  posterUrl?: string;
  estimatedBudget: number;
  actualExpenditure: number;
  donationsCollected: number;
  organizingCommittee: string;
  status: TempleEventStatus;
  notifyCitizens?: boolean;
  createdByUid?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface TempleReceipt {
  id: string; // Same as receiptNumber for instant direct lookup & uniqueness
  receiptNumber: string;
  donationId: string;
  templeId: TempleId;
  templeName: string;
  templeNameTe: string;
  templePhotoURL?: string;
  date: string;
  donorPublicLabel: string;
  amount: number;
  paymentMethod: TemplePaymentMethod;
  purpose: string;
  recordedByName: string;
  taxExemptionVerified: boolean;
  taxExemptionNote: string;
  verified: boolean;
  createdAt?: string;
}

export interface TempleAuditLog {
  id: string;
  templeId: TempleId;
  action: string;
  entityType: 'temple' | 'donation' | 'expense' | 'maintenance' | 'committee' | 'event' | 'receipt';
  entityId: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  summary: string;
  createdAt?: string;
}

export interface TempleInventoryItem {
  id: string;
  templeId: TempleId;
  name: string;
  nameTe?: string;
  category:
    | 'Pooja Materials'
    | 'Lamps & Oil'
    | 'Cleaning Supplies'
    | 'Utensils & Vessels'
    | 'Festival Decor'
    | 'Annadanam Provisions'
    | 'Other';
  quantity: number;
  unit: string;
  reorderLevel: number;
  lastRestockedDate: string;
  notes?: string;
  updatedByUid: string;
  updatedByName: string;
  updatedAt?: string;
}

export interface TempleCommitteeMeeting {
  id: string;
  templeId: TempleId;
  date: string;
  title: string;
  titleTe?: string;
  attendees: string;
  decisions: string;
  recordedByUid: string;
  recordedByName: string;
  createdAt?: string;
}

export interface TemplePeriodSummary {
  label: string;
  income: number;
  expense: number;
  net: number;
}

export interface TempleFinancialSummary {
  templeId: TempleId;
  openingBalance: number;
  totalDonations: number;
  totalOtherIncome: number;
  totalIncome: number;
  totalExpenses: number;
  pendingExpenses: number;
  availableBalance: number;
  monthlyIncome: number;
  monthlyExpense: number;
  yearlyIncome: number;
  yearlyExpense: number;
  monthlySeries: TemplePeriodSummary[];
  quarterlySeries: TemplePeriodSummary[];
  yearlySeries: TemplePeriodSummary[];
  expenseByCategory: Array<{ category: string; amount: number }>;
  festivalSummary: Array<{
    festivalId: string;
    name: string;
    donations: number;
    expenses: number;
  }>;
}
