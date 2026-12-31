import shivalayamImg from '../assets/images/temple_shivalayam_1798697631499.jpg';
import ramalayamImg from '../assets/images/temple_ramalayam_1798697631931.jpg';
import anjaneyaImg from '../assets/images/temple_anjaneya_1798697633060.jpg';
import type {
  CommitteeDesignation,
  DonationCategory,
  MaintenanceStatus,
  TempleExpenseCategory,
  TempleEventType,
  TempleId,
  TemplePaymentMethod,
  TemplePermissions,
  TempleProfile,
} from '../types/temple';

export const TEMPLE_CODES: Record<TempleId, string> = {
  shivalayam: 'SHV',
  ramalayam: 'RAM',
  anjaneya: 'ANJ',
};

export const OFFICIAL_TEMPLES: TempleProfile[] = [
  {
    id: 'shivalayam',
    name: 'Shivalayam',
    nameTe: 'శివాలయం',
    deity: 'Lord Shiva',
    deityTe: 'శ్రీ శివయ్య (మహాదేవుడు)',
    photoURL: shivalayamImg,
    isIllustrativePhoto: true,
    location: '',
    locationTe: '',
    description:
      'Village temple of Kokanarayanapalem. Authorized administrators may update verified history, timings, and contact details.',
    descriptionTe:
      'కొకనారాయణపాలెం గ్రామ శివాలయం. ధృవీకరించిన చరిత్ర, సమయాలు మరియు సంప్రదింపు వివరాలను అడ్మిన్ నమోదు చేయవచ్చు.',
    maintenanceInfo: '',
    maintenanceInfoTe: '',
    contactVerified: '',
    timings: '',
    timingsTe: '',
    donationInstructions:
      'All temple funds are accounted independently from Gram Panchayat government funds. Contact the authorized temple committee before transferring.',
    donationInstructionsTe:
      'దేవాలయ నిధులు గ్రామ పంచాయతీ ప్రభుత్వ నిధుల నుండి పూర్తిగా వేరుగా నిర్వహించబడతాయి. విరాళాలకు ముందు ధృవీకరించిన కమిటీని సంప్రదించండి.',
    taxExemptionVerified: false,
    taxExemptionRef: '',
    lowBalanceAlertThreshold: 0,
    openingBalance: 0,
    totalDonations: 0,
    totalOtherIncome: 0,
    totalExpenses: 0,
    pendingExpenses: 0,
    availableBalance: 0,
  },
  {
    id: 'ramalayam',
    name: 'Sri Rama Temple (Ramalayam)',
    nameTe: 'శ్రీ రామాలయం (రామ మందిరం)',
    deity: 'Lord Sri Rama',
    deityTe: 'శ్రీ సీతారామ లక్ష్మణ సమేత ఆంజనేయ స్వామి',
    photoURL: ramalayamImg,
    isIllustrativePhoto: true,
    location: '',
    locationTe: '',
    description:
      'Village Sri Rama Temple (Ramalayam) of Kokanarayanapalem. Authorized administrators may update verified details and festival schedules.',
    descriptionTe:
      'కొకనారాయణపాలెం గ్రామ శ్రీ రామాలయం. ధృవీకరించిన ఆలయ వివరాలు మరియు పండుగ కార్యక్రమాలను అడ్మిన్ నమోదు చేయవచ్చు.',
    maintenanceInfo: '',
    maintenanceInfoTe: '',
    contactVerified: '',
    timings: '',
    timingsTe: '',
    donationInstructions:
      'All Ramalayam donations are maintained strictly under Ramalayam’s own independent account and never combined with other temples or Panchayat funds.',
    donationInstructionsTe:
      'శ్రీ రామాలయ విరాళాలు పూర్తిగా ప్రత్యేక ఖాతాలో నమోదు చేయబడతాయి; ఇతర ఆలయాలు లేదా పంచాయతీ నిధులతో కలపబడవు.',
    taxExemptionVerified: false,
    taxExemptionRef: '',
    lowBalanceAlertThreshold: 0,
    openingBalance: 0,
    totalDonations: 0,
    totalOtherIncome: 0,
    totalExpenses: 0,
    pendingExpenses: 0,
    availableBalance: 0,
  },
  {
    id: 'anjaneya',
    name: 'Sri Anjaneya Swamy Temple',
    nameTe: 'శ్రీ ఆంజనేయ స్వామి ఆలయం',
    deity: 'Lord Sri Anjaneya Swamy',
    deityTe: 'శ్రీ ఆంజనేయ స్వామి',
    photoURL: anjaneyaImg,
    isIllustrativePhoto: true,
    location: '',
    locationTe: '',
    description:
      'Village Sri Anjaneya Swamy Temple of Kokanarayanapalem. Authorized administrators may enter verified location, timings, and committee information.',
    descriptionTe:
      'కొకనారాయణపాలెం గ్రామ శ్రీ ఆంజనేయ స్వామి ఆలయం. ధృవీకరించిన చిరునామా, సమయాలు మరియు కమిటీ వివరాలను అడ్మిన్ నమోదు చేయవచ్చు.',
    maintenanceInfo: '',
    maintenanceInfoTe: '',
    contactVerified: '',
    timings: '',
    timingsTe: '',
    donationInstructions:
      'Every donation receives a unique receipt number. Funds are tracked exclusively for Sri Anjaneya Swamy Temple.',
    donationInstructionsTe:
      'ప్రతి విరాళానికి ప్రత్యేక రసీదు నంబర్ జారీ చేయబడుతుంది. ఈ నిధులు శ్రీ ఆంజనేయ స్వామి ఆలయానికే ప్రత్యేకంగా లెక్కించబడతాయి.',
    taxExemptionVerified: false,
    taxExemptionRef: '',
    lowBalanceAlertThreshold: 0,
    openingBalance: 0,
    totalDonations: 0,
    totalOtherIncome: 0,
    totalExpenses: 0,
    pendingExpenses: 0,
    availableBalance: 0,
  },
];

export const OFFICIAL_TEMPLE_MAP: Record<TempleId, TempleProfile> = OFFICIAL_TEMPLES.reduce(
  (acc, t) => {
    acc[t.id] = t;
    return acc;
  },
  {} as Record<TempleId, TempleProfile>
);

export const DONATION_CATEGORIES: Array<{ key: DonationCategory; te: string }> = [
  { key: 'Devotee Donation', te: 'భక్తుల విరాళం' },
  { key: 'Hundi Collection', te: 'హుండీ ఆదాయం' },
  { key: 'Festival Donation', te: 'పండుగ విరాళం' },
  { key: 'Special Pooja Contribution', te: 'ప్రత్యేక పూజ విరాళం' },
  { key: 'Annadanam Donation', te: 'అన్నదాన విరాళం' },
  { key: 'Monthly Contribution', te: 'నెలవారీ విరాళం' },
  { key: 'Annual Contribution', te: 'వార్షిక విరాళం' },
  { key: 'Other Temple Income', te: 'ఇతర ఆలయ ఆదాయం' },
];

export const EXPENSE_CATEGORIES: Array<{ key: TempleExpenseCategory; te: string }> = [
  { key: 'Daily Temple Maintenance', te: 'రోజువారీ ఆలయ నిర్వహణ' },
  { key: 'Cleaning Expenses', te: 'శుభ్రత ఖర్చులు' },
  { key: 'Electricity Bills', te: 'విద్యుత్ బిల్లులు' },
  { key: 'Water Bills', te: 'నీటి బిల్లులు' },
  { key: 'Pooja Materials', te: 'పూజా సామగ్రి' },
  { key: 'Flowers and Decorations', te: 'పువ్వులు & అలంకరణ' },
  { key: 'Priest Remuneration', te: 'అర్చకుల గౌరవ వేతనం' },
  { key: 'Temple Repairs', te: 'ఆలయ మరమ్మతులు' },
  { key: 'Painting and Renovation', te: 'రంగులు & పునరుద్ధరణ' },
  { key: 'Festival Arrangements', te: 'పండుగ ఏర్పాట్లు' },
  { key: 'Annadanam Expenses', te: 'అన్నదానం ఖర్చులు' },
  { key: 'Sound System and Lighting', te: 'సౌండ్ సిస్టమ్ & లైటింగ్' },
  { key: 'Security Expenses', te: 'భద్రత ఖర్చులు' },
  { key: 'Other Miscellaneous Expenses', te: 'ఇతర చిల్లర ఖర్చులు' },
];

export const PAYMENT_METHODS: Array<{ key: TemplePaymentMethod; te: string }> = [
  { key: 'Cash', te: 'నగదు' },
  { key: 'UPI', te: 'UPI' },
  { key: 'Bank Transfer', te: 'బ్యాంకు బదిలీ' },
  { key: 'Other', te: 'ఇతర' },
];

export const MAINTENANCE_STATUSES: Array<{ key: MaintenanceStatus; te: string }> = [
  { key: 'Submitted', te: 'సమర్పించబడింది' },
  { key: 'Under Review', te: 'పరిశీలనలో ఉంది' },
  { key: 'Approved', te: 'ఆమోదించబడింది' },
  { key: 'Work Assigned', te: 'పని కేటాయించబడింది' },
  { key: 'In Progress', te: 'పని జరుగుతోంది' },
  { key: 'Completed', te: 'పూర్తయింది' },
  { key: 'Rejected', te: 'తిరస్కరించబడింది' },
];

export const COMMITTEE_DESIGNATIONS: Array<{ key: CommitteeDesignation; te: string }> = [
  { key: 'Temple Committee President', te: 'ఆలయ కమిటీ అధ్యక్షులు' },
  { key: 'Secretary', te: 'కార్యదర్శి' },
  { key: 'Treasurer', te: 'కోశాధికారి' },
  { key: 'Committee Member', te: 'కమిటీ సభ్యులు' },
  { key: 'Authorized Temple Representative', te: 'అధికారిక ఆలయ ప్రతినిధి' },
];

export const EVENT_TYPES: Array<{ key: TempleEventType; te: string }> = [
  { key: 'Temple Festival', te: 'ఆలయ పండుగ' },
  { key: 'Annual Celebration', te: 'వార్షిక ఉత్సవం' },
  { key: 'Special Pooja', te: 'ప్రత్యేక పూజ' },
  { key: 'Rathotsavam', te: 'రథోత్సవం' },
  { key: 'Annadanam Programme', te: 'అన్నదాన కార్యక్రమం' },
  { key: 'Special Darshan', te: 'ప్రత్యేక దర్శనం' },
  { key: 'Community Religious Event', te: 'గ్రామ ధార్మిక కార్యక్రమం' },
];

export const DEFAULT_COMMITTEE_PERMISSIONS: TemplePermissions = {
  canViewFinance: true,
  canRecordDonations: false,
  canSubmitExpenses: false,
  canApproveExpenses: false,
  canManageMaintenance: false,
  canManageEvents: false,
};

export function getTempleDisplayName(temple: Pick<TempleProfile, 'name' | 'nameTe'>, lang: 'te' | 'en'): string {
  return lang === 'te' ? `${temple.nameTe} (${temple.name})` : temple.name;
}

export function getTempleShortName(templeId: TempleId, lang: 'te' | 'en'): string {
  const t = OFFICIAL_TEMPLE_MAP[templeId];
  if (!t) return templeId;
  return lang === 'te' ? t.nameTe : t.name;
}
