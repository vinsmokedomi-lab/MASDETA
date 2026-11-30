import { ChangeEvent, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Eye,
  ImagePlus,
  Loader2,
  Trash2,
} from 'lucide-react';
import { DEFAULT_PROPOSAL_PROGRAM_NAME } from '../data/kpmOptions';
import {
  DEFAULT_PROPOSAL_REPORT_ALBUM,
  KpmDocumentFile,
  ProposalReportAlbum,
  ProposalReportAlbumPhoto,
} from '../types/kpm';
import {
  hasRenderableMedia,
  removeDocumentFromDrive,
  uploadImageDocumentToDrive,
} from '../utils/imageProcessor';
import { useOfflineStatus } from '../contexts/OfflineContext';
import { DriveImage } from './DriveImage';
import { DocumentLightbox } from './DocumentLightbox';

type AlbumSectionKey = keyof ProposalReportAlbum;

interface AlbumSectionMeta {
  key: AlbumSectionKey;
  shortLabel: string;
  title: string;
  description: string;
  maxCount?: number;
}

const ALBUM_SECTIONS: AlbumSectionMeta[] = [
  {
    key: 'page1Photos',
    shortLabel: 'Simbolis',
    title: 'Foto Penyerahan Simbolis',
    description: 'Ditampilkan pada Halaman 1 (Intermezzo Simbolis) laporan LPJ · Maksimal 4 foto.',
    maxCount: 4,
  },
  {
    key: 'page2Photos',
    shortLabel: 'Barang',
    title: 'Dokumentasi Barang Bantuan',
    description: 'Ditampilkan pada Halaman 2 (Intermezzo Barang) laporan LPJ · Maksimal 4 foto.',
    maxCount: 4,
  },
  {
    key: 'closingPhotos',
    shortLabel: 'Penutup',
    title: 'Foto Penutup Kegiatan',
    description: 'Ditampilkan pada bagian akhir laporan LPJ · Maksimal 4 foto.',
    maxCount: 4,
  },
  {
    key: 'resesPhotos',
    shortLabel: 'Reses',
    title: 'Arsip Foto Reses',
    description: 'Arsip foto kegiatan reses atau sosialisasi terkait proposal.',
  },
  {
    key: 'otherPhotos',
    shortLabel: 'Lainnya',
    title: 'Arsip Foto Lainnya',
    description: 'Dokumentasi pendukung tambahan di luar slot intermezzo utama.',
  },
];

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
  compact = false,
  disabled = false,
  onChange,
  onPreviewDocument,
}: {
  album: ProposalReportAlbum;
  compact?: boolean;
  disabled?: boolean;
  onChange: (nextAlbum: ProposalReportAlbum) => void;
  onPreviewDocument?: (file: KpmDocumentFile, title: string) => void;
}) {
  const { isOffline } = useOfflineStatus();
  const effectiveDisabled = disabled || isOffline;
  const norm = normalizeProposalReportAlbum(album);

  const [activeSection, setActiveSection] = useState<AlbumSectionKey>('page1Photos');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState<string | null>(null);
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [localPreview, setLocalPreview] = useState<{ file: KpmDocumentFile; title: string } | null>(
    null
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  const sectionMeta =
    ALBUM_SECTIONS.find((s) => s.key === activeSection) || ALBUM_SECTIONS[0];
  const currentList = (norm[activeSection] || []) as ProposalReportAlbumPhoto[];
  const isAtLimit =
    typeof sectionMeta.maxCount === 'number' && currentList.length >= sectionMeta.maxCount;

  const openPreview = (photo: ProposalReportAlbumPhoto, idx: number) => {
    const title =
      photo.caption?.trim() || `${sectionMeta.title} #${idx + 1}`;
    if (onPreviewDocument) {
      onPreviewDocument(photo.file, title);
    } else {
      setLocalPreview({ file: photo.file, title });
    }
  };

  const handleUploadFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0 || effectiveDisabled || isUploading) return;

    setErrorMessage(null);
    const remaining =
      typeof sectionMeta.maxCount === 'number'
        ? Math.max(0, sectionMeta.maxCount - currentList.length)
        : files.length;

    if (remaining <= 0) {
      setErrorMessage(
        `Slot "${sectionMeta.shortLabel}" sudah penuh (${sectionMeta.maxCount} foto). Hapus salah satu foto terlebih dahulu.`
      );
      return;
    }

    const filesToUpload = files.slice(0, remaining);
    if (files.length > filesToUpload.length) {
      setErrorMessage(
        `Hanya ${filesToUpload.length} foto pertama yang diunggah karena batas maksimal ${sectionMeta.maxCount} foto.`
      );
    }

    setIsUploading(true);
    const uploadedEntries: ProposalReportAlbumPhoto[] = [];
    try {
      for (let i = 0; i < filesToUpload.length; i += 1) {
        setUploadProgressText(
          `Mengunggah foto ${i + 1} dari ${filesToUpload.length}...`
        );
        const uploadedDoc = await uploadImageDocumentToDrive(filesToUpload[i]);
        uploadedEntries.push({
          id: `album-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
          file: uploadedDoc,
          caption: '',
          addedAt: new Date().toISOString(),
        });
      }
      onChange({
        ...norm,
        [activeSection]: [...currentList, ...uploadedEntries],
      });
    } catch (err) {
      if (uploadedEntries.length > 0) {
        onChange({
          ...norm,
          [activeSection]: [...currentList, ...uploadedEntries],
        });
      }
      setErrorMessage(
        err instanceof Error ? err.message : 'Gagal mengunggah foto ke Google Drive.'
      );
    } finally {
      setIsUploading(false);
      setUploadProgressText(null);
    }
  };

  const handleRemovePhoto = async (photo: ProposalReportAlbumPhoto) => {
    if (effectiveDisabled || deletingPhotoId) return;
    setErrorMessage(null);
    setDeletingPhotoId(photo.id);
    try {
      await removeDocumentFromDrive(photo.file).catch(() => undefined);
      const nextList = currentList.filter((item) => item.id !== photo.id);
      onChange({
        ...norm,
        [activeSection]: nextList,
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Gagal menghapus foto dari Google Drive.'
      );
    } finally {
      setDeletingPhotoId(null);
    }
  };

  const handleMovePhoto = (index: number, direction: -1 | 1) => {
    if (effectiveDisabled) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= currentList.length) return;
    const nextList = [...currentList];
    const [moved] = nextList.splice(index, 1);
    nextList.splice(targetIdx, 0, moved);
    onChange({
      ...norm,
      [activeSection]: nextList,
    });
  };

  const handleCaptionChange = (photoId: string, caption: string) => {
    if (effectiveDisabled) return;
    const nextList = currentList.map((item) =>
      item.id === photoId ? { ...item, caption } : item
    );
    onChange({
      ...norm,
      [activeSection]: nextList,
    });
  };

  return (
    <div className="space-y-3.5">
      {/* Section Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {ALBUM_SECTIONS.map((sec) => {
          const list = (norm[sec.key] || []) as ProposalReportAlbumPhoto[];
          const isActive = activeSection === sec.key;
          const countLabel =
            typeof sec.maxCount === 'number'
              ? `${list.length}/${sec.maxCount}`
              : `${list.length}`;
          return (
            <button
              key={sec.key}
              type="button"
              onClick={() => {
                setActiveSection(sec.key);
                setErrorMessage(null);
              }}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                isActive
                  ? 'border-teal-700 bg-teal-700 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span>{sec.shortLabel}</span>
              <span
                className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                  isActive
                    ? 'bg-white/20 text-white'
                    : list.length > 0
                      ? 'bg-teal-100 text-teal-800'
                      : 'bg-slate-200/80 text-slate-500'
                }`}
              >
                {countLabel}
              </span>
            </button>
          );
        })}
      </div>

      {/* Section Header & Upload Button */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-slate-900">{sectionMeta.title}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">{sectionMeta.description}</p>
        </div>
        <div className="shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => void handleUploadFiles(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={effectiveDisabled || isUploading || isAtLimit}
            onClick={() => fileInputRef.current?.click()}
            title={
              isOffline
                ? 'Mode Offline (Upload dinonaktifkan)'
                : disabled
                  ? 'Proposal Terkunci / Hanya Baca'
                  : isAtLimit
                    ? `Maksimal ${sectionMeta.maxCount} foto`
                    : `Tambah foto ${sectionMeta.shortLabel}`
            }
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-teal-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
          >
            {isUploading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{uploadProgressText || 'Mengunggah...'}</span>
              </>
            ) : (
              <>
                <ImagePlus className="h-3.5 w-3.5" />
                <span>Tambah Foto</span>
              </>
            )}
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
          <p className="font-medium leading-snug">{errorMessage}</p>
        </div>
      )}

      {/* Photo Grid */}
      {currentList.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-4 py-8 text-center">
          <ImagePlus className="h-7 w-7 text-slate-300" />
          <p className="mt-2 text-xs font-semibold text-slate-700">
            Belum ada foto pada kategori {sectionMeta.shortLabel}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {effectiveDisabled
              ? 'Foto pada kategori ini masih kosong.'
              : 'Klik tombol "Tambah Foto" di atas untuk mengunggah dokumentasi.'}
          </p>
        </div>
      ) : (
        <div
          className={`grid gap-3 ${
            compact
              ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
              : 'grid-cols-1 sm:grid-cols-2'
          }`}
        >
          {currentList.map((photo, idx) => {
            const hasMedia = hasRenderableMedia(photo.file);
            const isDeleting = deletingPhotoId === photo.id;
            return (
              <div
                key={photo.id}
                className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
                  {hasMedia ? (
                    <button
                      type="button"
                      onClick={() => openPreview(photo, idx)}
                      className="group relative block h-full w-full text-left"
                    >
                      <DriveImage
                        doc={photo.file}
                        alt={photo.caption || `${sectionMeta.shortLabel} ${idx + 1}`}
                        fallbackWidth={600}
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                      />
                      <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-lg bg-slate-900/75 px-2 py-1 text-[10px] font-semibold text-white opacity-90 backdrop-blur-xs">
                        <Eye className="h-3 w-3" />
                        <span>Lihat</span>
                      </span>
                    </button>
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-xs text-slate-400">
                      Gambar tidak tersedia
                    </div>
                  )}

                  <span className="absolute top-2 left-2 rounded-md bg-slate-900/75 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white backdrop-blur-xs">
                    #{idx + 1}
                  </span>

                  {isDeleting && (
                    <div className="absolute inset-0 flex items-center justify-center bg-slate-950/60 text-xs font-semibold text-white">
                      <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                      Menghapus...
                    </div>
                  )}
                </div>

                <div className="space-y-2 p-2.5">
                  <input
                    type="text"
                    value={photo.caption || ''}
                    disabled={effectiveDisabled}
                    onChange={(e) => handleCaptionChange(photo.id, e.target.value)}
                    placeholder="Keterangan foto (opsional)..."
                    className="min-h-[34px] w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-teal-700 focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                  />

                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={effectiveDisabled || idx === 0}
                        onClick={() => handleMovePhoto(idx, -1)}
                        aria-label="Geser ke kiri"
                        title="Geser ke kiri"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={effectiveDisabled || idx === currentList.length - 1}
                        onClick={() => handleMovePhoto(idx, 1)}
                        aria-label="Geser ke kanan"
                        title="Geser ke kanan"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      {hasMedia && (
                        <button
                          type="button"
                          onClick={() => openPreview(photo, idx)}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Eye className="h-3 w-3" />
                          <span>Buka</span>
                        </button>
                      )}
                      {!effectiveDisabled && (
                        <button
                          type="button"
                          disabled={Boolean(deletingPhotoId)}
                          onClick={() => void handleRemovePhoto(photo)}
                          aria-label="Hapus foto"
                          title="Hapus foto"
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Hapus</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {localPreview && (
        <DocumentLightbox
          documentFile={localPreview.file}
          title={localPreview.title}
          onClose={() => setLocalPreview(null)}
        />
      )}
    </div>
  );
}
