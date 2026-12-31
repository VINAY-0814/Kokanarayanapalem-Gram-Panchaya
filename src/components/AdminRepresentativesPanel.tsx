import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Edit3,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Upload,
  UserCheck,
  UserX,
} from 'lucide-react';
import type {
  Lang,
  OfficialRepresentative,
  RepresentativePrivateContact,
} from '../types/portal';
import type { SmartUserProfile } from '../lib/firestoreService';
import {
  fetchAllRepresentativesPrivate,
  saveRepresentativePrivateContact,
  saveRepresentativeToFirestore,
  seedOfficialRepresentativesToFirestore,
} from '../lib/villageStore';
import { uploadMediaFile } from '../lib/smartApi';
import { getWardColor } from '../utils/portalHelpers';
import { OFFICIAL_REPRESENTATIVES } from '../data/officialRepresentatives';
import { RepresentativeAvatar } from './RepresentativeAvatar';
import { Modal } from './Modal';

interface AdminRepresentativesPanelProps {
  lang: Lang;
  representatives: OfficialRepresentative[];
  user: SmartUserProfile | null;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

export function AdminRepresentativesPanel({
  lang,
  representatives,
  user,
  onToast,
}: AdminRepresentativesPanelProps) {
  const isTe = lang === 'te';
  const isAdmin = Boolean(user?.role === 'admin');
  const canViewPrivate = Boolean(user && ['admin', 'sarpanch', 'secretary'].includes(user.role));

  const [privateMap, setPrivateMap] = useState<Map<string, RepresentativePrivateContact>>(new Map());
  const [seeding, setSeeding] = useState(false);
  const [editing, setEditing] = useState<OfficialRepresentative | null>(null);
  const [saving, setSaving] = useState(false);

  // Edit form state
  const [photoURL, setPhotoURL] = useState('');
  const [linkedUid, setLinkedUid] = useState('');
  const [publicOfficePhone, setPublicOfficePhone] = useState('');
  const [verifiedPhone, setVerifiedPhone] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const list = representatives.length >= 9 ? representatives : OFFICIAL_REPRESENTATIVES;

  useEffect(() => {
    if (!canViewPrivate) return;
    fetchAllRepresentativesPrivate()
      .then(setPrivateMap)
      .catch(() => undefined);
  }, [canViewPrivate]);

  const openEditor = (rep: OfficialRepresentative) => {
    const priv = privateMap.get(rep.id);
    setEditing(rep);
    setPhotoURL(rep.photoURL || '');
    setLinkedUid(rep.linkedUid || '');
    setPublicOfficePhone(rep.publicOfficePhone || '');
    setVerifiedPhone(priv?.verifiedPhone || '');
    setVerifiedEmail(priv?.verifiedEmail || '');
    setNotes(priv?.notes || '');
    setIsActive(rep.isActive !== false);
  };

  const handlePhotoUpload = async (file: File | null) => {
    if (!file || !editing) return;
    if (!file.type.startsWith('image/')) {
      onToast(isTe ? 'దయచేసి చిత్రం (JPG/PNG) ఎంచుకోండి.' : 'Please choose a JPG/PNG image.', 'error');
      return;
    }
    setUploadingPhoto(true);
    try {
      const uploaded = await uploadMediaFile(file, file.name, 'image');
      setPhotoURL(uploaded.url);
      onToast(isTe ? 'అధికారిక ఫోటో అప్‌లోడ్ అయింది!' : 'Official portrait uploaded!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Photo upload failed', 'error');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing || !isAdmin) return;

    const cleanPublicPhone = publicOfficePhone.trim();
    if (cleanPublicPhone && !/^[0-9+\-\s]{8,20}$/.test(cleanPublicPhone)) {
      onToast(
        isTe ? 'సరైన పబ్లిక్ ఆఫీస్ ఫోన్ నంబర్ ఇవ్వండి.' : 'Enter a valid office phone number (or leave blank).',
        'error'
      );
      return;
    }

    const updated: OfficialRepresentative = {
      ...editing,
      photoURL: photoURL.trim() || editing.photoURL,
      linkedUid: linkedUid.trim(),
      publicOfficePhone: cleanPublicPhone,
      isActive,
    };

    setSaving(true);
    try {
      await saveRepresentativeToFirestore(updated);
      await saveRepresentativePrivateContact({
        id: editing.id,
        verifiedPhone: verifiedPhone.trim(),
        verifiedEmail: verifiedEmail.trim(),
        notes: notes.trim(),
      });
      const nextMap = new Map(privateMap);
      nextMap.set(editing.id, {
        id: editing.id,
        verifiedPhone: verifiedPhone.trim(),
        verifiedEmail: verifiedEmail.trim(),
        notes: notes.trim(),
      });
      setPrivateMap(nextMap);
      onToast(
        isTe
          ? `${editing.fullNameTe} వివరాలు సేవ్ చేయబడ్డాయి!`
          : `Saved official profile for ${editing.fullName}!`,
        'success'
      );
      setEditing(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSeedDirectory = async () => {
    if (!user || user.role !== 'admin') return;
    setSeeding(true);
    try {
      const count = await seedOfficialRepresentativesToFirestore();
      onToast(
        isTe
          ? `${count} మంది అధికారిక ప్రజాప్రతినిధులు Firestore లో సేవ్ అయ్యారు!`
          : `Synced ${count} official representatives to Firestore!`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Sync failed', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const handleQuickToggleActive = async (rep: OfficialRepresentative) => {
    if (!isAdmin) return;
    const next: OfficialRepresentative = { ...rep, isActive: !rep.isActive };
    try {
      await saveRepresentativeToFirestore(next);
      onToast(
        isTe
          ? `${rep.fullNameTe} ఖాతా స్థితి అప్‌డేట్ చేయబడింది.`
          : `${rep.fullName} marked ${next.isActive ? 'Active' : 'Inactive'}.`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to update status', 'error');
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-[#DFE3D5] p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-extrabold text-[#162E21] flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#1B6B3A]" />
            <span>
              {isTe
                ? 'అధికారిక ప్రజాప్రతినిధుల నిర్వహణ (9 స్థానాలు)'
                : 'Official Representatives Management (Sarpanch + 8 Wards)'}
            </span>
          </h3>
          <p className="text-xs text-[#455B50] mt-1">
            {isTe
              ? 'అధికారిక ఫోటోలు, ధృవీకరించిన సంప్రదింపు వివరాలు (ప్రైవేట్‌లో రక్షించబడినవి), UID లింకింగ్ & ఖాతా స్థితి నిర్వహణ — అడ్మిన్ మాత్రమే మార్చగలరు.'
              : 'Manage official portraits, private verified contact details, account UID links, and active status. Protected by admin-only Firestore rules.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user?.role === 'admin' && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedDirectory}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1B6B3A] hover:bg-[#14532D] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
            >
              {seeding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              <span>{isTe ? 'Firestore కు సింక్ చేయండి' : 'Sync 9 Officials to Firestore'}</span>
            </button>
          )}
          {!isAdmin && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFF6EC] border border-[#F0CFA6] text-[#9A3412] text-[11px] font-bold">
              <Lock className="w-3 h-3" />
              <span>{isTe ? 'అడ్మిన్ మాత్రమే సవరించగలరు' : 'Admin-only edit'}</span>
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {list.map((rep) => {
          const isSarpanch = rep.role === 'sarpanch';
          const color = isSarpanch ? '#D97724' : getWardColor(rep.wardNumber);
          const priv = privateMap.get(rep.id);
          return (
            <div
              key={rep.id}
              className={`rounded-2xl border p-4 flex flex-col gap-3 ${
                isSarpanch ? 'bg-[#FFFDF5] border-[#D97724]/50' : 'bg-[#FAF9F3] border-[#DFE3D5]'
              }`}
            >
              <div className="flex items-start gap-3">
                <RepresentativeAvatar
                  src={rep.photoURL}
                  name={rep.fullName}
                  size="lg"
                  ringColor={color}
                />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="text-[10px] font-extrabold px-2 py-0.5 rounded-full text-white"
                      style={{ backgroundColor: color }}
                    >
                      {isSarpanch
                        ? isTe
                          ? 'సర్పంచ్'
                          : 'Sarpanch'
                        : isTe
                          ? `వార్డు ${rep.wardNumber}`
                          : `Ward ${rep.wardNumber}`}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        rep.isActive
                          ? 'bg-[#EFF5EA] text-[#1B6B3A]'
                          : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {rep.isActive ? (isTe ? 'యాక్టివ్' : 'Active') : isTe ? 'నిష్క్రియం' : 'Inactive'}
                    </span>
                  </div>
                  <div className="text-sm font-extrabold text-[#162E21] leading-snug">
                    {isTe ? rep.fullNameTe : rep.fullName}
                  </div>
                  <div className="text-[11px] text-[#5A6F64]">
                    {isTe ? rep.fullName : rep.fullNameTe}
                  </div>
                </div>
              </div>

              <div className="text-[11px] text-[#455B50] space-y-1 bg-white rounded-xl border border-[#E5E8DC] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#667B70]">{isTe ? 'పబ్లిక్ ఆఫీస్ ఫోన్:' : 'Public Office Phone:'}</span>
                  <span className="font-semibold text-[#162E21]">
                    {rep.publicOfficePhone || (isTe ? 'నమోదు కాలేదు' : 'Not set')}
                  </span>
                </div>
                {canViewPrivate && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#667B70]">{isTe ? 'ప్రైవేట్ ఫోన్:' : 'Private Verified:'}</span>
                    <span className="font-semibold text-[#162E21]">
                      {priv?.verifiedPhone || (isTe ? 'నమోదు కాలేదు' : 'Not set')}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#667B70]">{isTe ? 'ఖాతా UID:' : 'Linked UID:'}</span>
                  <span className="font-mono text-[10px] truncate max-w-[130px] text-[#162E21]">
                    {rep.linkedUid || '—'}
                  </span>
                </div>
              </div>

              {isAdmin && (
                <div className="flex items-center gap-2 mt-auto">
                  <button
                    type="button"
                    onClick={() => openEditor(rep)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#1B6B3A] hover:bg-[#14532D] text-white text-xs font-bold cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>{isTe ? 'సవరించండి' : 'Edit Profile'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickToggleActive(rep)}
                    title={rep.isActive ? 'Deactivate' : 'Activate'}
                    className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl border border-[#DFE3D5] bg-white hover:bg-[#FAF9F3] text-[#162E21] text-xs font-bold cursor-pointer"
                  >
                    {rep.isActive ? (
                      <UserX className="w-3.5 h-3.5 text-[#A62B22]" />
                    ) : (
                      <UserCheck className="w-3.5 h-3.5 text-[#1B6B3A]" />
                    )}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Edit Representative Modal */}
      <Modal
        open={Boolean(editing)}
        title={
          editing
            ? isTe
              ? `${editing.fullNameTe} — వివరాలు సవరించండి`
              : `Edit ${editing.fullName}`
            : ''
        }
        onClose={() => setEditing(null)}
        maxWidth="max-w-lg"
      >
        {editing && (
          <form onSubmit={handleSave} className="space-y-4 text-xs sm:text-sm">
            <div className="flex items-center gap-4 bg-[#FAF9F3] rounded-2xl border border-[#DFE3D5] p-3.5">
              <RepresentativeAvatar
                src={photoURL || editing.photoURL}
                name={editing.fullName}
                size="xl"
                ringColor={editing.role === 'sarpanch' ? '#D97724' : getWardColor(editing.wardNumber)}
              />
              <div className="space-y-2 flex-1 min-w-0">
                <div className="font-extrabold text-[#162E21]">
                  {editing.fullName}
                </div>
                <div className="text-xs text-[#455B50]">
                  {editing.fullNameTe} · {editing.designation}
                </div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#DFE3D5] hover:border-[#1B6B3A] text-xs font-bold text-[#1B6B3A] cursor-pointer">
                  {uploadingPhoto ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  <span>{isTe ? 'కొత్త ఫోటో అప్‌లోడ్ చేయండి' : 'Replace Official Photo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => handlePhotoUpload(e.target.files?.[0] || null)}
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#162E21] mb-1">
                  {isTe ? 'పబ్లిక్ ఆఫీస్ ఫోన్ (ఐచ్ఛికం)' : 'Public Office Helpline (Optional)'}
                </label>
                <input
                  type="text"
                  value={publicOfficePhone}
                  onChange={(e) => setPublicOfficePhone(e.target.value)}
                  placeholder={isTe ? 'ధృవీకరించిన నంబర్ మాత్రమే' : 'Verified public number only'}
                  className="w-full px-3 py-2 rounded-xl border border-[#DFE3D5] text-xs bg-white"
                />
                <p className="text-[10px] text-[#667B70] mt-0.5">
                  {isTe ? 'ఖాళీగా ఉంచితే హోమ్‌పేజీలో కాల్ బటన్ చూపబడదు.' : 'Leave blank to hide call button publicly.'}
                </p>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#162E21] mb-1">
                  {isTe ? 'ప్రైవేట్ ధృవీకరించిన ఫోన్' : 'Private Verified Mobile'}
                </label>
                <input
                  type="text"
                  value={verifiedPhone}
                  onChange={(e) => setVerifiedPhone(e.target.value)}
                  placeholder={isTe ? 'అధికారులకు మాత్రమే' : 'Officials only (never public)'}
                  className="w-full px-3 py-2 rounded-xl border border-[#DFE3D5] text-xs bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#162E21] mb-1">
                  {isTe ? 'ప్రైవేట్ ఇమెయిల్' : 'Private Verified Email'}
                </label>
                <input
                  type="email"
                  value={verifiedEmail}
                  onChange={(e) => setVerifiedEmail(e.target.value)}
                  placeholder="office@example"
                  className="w-full px-3 py-2 rounded-xl border border-[#DFE3D5] text-xs bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#162E21] mb-1">
                  {isTe ? 'లింక్ చేసిన Firebase UID' : 'Linked Firebase Account UID'}
                </label>
                <input
                  type="text"
                  value={linkedUid}
                  onChange={(e) => setLinkedUid(e.target.value)}
                  placeholder="User UID"
                  className="w-full px-3 py-2 rounded-xl border border-[#DFE3D5] text-xs bg-white font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#162E21] mb-1">
                {isTe ? 'అడ్మిన్ గమనికలు (ప్రైవేట్)' : 'Internal Admin Notes (Private)'}
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#DFE3D5] text-xs bg-white"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-bold text-[#162E21] cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="w-4 h-4 accent-[#1B6B3A]"
              />
              <span>
                {isTe
                  ? 'ప్రజాప్రతినిధి ఖాతా యాక్టివ్‌లో ఉంది'
                  : 'Representative account is active'}
              </span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-xl border border-[#DFE3D5] bg-white text-xs font-bold cursor-pointer"
              >
                {isTe ? 'రద్దు' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={saving || uploadingPhoto}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B6B3A] hover:bg-[#14532D] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                <span>{isTe ? 'సేవ్ చేయండి' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
