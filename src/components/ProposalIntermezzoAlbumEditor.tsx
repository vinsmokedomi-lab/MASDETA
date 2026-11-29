import { DEFAULT_PROPOSAL_PROGRAM_NAME } from '../data/kpmOptions';
import {
  DEFAULT_PROPOSAL_REPORT_ALBUM,
  KpmDocumentFile,
  ProposalReportAlbum,
} from '../types/kpm';

export function normalizeProposalReportAlbum(
  raw?: Partial<ProposalReportAlbum> | null
): ProposalReportAlbum {
  return {
    page1Photos: Array.isArray(raw?.page1Photos) ? raw!.page1Photos : [],
    page2Photos: Array.isArray(raw?.page2Photos) ? raw!.page2Photos : [],
    closingPhotos: Array.isArray(raw?.closingPhotos) ? raw!.closingPhotos : [],
    resesPhotos: Array.isArray(raw?.resesPhotos) ? raw!.resesPhotos : [],
    otherPhotos: Array.isArray(raw?.otherPhotos) ? raw!.otherPhotos : [],
  };
}

export function ProposalProgramSelector({
  id,
  value,
  disabled,
  onChange,
}: {
  id: string;
  value: string;
  disabled?: boolean;
  onChange: (nextProgram: string) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-slate-700">
        Nama Program
      </label>
      <input
        id={id}
        type="text"
        value={value}
        disabled={disabled}
        placeholder={DEFAULT_PROPOSAL_PROGRAM_NAME}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
      />
    </div>
  );
}

export function ProposalIntermezzoAlbumEditor({
  album = DEFAULT_PROPOSAL_REPORT_ALBUM,
}: {
  album: ProposalReportAlbum;
  compact?: boolean;
  disabled?: boolean;
  onChange: (nextAlbum: ProposalReportAlbum) => void;
  onPreviewDocument?: (file: KpmDocumentFile, title: string) => void;
}) {
  const norm = normalizeProposalReportAlbum(album);
  const total =
    norm.page1Photos.length +
    norm.page2Photos.length +
    norm.closingPhotos.length +
    (norm.resesPhotos?.length || 0) +
    (norm.otherPhotos?.length || 0);

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-600">
      Total foto intermezzo tersimpan: <strong className="text-slate-900">{total}</strong> foto.
    </div>
  );
}
