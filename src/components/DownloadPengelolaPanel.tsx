import {
  ItemBantuan,
  KpmRecord,
  PengelolaBookingItem,
  PengelolaProfile,
  ProposalRecord,
  ProposalSlotMap,
  ReportTemplateConfig,
  WilayahKabKota,
} from '../types/kpm';

export function DownloadPengelolaPanel({
  records,
  pengelolaList,
}: {
  records: KpmRecord[];
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  pengelolaList: PengelolaProfile[];
  wilayahList: WilayahKabKota[];
  reportTemplate?: ReportTemplateConfig;
  proposalSlotMap?: ProposalSlotMap;
  pengelolaBookings?: PengelolaBookingItem[];
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="text-sm font-bold text-slate-900">Rekap KPM per Pengelola</h2>
      <p className="mt-1 text-xs text-slate-500">
        Terdapat {pengelolaList.length} pengelola dan {records.length} data KPM.
      </p>
    </div>
  );
}
