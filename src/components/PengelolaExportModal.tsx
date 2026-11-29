import { X } from 'lucide-react';
import {
  ItemBantuan,
  KpmRecord,
  ProposalRecord,
  ProposalSlotMap,
  ReportTemplateConfig,
  WilayahKabKota,
} from '../types/kpm';

export function PengelolaExportModal({
  pengelolaName,
  records,
  onClose,
}: {
  pengelolaName: string;
  records: KpmRecord[];
  allRecords: KpmRecord[];
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  wilayahList: WilayahKabKota[];
  reportTemplate?: ReportTemplateConfig;
  proposalSlotMap?: ProposalSlotMap;
  onClose: () => void;
}) {
  const count = records.filter(
    (r) => (r.pengelola || '').trim().toLowerCase() === pengelolaName.trim().toLowerCase()
  ).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">Unduh KPM — {pengelolaName}</h3>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-2 text-xs text-slate-600">
          Total {count} KPM terdata atas nama pengelola ini. Gunakan menu Download untuk ekspor PDF/Excel lengkap.
        </p>
        <div className="mt-4 flex justify-end">
          <button type="button" onClick={onClose} className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white">
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
