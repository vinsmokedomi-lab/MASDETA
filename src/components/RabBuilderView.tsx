import { ArrowLeft } from 'lucide-react';
import {
  ItemBantuan,
  KpmRecord,
  ProposalRabMap,
  ProposalRecord,
  SavedProposalRabConfig,
} from '../types/kpm';

export function RabBuilderView({
  proposals,
  onBack,
}: {
  proposals: ProposalRecord[];
  records: KpmRecord[];
  items: ItemBantuan[];
  initialProposalId?: string | null;
  savedRabMap?: ProposalRabMap;
  canUpdate?: boolean;
  returnToProposalBuilder?: boolean;
  onSaveProposalRab?: (config: SavedProposalRabConfig) => Promise<void> | void;
  onReturnToProposalBuilder?: (proposalId: string) => void;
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
        <h2 className="text-sm font-bold text-slate-900">Kalkulator RAB Proposal</h2>
        <p className="mt-1 text-xs text-slate-500">{proposals.length} proposal tersedia.</p>
      </div>
    </div>
  );
}
