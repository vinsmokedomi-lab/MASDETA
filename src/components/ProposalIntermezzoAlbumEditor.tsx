import { ChangeEvent, DragEvent, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  Eye,
  ImagePlus,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DEFAULT_PROPOSAL_PROGRAM_NAME,
  PROPOSAL_PROGRAM_OPTIONS,
} from '../data/kpmOptions';
import {
  DEFAULT_PROPOSAL_REPORT_ALBUM,
  KpmDocumentFile,
  ProposalReportAlbum,
  ProposalReportAlbumPhoto,
} from '../types/kpm';
import {
  removeDocumentFromDrive,
  uploadImageDocumentToDrive,
} from '../utils/imageProcessor';
import { useOfflineStatus } from '../contexts/OfflineContext';
import { DriveImage } from './DriveImage';

const CUSTOM_PROGRAM_SENTINEL = '__custom__';
const MAX_PHOTOS_PER_SECTION = 4;

type AlbumSectionKey = 'page1Photos' | 'page2Photos' | 'closingPhotos';

interface AlbumSectionMeta {
  key: AlbumSectionKey;
  shortLabel: string;
  title: string;
  description: string;
  placeholderCaption: string;
}

const ALBUM_SECTIONS: AlbumSectionMeta[] = [
  {
    key: 'page1Photos',
    shortLabel: 'Hal. 1 · Simbolis',
    title: 'Halaman 1 — Penyerahan Simbolis',
    description:
      'Maksimal 4 foto penyerahan bantuan secara simbolis kepada perwakilan KPM pada halaman pembuka laporan.',
    placeholderCaption: 'Contoh: Penyerahan simbolis paket bantuan usaha',
  },
  {
    key: 'page2Photos',
    shortLabel: 'Hal. 2 · Barang',
    title: 'Halaman 2 — Dokumentasi Barang Bantuan',
    description:
      'Maksimal 4 foto unit/tumpukan barang bantuan sebelum atau saat penyaluran pada halaman kedua laporan.',
    placeholderCaption: 'Contoh: Unit bantuan peralatan usaha siap salur',
  },
  {
    key: 'closingPhotos',
    shortLabel: 'Penutup',
    title: 'Foto Penutup (Opsional)',
    description:
      'Maksimal 4 foto dokumentasi bersama spanduk kegiatan atau penandatanganan BAST. Mengisi sisa slot halaman terakhir KPM atau halaman baru.',
    placeholderCaption: 'Contoh: Foto bersama penerima bantuan & penandatanganan BAST',
  },
];

export interface ProposalProgramSelectorProps {
  id?: string;
  label?: string;
  value: string;
  disabled?: boolean;
  helperText?: string;
  onChange: (nextValue: string) => void;
}

export function ProposalProgramSelector({
  id = 'prop-nama-program',
  label = 'Nama Program',
  value,
  disabled = false,
  helperText = 'Tampil pada bagian PROGRAM di Laporan Dokumentasi. Gunakan istilah program usaha / peralatan kerja sesuai kegiatan Dinas Sosial.',
  onChange,
}: ProposalProgramSelectorProps) {
  const trimmedValue = value.trim();
  const isKnownPreset = PROPOSAL_PROGRAM_OPTIONS.some(
    (opt) => opt.toLowerCase() === trimmedValue.toLowerCase()
  );
  const [customMode, setCustomMode] = useState<boolean>(
    Boolean(trimmedValue) && !isKnownPreset
  );

  useEffect(() => {
    const nextTrimmed = value.trim();
    if (!nextTrimmed) return;
    const matchesPreset = PROPOSAL_PROGRAM_OPTIONS.some(
      (opt) => opt.toLowerCase() === nextTrimmed.toLowerCase()
    );
    if (!matchesPreset) {
      setCustomMode(true);
    }
  }, [value]);

  const matchedPreset =
    PROPOSAL_PROGRAM_OPTIONS.find(
      (opt) => opt.toLowerCase() === trimmedValue.toLowerCase()
    ) || '';

  const selectValue = customMode
    ? CUSTOM_PROGRAM_SENTINEL
    : matchedPreset || DEFAULT_PROPOSAL_PROGRAM_NAME;

  const handleSelectChange = (e: ChangeEvent<HTMLSelectElement>) => {
    const next = e.target.value;
    if (next === CUSTOM_PROGRAM_SENTINEL) {
      setCustomMode(true);
      if (isKnownPreset) {
        onChange('');
      }
      return;
    }
    setCustomMode(false);
    onChange(next);
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="block text-xs font-semibold text-slate-700">
          {label}
        </label>
        <span className="text-[11px] text-slate-400">Untuk Laporan &amp; Identitas</span>
      </div>

      <select
        id={id}
        disabled={disabled}
        value={selectValue}
        onChange={handleSelectChange}
        className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 transition-colors focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600"
      >
        {PROPOSAL_PROGRAM_OPTIONS.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
        <option value={CUSTOM_PROGRAM_SENTINEL}>Lainnya (Ketik Nama Program Sendiri)...</option>
      </select>

      {customMode && (
        <input
          id={`${id}-custom`}
          type="text"
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Contoh: Bantuan Peralatan Usaha Ekonomi Produktif"
          className="mt-2 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600"
        />
      )}

      {helperText && (
        <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">{helperText}</p>
      )}
    </div>
  );
}

export interface ProposalIntermezzoAlbumEditorProps {
  album?: ProposalReportAlbum;
  disabled?: boolean;
  compact?: boolean;
  onChange: (nextAlbum: ProposalReportAlbum) => void;
  onPreviewDocument: (file: KpmDocumentFile, title: string) => void;
}

export function normalizeProposalReportAlbum(
  album?: Partial<ProposalReportAlbum> | null
): ProposalReportAlbum {
  if (!album || typeof album !== 'object') {
    return {
      page1Photos: [],
      page2Photos: [],
      closingPhotos: [],
    };
  }
  const sanitizeList = (list: unknown): ProposalReportAlbumPhoto[] => {
    if (!Array.isArray(list)) return [];
    return list
      .filter(
        (item): item is ProposalReportAlbumPhoto =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof (item as ProposalReportAlbumPhoto).id === 'string' &&
              (item as ProposalReportAlbumPhoto).file
          )
      )
      .slice(0, MAX_PHOTOS_PER_SECTION);
  };
  return {
    page1Photos: sanitizeList(album.page1Photos),
    page2Photos: sanitizeList(album.page2Photos),
    closingPhotos: sanitizeList(album.closingPhotos),
  };
}

export function ProposalIntermezzoAlbumEditor({
  album = DEFAULT_PROPOSAL_REPORT_ALBUM,
  disabled = false,
  compact = false,
  onChange,
  onPreviewDocument,
}: ProposalIntermezzoAlbumEditorProps) {
  const { isOffline } = useOfflineStatus();
  const effectiveDisabled = disabled || isOffline;
  const normalizedAlbum = normalizeProposalReportAlbum(album);

  const [activeTab, setActiveTab] = useState<AlbumSectionKey>('page1Photos');
  const [isDragging, setIsDragging] = useState(false);
  const [uploadingLabel, setUploadingLabel] = useState<string | null>(null);
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const activeMeta =
    ALBUM_SECTIONS.find((s) => s.key === activeTab) || ALBUM_SECTIONS[0];
  const currentPhotos = normalizedAlbum[activeTab];
  const remainingSlots = Math.max(0, MAX_PHOTOS_PER_SECTION - currentPhotos.length);
  const isBusy = Boolean(uploadingLabel) || Boolean(deletingPhotoId);

  const commitSection = (sectionKey: AlbumSectionKey, nextList: ProposalReportAlbumPhoto[]) => {
    onChange({
      ...normalizedAlbum,
      [sectionKey]: nextList.slice(0, MAX_PHOTOS_PER_SECTION),
    });
  };

  const handleUploadFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList || effectiveDisabled || isBusy) return;
    const files = Array.from(fileList).filter((f) => f && f.size > 0);
    if (files.length === 0) return;

    setLocalError(null);
    setConfirmDeleteId(null);

    const available = MAX_PHOTOS_PER_SECTION - currentPhotos.length;
    if (available <= 0) {
      setLocalError(
        `Slot ${activeMeta.shortLabel} sudah penuh (maksimal ${MAX_PHOTOS_PER_SECTION} foto). Hapus salah satu foto terlebih dahulu.`
      );
      return;
    }

    const filesToUpload = files.slice(0, available);
    const skippedCount = files.length - filesToUpload.length;
    const uploadedEntries: ProposalReportAlbumPhoto[] = [];
    const failedNames: string[] = [];

    try {
      for (let i = 0; i < filesToUpload.length; i += 1) {
        const file = filesToUpload[i];
        setUploadingLabel(
          `Mengunggah foto ${i + 1} dari ${filesToUpload.length} ke Google Drive...`
        );
        try {
          const uploadedDoc = await uploadImageDocumentToDrive(file);
          uploadedEntries.push({
            id: `intermezzo-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
            file: uploadedDoc,
            caption: '',
            addedAt: new Date().toISOString(),
          });
        } catch (err) {
          failedNames.push(
            `${file.name} (${err instanceof Error ? err.message : 'gagal unggah'})`
          );
        }
      }

      if (uploadedEntries.length > 0) {
        commitSection(activeTab, [...currentPhotos, ...uploadedEntries]);
      }

      if (failedNames.length > 0) {
        setLocalError(`Sebagian foto gagal diunggah: ${failedNames.join('; ')}`);
      } else if (skippedCount > 0) {
        setLocalError(
          `${uploadedEntries.length} foto berhasil diunggah. ${skippedCount} foto dilewati karena batas maksimal ${MAX_PHOTOS_PER_SECTION} foto per halaman.`
        );
      }
    } finally {
      setUploadingLabel(null);
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    void handleUploadFiles(e.target.files);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (effectiveDisabled || isBusy) return;
    void handleUploadFiles(e.dataTransfer.files);
  };

  const handleMovePhoto = (index: number, direction: -1 | 1) => {
    if (effectiveDisabled || isBusy) return;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= currentPhotos.length) return;
    const next = [...currentPhotos];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    commitSection(activeTab, next);
  };

  const handleCaptionChange = (photoId: string, caption: string) => {
    if (effectiveDisabled) return;
    const next = currentPhotos.map((p) => (p.id === photoId ? { ...p, caption } : p));
    commitSection(activeTab, next);
  };

  const handleDeletePhoto = async (photo: ProposalReportAlbumPhoto) => {
    if (effectiveDisabled || isBusy) return;
    setLocalError(null);
    setDeletingPhotoId(photo.id);
    try {
      try {
        await removeDocumentFromDrive(photo.file);
      } catch {
        // Tetap keluarkan dari album walaupun file di Drive sudah tidak ditemukan
      }
      const next = currentPhotos.filter((p) => p.id !== photo.id);
      commitSection(activeTab, next);
      setConfirmDeleteId(null);
    } finally {
      setDeletingPhotoId(null);
    }
  };

  const totalCount =
    normalizedAlbum.page1Photos.length +
    normalizedAlbum.page2Photos.length +
    normalizedAlbum.closingPhotos.length;

  return (
    <div className="space-y-3.5">
      {/* Segmented Tabs */}
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
        {ALBUM_SECTIONS.map((sec) => {
          const count = normalizedAlbum[sec.key].length;
          const isActive = activeTab === sec.key;
          return (
            <button
              key={sec.key}
              type="button"
              onClick={() => {
                setActiveTab(sec.key);
                setConfirmDeleteId(null);
                setLocalError(null);
              }}
              className={`min-h-[40px] rounded-lg px-2 py-1.5 text-center text-xs font-semibold transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span className="truncate">{sec.shortLabel}</span>
              <span
                className={`ml-1.5 font-mono text-[11px] tabular-nums ${
                  isActive ? 'text-teal-700' : 'text-slate-400'
                }`}
              >
                {count}/{MAX_PHOTOS_PER_SECTION}
              </span>
            </button>
          );
        })}
      </div>

      {/* Active Section Description & Totals */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-slate-900">{activeMeta.title}</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
            {activeMeta.description}
          </p>
        </div>
        <div className="text-right text-[11px] text-slate-500 tabular-nums shrink-0">
          Total album: <span className="font-semibold text-slate-800">{totalCount}</span> foto
        </div>
      </div>

      {/* Upload Dropzone & Actions */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFileInputChange}
        className="hidden"
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileInputChange}
        className="hidden"
      />

      {remainingSlots > 0 && !effectiveDisabled && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!isDragging) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-between gap-3 rounded-xl border border-dashed px-3.5 py-3 transition-colors sm:flex-row ${
            isDragging
              ? 'border-teal-600 bg-teal-50/60'
              : 'border-slate-300 bg-slate-50/70 hover:border-slate-400'
          }`}
        >
          <div className="flex items-center gap-2.5 text-left">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-teal-700 border border-slate-200">
              {uploadingLabel ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ImagePlus className="h-4 w-4" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-800">
                {uploadingLabel ||
                  `Sisa ${remainingSlots} slot foto untuk ${activeMeta.shortLabel}`}
              </p>
              <p className="text-[11px] text-slate-500">
                Pilih 1–{remainingSlots} foto sekaligus atau seret gambar ke area ini (JPG / PNG / WebP).
              </p>
            </div>
          </div>

          <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap sm:flex-none"
            >
              <Upload className="h-3.5 w-3.5 shrink-0" />
              <span>Pilih Foto</span>
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => cameraInputRef.current?.click()}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
              title="Ambil foto langsung dari kamera"
            >
              <Camera className="h-3.5 w-3.5 shrink-0" />
              <span className="sr-only sm:not-sr-only">Kamera</span>
            </button>
          </div>
        </div>
      )}

      {localError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{localError}</span>
        </div>
      )}

      {/* Photo Grid (2 columns matching 2x2 report layout) */}
      {currentPhotos.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-6 text-center">
          <p className="text-xs font-semibold text-slate-700">
            Belum ada foto pada {activeMeta.title}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {activeTab === 'closingPhotos'
              ? 'Bagian ini bersifat opsional. Tambahkan foto bersama / BAST jika ingin melengkapi akhir laporan.'
              : 'Unggah hingga 4 foto agar halaman intermezzo ini tampil otomatis saat mencetak laporan.'}
          </p>
        </div>
      ) : (
        <div className={`grid gap-3 ${compact ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2'}`}>
          {currentPhotos.map((photo, index) => {
            const isDeleting = deletingPhotoId === photo.id;
            const isConfirming = confirmDeleteId === photo.id;
            return (
              <div
                key={photo.id}
                className="overflow-hidden rounded-xl border border-slate-200 bg-white"
              >
                <div className="relative aspect-[4/3] bg-slate-100">
                  <button
                    type="button"
                    onClick={() =>
                      onPreviewDocument(
                        photo.file,
                        `${activeMeta.title} — Foto ${index + 1}`
                      )
                    }
                    className="block h-full w-full text-left focus-visible:outline-2 focus-visible:outline-teal-700"
                    aria-label={`Pratinjau foto ${index + 1}`}
                  >
                    <DriveImage
                      doc={photo.file}
                      alt={photo.caption || `${activeMeta.title} ${index + 1}`}
                      className="h-full w-full object-cover"
                    />
                  </button>

                  {/* Top overlay bar with slot index and actions */}
                  <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-slate-950/70 via-slate-950/30 to-transparent px-2.5 py-2">
                    <span className="font-mono text-[11px] font-semibold text-white tabular-nums">
                      Foto {String(index + 1).padStart(2, '0')}
                    </span>
                    <div className="pointer-events-auto flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          onPreviewDocument(
                            photo.file,
                            `${activeMeta.title} — Foto ${index + 1}`
                          )
                        }
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-white/90 text-slate-700 transition-colors hover:bg-white"
                        title="Lihat ukuran penuh"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      {!effectiveDisabled && (
                        <>
                          <button
                            type="button"
                            disabled={index === 0 || isBusy}
                            onClick={() => handleMovePhoto(index, -1)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-white/90 text-slate-700 transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
                            title="Geser ke kiri"
                          >
                            <ArrowLeft className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={index === currentPhotos.length - 1 || isBusy}
                            onClick={() => handleMovePhoto(index, 1)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-white/90 text-slate-700 transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
                            title="Geser ke kanan"
                          >
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              setConfirmDeleteId(isConfirming ? null : photo.id)
                            }
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-white/90 text-rose-600 transition-colors hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                            title="Hapus foto"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Inline delete confirmation */}
                {isConfirming && !effectiveDisabled ? (
                  <div className="flex items-center justify-between gap-2 border-t border-rose-200 bg-rose-50 px-2.5 py-2">
                    <span className="text-[11px] font-medium text-rose-800">
                      Hapus foto ini?
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => void handleDeletePhoto(photo)}
                        className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                      >
                        {isDeleting ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <span>Hapus</span>
                        )}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="border-t border-slate-100 px-2.5 py-2">
                    <input
                      type="text"
                      disabled={effectiveDisabled}
                      value={photo.caption || ''}
                      onChange={(e) => handleCaptionChange(photo.id, e.target.value)}
                      placeholder={activeMeta.placeholderCaption}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50/60 px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-teal-700 focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
