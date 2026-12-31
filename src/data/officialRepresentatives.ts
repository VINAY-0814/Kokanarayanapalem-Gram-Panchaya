import type { OfficialRepresentative, VillageMeta, Ward } from '../types/portal';

export const VILLAGE_LOCATION = {
  village: 'Kokanarayanapalem',
  villageTe: 'కొకనారాయణపాలెం',
  mandal: 'Guduru Mandal',
  mandalTe: 'గూడూరు మండలం',
  district: 'Krishna District',
  districtTe: 'కృష్ణా జిల్లా',
  state: 'Andhra Pradesh',
  stateTe: 'ఆంధ్రప్రదేశ్',
} as const;

export const OFFICIAL_SARPANCH: OfficialRepresentative = {
  id: 'rep-sarpanch',
  fullName: 'Smt. Veernala Adhi Lakshmi',
  fullNameTe: 'శ్రీమతి వీర్నాల ఆదిలక్ష్మి గారు',
  designation: 'Sarpanch, Kokanarayanapalem Gram Panchayat',
  designationTe: 'సర్పంచ్, కొకనారాయణపాలెం గ్రామ పంచాయతీ',
  wardNumber: 0,
  photoURL: '/assets/representatives/sarpanch.png',
  role: 'sarpanch',
  village: VILLAGE_LOCATION.village,
  mandal: VILLAGE_LOCATION.mandal,
  district: VILLAGE_LOCATION.district,
  state: VILLAGE_LOCATION.state,
  isActive: true,
  publicOfficePhone: '',
};

export const OFFICIAL_WARD_MEMBERS: OfficialRepresentative[] = [
  {
    id: 'rep-ward-1',
    fullName: 'Dasari Kameswari',
    fullNameTe: 'దాసరి కామేశ్వరి',
    designation: 'Ward 1 Member',
    designationTe: '1వ వార్డు సభ్యులు',
    wardNumber: 1,
    photoURL: '/assets/representatives/ward-1.png',
    role: 'ward_member',
    village: VILLAGE_LOCATION.village,
    mandal: VILLAGE_LOCATION.mandal,
    district: VILLAGE_LOCATION.district,
    state: VILLAGE_LOCATION.state,
    isActive: true,
    publicOfficePhone: '',
  },
  {
    id: 'rep-ward-2',
    fullName: 'Veernala Nancharaya',
    fullNameTe: 'వీర్నాల నాంచారయ్య',
    designation: 'Ward 2 Member',
    designationTe: '2వ వార్డు సభ్యులు',
    wardNumber: 2,
    photoURL: '/assets/representatives/ward-2.png',
    role: 'ward_member',
    village: VILLAGE_LOCATION.village,
    mandal: VILLAGE_LOCATION.mandal,
    district: VILLAGE_LOCATION.district,
    state: VILLAGE_LOCATION.state,
    isActive: true,
    publicOfficePhone: '',
  },
  {
    id: 'rep-ward-3',
    fullName: 'Kitikila Sitamahalakshmi',
    fullNameTe: 'కిటికిల సీతామహాలక్ష్మి',
    designation: 'Ward 3 Member',
    designationTe: '3వ వార్డు సభ్యులు',
    wardNumber: 3,
    photoURL: '/assets/representatives/ward-3.png',
    role: 'ward_member',
    village: VILLAGE_LOCATION.village,
    mandal: VILLAGE_LOCATION.mandal,
    district: VILLAGE_LOCATION.district,
    state: VILLAGE_LOCATION.state,
    isActive: true,
    publicOfficePhone: '',
  },
  {
    id: 'rep-ward-4',
    fullName: 'Pulli Savitri',
    fullNameTe: 'పుల్లి సావిత్రి',
    designation: 'Ward 4 Member',
    designationTe: '4వ వార్డు సభ్యులు',
    wardNumber: 4,
    photoURL: '/assets/representatives/ward-4.png',
    role: 'ward_member',
    village: VILLAGE_LOCATION.village,
    mandal: VILLAGE_LOCATION.mandal,
    district: VILLAGE_LOCATION.district,
    state: VILLAGE_LOCATION.state,
    isActive: true,
    publicOfficePhone: '',
  },
  {
    id: 'rep-ward-5',
    fullName: 'Yarramsetty Lokesh',
    fullNameTe: 'యర్రంశెట్టి లోకేష్',
    designation: 'Ward 5 Member',
    designationTe: '5వ వార్డు సభ్యులు',
    wardNumber: 5,
    photoURL: '/assets/representatives/ward-5.png',
    role: 'ward_member',
    village: VILLAGE_LOCATION.village,
    mandal: VILLAGE_LOCATION.mandal,
    district: VILLAGE_LOCATION.district,
    state: VILLAGE_LOCATION.state,
    isActive: true,
    publicOfficePhone: '',
  },
  {
    id: 'rep-ward-6',
    fullName: 'Motturi Posha Rani',
    fullNameTe: 'మొట్టూరి పోషా రాణి',
    designation: 'Ward 6 Member',
    designationTe: '6వ వార్డు సభ్యులు',
    wardNumber: 6,
    photoURL: '/assets/representatives/ward-6.png',
    role: 'ward_member',
    village: VILLAGE_LOCATION.village,
    mandal: VILLAGE_LOCATION.mandal,
    district: VILLAGE_LOCATION.district,
    state: VILLAGE_LOCATION.state,
    isActive: true,
    publicOfficePhone: '',
  },
  {
    id: 'rep-ward-7',
    fullName: 'Chittibomma Nagarjuna',
    fullNameTe: 'చిట్టిబొమ్మ నాగార్జున',
    designation: 'Ward 7 Member',
    designationTe: '7వ వార్డు సభ్యులు',
    wardNumber: 7,
    photoURL: '/assets/representatives/ward-7.png',
    role: 'ward_member',
    village: VILLAGE_LOCATION.village,
    mandal: VILLAGE_LOCATION.mandal,
    district: VILLAGE_LOCATION.district,
    state: VILLAGE_LOCATION.state,
    isActive: true,
    publicOfficePhone: '',
  },
  {
    id: 'rep-ward-8',
    fullName: 'Veernala Sirisha',
    fullNameTe: 'వీర్నాల శిరీష',
    designation: 'Ward 8 Member',
    designationTe: '8వ వార్డు సభ్యులు',
    wardNumber: 8,
    photoURL: '/assets/representatives/ward-8.png',
    role: 'ward_member',
    village: VILLAGE_LOCATION.village,
    mandal: VILLAGE_LOCATION.mandal,
    district: VILLAGE_LOCATION.district,
    state: VILLAGE_LOCATION.state,
    isActive: true,
    publicOfficePhone: '',
  },
];

export const OFFICIAL_REPRESENTATIVES: OfficialRepresentative[] = [
  OFFICIAL_SARPANCH,
  ...OFFICIAL_WARD_MEMBERS,
];

export function getOfficialSarpanch(
  reps?: OfficialRepresentative[]
): OfficialRepresentative {
  if (reps && reps.length > 0) {
    const found = reps.find((r) => r.id === 'rep-sarpanch' || r.role === 'sarpanch');
    if (found) return { ...OFFICIAL_SARPANCH, ...found };
  }
  return OFFICIAL_SARPANCH;
}

export function getOfficialWardMember(
  wardNumber: number,
  reps?: OfficialRepresentative[]
): OfficialRepresentative | undefined {
  const num = Number(wardNumber);
  if (num < 1 || num > 8) return undefined;
  const fallback = OFFICIAL_WARD_MEMBERS.find((r) => r.wardNumber === num);
  if (reps && reps.length > 0) {
    const found = reps.find(
      (r) => r.id === `rep-ward-${num}` || (r.role === 'ward_member' && Number(r.wardNumber) === num)
    );
    if (found && fallback) return { ...fallback, ...found };
    if (found) return found;
  }
  return fallback;
}

export function getRepresentativePhotoUrl(
  wardNumber: number,
  reps?: OfficialRepresentative[]
): string {
  if (wardNumber === 0) return getOfficialSarpanch(reps).photoURL;
  return getOfficialWardMember(wardNumber, reps)?.photoURL || `/assets/representatives/ward-${wardNumber}.png`;
}

export function mergeRepresentativesWithDefaults(
  liveReps: OfficialRepresentative[]
): OfficialRepresentative[] {
  const byId = new Map<string, OfficialRepresentative>();
  for (const r of liveReps) {
    if (r?.id) byId.set(r.id, r);
  }
  return OFFICIAL_REPRESENTATIVES.map((base) => {
    const override = byId.get(base.id);
    if (!override) return base;
    return {
      ...base,
      ...override,
      photoURL: override.photoURL || base.photoURL,
      fullName: override.fullName || base.fullName,
      fullNameTe: override.fullNameTe || base.fullNameTe,
      designation: override.designation || base.designation,
      designationTe: override.designationTe || base.designationTe,
      wardNumber: base.wardNumber,
      role: base.role,
    };
  });
}

export function applyOfficialsToWards(
  wards: Ward[],
  reps?: OfficialRepresentative[]
): Ward[] {
  return wards.map((w) => {
    const rep = getOfficialWardMember(w.id, reps);
    if (!rep) return w;
    const isOldFakePhone = /^98480-1100\d$/.test((w.phone || '').trim());
    return {
      ...w,
      member: rep.fullName,
      memberTe: rep.fullNameTe,
      photoURL: rep.photoURL,
      phone: isOldFakePhone ? rep.publicOfficePhone || '' : (w.phone || rep.publicOfficePhone || ''),
    };
  });
}

export function applyOfficialToMeta(
  meta: VillageMeta,
  reps?: OfficialRepresentative[]
): VillageMeta {
  const s = getOfficialSarpanch(reps);
  const isOldFakePhone = /^98480-1100\d$/.test((meta.sarpanch.phone || '').trim());
  return {
    ...meta,
    sarpanch: {
      ...meta.sarpanch,
      name: s.fullName,
      nameTe: s.fullNameTe,
      photoURL: s.photoURL,
      phone: isOldFakePhone ? s.publicOfficePhone || '' : (meta.sarpanch.phone || s.publicOfficePhone || ''),
    },
  };
}
