import {
  ItemBantuan,
  KpmRecord,
  PengelolaProfile,
  ProposalRecord,
  ProposalSlotMap,
  ReportTemplateConfig,
  WilayahKabKota,
} from '../types/kpm';

export function DownloadStandalonePanel({
  records,
}: {
  records: KpmRecord[];
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  pengelolaList: PengelolaProfile[];
  wilayahList: WilayahKabKota[];
  reportTemplate?: ReportTemplateConfig;
  proposalSlotMap?: ProposalSlotMap;
}) {
  const pendingCount = records.filter((r) => r.validasi === 'pending').length;
  const rejectedCount = records.filter((r) => r.validasi === 'rejected').length;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="text-sm font-bold text-slate-900">Unduh Database KPM &amp; Arsip Ditolak</h2>
      <p className="mt-1 text-xs text-slate-500">
        Database KPM: {pendingCount} KPM · Arsip Berkas Ditolak: {rejectedCount} KPM.
      </p>
    </div>
  );
}
