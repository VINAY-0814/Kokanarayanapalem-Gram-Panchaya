import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Calendar, Package, Plus } from 'lucide-react';
import type { Lang } from '../types/portal';
import type {
  TempleCommitteeMeeting,
  TempleId,
  TempleInventoryItem,
} from '../types/temple';
import type { SmartUserProfile } from '../lib/firestoreService';
import {
  saveTempleCommitteeMeeting,
  saveTempleInventoryItem,
  subscribeTempleCommitteeMeetings,
  subscribeTempleInventory,
} from '../lib/templeStore';
import { Modal } from './Modal';

interface TempleInventoryPanelProps {
  lang: Lang;
  templeId: TempleId;
  templeName: string;
  actor: SmartUserProfile | null;
  canManage: boolean;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

const INV_CATEGORIES: TempleInventoryItem['category'][] = [
  'Pooja Materials',
  'Lamps & Oil',
  'Cleaning Supplies',
  'Utensils & Vessels',
  'Festival Decor',
  'Annadanam Provisions',
  'Other',
];

export function TempleInventoryPanel({
  lang,
  templeId,
  templeName,
  actor,
  canManage,
  onToast,
}: TempleInventoryPanelProps) {
  const isTe = lang === 'te';
  const [items, setItems] = useState<TempleInventoryItem[]>([]);
  const [meetings, setMeetings] = useState<TempleCommitteeMeeting[]>([]);

  // Inventory form modal
  const [invOpen, setInvOpen] = useState(false);
  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<TempleInventoryItem['category']>('Pooja Materials');
  const [quantity, setQuantity] = useState(0);
  const [unit, setUnit] = useState('kg');
  const [reorderLevel, setReorderLevel] = useState(0);
  const [notes, setNotes] = useState('');

  // Meeting form modal
  const [mtgOpen, setMtgOpen] = useState(false);
  const [mtgDate, setMtgDate] = useState(new Date().toISOString().slice(0, 10));
  const [mtgTitle, setMtgTitle] = useState('');
  const [mtgAttendees, setMtgAttendees] = useState('');
  const [mtgDecisions, setMtgDecisions] = useState('');

  useEffect(() => {
    const u1 = subscribeTempleInventory(templeId, setItems);
    const u2 = subscribeTempleCommitteeMeetings(templeId, setMeetings);
    return () => {
      u1();
      u2();
    };
  }, [templeId]);

  const handleSaveItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    try {
      await saveTempleInventoryItem(
        {
          id: editId,
          templeId,
          name,
          category,
          quantity: Number(quantity) || 0,
          unit,
          reorderLevel: Number(reorderLevel) || 0,
          lastRestockedDate: new Date().toISOString().slice(0, 10),
          notes,
        },
        actor
      );
      setInvOpen(false);
      setEditId(undefined);
      setName('');
      setQuantity(0);
      setReorderLevel(0);
      setNotes('');
      onToast(isTe ? 'ఆలయ సామగ్రి వివరాలు సేవ్ అయ్యాయి!' : 'Inventory item saved!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save item.', 'error');
    }
  };

  const handleSaveMeeting = async (e: FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    try {
      await saveTempleCommitteeMeeting(
        {
          templeId,
          date: mtgDate,
          title: mtgTitle,
          attendees: mtgAttendees,
          decisions: mtgDecisions,
        },
        actor
      );
      setMtgOpen(false);
      setMtgTitle('');
      setMtgAttendees('');
      setMtgDecisions('');
      onToast(isTe ? 'కమిటీ సమావేశ నివేదిక నమోదైంది!' : 'Committee meeting recorded!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save meeting.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {/* Temple Inventory & Stock Register */}
      <section className="bg-white rounded-2xl border border-[#DFE3D5] overflow-hidden">
        <div className="px-5 py-4 bg-[#FAF9F3] border-b border-[#DFE3D5] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-sm sm:text-base text-[#162E21] flex items-center gap-2">
              <Package className="w-4 h-4 text-[#1B6B3A]" />
              <span>{isTe ? `${templeName} — పూజా & ఆలయ సామగ్రి నిల్వ` : `${templeName} — Inventory & Pooja Stock`}</span>
            </h3>
            <p className="text-[11px] text-[#667B70] mt-0.5">
              {isTe
                ? 'ప్రతి ఆలయ సామగ్రి నిల్వ పూర్తిగా ప్రత్యేకంగా నిర్వహించబడుతుంది.'
                : 'Stock register isolated strictly to this temple.'}
            </p>
          </div>
          {canManage && actor && (
            <button
              type="button"
              onClick={() => {
                setEditId(undefined);
                setName('');
                setQuantity(0);
                setReorderLevel(0);
                setNotes('');
                setInvOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1B6B3A] text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isTe ? 'సామగ్రి జోడించండి' : 'Add Stock Item'}</span>
            </button>
          )}
        </div>

        {items.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#667B70]">
            {isTe ? 'రికార్డులు అందుబాటులో లేవు.' : 'No records available.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#FAF9F3] text-[#455B50] border-b border-[#DFE3D5]">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">{isTe ? 'వస్తువు' : 'Item'}</th>
                  <th className="px-4 py-2.5 font-semibold">{isTe ? 'వర్గం' : 'Category'}</th>
                  <th className="px-4 py-2.5 font-semibold">{isTe ? 'నిల్వ' : 'Stock'}</th>
                  <th className="px-4 py-2.5 font-semibold">{isTe ? 'చివరి నవీకరణ' : 'Restocked'}</th>
                  {canManage && <th className="px-4 py-2.5 font-semibold text-right">{isTe ? 'చర్య' : 'Action'}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBEEE4]">
                {items.map((item) => {
                  const low = item.reorderLevel > 0 && item.quantity <= item.reorderLevel;
                  return (
                    <tr key={item.id} className="hover:bg-[#FAF9F3]/60">
                      <td className="px-4 py-3 font-bold text-[#162E21]">
                        {item.name}
                        {item.notes && <div className="text-[11px] font-normal text-[#667B70]">{item.notes}</div>}
                      </td>
                      <td className="px-4 py-3 text-[#455B50]">{item.category}</td>
                      <td className="px-4 py-3 font-bold">
                        <span className={low ? 'text-[#A62B22] inline-flex items-center gap-1' : 'text-[#1B6B3A]'}>
                          {low && <AlertTriangle className="w-3.5 h-3.5" />}
                          {item.quantity} {item.unit}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[#667B70] font-mono">{item.lastRestockedDate}</td>
                      {canManage && (
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setEditId(item.id);
                              setName(item.name);
                              setCategory(item.category);
                              setQuantity(item.quantity);
                              setUnit(item.unit);
                              setReorderLevel(item.reorderLevel);
                              setNotes(item.notes || '');
                              setInvOpen(true);
                            }}
                            className="px-2.5 py-1 rounded border border-[#DFE3D5] font-semibold cursor-pointer"
                          >
                            {isTe ? 'మార్చు' : 'Update'}
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Committee Meeting Records */}
      <section className="bg-white rounded-2xl border border-[#DFE3D5] overflow-hidden">
        <div className="px-5 py-4 bg-[#FAF9F3] border-b border-[#DFE3D5] flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-bold text-sm sm:text-base text-[#162E21] flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#D97724]" />
            <span>{isTe ? 'ఆలయ కమిటీ సమావేశ నివేదికలు' : 'Committee Meeting Records'}</span>
          </h3>
          {canManage && actor && (
            <button
              type="button"
              onClick={() => setMtgOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D97724] text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isTe ? 'సమావేశం నమోదు' : 'Record Meeting'}</span>
            </button>
          )}
        </div>

        {meetings.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#667B70]">
            {isTe ? 'రికార్డులు అందుబాటులో లేవు.' : 'No records available.'}
          </div>
        ) : (
          <div className="divide-y divide-[#EBEEE4]">
            {meetings.map((m) => (
              <div key={m.id} className="p-4 text-xs space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-sm text-[#162E21]">{m.title}</span>
                  <span className="font-mono text-[#667B70]">{m.date}</span>
                </div>
                <div className="text-[#455B50]">
                  <strong>{isTe ? 'హాజరైనవారు:' : 'Attendees:'}</strong> {m.attendees}
                </div>
                <p className="text-[#162E21] leading-relaxed">
                  <strong>{isTe ? 'తీర్మానాలు:' : 'Decisions:'}</strong> {m.decisions}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Inventory Modal */}
      <Modal
        open={invOpen}
        onClose={() => setInvOpen(false)}
        title={editId ? (isTe ? 'సామగ్రి నిల్వ నవీకరణ' : 'Update Stock Item') : (isTe ? 'కొత్త సామగ్రి' : 'Add Inventory Item')}
      >
        <form onSubmit={handleSaveItem} className="space-y-3 text-xs sm:text-sm">
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder={isTe ? 'వస్తువు పేరు (ఉదా: కర్పూరం / దీపపు నూనె) *' : 'Item name *'} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <select value={category} onChange={(e) => setCategory(e.target.value as TempleInventoryItem['category'])} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]">
            {INV_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <div className="grid grid-cols-3 gap-2">
            <input required type="number" min={0} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} placeholder="Qty" className="px-3 py-2 rounded-lg border border-[#DFE3D5]" />
            <input required value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="Unit (kg/L/pcs)" className="px-3 py-2 rounded-lg border border-[#DFE3D5]" />
            <input type="number" min={0} value={reorderLevel} onChange={(e) => setReorderLevel(Number(e.target.value))} placeholder="Min alert" className="px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          </div>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={isTe ? 'గమనిక (ఐచ్ఛికం)' : 'Notes (optional)'} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setInvOpen(false)} className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer">{isTe ? 'రద్దు' : 'Cancel'}</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#1B6B3A] text-white text-xs font-bold cursor-pointer">{isTe ? 'సేవ్ చేయండి' : 'Save'}</button>
          </div>
        </form>
      </Modal>

      {/* Committee Meeting Modal */}
      <Modal
        open={mtgOpen}
        onClose={() => setMtgOpen(false)}
        title={isTe ? 'ఆలయ కమిటీ సమావేశ నమోదు' : 'Record Committee Meeting'}
      >
        <form onSubmit={handleSaveMeeting} className="space-y-3 text-xs sm:text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input required value={mtgTitle} onChange={(e) => setMtgTitle(e.target.value)} placeholder={isTe ? 'సమావేశ శీర్షిక *' : 'Meeting title *'} className="px-3 py-2 rounded-lg border border-[#DFE3D5]" />
            <input required type="date" value={mtgDate} onChange={(e) => setMtgDate(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          </div>
          <input required value={mtgAttendees} onChange={(e) => setMtgAttendees(e.target.value)} placeholder={isTe ? 'హాజరైన సభ్యులు *' : 'Attendees *'} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <textarea required rows={3} value={mtgDecisions} onChange={(e) => setMtgDecisions(e.target.value)} placeholder={isTe ? 'తీసుకున్న తీర్మానాలు *' : 'Key decisions taken *'} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setMtgOpen(false)} className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer">{isTe ? 'రద్దు' : 'Cancel'}</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#D97724] text-white text-xs font-bold cursor-pointer">{isTe ? 'నమోదు చేయండి' : 'Save Meeting'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
