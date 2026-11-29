import { ArrowLeft } from 'lucide-react';
import {
  ItemBantuan,
  KpmDocumentFile,
  KpmRecord,
  ProposalRecord,
  ProposalReportMetaEntry,
  ProposalReportMetaMap,
  ProposalSlotMap,
  ReportTemplateConfig,
  WilayahKabKota,
} from '../types/kpm';

export function MenuLaporanView({
  proposals,
  onBack,
}: {
  selectedYear?: string;
  proposals: ProposalRecord[];
  records: KpmRecord[];
  items: ItemBantuan[];
  wilayahList: WilayahKabKota[];
  proposalSlotMap?: ProposalSlotMap;
  reportTemplate?: ReportTemplateConfig;
  proposalReportMetaMap?: ProposalReportMetaMap;
  canUpdate?: boolean;
  onSaveProposalReportMeta?: (
    proposalId: string,
    patch: Partial<ProposalReportMetaEntry>
  ) => void;
  onSelectKpm?: (rec: KpmRecord) => void;
  onPreviewDocument?: (file: KpmDocumentFile, title: string) => void;
  onBack: () => void;
}) {
  return (
    <div className="min-h-screen bg-slate-50 p-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Kembali</span>
      </button>
      <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-bold text-slate-900">Laporan Dokumentasi Foto</h2>
        <p className="mt-1 text-xs text-slate-500">{proposals.length} proposal tersedia.</p>
      </div>
    </div>
  );
}
