import { ArrowLeft } from 'lucide-react';
import {
  ItemBantuan,
  KpmDocumentFile,
  KpmRecord,
  ProposalRecord,
  ProposalSlotMap,
  ReportTemplateConfig,
  SingleDocumentKey,
  WilayahKabKota,
} from '../types/kpm';
import type { PhotoCaptureSource, PhotoDocCategory } from '../utils/photoUploadManager';

export function ProposalPhotoGalleryView({
  proposals,
  records,
  onBack,
}: {
  proposals: ProposalRecord[];
  records: KpmRecord[];
  items: ItemBantuan[];
  wilayahList: WilayahKabKota[];
  proposalSlotMap?: ProposalSlotMap;
  initialProposalId?: string | null;
  selectedYear?: string;
  canUpdate?: boolean;
  reportTemplate?: ReportTemplateConfig;
  onBack: () => void;
  onSelectKpm?: (rec: KpmRecord) => void;
  onPreviewDocument?: (file: KpmDocumentFile, title: string) => void;
  onOpenProposalDetail?: (proposalId: string) => void;
  onEnqueuePhoto?: (
    kpmId: string,
    params: {
      file: File;
      source: PhotoCaptureSource;
      category: PhotoDocCategory;
      label: string;
      existingDoc?: KpmDocumentFile;
    }
  ) => Promise<void> | void;
  onSwapPenerimaPhoto?: (
    sourceKpmId: string,
    targetKpmId: string,
    category?: SingleDocumentKey
  ) => Promise<boolean>;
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
        <h2 className="text-sm font-bold text-slate-900">Galeri Foto Proposal</h2>
        <p className="mt-1 text-xs text-slate-500">
          {proposals.length} proposal · {records.length} data KPM.
        </p>
      </div>
    </div>
  );
}
