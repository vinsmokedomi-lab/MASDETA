import { ArrowLeft } from 'lucide-react';
import {
  ItemBantuan,
  KpmRecord,
  ProposalDestinationType,
  ProposalRabMap,
  ProposalRecord,
  ProposalSlotMap,
  ProposalStyleUsageRecord,
  WilayahKabKota,
} from '../types/kpm';

export function ProposalBuilderView({
  proposals,
  backLabel = 'Kembali',
  onBack,
}: {
  proposals: ProposalRecord[];
  records: KpmRecord[];
  items: ItemBantuan[];
  wilayahList: WilayahKabKota[];
  proposalSlotMap?: ProposalSlotMap;
  savedRabMap?: ProposalRabMap;
  styleHistory?: ProposalStyleUsageRecord[];
  initialProposalId?: string | null;
  backLabel?: string;
  schemaMissingNotice?: boolean;
  canUpdate?: boolean;
  onBack: () => void;
  onOpenRabForProposal?: (proposalId: string) => void;
  onRecordStyleUsage?: (params: {
    styleId: number;
    proposalId: string;
    namaProposal: string;
    tahun: string;
    jenisTujuan: ProposalDestinationType;
  }) => Promise<void> | void;
  onDeleteStyleUsage?: (id: string) => Promise<void> | void;
}) {
  return (
    <div className="min-h-screen bg-slate-50 p-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>{backLabel}</span>
      </button>
      <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-bold text-slate-900">Generator Dokumen Proposal</h2>
        <p className="mt-1 text-xs text-slate-500">{proposals.length} proposal tersedia.</p>
      </div>
    </div>
  );
}
