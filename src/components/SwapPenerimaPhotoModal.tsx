import { useState } from 'react';
import { X } from 'lucide-react';
import {
  ItemBantuan,
  KpmRecord,
  ProposalRecord,
  ProposalSlotMap,
  SingleDocumentKey,
  WilayahKabKota,
} from '../types/kpm';

export function SwapPenerimaPhotoModal({
  open,
  sourceRecord,
  initialCategory = 'penerima',
  allRecords,
  onClose,
  onConfirmSwap,
}: {
  open: boolean;
  sourceRecord: KpmRecord;
  initialCategory?: SingleDocumentKey;
  allRecords: KpmRecord[];
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  wilayahList: WilayahKabKota[];
  proposalSlotMap?: ProposalSlotMap;
  onClose: () => void;
  onConfirmSwap: (
    sourceId: string,
    targetId: string,
    category?: SingleDocumentKey
  ) => Promise<boolean | void>;
}) {
  const [targetId, setTargetId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const candidates = allRecords.filter((r) => r.id !== sourceRecord.id);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            Tukar Foto ({initialCategory}) — {sourceRecord.nama}
          </h3>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <select
          value={targetId}
          onChange={(e) => setTargetId(e.target.value)}
          className="mt-3 min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-800"
        >
          <option value="">-- Pilih KPM Tujuan --</option>
          {candidates.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nama} ({c.proposal || 'Database'})
            </option>
          ))}
        </select>

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700">
            Batal
          </button>
          <button
            type="button"
            disabled={!targetId || submitting}
            onClick={async () => {
              if (!targetId) return;
              setSubmitting(true);
              try {
                await onConfirmSwap(sourceRecord.id, targetId, initialCategory);
                onClose();
              } finally {
                setSubmitting(false);
              }
            }}
            className="rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white disabled:opacity-50"
          >
            Tukar Foto
          </button>
        </div>
      </div>
    </div>
  );
}
