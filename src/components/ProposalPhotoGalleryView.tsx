import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  ArrowLeftRight,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  FileText,
  ImagePlus,
  Images,
  Loader2,
  Search,
  Share2,
  UserCheck,
  X,
} from 'lucide-react';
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
import {
  buildMergedProposalSlots,
  hasRenderableMedia,
  isKecamatanProposal,
  resolveKpmDomicile,
  resolveProposalSlotStateForGroup,
} from '../utils/imageProcessor';
import { isLocalPendingDocument, PhotoCaptureSource, PhotoDocCategory } from '../utils/photoUploadManager';
import { useOfflineStatus } from '../contexts/OfflineContext';
import { DriveImage } from './DriveImage';
import { DocumentLightbox, DocumentLightboxAuditContext } from './DocumentLightbox';
import { SwapPenerimaPhotoModal } from './SwapPenerimaPhotoModal';

type GalleryCategory = PhotoDocCategory;
type PhotoPresenceFilter = 'all' | 'with_photo' | 'missing_photo' | 'verified' | 'mismatch';
type AuditStatus = 'verified' | 'mismatch';
type AuditStatusMap = Record<string, AuditStatus>;

const PHOTO_AUDIT_STORAGE_KEY = 'masdeta_photo_audit_v1';
const PAGE_INCREMENT = 40;

const CATEGORY_OPTIONS: Array<{
  key: GalleryCategory;
  label: string;
  shortLabel: string;
  isSingle: boolean;
}> = [
  { key: 'penerima', label: 'Foto Penerima', shortLabel: 'Penerima', isSingle: true },
  { key: 'survey', label: 'Foto Survey', shortLabel: 'Survey', isSingle: true },
  { key: 'ktp', label: 'Foto KTP', shortLabel: 'KTP', isSingle: true },
  { key: 'kk', label: 'Foto KK', shortLabel: 'KK', isSingle: true },
  { key: 'rumah', label: 'Foto Rumah', shortLabel: 'Rumah', isSingle: false },
  { key: 'lainnya', label: 'Foto Lainnya', shortLabel: 'Lainnya', isSingle: false },
];

function loadAuditMap(): AuditStatusMap {
  try {
    const raw = localStorage.getItem(PHOTO_AUDIT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as AuditStatusMap) : {};
  } catch {
    return {};
  }
}

function saveAuditMap(map: AuditStatusMap): void {
  try {
    localStorage.setItem(PHOTO_AUDIT_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function getAuditEntryKey(proposalId: string, category: GalleryCategory, kpmId: string): string {
  return `${proposalId}::${category}::${kpmId}`;
}

interface GalleryPhotoSlide {
  slideId: string;
  kpmId: string;
  slotNumber: number;
  seqLabel: string;
  record: KpmRecord;
  doc: KpmDocumentFile;
  title: string;
  subIndexLabel?: string;
}

export function ProposalPhotoGalleryView({
  proposals,
  records,
  items,
  wilayahList,
  proposalSlotMap = {},
  initialProposalId,
  selectedYear = 'all',
  canUpdate = false,
  reportTemplate,
  onBack,
  onSelectKpm,
  onPreviewDocument,
  onOpenProposalDetail,
  onEnqueuePhoto,
  onSwapPenerimaPhoto,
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
  const { isOffline } = useOfflineStatus();

  const sortedProposals = useMemo(() => {
    return [...proposals].sort((a, b) => {
      const yCmp = (b.tahun || '').localeCompare(a.tahun || '');
      if (yCmp !== 0) return yCmp;
      return (a.namaProposal || '').localeCompare(b.namaProposal || '', 'id');
    });
  }, [proposals]);

  const yearOptions = useMemo(() => {
    const years = new Set<string>();
    for (const p of sortedProposals) {
      if (p.tahun?.trim()) years.add(p.tahun.trim());
    }
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [sortedProposals]);

  const [filterYear, setFilterYear] = useState<string>(() => {
    if (initialProposalId) {
      const found = proposals.find((p) => p.id === initialProposalId);
      if (found?.tahun) return found.tahun;
    }
    return selectedYear && selectedYear !== 'all' ? selectedYear : 'all';
  });

  const proposalsInYear = useMemo(() => {
    if (filterYear === 'all') return sortedProposals;
    return sortedProposals.filter((p) => p.tahun === filterYear);
  }, [sortedProposals, filterYear]);

  const [selectedProposalId, setSelectedProposalId] = useState<string>(() => {
    if (initialProposalId && proposals.some((p) => p.id === initialProposalId)) {
      return initialProposalId;
    }
    const baseList =
      selectedYear && selectedYear !== 'all'
        ? sortedProposals.filter((p) => p.tahun === selectedYear)
        : sortedProposals;
    return baseList[0]?.id || sortedProposals[0]?.id || '';
  });

  // Sinkronkan saat user membuka galeri dari proposal detail / listing proposal lain
  useEffect(() => {
    if (initialProposalId) {
      const match = proposals.find((p) => p.id === initialProposalId);
      if (match) {
        if (match.tahun && filterYear !== 'all' && filterYear !== match.tahun) {
          setFilterYear(match.tahun);
        }
        setSelectedProposalId(match.id);
        setKelurahanFilter('all');
        setSearchQuery('');
        setVisibleLimit(PAGE_INCREMENT);
      }
    }
  }, [initialProposalId, proposals]);

  // Pastikan selectedProposalId selalu valid saat filter tahun berubah
  useEffect(() => {
    if (proposalsInYear.length === 0) return;
    if (!proposalsInYear.some((p) => p.id === selectedProposalId)) {
      setSelectedProposalId(proposalsInYear[0].id);
      setKelurahanFilter('all');
      setVisibleLimit(PAGE_INCREMENT);
    }
  }, [proposalsInYear, selectedProposalId]);

  const activeProposal = useMemo(
    () => proposals.find((p) => p.id === selectedProposalId) || proposalsInYear[0] || null,
    [proposals, proposalsInYear, selectedProposalId]
  );

  const [category, setCategory] = useState<GalleryCategory>('penerima');
  const [statusFilter, setStatusFilter] = useState<PhotoPresenceFilter>('all');
  const [kelurahanFilter, setKelurahanFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showEmptySlots, setShowEmptySlots] = useState(true);
  const [visibleLimit, setVisibleLimit] = useState(PAGE_INCREMENT);

  const [auditMap, setAuditMap] = useState<AuditStatusMap>(() => loadAuditMap());
  const [lightboxSlideId, setLightboxSlideId] = useState<string | null>(null);
  const [swapTarget, setSwapTarget] = useState<{
    record: KpmRecord;
    category: SingleDocumentKey;
  } | null>(null);

  const [lpjLayoutMode, setLpjLayoutMode] = useState<'4up' | '6up'>('4up');
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number } | null>(null);
  const [pendingIosZipFile, setPendingIosZipFile] = useState<File | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const uploadInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const pendingUploadTargetRef = useRef<{
    record: KpmRecord;
    existingDoc?: KpmDocumentFile;
  } | null>(null);

  const activeCategoryMeta =
    CATEGORY_OPTIONS.find((c) => c.key === category) || CATEGORY_OPTIONS[0];

  // Record accepted dalam proposal aktif
  const activeProposalRecords = useMemo(() => {
    if (!activeProposal) return [];
    return records.filter(
      (r) =>
        r.validasi === 'accepted' &&
        (r.proposalId
          ? r.proposalId === activeProposal.id
          : (r.proposal || '').trim() === activeProposal.namaProposal &&
            (r.tahun || '').trim() === activeProposal.tahun)
    );
  }, [records, activeProposal]);

  const mergedSlots = useMemo(() => {
    if (!activeProposal) return [];
    const { state: slotState } = resolveProposalSlotStateForGroup(
      proposalSlotMap,
      activeProposal.id,
      activeProposal.namaProposal,
      activeProposal.tahun,
      proposals
    );
    return buildMergedProposalSlots({
      groupRecords: activeProposalRecords,
      slotState,
      proposals,
      catalog: items,
      wilayahList,
    });
  }, [activeProposal, activeProposalRecords, proposalSlotMap, proposals, items, wilayahList]);

  // Hitung ringkasan kategori foto pada proposal aktif
  const categoryPhotoCounts = useMemo(() => {
    const counts: Record<GalleryCategory, number> = {
      penerima: 0,
      survey: 0,
      ktp: 0,
      kk: 0,
      rumah: 0,
      lainnya: 0,
    };
    for (const slot of mergedSlots) {
      if (slot.kind !== 'kpm') continue;
      const docs = slot.record.documents;
      if (hasRenderableMedia(docs.penerima)) counts.penerima += 1;
      if (hasRenderableMedia(docs.survey)) counts.survey += 1;
      if (hasRenderableMedia(docs.ktp)) counts.ktp += 1;
      if (hasRenderableMedia(docs.kk)) counts.kk += 1;
      if ((docs.rumah || []).some((d) => hasRenderableMedia(d))) counts.rumah += 1;
      if ((docs.lainnya || []).some((d) => hasRenderableMedia(d))) counts.lainnya += 1;
    }
    return counts;
  }, [mergedSlots]);

  const getKelurahanOfRecord = (rec: KpmRecord): string => {
    if (rec.kelurahan?.trim()) return rec.kelurahan.trim();
    const dom = resolveKpmDomicile(rec, proposals, wilayahList);
    return (dom.kelurahan || '').trim();
  };

  const kelurahanOptions = useMemo(() => {
    const set = new Set<string>();
    for (const slot of mergedSlots) {
      if (slot.kind !== 'kpm') continue;
      const kel = getKelurahanOfRecord(slot.record);
      if (kel) set.add(kel);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [mergedSlots, proposals, wilayahList]);

  const isMultiKelurahan = useMemo(() => {
    if (!activeProposal) return false;
    return isKecamatanProposal(activeProposal.namaProposal) || kelurahanOptions.length > 1;
  }, [activeProposal, kelurahanOptions]);

  const getDocsForSlot = (rec: KpmRecord, cat: GalleryCategory): KpmDocumentFile[] => {
    if (cat === 'rumah' || cat === 'lainnya') {
      return (rec.documents[cat] || []).filter((d) => hasRenderableMedia(d));
    }
    const single = rec.documents[cat];
    return single && hasRenderableMedia(single) ? [single] : [];
  };

  // Hitung ringkasan audit & statistik proposal aktif
  const activeStats = useMemo(() => {
    let totalKpm = 0;
    let emptyCount = 0;
    let withPhoto = 0;
    let attended = 0;
    let verifiedCount = 0;
    let mismatchCount = 0;

    for (const slot of mergedSlots) {
      if (slot.kind === 'empty') {
        emptyCount += 1;
        continue;
      }
      totalKpm += 1;
      if (slot.record.attendance?.present) attended += 1;
      const docs = getDocsForSlot(slot.record, category);
      if (docs.length > 0) withPhoto += 1;
      if (activeProposal && activeCategoryMeta.isSingle) {
        const st = auditMap[getAuditEntryKey(activeProposal.id, category, slot.record.id)];
        if (st === 'verified') verifiedCount += 1;
        else if (st === 'mismatch') mismatchCount += 1;
      }
    }

    return {
      totalKpm,
      emptyCount,
      withPhoto,
      missingPhoto: Math.max(0, totalKpm - withPhoto),
      attended,
      verifiedCount,
      mismatchCount,
      percent: totalKpm > 0 ? Math.round((withPhoto / totalKpm) * 100) : 0,
    };
  }, [mergedSlots, category, activeProposal, activeCategoryMeta.isSingle, auditMap]);

  // Filter slot sesuai pencarian, kelurahan, status foto, dan baris kosong
  const filteredSlots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mergedSlots.filter((slot) => {
      if (slot.kind === 'empty') {
        if (!showEmptySlots) return false;
        if (statusFilter !== 'all') return false;
        if (kelurahanFilter !== 'all') return false;
        if (q) {
          const seqStr = String(slot.slotNumber).padStart(2, '0');
          return (
            seqStr.includes(q) ||
            (slot.emptySlot.item || '').toLowerCase().includes(q) ||
            (slot.emptySlot.previousKpmName || '').toLowerCase().includes(q) ||
            'kosong'.includes(q)
          );
        }
        return true;
      }

      const rec = slot.record;
      const recKel = getKelurahanOfRecord(rec);
      if (kelurahanFilter !== 'all' && recKel !== kelurahanFilter) {
        return false;
      }

      const docs = getDocsForSlot(rec, category);
      const hasPhoto = docs.length > 0;
      const auditStatus =
        activeProposal && activeCategoryMeta.isSingle
          ? auditMap[getAuditEntryKey(activeProposal.id, category, rec.id)]
          : undefined;

      if (statusFilter === 'with_photo' && !hasPhoto) return false;
      if (statusFilter === 'missing_photo' && hasPhoto) return false;
      if (statusFilter === 'verified' && auditStatus !== 'verified') return false;
      if (statusFilter === 'mismatch' && auditStatus !== 'mismatch') return false;

      if (q) {
        const seqStr = String(slot.slotNumber).padStart(2, '0');
        const haystack = [
          seqStr,
          rec.nama,
          rec.nikKtp,
          rec.item,
          rec.pengelola,
          recKel,
          rec.alamat,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [
    mergedSlots,
    showEmptySlots,
    statusFilter,
    kelurahanFilter,
    searchQuery,
    category,
    activeProposal,
    activeCategoryMeta.isSingle,
    auditMap,
  ]);

  const visibleSlots = useMemo(
    () => filteredSlots.slice(0, visibleLimit),
    [filteredSlots, visibleLimit]
  );

  // Kumpulan seluruh slide foto untuk navigasi Next/Prev di Lightbox
  const gallerySlides = useMemo<GalleryPhotoSlide[]>(() => {
    const slides: GalleryPhotoSlide[] = [];
    for (const slot of filteredSlots) {
      if (slot.kind !== 'kpm') continue;
      const docs = getDocsForSlot(slot.record, category);
      const seqLabel = String(slot.slotNumber).padStart(2, '0');
      docs.forEach((doc, idx) => {
        const subSuffix = docs.length > 1 ? ` (${idx + 1}/${docs.length})` : '';
        slides.push({
          slideId: `${slot.record.id}::${doc.id || idx}`,
          kpmId: slot.record.id,
          slotNumber: slot.slotNumber,
          seqLabel,
          record: slot.record,
          doc,
          title: `#${seqLabel} ${slot.record.nama} · ${activeCategoryMeta.label}${subSuffix}`,
          subIndexLabel: docs.length > 1 ? `${idx + 1}/${docs.length}` : undefined,
        });
      });
    }
    return slides;
  }, [filteredSlots, category, activeCategoryMeta.label]);

  const activeLightboxIdx = useMemo(() => {
    if (!lightboxSlideId) return -1;
    return gallerySlides.findIndex((s) => s.slideId === lightboxSlideId);
  }, [gallerySlides, lightboxSlideId]);

  const activeLightboxSlide =
    activeLightboxIdx >= 0 ? gallerySlides[activeLightboxIdx] : null;

  const updateAuditStatus = (kpmId: string, nextStatus: AuditStatus | null) => {
    if (!activeProposal) return;
    const key = getAuditEntryKey(activeProposal.id, category, kpmId);
    setAuditMap((prev) => {
      const next = { ...prev };
      if (nextStatus) {
        next[key] = nextStatus;
      } else {
        delete next[key];
      }
      saveAuditMap(next);
      return next;
    });
  };

  const lightboxAuditContext: DocumentLightboxAuditContext | undefined = useMemo(() => {
    if (!activeLightboxSlide || !activeProposal || !activeCategoryMeta.isSingle) {
      return undefined;
    }
    const rec = activeLightboxSlide.record;
    const auditKey = getAuditEntryKey(activeProposal.id, category, rec.id);
    const singleCategory = category as SingleDocumentKey;

    return {
      expectedLabel: `Slot #${activeLightboxSlide.seqLabel} · ${rec.nama}${
        rec.item ? ` (${rec.item})` : ''
      }`,
      status: auditMap[auditKey],
      onMarkStatus: (nextStatus, advanceNext) => {
        updateAuditStatus(rec.id, nextStatus);
        if (advanceNext && activeLightboxIdx >= 0 && activeLightboxIdx + 1 < gallerySlides.length) {
          setLightboxSlideId(gallerySlides[activeLightboxIdx + 1].slideId);
        }
      },
      onSwapClick:
        canUpdate && onSwapPenerimaPhoto && activeProposal.status !== 'locked'
          ? () => {
              setLightboxSlideId(null);
              setSwapTarget({ record: rec, category: singleCategory });
            }
          : undefined,
    };
  }, [
    activeLightboxSlide,
    activeProposal,
    activeCategoryMeta.isSingle,
    category,
    auditMap,
    activeLightboxIdx,
    gallerySlides,
    canUpdate,
    onSwapPenerimaPhoto,
  ]);

  const triggerPhotoUpload = (
    rec: KpmRecord,
    source: PhotoCaptureSource,
    existingDoc?: KpmDocumentFile
  ) => {
    if (!canUpdate || !onEnqueuePhoto || activeProposal?.status === 'locked') return;
    pendingUploadTargetRef.current = { record: rec, existingDoc };
    if (source === 'camera') {
      cameraInputRef.current?.click();
    } else {
      uploadInputRef.current?.click();
    }
  };

  const handleSelectedUploadFile = async (
    e: ChangeEvent<HTMLInputElement>,
    source: PhotoCaptureSource
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const target = pendingUploadTargetRef.current;
    pendingUploadTargetRef.current = null;
    if (!file || !target || !onEnqueuePhoto) return;

    try {
      await onEnqueuePhoto(target.record.id, {
        file,
        source,
        category,
        label: `${activeCategoryMeta.label} (${target.record.nama})`,
        existingDoc: target.existingDoc,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal memproses foto unggahan.',
      });
    }
  };

  const handleExportLpjPdf = async () => {
    if (!activeProposal || !activeCategoryMeta.isSingle || isExportingPdf) return;
    const exportSlots = filteredSlots.filter((s) => s.kind === 'kpm');
    if (exportSlots.length === 0) {
      setFeedback({
        type: 'error',
        message: 'Tidak ada data KPM yang cocok pada filter aktif untuk dicetak ke LPJ Foto.',
      });
      return;
    }

    setFeedback(null);
    setIsExportingPdf(true);
    setExportProgress({ done: 0, total: exportSlots.length });
    try {
      const { exportProposalPhotoLpjPdf } = await import('../utils/pdfExporter');
      const statusLabel =
        statusFilter === 'with_photo'
          ? 'Sudah Ada Foto'
          : statusFilter === 'missing_photo'
            ? 'Belum Ada Foto'
            : statusFilter === 'verified'
              ? 'Sesuai Audit'
              : statusFilter === 'mismatch'
                ? 'Tertukar'
                : undefined;

      const res = await exportProposalPhotoLpjPdf({
        proposal: activeProposal,
        mergedSlots: exportSlots,
        items,
        wilayahList,
        reportTemplate,
        layoutMode: lpjLayoutMode,
        photoCategory: category as SingleDocumentKey,
        kelurahanFilter,
        statusFilterLabel: statusLabel,
        onProgress: (done, total) => setExportProgress({ done, total }),
      });

      setFeedback({
        type: 'success',
        message: res.openedNative
          ? `PDF LPJ Foto "${res.savedFileName}" (${res.photoLoadedCount}/${res.count} foto termuat) berhasil dibuat.`
          : `PDF LPJ Foto "${res.savedFileName}" (${res.photoLoadedCount}/${res.count} foto termuat) berhasil diunduh.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal membuat PDF LPJ Foto.',
      });
    } finally {
      setIsExportingPdf(false);
      setExportProgress(null);
    }
  };

  const handleExportZip = async () => {
    if (!activeProposal || isExportingZip) return;
    setFeedback(null);
    setPendingIosZipFile(null);
    setIsExportingZip(true);
    setExportProgress({ done: 0, total: activeStats.withPhoto || 1 });
    try {
      const { exportProposalPhotosZip } = await import('../utils/photoZipExporter');
      const res = await exportProposalPhotosZip({
        proposalName: activeProposal.namaProposal,
        tahun: activeProposal.tahun,
        mergedSlots: filteredSlots,
        category,
        kelurahanFilter,
        onProgress: (done, total) => setExportProgress({ done, total }),
      });

      if (res.pendingIosFile) {
        setPendingIosZipFile(res.pendingIosFile);
      }

      setFeedback({
        type: 'success',
        message: res.pendingIosFile
          ? `ZIP siap (${res.exportedCount} foto). Ketuk tombol "Bagikan / Simpan ZIP" untuk menyimpan ke iPhone.`
          : `ZIP "${res.savedFileName}" berhasil diunduh (${res.exportedCount} foto${
              res.failedCount > 0 ? `, ${res.failedCount} gagal` : ''
            }).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal membuat arsip ZIP foto.',
      });
    } finally {
      setIsExportingZip(false);
      setExportProgress(null);
    }
  };

  const handleTriggerIosZipShare = async () => {
    if (!pendingIosZipFile) return;
    try {
      const { triggerIosShareZipFile } = await import('../utils/photoZipExporter');
      const shared = await triggerIosShareZipFile(pendingIosZipFile);
      if (shared) {
        setPendingIosZipFile(null);
      }
    } catch {
      // user cancelled
    }
  };

  const isLockedProposal = activeProposal?.status === 'locked';

  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      {/* Hidden File Inputs for Direct Card Photo Upload */}
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handleSelectedUploadFile(e, 'file')}
        className="hidden"
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => void handleSelectedUploadFile(e, 'camera')}
        className="hidden"
      />

      {/* Sticky Top Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-md md:px-6">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Kembali</span>
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Images className="h-4 w-4 shrink-0 text-teal-700" />
                <h1 className="truncate text-sm font-bold text-slate-900 sm:text-base">
                  Galeri Foto Pembagian
                </h1>
              </div>
              <p className="truncate text-[11px] text-slate-500">
                {activeProposal
                  ? `${activeProposal.namaProposal} (${activeProposal.tahun}) · ${activeStats.withPhoto}/${activeStats.totalKpm} foto (${activeStats.percent}%)`
                  : `${proposals.length} proposal · ${records.length} data KPM`}
              </p>
            </div>
          </div>

          {activeProposal && onOpenProposalDetail && (
            <button
              type="button"
              onClick={() => onOpenProposalDetail(activeProposal.id)}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-100"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Detail Proposal</span>
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-4 p-4 md:p-6">
        {/* Control Panel: Pilih Tahun, Proposal, Kategori Foto, Export */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4 shadow-2xs">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-[160px_1fr_auto]">
            {/* Filter Tahun */}
            <div>
              <label
                htmlFor="gallery-year-select"
                className="block text-[11px] font-bold uppercase tracking-wider text-slate-500"
              >
                Tahun
              </label>
              <select
                id="gallery-year-select"
                value={filterYear}
                onChange={(e) => {
                  setFilterYear(e.target.value);
                  setKelurahanFilter('all');
                  setVisibleLimit(PAGE_INCREMENT);
                }}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-teal-700 focus:outline-none"
              >
                <option value="all">Semua Tahun</option>
                {yearOptions.map((yr) => (
                  <option key={yr} value={yr}>
                    Tahun {yr}
                  </option>
                ))}
              </select>
            </div>

            {/* Pilih Proposal */}
            <div>
              <label
                htmlFor="gallery-proposal-select"
                className="block text-[11px] font-bold uppercase tracking-wider text-slate-500"
              >
                Pilih Proposal ({proposalsInYear.length})
              </label>
              <select
                id="gallery-proposal-select"
                value={activeProposal?.id || ''}
                onChange={(e) => {
                  setSelectedProposalId(e.target.value);
                  setKelurahanFilter('all');
                  setSearchQuery('');
                  setLightboxSlideId(null);
                  setVisibleLimit(PAGE_INCREMENT);
                }}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-teal-700 focus:outline-none"
              >
                {proposalsInYear.length === 0 ? (
                  <option value="">Tidak ada proposal</option>
                ) : (
                  proposalsInYear.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.namaProposal} ({p.tahun}){p.status === 'locked' ? ' [Terkunci]' : ''}
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* Export Actions */}
            <div className="flex flex-wrap items-end gap-2">
              {activeCategoryMeta.isSingle && (
                <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
                  <button
                    type="button"
                    onClick={() => setLpjLayoutMode('4up')}
                    className={`rounded-lg px-2 py-1.5 text-[11px] font-bold transition-colors ${
                      lpjLayoutMode === '4up'
                        ? 'bg-white text-teal-800 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    4/Hal
                  </button>
                  <button
                    type="button"
                    onClick={() => setLpjLayoutMode('6up')}
                    className={`rounded-lg px-2 py-1.5 text-[11px] font-bold transition-colors ${
                      lpjLayoutMode === '6up'
                        ? 'bg-white text-teal-800 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    6/Hal
                  </button>
                  <button
                    type="button"
                    disabled={!activeProposal || activeStats.totalKpm === 0 || isExportingPdf}
                    onClick={() => void handleExportLpjPdf()}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-teal-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                  >
                    {isExportingPdf ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>
                          {exportProgress
                            ? `${exportProgress.done}/${exportProgress.total}`
                            : 'PDF...'}
                        </span>
                      </>
                    ) : (
                      <>
                        <FileText className="h-3.5 w-3.5" />
                        <span>LPJ PDF</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              <button
                type="button"
                disabled={!activeProposal || activeStats.withPhoto === 0 || isExportingZip}
                onClick={() => void handleExportZip()}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isExportingZip ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>
                      {exportProgress
                        ? `ZIP ${exportProgress.done}/${exportProgress.total}`
                        : 'Membuat ZIP...'}
                    </span>
                  </>
                ) : (
                  <>
                    <Archive className="h-3.5 w-3.5 text-teal-700" />
                    <span>Download ZIP ({activeStats.withPhoto})</span>
                  </>
                )}
              </button>

              {pendingIosZipFile && (
                <button
                  type="button"
                  onClick={() => void handleTriggerIosZipShare()}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>Bagikan / Simpan ZIP</span>
                </button>
              )}
            </div>
          </div>

          {/* Category Tabs */}
          <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
            {CATEGORY_OPTIONS.map((opt) => {
              const active = category === opt.key;
              const cnt = categoryPhotoCounts[opt.key];
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    setCategory(opt.key);
                    setLightboxSlideId(null);
                    setVisibleLimit(PAGE_INCREMENT);
                    if (!opt.isSingle && (statusFilter === 'verified' || statusFilter === 'mismatch')) {
                      setStatusFilter('all');
                    }
                  }}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-teal-700 bg-teal-700 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span>{opt.label}</span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      active
                        ? 'bg-white/20 text-white'
                        : cnt > 0
                          ? 'bg-teal-100 text-teal-800'
                          : 'bg-slate-200/70 text-slate-500'
                    }`}
                  >
                    {cnt}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Summary Strip + Filters */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-700 tabular-nums">
                Total KPM: <strong className="text-slate-900">{activeStats.totalKpm}</strong>
              </span>
              <span className="rounded-lg bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800 tabular-nums">
                Ada Foto: <strong>{activeStats.withPhoto}</strong> ({activeStats.percent}%)
              </span>
              <span className="rounded-lg bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 tabular-nums">
                Belum Ada: <strong>{activeStats.missingPhoto}</strong>
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg bg-teal-50 px-2.5 py-1 font-semibold text-teal-800 tabular-nums">
                <UserCheck className="h-3.5 w-3.5" />
                Hadir: <strong>{activeStats.attended}</strong>
              </span>
              {activeCategoryMeta.isSingle && activeStats.verifiedCount > 0 && (
                <span className="rounded-lg bg-emerald-100/80 px-2.5 py-1 font-semibold text-emerald-900 tabular-nums">
                  Sesuai: {activeStats.verifiedCount}
                </span>
              )}
              {activeCategoryMeta.isSingle && activeStats.mismatchCount > 0 && (
                <span className="rounded-lg bg-rose-100 px-2.5 py-1 font-semibold text-rose-800 tabular-nums">
                  Tertukar: {activeStats.mismatchCount}
                </span>
              )}
            </div>

            {activeStats.emptyCount > 0 && (
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600">
                <input
                  type="checkbox"
                  checked={showEmptySlots}
                  onChange={(e) => setShowEmptySlots(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                />
                <span>Tampilkan {activeStats.emptyCount} baris kosong</span>
              </label>
            )}
          </div>

          {/* Search & Sub-filters */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-[1fr_200px_200px]">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setVisibleLimit(PAGE_INCREMENT);
                }}
                placeholder="Cari nomor urut, nama KPM, NIK, item, atau pengelola..."
                className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pr-9 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Hapus pencarian"
                  className="absolute top-1/2 right-2.5 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as PhotoPresenceFilter);
                setVisibleLimit(PAGE_INCREMENT);
              }}
              aria-label="Filter status foto"
              className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 focus:border-teal-700 focus:outline-none"
            >
              <option value="all">Status: Semua KPM</option>
              <option value="with_photo">Sudah Ada Foto ({activeStats.withPhoto})</option>
              <option value="missing_photo">Belum Ada Foto ({activeStats.missingPhoto})</option>
              {activeCategoryMeta.isSingle && (
                <>
                  <option value="verified">Audit: Sudah Sesuai ({activeStats.verifiedCount})</option>
                  <option value="mismatch">Audit: Tertukar ({activeStats.mismatchCount})</option>
                </>
              )}
            </select>

            {isMultiKelurahan && kelurahanOptions.length > 0 ? (
              <select
                value={kelurahanFilter}
                onChange={(e) => {
                  setKelurahanFilter(e.target.value);
                  setVisibleLimit(PAGE_INCREMENT);
                }}
                aria-label="Filter kelurahan"
                className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 focus:border-teal-700 focus:outline-none"
              >
                <option value="all">Semua Kelurahan ({kelurahanOptions.length})</option>
                {kelurahanOptions.map((kel) => (
                  <option key={kel} value={kel}>
                    Kel. {kel}
                  </option>
                ))}
              </select>
            ) : (
              <div className="flex min-h-[40px] items-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-500">
                Menampilkan {filteredSlots.length} item
              </div>
            )}
          </div>

          {feedback && (
            <div
              role="status"
              className={`flex items-start justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                feedback.type === 'success'
                  ? 'border-teal-200 bg-teal-50 text-teal-900'
                  : 'border-rose-200 bg-rose-50 text-rose-900'
              }`}
            >
              <div className="flex items-start gap-2">
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                )}
                <p className="font-medium leading-snug">{feedback.message}</p>
              </div>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="rounded p-0.5 text-slate-400 hover:text-slate-600"
                aria-label="Tutup notifikasi"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </section>

        {/* Gallery Grid */}
        {!activeProposal ? (
          <div className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center">
            <Images className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-3 text-sm font-bold text-slate-900">Belum ada proposal tersedia</p>
            <p className="mt-1 text-xs text-slate-500">
              Tambahkan proposal terlebih dahulu untuk mengelola galeri foto penyaluran.
            </p>
          </div>
        ) : filteredSlots.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center">
            <Images className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-3 text-sm font-bold text-slate-900">
              {activeStats.totalKpm === 0
                ? 'Belum ada KPM berstatus Diterima di proposal ini'
                : 'Tidak ada foto atau KPM yang sesuai dengan filter'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Ubah kata kunci pencarian, kategori foto, atau filter status di atas.
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {visibleSlots.map((slot) => {
                const seqLabel = String(slot.slotNumber).padStart(2, '0');

                if (slot.kind === 'empty') {
                  return (
                    <div
                      key={`empty-${slot.slotNumber}`}
                      className="flex flex-col justify-between rounded-2xl border border-dashed border-amber-300 bg-amber-50/60 p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-lg border border-amber-300 bg-amber-100 px-2 py-0.5 font-mono text-xs font-bold text-amber-900 tabular-nums">
                          #{seqLabel}
                        </span>
                        {slot.emptySlot.item && (
                          <span className="rounded-md bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                            {slot.emptySlot.item}
                          </span>
                        )}
                      </div>
                      <div className="my-6 text-center">
                        <p className="text-xs font-bold text-amber-900">Baris Kosong</p>
                        <p className="mt-0.5 text-[11px] text-amber-800/80">
                          {slot.emptySlot.previousKpmName
                            ? `Bekas ${slot.emptySlot.previousKpmName}`
                            : 'Slot pengganti belum terisi'}
                        </p>
                      </div>
                      <div className="text-center text-[10px] font-medium text-amber-700">
                        Isi melalui Detail Proposal
                      </div>
                    </div>
                  );
                }

                const rec = slot.record;
                const docs = getDocsForSlot(rec, category);
                const primaryDoc = docs[0];
                const hasPhoto = Boolean(primaryDoc);
                const isPending = primaryDoc ? isLocalPendingDocument(primaryDoc) : false;
                const recKel = getKelurahanOfRecord(rec);
                const auditStatus = activeCategoryMeta.isSingle
                  ? auditMap[getAuditEntryKey(activeProposal.id, category, rec.id)]
                  : undefined;
                const primarySlideId = primaryDoc
                  ? `${rec.id}::${primaryDoc.id || 0}`
                  : null;
                const canModifyThisCard =
                  Boolean(canUpdate && onEnqueuePhoto && !isLockedProposal);
                const canSwapThisCard = Boolean(
                  canUpdate &&
                    onSwapPenerimaPhoto &&
                    activeCategoryMeta.isSingle &&
                    !isLockedProposal &&
                    hasPhoto
                );

                return (
                  <article
                    key={rec.id}
                    className={`flex flex-col overflow-hidden rounded-2xl border bg-white shadow-2xs transition-shadow hover:shadow-sm ${
                      auditStatus === 'mismatch'
                        ? 'border-rose-300 ring-1 ring-rose-200'
                        : auditStatus === 'verified'
                          ? 'border-emerald-300'
                          : 'border-slate-200'
                    }`}
                  >
                    {/* Thumbnail Area */}
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
                      {primaryDoc ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (primarySlideId) {
                              setLightboxSlideId(primarySlideId);
                            } else if (onPreviewDocument) {
                              onPreviewDocument(primaryDoc, `#${seqLabel} ${rec.nama}`);
                            }
                          }}
                          className="group relative block h-full w-full text-left"
                        >
                          <DriveImage
                            doc={primaryDoc}
                            alt={`#${seqLabel} ${rec.nama}`}
                            fallbackWidth={600}
                            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                          />
                          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-slate-950/60 to-transparent" />
                          <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-lg bg-slate-900/80 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
                            <Eye className="h-3 w-3" />
                            <span>{docs.length > 1 ? `${docs.length} Foto` : 'Zoom'}</span>
                          </span>
                        </button>
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center p-3 text-center">
                          <Images className="h-7 w-7 text-slate-300" />
                          <p className="mt-1.5 text-[11px] font-semibold text-slate-500">
                            Belum ada {activeCategoryMeta.shortLabel.toLowerCase()}
                          </p>
                          {canModifyThisCard && (
                            <div className="mt-2 flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => triggerPhotoUpload(rec, 'camera')}
                                className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-teal-800"
                              >
                                <Camera className="h-3 w-3" />
                                <span>Kamera</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => triggerPhotoUpload(rec, 'file')}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                <ImagePlus className="h-3 w-3" />
                                <span>File</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Top Badges */}
                      <div className="pointer-events-none absolute top-2 right-2 left-2 flex items-start justify-between gap-1">
                        <div className="flex items-center gap-1">
                          <span className="rounded-lg bg-slate-900/85 px-2 py-0.5 font-mono text-[11px] font-bold text-white backdrop-blur-xs tabular-nums">
                            #{seqLabel}
                          </span>
                          {rec.item && (
                            <span className="rounded-lg bg-white/90 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-900 shadow-2xs">
                              {rec.item}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-col items-end gap-1">
                          {isPending && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/95 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-2xs">
                              <Clock className="h-2.5 w-2.5" />
                              <span>Antrean</span>
                            </span>
                          )}
                          {auditStatus === 'verified' && (
                            <span className="inline-flex items-center gap-0.5 rounded-md bg-emerald-600/95 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-2xs">
                              <Check className="h-2.5 w-2.5" />
                              <span>Sesuai</span>
                            </span>
                          )}
                          {auditStatus === 'mismatch' && (
                            <span className="inline-flex items-center gap-0.5 rounded-md bg-rose-600/95 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-2xs">
                              <AlertTriangle className="h-2.5 w-2.5" />
                              <span>Tertukar</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Metadata & Actions */}
                    <div className="flex flex-1 flex-col justify-between space-y-2 p-3">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900" title={rec.nama}>
                          {rec.nama}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-slate-500 tabular-nums">
                          {rec.nikKtp || '-'}
                        </p>
                        {(recKel || rec.pengelola) && (
                          <p className="mt-0.5 truncate text-[10px] text-slate-500">
                            {[recKel, rec.pengelola].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-1 border-t border-slate-100 pt-2">
                        <div className="flex items-center gap-1">
                          {canModifyThisCard && hasPhoto && (
                            <button
                              type="button"
                              onClick={() => triggerPhotoUpload(rec, 'file', primaryDoc)}
                              title="Ganti Foto"
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              <ImagePlus className="h-3 w-3" />
                              <span>Ganti</span>
                            </button>
                          )}
                          {canSwapThisCard && (
                            <button
                              type="button"
                              onClick={() =>
                                setSwapTarget({
                                  record: rec,
                                  category: category as SingleDocumentKey,
                                })
                              }
                              title="Tukar / Pindah Foto ke KPM lain"
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2 text-[10px] font-semibold text-teal-800 hover:bg-teal-100"
                            >
                              <ArrowLeftRight className="h-3 w-3" />
                              <span>Tukar</span>
                            </button>
                          )}
                        </div>

                        {onSelectKpm && (
                          <button
                            type="button"
                            onClick={() => onSelectKpm(rec)}
                            className="inline-flex h-7 items-center rounded-lg border border-slate-200 bg-white px-2 text-[10px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Detail KPM
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {visibleSlots.length < filteredSlots.length && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((prev) => prev + PAGE_INCREMENT)}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-xs font-bold text-slate-800 shadow-2xs transition-colors hover:bg-slate-50"
                >
                  <span>
                    Tampilkan Lebih Banyak ({filteredSlots.length - visibleSlots.length} tersisa)
                  </span>
                </button>
              </div>
            )}
          </>
        )}
      </main>

      {/* Gallery Lightbox with Prev/Next & DINSOS Verification Audit */}
      {activeLightboxSlide && (
        <DocumentLightbox
          documentFile={activeLightboxSlide.doc}
          title={activeLightboxSlide.title}
          positionLabel={`${activeLightboxIdx + 1} / ${gallerySlides.length}`}
          hasPrev={activeLightboxIdx > 0}
          hasNext={activeLightboxIdx >= 0 && activeLightboxIdx + 1 < gallerySlides.length}
          onPrev={() => {
            if (activeLightboxIdx > 0) {
              setLightboxSlideId(gallerySlides[activeLightboxIdx - 1].slideId);
            }
          }}
          onNext={() => {
            if (activeLightboxIdx + 1 < gallerySlides.length) {
              setLightboxSlideId(gallerySlides[activeLightboxIdx + 1].slideId);
            }
          }}
          auditContext={lightboxAuditContext}
          onClose={() => setLightboxSlideId(null)}
        />
      )}

      {/* Swap Photo Modal */}
      {swapTarget && onSwapPenerimaPhoto && (
        <SwapPenerimaPhotoModal
          open
          sourceRecord={swapTarget.record}
          initialCategory={swapTarget.category}
          allRecords={records}
          proposals={proposals}
          items={items}
          wilayahList={wilayahList}
          proposalSlotMap={proposalSlotMap}
          onClose={() => setSwapTarget(null)}
          onConfirmSwap={async (sourceId, targetId, cat) => {
            const ok = await onSwapPenerimaPhoto(sourceId, targetId, cat);
            if (ok) {
              setFeedback({
                type: 'success',
                message: 'Foto berhasil ditukar / dipindahkan antar KPM.',
              });
            }
            return ok;
          }}
        />
      )}
    </div>
  );
}
