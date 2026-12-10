import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crop,
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  Sparkles,
  Square,
} from 'lucide-react';
import {
  DEFAULT_PROPOSAL_PROGRAM_NAME,
  INITIAL_WILAYAH_LIST,
  TAHUN_OPTIONS,
} from '../data/kpmOptions';
import {
  DEFAULT_KOP_LOGO_URL,
  DEFAULT_PROPOSAL_REPORT_ALBUM,
  ItemBantuan,
  KpmDocumentFile,
  KpmRecord,
  PhotoSmartCropBox,
  ProposalChecklist,
  ProposalDocuments,
  ProposalRecord,
  ProposalReportMetaEntry,
  ProposalReportMetaMap,
  ProposalSlotMap,
  ProposalTipe,
  ReportTemplateConfig,
  WilayahKabKota,
} from '../types/kpm';
import {
  buildMergedProposalSlots,
  formatUploadDateTime,
  hasRenderableMedia,
  resolveProposalSlotStateForGroup,
} from '../utils/imageProcessor';
import { toggleManualProposalChecklistItem } from '../utils/proposalChecklist';
import {
  DEFAULT_LAPORAN_KOP,
  LaporanClosingPlacement,
  LaporanGridCell,
  LaporanKpmLabelFormat,
  LaporanKopConfig,
  LaporanOrientation,
  buildLaporanDokumentasiPages,
  exportLaporanDokumentasiPdf,
  formatLaporanKpmHeaderParts,
  getReportPhotoCropKey,
  getReportPhotoSignature,
  normalizePhotoSmartCropBox,
  resolveDefaultLaporanLocationMeta,
} from '../utils/pdfExporter';
import { detectReportPhotoSmartCrop } from '../services/reportSmartCrop';
import { useIsDesktopWeb } from '../utils/platform';
import { useOfflineStatus } from '../contexts/OfflineContext';
import {
  ProposalIntermezzoAlbumEditor,
  ProposalProgramSelector,
  normalizeProposalReportAlbum,
} from './ProposalIntermezzoAlbumEditor';
import { CroppedReportImage, ReportPhotoCropModal } from './ReportPhotoCropModal';

interface MenuLaporanViewProps {
  selectedYear?: string;
  proposals: ProposalRecord[];
  records: KpmRecord[];
  items: ItemBantuan[];
  wilayahList?: WilayahKabKota[];
  proposalSlotMap?: ProposalSlotMap;
  reportTemplate?: ReportTemplateConfig;
  proposalReportMetaMap?: ProposalReportMetaMap;
  canUpdate?: boolean;
  onSaveProposalReportMeta?: (
    proposalId: string,
    patch: Partial<ProposalReportMetaEntry>
  ) => void;
  onUpdateProposalDocuments?: (
    proposalId: string,
    documents: ProposalDocuments,
    checklist: ProposalChecklist
  ) => void | Promise<void>;
  onSelectKpm?: (record: KpmRecord) => void;
  onPreviewDocument: (file: KpmDocumentFile, title: string) => void;
  onBack: () => void;
}

function doesRecordBelongToProposal(record: KpmRecord, proposal: ProposalRecord): boolean {
  if (record.validasi !== 'accepted') return false;
  if (record.proposalId && record.proposalId === proposal.id) return true;
  if (
    !record.proposalId &&
    record.tahun === proposal.tahun &&
    record.proposal.trim().toLowerCase() === proposal.namaProposal.trim().toLowerCase()
  ) {
    return true;
  }
  return false;
}

type PdfExportPageScope = 'all' | 'current' | 'custom';

function parsePageRangeExpression(
  expr: string,
  maxPage: number
): { pageNumbers: number[]; invalidTokens: string[] } {
  const trimmed = expr.trim();
  if (!trimmed || maxPage <= 0) {
    return { pageNumbers: [], invalidTokens: [] };
  }
  const tokens = trimmed
    .split(/[,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  const selected = new Set<number>();
  const invalidTokens: string[] = [];

  for (const token of tokens) {
    const rangeMatch = token.match(/^(\d+)\s*[-–]\s*(\d+)$/);
    if (rangeMatch) {
      const startRaw = Number(rangeMatch[1]);
      const endRaw = Number(rangeMatch[2]);
      if (
        !Number.isInteger(startRaw) ||
        !Number.isInteger(endRaw) ||
        startRaw < 1 ||
        endRaw < 1 ||
        startRaw > maxPage ||
        endRaw > maxPage
      ) {
        invalidTokens.push(token);
        continue;
      }
      const from = Math.min(startRaw, endRaw);
      const to = Math.max(startRaw, endRaw);
      for (let p = from; p <= to; p += 1) {
        selected.add(p);
      }
      continue;
    }

    if (/^\d+$/.test(token)) {
      const num = Number(token);
      if (num >= 1 && num <= maxPage) {
        selected.add(num);
      } else {
        invalidTokens.push(token);
      }
      continue;
    }

    invalidTokens.push(token);
  }

  return {
    pageNumbers: Array.from(selected).sort((a, b) => a - b),
    invalidTokens,
  };
}

function formatPageNumberListCompact(pageNumbers: number[]): string {
  if (pageNumbers.length === 0) return '';
  const sorted = Array.from(new Set(pageNumbers)).sort((a, b) => a - b);
  const parts: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i <= sorted.length; i += 1) {
    const cur = sorted[i];
    if (cur === prev + 1) {
      prev = cur;
      continue;
    }
    parts.push(start === prev ? `${start}` : `${start}-${prev}`);
    start = cur;
    prev = cur;
  }
  return parts.join(', ');
}

export function MenuLaporanView({
  selectedYear = 'all',
  proposals,
  records,
  items,
  wilayahList = INITIAL_WILAYAH_LIST,
  proposalSlotMap = {},
  reportTemplate,
  proposalReportMetaMap = {},
  canUpdate = true,
  onSaveProposalReportMeta,
  onUpdateProposalDocuments,
  onSelectKpm,
  onPreviewDocument,
  onBack,
}: MenuLaporanViewProps) {
  const isDesktopWeb = useIsDesktopWeb();
  const isNativeApp = !isDesktopWeb;
  const { isOffline } = useOfflineStatus();

  const yearOptions = useMemo(() => {
    const set = new Set<string>(TAHUN_OPTIONS);
    proposals.forEach((p) => {
      if (p.tahun) set.add(p.tahun);
    });
    if (selectedYear && selectedYear !== 'all') set.add(selectedYear);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [proposals, selectedYear]);

  const initialYear = useMemo(() => {
    if (selectedYear && selectedYear !== 'all' && yearOptions.includes(selectedYear)) {
      return selectedYear;
    }
    if (yearOptions.includes('2026')) return '2026';
    return yearOptions[0] || '2026';
  }, [selectedYear, yearOptions]);

  const [filterYear, setFilterYear] = useState<string>(initialYear);
  const [filterTipe, setFilterTipe] = useState<'all' | ProposalTipe>('all');
  const [filterDelivery, setFilterDelivery] = useState<'all' | 'pending' | 'submitted'>('all');
  const [selectedProposalId, setSelectedProposalId] = useState<string>('');
  const [isUpdatingDeliveryStatus, setIsUpdatingDeliveryStatus] = useState(false);

  const baseProposals = useMemo(() => {
    return proposals
      .filter((p) => {
        if (filterYear && p.tahun !== filterYear) return false;
        if (filterTipe !== 'all' && p.tipe !== filterTipe) return false;
        return true;
      })
      .sort((a, b) => a.namaProposal.localeCompare(b.namaProposal, 'id'));
  }, [proposals, filterYear, filterTipe]);

  const deliveryStats = useMemo(() => {
    let submitted = 0;
    for (let i = 0; i < baseProposals.length; i += 1) {
      if (baseProposals[i].checklist?.laporanFoto) submitted += 1;
    }
    return {
      total: baseProposals.length,
      submitted,
      pending: baseProposals.length - submitted,
    };
  }, [baseProposals]);

  const filteredProposals = useMemo(() => {
    if (filterDelivery === 'all') return baseProposals;
    return baseProposals.filter((p) => {
      const isSubmitted = Boolean(p.checklist?.laporanFoto);
      return filterDelivery === 'submitted' ? isSubmitted : !isSubmitted;
    });
  }, [baseProposals, filterDelivery]);

  // Pastikan selalu ada proposal terpilih jika tersedia
  useEffect(() => {
    if (filteredProposals.length === 0) {
      if (selectedProposalId) setSelectedProposalId('');
      return;
    }
    const exists = filteredProposals.some((p) => p.id === selectedProposalId);
    if (!exists) {
      setSelectedProposalId(filteredProposals[0].id);
    }
  }, [filteredProposals, selectedProposalId]);

  const activeProposal = useMemo(
    () => filteredProposals.find((p) => p.id === selectedProposalId) || null,
    [filteredProposals, selectedProposalId]
  );

  const activeLaporanFotoSubmitted = Boolean(activeProposal?.checklist?.laporanFoto);
  const activeLaporanFotoSubmittedAt = activeProposal?.checklist?.laporanFotoAt;
  const canToggleLaporanFotoStatus = Boolean(
    activeProposal &&
      onUpdateProposalDocuments &&
      canUpdate &&
      !isOffline &&
      activeProposal.status !== 'locked'
  );

  const handleToggleLaporanFotoSubmitted = async () => {
    if (!activeProposal || !onUpdateProposalDocuments || isUpdatingDeliveryStatus) return;
    if (!canUpdate || isOffline || activeProposal.status === 'locked') return;
    setIsUpdatingDeliveryStatus(true);
    try {
      const existingDocs = activeProposal.documents || {};
      const nextChecklist = toggleManualProposalChecklistItem(
        activeProposal.checklist,
        'laporanFoto',
        !activeLaporanFotoSubmitted,
        existingDocs
      );
      await onUpdateProposalDocuments(activeProposal.id, existingDocs, nextChecklist);
    } finally {
      setIsUpdatingDeliveryStatus(false);
    }
  };

  // Hitung ringkasan foto per proposal dalam 1 pass O(N) untuk label dropdown
  const photoCountByProposalId = useMemo(() => {
    const map = new Map<string, { total: number; withPhoto: number }>();
    const byId = new Set<string>();
    const byYearName = new Map<string, string>();
    for (let i = 0; i < baseProposals.length; i += 1) {
      const p = baseProposals[i];
      map.set(p.id, { total: 0, withPhoto: 0 });
      byId.add(p.id);
      const nameKey = `${p.tahun}::${p.namaProposal.trim().toLowerCase()}`;
      if (!byYearName.has(nameKey)) {
        byYearName.set(nameKey, p.id);
      }
    }

    for (let i = 0; i < records.length; i += 1) {
      const r = records[i];
      if (r.validasi !== 'accepted') continue;
      let targetProposalId: string | undefined;
      if (r.proposalId) {
        if (byId.has(r.proposalId)) targetProposalId = r.proposalId;
      } else {
        targetProposalId = byYearName.get(
          `${r.tahun}::${r.proposal.trim().toLowerCase()}`
        );
      }
      if (!targetProposalId) continue;
      const bucket = map.get(targetProposalId);
      if (!bucket) continue;
      bucket.total += 1;
      if (r.documents.penerima && hasRenderableMedia(r.documents.penerima)) {
        bucket.withPhoto += 1;
      }
    }
    return map;
  }, [baseProposals, records]);

  // Metadata laporan tersimpan untuk proposal aktif
  const activeReportMeta: ProposalReportMetaEntry | undefined = activeProposal
    ? proposalReportMetaMap[activeProposal.id]
    : undefined;

  const activeAlbum = useMemo(
    () => normalizeProposalReportAlbum(activeReportMeta?.album || DEFAULT_PROPOSAL_REPORT_ALBUM),
    [activeReportMeta?.album]
  );

  const defaultLocationMeta = useMemo(() => {
    if (!activeProposal) return { lokasi: '', kecamatanKota: '' };
    return resolveDefaultLaporanLocationMeta(activeProposal, wilayahList);
  }, [activeProposal, wilayahList]);

  const savedProgramName =
    activeReportMeta?.namaProgram?.trim() ||
    activeProposal?.namaProgram?.trim() ||
    DEFAULT_PROPOSAL_PROGRAM_NAME;

  const [programName, setProgramName] = useState<string>(savedProgramName);
  const [lokasiOverride, setLokasiOverride] = useState<string>(defaultLocationMeta.lokasi);
  const [kecKotaOverride, setKecKotaOverride] = useState<string>(defaultLocationMeta.kecamatanKota);

  // Sinkronkan identitas saat proposal berganti
  useEffect(() => {
    setProgramName(savedProgramName);
    setLokasiOverride(defaultLocationMeta.lokasi);
    setKecKotaOverride(defaultLocationMeta.kecamatanKota);
  }, [activeProposal?.id, savedProgramName, defaultLocationMeta.lokasi, defaultLocationMeta.kecamatanKota]);

  // Kop instansi
  const [kopOpen, setKopOpen] = useState(false);
  const [kopConfig, setKopConfig] = useState<LaporanKopConfig>(() => ({
    ...DEFAULT_LAPORAN_KOP,
    logoUrl: reportTemplate?.kopLogoDataUrl || DEFAULT_KOP_LOGO_URL,
  }));

  // Opsi orientasi & susunan halaman
  const [orientation, setOrientation] = useState<LaporanOrientation>('portrait');
  const [includePage1, setIncludePage1] = useState(true);
  const [includePage2, setIncludePage2] = useState(true);
  const [includeClosing, setIncludeClosing] = useState(true);
  const [closingPlacement, setClosingPlacement] =
    useState<LaporanClosingPlacement>('fill_last_page');
  const [showIntermezzoCaption, setShowIntermezzoCaption] = useState(false);
  const [includeMissingKpmPhoto, setIncludeMissingKpmPhoto] = useState(true);
  const [kpmLabelFormat, setKpmLabelFormat] = useState<LaporanKpmLabelFormat>('number_only');
  const [exportPageScope, setExportPageScope] = useState<PdfExportPageScope>('all');
  const [customPageRangeInput, setCustomPageRangeInput] = useState<string>('1');

  // Panel ekspansi
  const [albumExpanded, setAlbumExpanded] = useState(true);
  const [missingListOpen, setMissingListOpen] = useState(false);

  // Slot KPM terurut sesuai urutan resmi proposal
  const mergedSlots = useMemo(() => {
    if (!activeProposal) return [];
    const groupRecords = records.filter((r) => doesRecordBelongToProposal(r, activeProposal));
    const { state: slotState } = resolveProposalSlotStateForGroup(
      proposalSlotMap,
      activeProposal.id,
      activeProposal.namaProposal,
      activeProposal.tahun,
      proposals
    );
    return buildMergedProposalSlots({
      groupRecords,
      slotState,
      proposals,
      catalog: items,
      wilayahList,
    });
  }, [activeProposal, records, proposalSlotMap, proposals, items, wilayahList]);

  const kpmStats = useMemo(() => {
    const kpmSlots = mergedSlots.filter(
      (s): s is Extract<(typeof mergedSlots)[number], { kind: 'kpm' }> => s.kind === 'kpm'
    );
    const withPhoto = kpmSlots.filter(
      (s) => s.record.documents.penerima && hasRenderableMedia(s.record.documents.penerima)
    );
    const missing = kpmSlots.filter(
      (s) => !(s.record.documents.penerima && hasRenderableMedia(s.record.documents.penerima))
    );
    return {
      totalKpm: kpmSlots.length,
      withPhotoCount: withPhoto.length,
      missingList: missing,
    };
  }, [mergedSlots]);

  // Daftar halaman laporan (sama persis antara pratinjau dan PDF)
  const reportPages = useMemo(
    () =>
      buildLaporanDokumentasiPages({
        mergedSlots,
        album: activeAlbum,
        includePage1,
        includePage2,
        includeClosing,
        closingPlacement,
        includeMissingKpmPhoto,
      }),
    [
      mergedSlots,
      activeAlbum,
      includePage1,
      includePage2,
      includeClosing,
      closingPlacement,
      includeMissingKpmPhoto,
    ]
  );

  const [previewPageIndex, setPreviewPageIndex] = useState(0);

  useEffect(() => {
    setPreviewPageIndex((prev) => {
      if (reportPages.length === 0) return 0;
      return Math.min(prev, reportPages.length - 1);
    });
  }, [reportPages.length]);

  useEffect(() => {
    setPreviewPageIndex(0);
    setMissingListOpen(false);
  }, [activeProposal?.id]);

  // Auto-Adjust (Mini-Zoom) state per proposal
  const savedPhotoCrops = useMemo(
    () => activeReportMeta?.photoCrops || {},
    [activeReportMeta?.photoCrops]
  );
  const [localPhotoCrops, setLocalPhotoCrops] = useState<Record<string, PhotoSmartCropBox>>(
    savedPhotoCrops
  );
  const [autoAdjustEnabled, setAutoAdjustEnabled] = useState<boolean>(
    activeReportMeta?.autoAdjustEnabled ?? true
  );
  const [isAutoAdjusting, setIsAutoAdjusting] = useState(false);
  const [autoAdjustProgress, setAutoAdjustProgress] = useState<{
    done: number;
    total: number;
    zoomed: number;
    currentLabel?: string;
  } | null>(null);
  const [autoAdjustFeedback, setAutoAdjustFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const autoAdjustAbortRef = useRef<AbortController | null>(null);
  const isAutoAdjustingRef = useRef(false);
  isAutoAdjustingRef.current = isAutoAdjusting;
  const prevProposalIdForCropRef = useRef<string | undefined>(activeProposal?.id);
  const [editingCropCell, setEditingCropCell] = useState<{
    cropKey: string;
    title: string;
    doc: KpmDocumentFile;
    kind: 'kpm' | 'intermezzo';
    photoSig: string;
  } | null>(null);

  useEffect(() => {
    const switchedProposal = prevProposalIdForCropRef.current !== activeProposal?.id;
    prevProposalIdForCropRef.current = activeProposal?.id;
    if (switchedProposal) {
      autoAdjustAbortRef.current?.abort();
      setLocalPhotoCrops(savedPhotoCrops);
      return;
    }
    if (!isAutoAdjustingRef.current) {
      setLocalPhotoCrops(savedPhotoCrops);
    }
  }, [activeProposal?.id, savedPhotoCrops]);

  useEffect(() => {
    setAutoAdjustEnabled(activeReportMeta?.autoAdjustEnabled ?? true);
  }, [activeProposal?.id, activeReportMeta?.autoAdjustEnabled]);

  useEffect(() => {
    setAutoAdjustFeedback(null);
  }, [activeProposal?.id]);

  useEffect(() => {
    return () => {
      autoAdjustAbortRef.current?.abort();
    };
  }, []);

  // Export state
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number } | null>(
    null
  );
  const [exportFeedback, setExportFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const canEditAlbum = Boolean(
    canUpdate &&
      onSaveProposalReportMeta &&
      activeProposal &&
      activeProposal.status !== 'locked' &&
      !isOffline
  );

  // Auto-Adjust foto hanya mengatur tampilan cetak laporan (tidak mengubah data KPM/BAST),
  // sehingga tetap bisa dipakai walau proposal sudah dikunci.
  const canAdjustPhotos = Boolean(activeProposal && !isOffline);

  const getValidCropForCell = (
    cell: LaporanGridCell,
    cropsMap: Record<string, PhotoSmartCropBox> = localPhotoCrops
  ): PhotoSmartCropBox | null => {
    const key = getReportPhotoCropKey(cell);
    if (!key) return null;
    const raw = cropsMap[key];
    if (!raw) return null;
    const file =
      cell.kind === 'kpm'
        ? cell.file
        : cell.kind === 'intermezzo'
          ? cell.photo.file
          : null;
    if (!file) return null;
    const sig = getReportPhotoSignature(file);
    if (raw.photoSig && sig && raw.photoSig !== sig) return null;
    return raw;
  };

  const photoAdjustStats = useMemo(() => {
    let totalPhotos = 0;
    let analyzedCount = 0;
    let zoomedCount = 0;
    for (const page of reportPages) {
      for (const cell of page.cells) {
        const file =
          cell.kind === 'kpm'
            ? cell.file
            : cell.kind === 'intermezzo'
              ? cell.photo.file
              : null;
        if (!file || !hasRenderableMedia(file)) continue;
        totalPhotos += 1;
        const entry = getValidCropForCell(cell, localPhotoCrops);
        if (entry) {
          analyzedCount += 1;
          if (normalizePhotoSmartCropBox(entry)) {
            zoomedCount += 1;
          }
        }
      }
    }
    return { totalPhotos, analyzedCount, zoomedCount };
  }, [reportPages, localPhotoCrops]);

  const persistPhotoCrops = (
    nextMap: Record<string, PhotoSmartCropBox>,
    nextEnabled?: boolean
  ) => {
    setLocalPhotoCrops(nextMap);
    if (typeof nextEnabled === 'boolean') {
      setAutoAdjustEnabled(nextEnabled);
    }
    if (activeProposal && onSaveProposalReportMeta && !isOffline) {
      onSaveProposalReportMeta(activeProposal.id, {
        photoCrops: nextMap,
        ...(typeof nextEnabled === 'boolean' ? { autoAdjustEnabled: nextEnabled } : {}),
      });
    }
  };

  const handleToggleAutoAdjustEnabled = (enabled: boolean) => {
    setAutoAdjustEnabled(enabled);
    if (activeProposal && onSaveProposalReportMeta && !isOffline) {
      onSaveProposalReportMeta(activeProposal.id, { autoAdjustEnabled: enabled });
    }
  };

  const runAutoAdjustBatch = async (scope: 'current_page' | 'all', forceReanalyze = false) => {
    if (!activeProposal || isAutoAdjusting || isOffline) return;

    const targetPages =
      scope === 'current_page'
        ? reportPages[previewPageIndex]
          ? [reportPages[previewPageIndex]]
          : []
        : reportPages;

    interface AdjustTask {
      cropKey: string;
      docFile: KpmDocumentFile;
      kind: 'kpm' | 'intermezzo';
      label: string;
    }

    const tasks: AdjustTask[] = [];
    const seen = new Set<string>();
    for (const page of targetPages) {
      for (const cell of page.cells) {
        const cropKey = getReportPhotoCropKey(cell);
        if (!cropKey || seen.has(cropKey)) continue;
        const docFile =
          cell.kind === 'kpm'
            ? cell.file
            : cell.kind === 'intermezzo'
              ? cell.photo.file
              : null;
        if (!docFile || !hasRenderableMedia(docFile)) continue;
        seen.add(cropKey);

        if (!forceReanalyze) {
          const existing = getValidCropForCell(cell, localPhotoCrops);
          if (existing) continue;
        }

        const label =
          cell.kind === 'kpm'
            ? `KPM ${String(cell.slotNumber).padStart(2, '0')} - ${cell.record.nama}`
            : cell.kind === 'intermezzo'
              ? cell.caption || page.label
              : page.label;

        tasks.push({
          cropKey,
          docFile,
          kind: cell.kind === 'intermezzo' ? 'intermezzo' : 'kpm',
          label,
        });
      }
    }

    if (tasks.length === 0) {
      const msg =
        scope === 'current_page'
          ? 'Semua foto pada halaman ini sudah disesuaikan. Klik ikon crop pada foto untuk ubah manual atau pilih Analisis Ulang.'
          : 'Semua foto pada proposal ini sudah disesuaikan.';
      setAutoAdjustFeedback({ type: 'success', message: msg });
      return;
    }

    const abortController = new AbortController();
    autoAdjustAbortRef.current = abortController;
    setIsAutoAdjusting(true);
    setExportFeedback(null);
    setAutoAdjustFeedback(null);
    setAutoAdjustProgress({
      done: 0,
      total: tasks.length,
      zoomed: 0,
      currentLabel: tasks[0]?.label,
    });

    const workingMap: Record<string, PhotoSmartCropBox> = { ...localPhotoCrops };
    let cursor = 0;
    let done = 0;
    let succeeded = 0;
    let zoomed = 0;
    let failed = 0;
    let consecutiveFailures = 0;
    let lastErrorMsg = '';
    let fatalError: string | null = null;
    let dirtySinceSave = 0;

    const flushSave = (force = false) => {
      if (dirtySinceSave === 0) return;
      if (!force && dirtySinceSave < 3) return;
      dirtySinceSave = 0;
      persistPhotoCrops({ ...workingMap }, true);
    };

    const CONCURRENCY = Math.min(3, tasks.length);
    const runWorker = async () => {
      while (!abortController.signal.aborted && !fatalError) {
        const idx = cursor;
        cursor += 1;
        if (idx >= tasks.length) break;
        const task = tasks[idx];
        setAutoAdjustProgress((prev) =>
          prev ? { ...prev, currentLabel: task.label } : prev
        );
        try {
          const crop = await detectReportPhotoSmartCrop({
            docFile: task.docFile,
            kind: task.kind,
            label: task.label,
            signal: abortController.signal,
          });
          workingMap[task.cropKey] = crop;
          succeeded += 1;
          consecutiveFailures = 0;
          dirtySinceSave += 1;
          if (normalizePhotoSmartCropBox(crop)) {
            zoomed += 1;
          }
          setLocalPhotoCrops({ ...workingMap });
          setAutoAdjustEnabled(true);
          flushSave(false);
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            break;
          }
          const errMsg =
            err instanceof Error
              ? err.message
              : 'Gagal menghubungi layanan Auto-Adjust Foto.';
          failed += 1;
          consecutiveFailures += 1;
          lastErrorMsg = errMsg;

          const isConfigFatal = /GEMINI_API_KEY|Kunci API|belum aktif|tidak valid|403/i.test(
            errMsg
          );
          const isRepeatedFailure =
            (consecutiveFailures >= 3 && succeeded === 0) || consecutiveFailures >= 6;
          if (isConfigFatal || isRepeatedFailure) {
            fatalError =
              succeeded > 0
                ? `${errMsg} (${succeeded} foto berhasil sudah tersimpan — lanjutkan sisa foto beberapa saat lagi.)`
                : errMsg;
            abortController.abort();
            break;
          }
        } finally {
          if (!abortController.signal.aborted || succeeded + failed > done) {
            done = Math.min(tasks.length, succeeded + failed);
            setAutoAdjustProgress({
              done,
              total: tasks.length,
              zoomed,
              currentLabel: task.label,
            });
          }
        }
      }
    };

    try {
      await Promise.all(Array.from({ length: CONCURRENCY }, () => runWorker()));
      flushSave(true);

      if (fatalError) {
        setAutoAdjustFeedback({ type: 'error', message: fatalError });
        setExportFeedback({ type: 'error', message: fatalError });
      } else if (abortController.signal.aborted) {
        const msg = `Auto-Adjust dihentikan sementara (${succeeded} foto tersimpan, ${zoomed} foto dirapikan).`;
        setAutoAdjustFeedback({ type: 'success', message: msg });
        setExportFeedback({ type: 'success', message: msg });
      } else if (failed > 0) {
        const msg =
          succeeded > 0
            ? `Auto-Adjust selesai untuk ${succeeded}/${tasks.length} foto (${zoomed} foto dirapikan). ${failed} foto gagal dipindai${lastErrorMsg ? ` (${lastErrorMsg})` : ''} — klik Auto-Adjust lagi untuk melengkapi sisanya.`
            : lastErrorMsg || `Gagal menjalankan Auto-Adjust untuk ${failed} foto.`;
        setAutoAdjustFeedback({ type: 'error', message: msg });
        setExportFeedback({ type: 'error', message: msg });
      } else {
        const msg = `Auto-Adjust selesai: ${tasks.length} foto dianalisis, ${zoomed} foto dirapikan dengan mini-zoom otomatis.`;
        setAutoAdjustFeedback({ type: 'success', message: msg });
        setExportFeedback({ type: 'success', message: msg });
      }
    } finally {
      autoAdjustAbortRef.current = null;
      setIsAutoAdjusting(false);
      setAutoAdjustProgress(null);
    }
  };

  const handleStopAutoAdjust = () => {
    autoAdjustAbortRef.current?.abort();
  };

  const handleResetAllCrops = () => {
    persistPhotoCrops({}, true);
    const msg = 'Semua penyesuaian Auto-Adjust foto dikembalikan ke foto asli.';
    setAutoAdjustFeedback({ type: 'success', message: msg });
    setExportFeedback({
      type: 'success',
      message: msg,
    });
  };

  const handleProgramChange = (nextProgram: string) => {
    setProgramName(nextProgram);
    if (activeProposal && canEditAlbum) {
      onSaveProposalReportMeta?.(activeProposal.id, {
        namaProgram: nextProgram.trim() || DEFAULT_PROPOSAL_PROGRAM_NAME,
      });
    }
  };

  const activePreviewPage = reportPages[previewPageIndex] || null;

  // Reset pilihan halaman spesifik saat ganti proposal agar tidak salah cetak nomor halaman
  useEffect(() => {
    setExportPageScope('all');
    setCustomPageRangeInput('1');
  }, [activeProposal?.id]);

  // Hitung total foto & total KPM pada keseluruhan laporan (untuk panel kanan Landscape)
  const fullReportTotals = useMemo(() => {
    let totalPhotos = 0;
    let totalKpm = 0;
    for (const page of reportPages) {
      for (const cell of page.cells) {
        if (cell.kind === 'intermezzo' && cell.photo.file && hasRenderableMedia(cell.photo.file)) {
          totalPhotos += 1;
        } else if (cell.kind === 'kpm') {
          totalKpm += 1;
          if (cell.file && hasRenderableMedia(cell.file)) {
            totalPhotos += 1;
          }
        }
      }
    }
    return { totalPhotos, totalKpm };
  }, [reportPages]);

  const parsedCustomRange = useMemo(
    () => parsePageRangeExpression(customPageRangeInput, reportPages.length),
    [customPageRangeInput, reportPages.length]
  );

  const selectedCustomPageSet = useMemo(
    () => new Set(parsedCustomRange.pageNumbers),
    [parsedCustomRange.pageNumbers]
  );

  const targetExportPages = useMemo(() => {
    if (reportPages.length === 0) return [];
    if (exportPageScope === 'all') return reportPages;
    if (exportPageScope === 'current') {
      return activePreviewPage ? [activePreviewPage] : [reportPages[0]];
    }
    if (parsedCustomRange.pageNumbers.length === 0) return [];
    return reportPages.filter((p) => selectedCustomPageSet.has(p.pageNumber));
  }, [
    reportPages,
    exportPageScope,
    activePreviewPage,
    parsedCustomRange.pageNumbers.length,
    selectedCustomPageSet,
  ]);

  const targetExportPhotoCount = useMemo(() => {
    let count = 0;
    for (const page of targetExportPages) {
      for (const cell of page.cells) {
        if (cell.kind === 'intermezzo' && cell.photo.file && hasRenderableMedia(cell.photo.file)) {
          count += 1;
        } else if (cell.kind === 'kpm' && cell.file && hasRenderableMedia(cell.file)) {
          count += 1;
        }
      }
    }
    return count;
  }, [targetExportPages]);

  const targetExportCompactLabel = useMemo(() => {
    if (exportPageScope === 'all') return '';
    return formatPageNumberListCompact(targetExportPages.map((p) => p.pageNumber));
  }, [exportPageScope, targetExportPages]);

  const toggleCustomPageNumber = (pageNumber: number) => {
    const next = new Set(selectedCustomPageSet);
    if (next.has(pageNumber)) {
      next.delete(pageNumber);
    } else {
      next.add(pageNumber);
    }
    setCustomPageRangeInput(formatPageNumberListCompact(Array.from(next)));
  };

  const canExportSelectedPages = Boolean(
    activeProposal &&
      targetExportPages.length > 0 &&
      !(exportPageScope === 'custom' && parsedCustomRange.invalidTokens.length > 0) &&
      !isExporting
  );

  const handleExportPdf = async () => {
    if (!activeProposal || targetExportPages.length === 0 || isExporting) return;
    if (exportPageScope === 'custom' && parsedCustomRange.invalidTokens.length > 0) return;

    const isPartial = exportPageScope !== 'all' && targetExportPages.length < reportPages.length;
    const rawSlug = isPartial
      ? targetExportCompactLabel.replace(/\s+/g, '').replace(/,/g, '_')
      : '';
    const pageRangeSlug = isPartial
      ? rawSlug.length <= 24
        ? `Hal_${rawSlug}`
        : `${targetExportPages.length}Hal_Pilihan`
      : undefined;

    setIsExporting(true);
    setExportFeedback(null);
    setExportProgress({ done: 0, total: 1 });
    try {
      const result = await exportLaporanDokumentasiPdf({
        proposal: activeProposal,
        pages: targetExportPages,
        programName: programName.trim() || DEFAULT_PROPOSAL_PROGRAM_NAME,
        lokasiName: lokasiOverride.trim() || defaultLocationMeta.lokasi,
        kecamatanKota: kecKotaOverride.trim() || defaultLocationMeta.kecamatanKota,
        tahun: activeProposal.tahun || filterYear,
        orientation,
        kopConfig,
        kpmLabelFormat,
        showIntermezzoCaption,
        photoCrops: localPhotoCrops,
        applySmartCrop: autoAdjustEnabled,
        totalReportPages: reportPages.length,
        totalReportPhotos: fullReportTotals.totalPhotos,
        totalReportKpmCount: fullReportTotals.totalKpm,
        pageRangeSlug,
        onProgress: (done, total) => setExportProgress({ done, total }),
      });
      const orientLabel = result.orientation === 'landscape' ? 'F4 Landscape' : 'F4 Portrait';
      const scopeDesc = isPartial
        ? `Hal ${targetExportCompactLabel} dari ${reportPages.length} hal`
        : `${result.pageCount} halaman`;
      if (result.failedPhotoCount > 0) {
        setExportFeedback({
          type: 'error',
          message: `PDF "${result.savedFileName}" selesai (${scopeDesc} · ${orientLabel}), tetapi ${result.failedPhotoCount} dari ${result.expectedPhotoCount} foto gagal dimuat karena koneksi. Coba unduh ulang agar semua foto terisi.`,
        });
      } else {
        setExportFeedback({
          type: 'success',
          message: `PDF "${result.savedFileName}" berhasil dibuat (${scopeDesc} · ${orientLabel}, ${result.photoLoadedCount}/${result.expectedPhotoCount} foto dimuat).`,
        });
      }
    } catch (err) {
      setExportFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Gagal membuat PDF Laporan Dokumentasi Foto.',
      });
    } finally {
      setIsExporting(false);
      setExportProgress(null);
    }
  };

  const firstKpmPageIdx = reportPages.findIndex((p) => p.kind === 'kpm');
  const intermezzoOpeningCount =
    activeAlbum.page1Photos.length + activeAlbum.page2Photos.length;
  const isLocationCustomized =
    Boolean(activeProposal) &&
    (lokasiOverride.trim().toUpperCase() !== defaultLocationMeta.lokasi ||
      kecKotaOverride.trim().toUpperCase() !== defaultLocationMeta.kecamatanKota);

  const progressPct =
    exportProgress && exportProgress.total > 0
      ? Math.min(100, Math.round((exportProgress.done / exportProgress.total) * 100))
      : 0;

  return (
    <div className="min-h-screen pb-24">
      {/* Sticky Header */}
      {isNativeApp ? (
        <header className="sticky top-0 z-20 flex h-14 items-center gap-1.5 border-b border-slate-200 bg-white/95 px-3 backdrop-blur-md">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-100"
            aria-label="Kembali"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="truncate text-base font-bold text-slate-900">
            Laporan Dokumentasi
          </h1>
        </header>
      ) : (
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
          <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-3.5 md:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={onBack}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
                aria-label="Kembali"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Kembali</span>
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-xl font-bold tracking-tight text-slate-900">
                  Laporan Dokumentasi Foto
                </h1>
              </div>
            </div>

            <button
              type="button"
              disabled={!canExportSelectedPages}
              onClick={() => void handleExportPdf()}
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 whitespace-nowrap"
            >
              {isExporting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span className="tabular-nums">Menyusun ({progressPct}%)</span>
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  <span className="tabular-nums">
                    {exportPageScope === 'all'
                      ? `Download PDF F4 ${orientation === 'landscape' ? 'Landscape' : 'Portrait'}`
                      : exportPageScope === 'current' && activePreviewPage
                        ? `Download Hal ${activePreviewPage.pageNumber} (F4 ${orientation === 'landscape' ? 'Landscape' : 'Portrait'})`
                        : `Download ${targetExportPages.length} Hal Pilihan`}
                  </span>
                </>
              )}
            </button>
          </div>
        </header>
      )}

      <div
        className={`px-4 pt-4 ${
          !isNativeApp ? 'md:mx-auto md:max-w-[1440px] md:px-6 md:pt-5' : ''
        }`}
      >
        {/* Export Feedback Banner */}
        {exportFeedback && (
          <div
            role="status"
            className={`mb-4 flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs ${
              exportFeedback.type === 'success'
                ? 'border-teal-200 bg-teal-50 text-teal-900'
                : 'border-rose-200 bg-rose-50 text-rose-900'
            }`}
          >
            {exportFeedback.type === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            )}
            <span className="flex-1 leading-relaxed">{exportFeedback.message}</span>
            <button
              type="button"
              onClick={() => setExportFeedback(null)}
              className="text-xs font-semibold underline underline-offset-2 opacity-75 hover:opacity-100"
            >
              Tutup
            </button>
          </div>
        )}

        <div
          className={`grid grid-cols-1 gap-5 ${
            !isNativeApp ? 'lg:grid-cols-12 lg:items-start lg:gap-6' : ''
          }`}
        >
          {/* KOLOM KIRI: Pengaturan Sumber, Identitas, Album Intermezzo & Susunan */}
          <div className={`space-y-4 ${!isNativeApp ? 'lg:col-span-5' : ''}`}>
            {/* 01. Sumber Proposal */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900">01. Pilih Proposal</h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  {deliveryStats.total} proposal · {deliveryStats.submitted} sudah diserahkan
                </span>
              </div>

              <div className="mt-3.5 space-y-3">
                <div className={`grid grid-cols-1 gap-3 ${!isNativeApp ? 'sm:grid-cols-2' : ''}`}>
                  <div>
                    <label
                      htmlFor="laporan-tahun"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Tahun Anggaran
                    </label>
                    <select
                      id="laporan-tahun"
                      value={filterYear}
                      onChange={(e) => setFilterYear(e.target.value)}
                      className="mt-1.5 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                    >
                      {yearOptions.map((yr) => (
                        <option key={yr} value={yr}>
                          Tahun {yr}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <span className="block text-xs font-semibold text-slate-700">
                      Tipe Proposal
                    </span>
                    <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                      {(['all', 'Murni', 'Perubahan'] as const).map((t) => {
                        const active = filterTipe === t;
                        return (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setFilterTipe(t)}
                            className={`flex min-h-[34px] min-w-0 items-center justify-center overflow-hidden rounded-lg px-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap sm:px-2 sm:text-xs ${
                              active
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <span className="truncate">{t === 'all' ? 'Semua' : t}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-slate-700">
                    Status Penyerahan ke Dinas
                  </span>
                  <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                    {(
                      [
                        { id: 'all', label: `Semua (${deliveryStats.total})` },
                        { id: 'pending', label: `Belum (${deliveryStats.pending})` },
                        { id: 'submitted', label: `Sudah (${deliveryStats.submitted})` },
                      ] as const
                    ).map((opt) => {
                      const active = filterDelivery === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setFilterDelivery(opt.id)}
                          className={`flex min-h-[34px] min-w-0 items-center justify-center overflow-hidden rounded-lg px-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap tabular-nums sm:px-2 sm:text-xs ${
                            active
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <span className="truncate">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="laporan-proposal"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Proposal Tujuan
                  </label>
                  <select
                    id="laporan-proposal"
                    value={selectedProposalId}
                    disabled={filteredProposals.length === 0}
                    onChange={(e) => setSelectedProposalId(e.target.value)}
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15 disabled:bg-slate-100 disabled:text-slate-500"
                  >
                    {filteredProposals.length === 0 ? (
                      <option value="">
                        {baseProposals.length === 0
                          ? 'Tidak ada proposal pada tahun ini'
                          : filterDelivery === 'pending'
                            ? 'Semua proposal sudah diserahkan ke Dinas'
                            : 'Belum ada proposal yang ditandai diserahkan'}
                      </option>
                    ) : (
                      filteredProposals.map((p) => {
                        const stats = photoCountByProposalId.get(p.id);
                        const isSubmitted = Boolean(p.checklist?.laporanFoto);
                        const photoPart = stats ? ` — ${stats.withPhoto}/${stats.total} Foto` : '';
                        const prefix = isSubmitted ? '✓ ' : '';
                        const statusPart = isSubmitted
                          ? ' · Sudah Diserahkan'
                          : ' · Belum Diserahkan';
                        return (
                          <option key={p.id} value={p.id}>
                            {prefix}
                            {p.namaProposal} ({p.tipe})
                            {photoPart}
                            {statusPart}
                          </option>
                        );
                      })
                    )}
                  </select>

                  {activeProposal && (
                    <div
                      className={`mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                        activeLaporanFotoSubmitted
                          ? 'border-amber-200 bg-amber-50/90 text-amber-950'
                          : 'border-slate-200 bg-slate-50/80 text-slate-700'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-2">
                        {activeLaporanFotoSubmitted ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                        ) : (
                          <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold leading-snug">
                            {activeLaporanFotoSubmitted
                              ? 'Laporan foto sudah diserahkan ke Dinas'
                              : 'Laporan foto belum diserahkan ke Dinas'}
                          </p>
                          <p
                            className={`mt-0.5 text-[11px] leading-snug tabular-nums ${
                              activeLaporanFotoSubmitted ? 'text-amber-800' : 'text-slate-500'
                            }`}
                          >
                            {activeLaporanFotoSubmitted
                              ? activeLaporanFotoSubmittedAt
                                ? `Dicentang ${formatUploadDateTime(activeLaporanFotoSubmittedAt)} · Cek dulu sebelum cetak ulang agar tidak dobel.`
                                : 'Sudah dicentang pada kelengkapan proposal · Cek dulu sebelum cetak ulang.'
                              : 'Siap dicetak. Tandai setelah laporan foto diantar ke Dinas.'}
                          </p>
                        </div>
                      </div>

                      {canToggleLaporanFotoStatus && (
                        <button
                          type="button"
                          disabled={isUpdatingDeliveryStatus}
                          onClick={() => void handleToggleLaporanFotoSubmitted()}
                          className={`inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap disabled:opacity-60 ${
                            activeLaporanFotoSubmitted
                              ? 'border-amber-300 bg-white text-amber-900 hover:bg-amber-100/70'
                              : 'border-teal-200 bg-white text-teal-800 hover:bg-teal-50'
                          }`}
                        >
                          {isUpdatingDeliveryStatus ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {activeLaporanFotoSubmitted ? 'Batalkan Tanda' : 'Tandai Sudah Diserahkan'}
                          </span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* 02. Identitas & Format Kertas */}
            {activeProposal && (
              <section className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-900">
                    02. Identitas Laporan &amp; Kop
                  </h2>
                  {isLocationCustomized && (
                    <button
                      type="button"
                      onClick={() => {
                        setLokasiOverride(defaultLocationMeta.lokasi);
                        setKecKotaOverride(defaultLocationMeta.kecamatanKota);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Reset Lokasi</span>
                    </button>
                  )}
                </div>

                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {orientation === 'landscape'
                    ? 'F4 Landscape (330 × 215 mm) · Margin Atas/Bawah 1,5 cm · Kanan 1,5 cm · Kiri 2 cm'
                    : 'F4 Portrait (215 × 330 mm) · Margin Atas/Bawah 1,5 cm · Kanan 1,5 cm · Kiri 2 cm'}
                </p>

                <div className="mt-3.5">
                  <span className="block text-xs font-semibold text-slate-700">
                    Orientasi Kertas F4
                  </span>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => setOrientation('portrait')}
                      className={`flex min-h-[38px] flex-col items-center justify-center rounded-lg px-2.5 py-1.5 text-center transition-colors ${
                        orientation === 'portrait'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span className="text-xs font-bold">Portrait (Tegak)</span>
                      <span className="text-[10px] text-slate-500 tabular-nums">215 × 330 mm</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrientation('landscape')}
                      className={`flex min-h-[38px] flex-col items-center justify-center rounded-lg px-2.5 py-1.5 text-center transition-colors ${
                        orientation === 'landscape'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span className="text-xs font-bold">Landscape (Mendatar)</span>
                      <span className="text-[10px] text-slate-500 tabular-nums">330 × 215 mm</span>
                    </button>
                  </div>
                </div>

                <div className="mt-4 space-y-3.5">
                  <ProposalProgramSelector
                    id="laporan-nama-program"
                    value={programName}
                    disabled={!canEditAlbum}
                    helperText={
                      activeProposal.status === 'locked'
                        ? 'Proposal terkunci. Nama Program mengikuti data tersimpan.'
                        : 'Otomatis tersimpan ke identitas proposal ini.'
                    }
                    onChange={handleProgramChange}
                  />

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="laporan-lokasi"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Lokasi (Judul Proposal)
                      </label>
                      <input
                        id="laporan-lokasi"
                        type="text"
                        value={lokasiOverride}
                        onChange={(e) => setLokasiOverride(e.target.value)}
                        className="mt-1.5 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium uppercase text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="laporan-keckota"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Kecamatan / Kota
                      </label>
                      <textarea
                        id="laporan-keckota"
                        rows={2}
                        value={kecKotaOverride}
                        onChange={(e) => setKecKotaOverride(e.target.value)}
                        placeholder="KECAMATAN ...\nKOTA PONTIANAK"
                        className="mt-1.5 w-full resize-none rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium uppercase leading-snug text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                      />
                    </div>
                  </div>

                  {/* Collapsible Kop Instansi */}
                  <div className="border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => setKopOpen((prev) => !prev)}
                      className="flex w-full items-center justify-between text-left text-xs font-semibold text-slate-700 hover:text-slate-900"
                    >
                      <span>Sesuaikan Teks Kop Instansi</span>
                      {kopOpen ? (
                        <ChevronUp className="h-4 w-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-slate-400" />
                      )}
                    </button>

                    {kopOpen && (
                      <div className="mt-3 space-y-2.5">
                        <input
                          type="text"
                          value={kopConfig.line1}
                          onChange={(e) =>
                            setKopConfig((prev) => ({ ...prev, line1: e.target.value }))
                          }
                          placeholder="Baris 1 (Nama Dinas)"
                          className="min-h-[38px] w-full rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-900 focus:border-teal-700 focus:outline-none"
                        />
                        <input
                          type="text"
                          value={kopConfig.line2}
                          onChange={(e) =>
                            setKopConfig((prev) => ({ ...prev, line2: e.target.value }))
                          }
                          placeholder="Baris 2 (Alamat Baris 1)"
                          className="min-h-[38px] w-full rounded-lg border border-slate-300 px-3 text-xs text-slate-800 focus:border-teal-700 focus:outline-none"
                        />
                        <input
                          type="text"
                          value={kopConfig.line3}
                          onChange={(e) =>
                            setKopConfig((prev) => ({ ...prev, line3: e.target.value }))
                          }
                          placeholder="Baris 3 (Kota / Provinsi)"
                          className="min-h-[38px] w-full rounded-lg border border-slate-300 px-3 text-xs text-slate-800 focus:border-teal-700 focus:outline-none"
                        />
                        <input
                          type="text"
                          value={kopConfig.line4}
                          onChange={(e) =>
                            setKopConfig((prev) => ({ ...prev, line4: e.target.value }))
                          }
                          placeholder="Baris 4 (Telepon & Email)"
                          className="min-h-[38px] w-full rounded-lg border border-slate-300 px-3 text-xs text-slate-800 focus:border-teal-700 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setKopConfig({
                              ...DEFAULT_LAPORAN_KOP,
                              logoUrl: reportTemplate?.kopLogoDataUrl || DEFAULT_KOP_LOGO_URL,
                            })
                          }
                          className="text-xs font-semibold text-teal-700 hover:underline"
                        >
                          Kembalikan Kop Default Dinas Sosial Kalbar
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* 03. Album Foto Intermezzo Proposal */}
            {activeProposal && (
              <section className="rounded-2xl border border-slate-200 bg-white p-4">
                <button
                  type="button"
                  onClick={() => setAlbumExpanded((prev) => !prev)}
                  className="flex w-full items-center justify-between gap-2 text-left"
                >
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      03. Album Foto Proposal
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Simbolis, Barang &amp; Penutup masuk Laporan F4 · Reses &amp; Lainnya arsip terpisah
                    </p>
                  </div>
                  {albumExpanded ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                  )}
                </button>

                {albumExpanded && (
                  <div className="mt-4 border-t border-slate-100 pt-4">
                    <ProposalIntermezzoAlbumEditor
                      album={activeAlbum}
                      compact
                      disabled={!canEditAlbum}
                      onChange={(nextAlbum) => {
                        onSaveProposalReportMeta?.(activeProposal.id, { album: nextAlbum });
                      }}
                      onPreviewDocument={onPreviewDocument}
                    />
                  </div>
                )}
              </section>
            )}

            {/* 04. Pengaturan Susunan Halaman */}
            {activeProposal && (
              <section className="rounded-2xl border border-slate-200 bg-white p-4">
                <h2 className="text-sm font-bold text-slate-900">
                  04. Susunan &amp; Label Halaman
                </h2>

                <div className="mt-3.5 space-y-3">
                  <div className="space-y-2.5 text-xs text-slate-700">
                    <label className="flex cursor-pointer items-center justify-between gap-3">
                      <span>Halaman 1 — Foto Penyerahan Simbolis</span>
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                          {activeAlbum.page1Photos.length} foto
                        </span>
                        <input
                          type="checkbox"
                          checked={includePage1}
                          onChange={(e) => setIncludePage1(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                        />
                      </div>
                    </label>

                    <label className="flex cursor-pointer items-center justify-between gap-3">
                      <span>Halaman 2 — Foto Barang Bantuan</span>
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                          {activeAlbum.page2Photos.length} foto
                        </span>
                        <input
                          type="checkbox"
                          checked={includePage2}
                          onChange={(e) => setIncludePage2(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                        />
                      </div>
                    </label>

                    <label className="flex cursor-pointer items-center justify-between gap-3">
                      <span>Foto Penutup (Bersama / BAST)</span>
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                          {activeAlbum.closingPhotos.length} foto
                        </span>
                        <input
                          type="checkbox"
                          checked={includeClosing}
                          onChange={(e) => setIncludeClosing(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                        />
                      </div>
                    </label>

                    {includeClosing && activeAlbum.closingPhotos.length > 0 && (
                      <div className="pl-2 pt-1">
                        <span className="block text-[11px] font-semibold text-slate-500">
                          Posisi Foto Penutup
                        </span>
                        <div className="mt-1 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                          <button
                            type="button"
                            onClick={() => setClosingPlacement('fill_last_page')}
                            className={`min-h-[32px] rounded-md px-2 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                              closingPlacement === 'fill_last_page'
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Isi Sisa Slot Terakhir
                          </button>
                          <button
                            type="button"
                            onClick={() => setClosingPlacement('new_page')}
                            className={`min-h-[32px] rounded-md px-2 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                              closingPlacement === 'new_page'
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Halaman Penutup Baru
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="border-t border-slate-100 pt-2.5 space-y-2.5">
                      <label className="flex cursor-pointer items-center justify-between gap-3">
                        <span>Tampilkan keterangan (caption) foto intermezzo</span>
                        <input
                          type="checkbox"
                          checked={showIntermezzoCaption}
                          onChange={(e) => setShowIntermezzoCaption(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                        />
                      </label>

                      <label className="flex cursor-pointer items-center justify-between gap-3">
                        <span>Tetap tampilkan urutan KPM tanpa Foto Penerima</span>
                        <input
                          type="checkbox"
                          checked={includeMissingKpmPhoto}
                          onChange={(e) => setIncludeMissingKpmPhoto(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                        />
                      </label>
                    </div>
                  </div>

                  {/* Format Label KPM */}
                  <div className="border-t border-slate-100 pt-3">
                    <span className="block text-xs font-semibold text-slate-700">
                      Format Label Foto KPM
                    </span>
                    <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                      {(
                        [
                          { key: 'number_name', label: 'KPM 01 - Nama' },
                          { key: 'number_name_item', label: 'Nama + Item' },
                          { key: 'number_only', label: 'KPM 01 Saja' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setKpmLabelFormat(opt.key)}
                          className={`flex min-h-[34px] min-w-0 items-center justify-center overflow-hidden rounded-lg px-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                            kpmLabelFormat === opt.key
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <span className="truncate">{opt.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* 05. Auto-Adjust Foto (Mini-Zoom Rapih) */}
            {activeProposal && (
              <section className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      05. Auto-Adjust Foto (Mini-Zoom)
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Pangkas tepi berantakan secara otomatis; barang bantuan di lantai tetap dijaga utuh.
                    </p>
                  </div>
                  {photoAdjustStats.analyzedCount > 0 && !isAutoAdjusting && (
                    <button
                      type="button"
                      onClick={handleResetAllCrops}
                      className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-slate-500 hover:text-rose-600 whitespace-nowrap"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Reset</span>
                    </button>
                  )}
                </div>

                <div className="mt-3.5 space-y-3">
                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs">
                    <span className="text-slate-600">Status Foto Disesuaikan</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {photoAdjustStats.analyzedCount} / {photoAdjustStats.totalPhotos} foto
                      {photoAdjustStats.zoomedCount > 0 && (
                        <span className="ml-1 font-normal text-teal-700">
                          ({photoAdjustStats.zoomedCount} dirapikan)
                        </span>
                      )}
                    </span>
                  </div>

                  {photoAdjustStats.analyzedCount > 0 && (
                    <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-slate-700">
                      <span>Terapkan hasil Auto-Adjust pada pratinjau &amp; PDF</span>
                      <input
                        type="checkbox"
                        checked={autoAdjustEnabled}
                        onChange={(e) => handleToggleAutoAdjustEnabled(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                      />
                    </label>
                  )}

                  {isAutoAdjusting && autoAdjustProgress ? (
                    <div className="space-y-2 rounded-xl border border-teal-200 bg-teal-50/60 p-3">
                      <div className="flex items-center justify-between gap-2 text-xs text-teal-900 tabular-nums">
                        <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold">
                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-teal-700" />
                          <span className="truncate">
                            {autoAdjustProgress.currentLabel
                              ? `Menganalisis ${autoAdjustProgress.currentLabel}...`
                              : 'Mendeteksi subjek & barang...'}
                          </span>
                        </span>
                        <span className="shrink-0 font-bold">
                          {autoAdjustProgress.done} / {autoAdjustProgress.total}
                        </span>
                      </div>
                      <progress
                        value={autoAdjustProgress.done}
                        max={Math.max(1, autoAdjustProgress.total)}
                        aria-label="Progres Auto-Adjust Foto"
                        className="h-2 w-full overflow-hidden rounded-full bg-teal-100 [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-bar]:bg-teal-100 [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-teal-700 [&::-moz-progress-bar]:rounded-full [&::-moz-progress-bar]:bg-teal-700"
                      />
                      <button
                        type="button"
                        onClick={handleStopAutoAdjust}
                        className="inline-flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-lg border border-teal-300 bg-white px-3 text-xs font-semibold text-teal-900 hover:bg-teal-50"
                      >
                        <Square className="h-3 w-3 fill-current" />
                        <span>Hentikan Sementara (Hasil tersimpan)</span>
                      </button>
                    </div>
                  ) : (
                    <div className={`grid grid-cols-1 gap-2 ${!isNativeApp ? 'sm:grid-cols-2' : ''}`}>
                      <button
                        type="button"
                        disabled={!canAdjustPhotos || photoAdjustStats.totalPhotos === 0}
                        onClick={() => void runAutoAdjustBatch('current_page', false)}
                        className="inline-flex min-h-[40px] min-w-0 items-center justify-center gap-1.5 overflow-hidden rounded-xl border border-teal-200 bg-teal-50 px-3 text-xs font-semibold text-teal-900 transition-colors hover:bg-teal-100 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Sparkles className="h-3.5 w-3.5 shrink-0 text-teal-700" />
                        <span className="truncate">Auto-Adjust Halaman Ini</span>
                      </button>

                      <button
                        type="button"
                        disabled={!canAdjustPhotos || photoAdjustStats.totalPhotos === 0}
                        onClick={() =>
                          void runAutoAdjustBatch(
                            'all',
                            photoAdjustStats.analyzedCount >= photoAdjustStats.totalPhotos &&
                              photoAdjustStats.totalPhotos > 0
                          )
                        }
                        className="inline-flex min-h-[40px] min-w-0 items-center justify-center gap-1.5 overflow-hidden rounded-xl bg-teal-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
                      >
                        <Sparkles className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">
                          {photoAdjustStats.analyzedCount >= photoAdjustStats.totalPhotos &&
                          photoAdjustStats.totalPhotos > 0
                            ? 'Analisis Ulang Semua'
                            : photoAdjustStats.analyzedCount > 0
                              ? `Lanjutkan Sisa (${photoAdjustStats.totalPhotos - photoAdjustStats.analyzedCount})`
                              : `Auto-Adjust Semua (${photoAdjustStats.totalPhotos})`}
                        </span>
                      </button>
                    </div>
                  )}

                  {autoAdjustFeedback && (
                    <div
                      role="status"
                      className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs leading-relaxed ${
                        autoAdjustFeedback.type === 'success'
                          ? 'border-teal-200 bg-teal-50 text-teal-900'
                          : 'border-rose-200 bg-rose-50 text-rose-900'
                      }`}
                    >
                      {autoAdjustFeedback.type === 'success' ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-700" />
                      ) : (
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                      )}
                      <span className="flex-1">{autoAdjustFeedback.message}</span>
                    </div>
                  )}

                  <p className="text-[11px] leading-relaxed text-slate-500">
                    Tips: Klik ikon <span className="font-semibold text-slate-700">Crop</span> di pojok kanan atas foto pada pratinjau untuk menyempurnakan zoom atau pangkasan tepi secara manual per foto.
                  </p>
                </div>
              </section>
            )}
          </div>

          {/* KOLOM KANAN: Ringkasan Kesiapan + Live Pratinjau Kertas F4 Portrait + Tombol Cetak */}
          <div className={`space-y-4 ${!isNativeApp ? 'lg:sticky lg:top-20 lg:col-span-7' : ''}`}>
            {!activeProposal ? (
              <div className="rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center">
                <FileText className="mx-auto h-10 w-10 text-slate-300" />
                <p className="mt-3 text-sm font-bold text-slate-900">
                  Belum Ada Proposal Dipilih
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Pilih tahun anggaran dan proposal di panel kiri untuk menyusun dan mempratinjau laporan F4 Portrait.
                </p>
              </div>
            ) : (
              <>
                {/* Ringkasan Kesiapan (4-kolom tabular tanpa pill) */}
                <section className="rounded-2xl border border-slate-200 bg-white p-3.5 md:p-4">
                  <div
                    className={`grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-slate-100 ${
                      !isNativeApp ? 'sm:grid-cols-4' : ''
                    }`}
                  >
                    <div className="min-w-0 bg-white px-3 py-2.5">
                      <p className="truncate text-[11px] font-medium text-slate-500">Total Halaman</p>
                      <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
                        {reportPages.length} Hal
                      </p>
                    </div>
                    <div className="min-w-0 bg-white px-3 py-2.5">
                      <p className="truncate text-[11px] font-medium text-slate-500">Intermezzo</p>
                      <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
                        {intermezzoOpeningCount}
                        <span className="text-xs font-normal text-slate-400"> / 8 foto</span>
                      </p>
                    </div>
                    <div className="min-w-0 bg-white px-3 py-2.5">
                      <p className="truncate text-[11px] font-medium text-slate-500">Foto Penerima</p>
                      <p className="mt-0.5 text-lg font-bold text-teal-700 tabular-nums">
                        {kpmStats.withPhotoCount}
                        <span className="text-xs font-normal text-slate-400">
                          {' '}
                          / {kpmStats.totalKpm}
                        </span>
                      </p>
                    </div>
                    <div className="min-w-0 bg-white px-3 py-2.5">
                      <p className="truncate text-[11px] font-medium text-slate-500">Foto Penutup</p>
                      <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
                        {activeAlbum.closingPhotos.length}
                        <span className="text-xs font-normal text-slate-400"> foto</span>
                      </p>
                    </div>
                  </div>

                  {/* Peringatan KPM tanpa Foto Penerima */}
                  {kpmStats.missingList.length > 0 && (
                    <div className="mt-3.5 border-t border-slate-100 pt-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-950">
                        <div className="flex items-center gap-2">
                          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                          <span className="tabular-nums">
                            <strong>{kpmStats.missingList.length}</strong> dari{' '}
                            <strong>{kpmStats.totalKpm}</strong> KPM belum memiliki Foto Penerima.
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setMissingListOpen((prev) => !prev)}
                          className="text-xs font-semibold text-amber-900 underline underline-offset-2 hover:text-amber-700 whitespace-nowrap"
                        >
                          {missingListOpen ? 'Sembunyikan' : 'Lihat daftar'}
                        </button>
                      </div>

                      {missingListOpen && (
                        <div className="mt-2 max-h-40 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                          {kpmStats.missingList.map((entry) => (
                            <div
                              key={entry.record.id}
                              className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs"
                            >
                              <span className="truncate text-slate-800">
                                <span className="font-mono font-semibold text-slate-600 tabular-nums">
                                  KPM {String(entry.slotNumber).padStart(2, '0')}
                                </span>
                                <span className="mx-1.5 text-slate-300">·</span>
                                <span>{entry.record.nama}</span>
                              </span>
                              {onSelectKpm && (
                                <button
                                  type="button"
                                  onClick={() => onSelectKpm(entry.record)}
                                  className="shrink-0 text-[11px] font-semibold text-teal-700 hover:underline whitespace-nowrap"
                                >
                                  Buka KPM
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* Pratinjau Langsung Lembar F4 Portrait / Landscape */}
                <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                  {/* Toolbar Navigasi Halaman & Orientasi Cepat */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900">
                        Pratinjau Kertas F4 {orientation === 'landscape' ? 'Landscape' : 'Portrait'}
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {activePreviewPage
                          ? `Halaman ${activePreviewPage.pageNumber} dari ${reportPages.length} · ${activePreviewPage.label}`
                          : 'Belum ada halaman yang ditampilkan'}
                      </p>
                    </div>

                    <div
                      className={`flex flex-wrap items-center gap-1.5 ${
                        isNativeApp ? 'w-full justify-between' : ''
                      }`}
                    >
                      {/* Quick Orientation Switcher */}
                      <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5">
                        <button
                          type="button"
                          onClick={() => setOrientation('portrait')}
                          className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                            orientation === 'portrait'
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Portrait
                        </button>
                        <button
                          type="button"
                          onClick={() => setOrientation('landscape')}
                          className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                            orientation === 'landscape'
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Landscape
                        </button>
                      </div>

                      {reportPages.length > 0 && (
                        <>
                          {/* Quick Jump */}
                          {!isNativeApp && (
                          <div className="hidden items-center gap-1 rounded-lg bg-slate-100 p-0.5 sm:flex">
                            <button
                              type="button"
                              onClick={() => setPreviewPageIndex(0)}
                              className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                                previewPageIndex === 0
                                  ? 'bg-white text-slate-900 shadow-xs'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              Hal 1
                            </button>
                            {firstKpmPageIdx > 0 && (
                              <button
                                type="button"
                                onClick={() => setPreviewPageIndex(firstKpmPageIdx)}
                                className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                                  previewPageIndex === firstKpmPageIdx
                                    ? 'bg-white text-slate-900 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                KPM 01
                              </button>
                            )}
                            {reportPages.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setPreviewPageIndex(reportPages.length - 1)}
                                className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                                  previewPageIndex === reportPages.length - 1
                                    ? 'bg-white text-slate-900 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                Akhir
                              </button>
                            )}
                          </div>
                          )}

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={previewPageIndex <= 0}
                              onClick={() => setPreviewPageIndex((p) => Math.max(0, p - 1))}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                              aria-label="Halaman sebelumnya"
                            >
                              <ChevronLeft className="h-4 w-4" />
                            </button>
                            <span className="min-w-[54px] text-center font-mono text-xs font-semibold text-slate-700 tabular-nums">
                              {previewPageIndex + 1}/{reportPages.length}
                            </span>
                            <button
                              type="button"
                              disabled={previewPageIndex >= reportPages.length - 1}
                              onClick={() =>
                                setPreviewPageIndex((p) =>
                                  Math.min(reportPages.length - 1, p + 1)
                                )
                              }
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                              aria-label="Halaman berikutnya"
                            >
                              <ChevronRight className="h-4 w-4" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Area Meja Kertas F4 */}
                  <div className={`bg-slate-100/90 p-3 ${!isNativeApp ? 'sm:p-6' : ''}`}>
                    {!activePreviewPage ? (
                      <div
                        className={`mx-auto flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center ${
                          orientation === 'landscape'
                            ? 'aspect-[330/215] max-w-[740px]'
                            : 'aspect-[215/330] max-w-[560px]'
                        }`}
                      >
                        <ImageIcon className="h-9 w-9 text-slate-300" />
                        <p className="mt-2.5 text-sm font-semibold text-slate-700">
                          Belum Ada Foto Untuk Dicetak
                        </p>
                        <p className="mt-1 max-w-xs text-xs text-slate-500">
                          Unggah foto intermezzo di panel kiri atau lengkapi Foto Penerima pada data KPM proposal ini.
                        </p>
                      </div>
                    ) : orientation === 'portrait' ? (
                      <div className="mx-auto max-w-[580px]">
                        {/* Lembar Kertas F4 Portrait (215x330 mm):
                            Atas/Bawah 15/330 = 4.55% | Kanan 15/215 = 6.98% | Kiri 20/215 = 9.30% */}
                        <div className="aspect-[215/330] w-full bg-white shadow-md ring-1 ring-slate-300 pt-[4.55%] pb-[4.55%] pr-[6.98%] pl-[9.30%]">
                          {/* Bingkai Tabel Hitam Luar (180 x 300 mm) */}
                          <div className="flex h-full w-full flex-col border border-black bg-white text-black">
                            {/* Baris Kop (30/300 = 10%) */}
                            <div className="flex h-[10%] shrink-0 items-center border-b border-black px-2 py-1">
                              <div className="flex h-full w-[14%] shrink-0 items-center justify-center">
                                {kopConfig.logoUrl ? (
                                  <img
                                    src={kopConfig.logoUrl}
                                    alt="Logo Pemprov Kalbar"
                                    referrerPolicy="no-referrer"
                                    className="max-h-full max-w-full object-contain"
                                  />
                                ) : null}
                              </div>
                              <div className="min-w-0 flex-1 pr-2 text-center leading-tight">
                                <p className="truncate text-[8px] font-bold tracking-tight sm:text-[10.5px]">
                                  {kopConfig.line1}
                                </p>
                                <p className="truncate text-[6.5px] sm:text-[8.5px]">
                                  {kopConfig.line2}
                                </p>
                                <p className="truncate text-[6.5px] sm:text-[8.5px]">
                                  {kopConfig.line3}
                                </p>
                                <p className="truncate text-[6.5px] sm:text-[8.5px]">
                                  {kopConfig.line4}
                                </p>
                              </div>
                            </div>

                            {/* Grid Foto 2x2 (234/300 = 78%) */}
                            <div className="grid h-[78%] w-full grid-cols-2 grid-rows-2">
                              {activePreviewPage.cells.map((cell, idx) => {
                                const borderClasses = [
                                  idx % 2 === 0 ? 'border-r border-black' : '',
                                  idx < 2 ? 'border-b border-black' : '',
                                ].join(' ');

                                if (cell.kind === 'empty') {
                                  return (
                                    <div
                                      key={cell.id}
                                      className={`h-full w-full bg-white ${borderClasses}`}
                                    />
                                  );
                                }

                                if (cell.kind === 'intermezzo') {
                                  const cropKey = getReportPhotoCropKey(cell);
                                  const cellCrop = autoAdjustEnabled
                                    ? getValidCropForCell(cell)
                                    : null;
                                  const hasZoom = Boolean(normalizePhotoSmartCropBox(cellCrop));
                                  return (
                                    <div
                                      key={cell.id}
                                      className={`group relative flex h-full w-full flex-col overflow-hidden p-1.5 sm:p-2 ${borderClasses}`}
                                    >
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onPreviewDocument(
                                            cell.photo.file,
                                            cell.caption || activePreviewPage.label
                                          )
                                        }
                                        className="flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-white"
                                      >
                                        <CroppedReportImage
                                          doc={cell.photo.file}
                                          alt={cell.caption || activePreviewPage.label}
                                          crop={cellCrop}
                                        />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setEditingCropCell({
                                            cropKey,
                                            title: cell.caption || activePreviewPage.label,
                                            doc: cell.photo.file,
                                            kind: 'intermezzo',
                                            photoSig: getReportPhotoSignature(cell.photo.file),
                                          });
                                        }}
                                        title={
                                          hasZoom
                                            ? `Auto-Adjust aktif${cellCrop?.reason ? ` — ${cellCrop.reason}` : ''}. Klik untuk atur zoom.`
                                            : 'Atur Mini-Zoom / Crop foto ini'
                                        }
                                        className={`absolute right-2 top-2 inline-flex h-6 w-6 items-center justify-center rounded-md border shadow-xs transition-opacity ${
                                          hasZoom
                                            ? 'border-teal-600 bg-teal-700/90 text-white opacity-85 hover:opacity-100'
                                            : 'border-slate-300 bg-white/90 text-slate-700 opacity-0 group-hover:opacity-100 focus:opacity-100'
                                        }`}
                                      >
                                        <Crop className="h-3 w-3" />
                                      </button>
                                      {showIntermezzoCaption && cell.caption?.trim() && (
                                        <p className="mt-1 shrink-0 truncate text-center text-[7px] text-black sm:text-[9px]">
                                          {cell.caption}
                                        </p>
                                      )}
                                    </div>
                                  );
                                }

                                const { prefix, suffix } = formatLaporanKpmHeaderParts(
                                  cell.slotNumber,
                                  cell.record.nama,
                                  cell.itemCode,
                                  kpmLabelFormat
                                );
                                const cropKey = getReportPhotoCropKey(cell);
                                const cellCrop = autoAdjustEnabled
                                  ? getValidCropForCell(cell)
                                  : null;
                                const hasZoom = Boolean(normalizePhotoSmartCropBox(cellCrop));

                                return (
                                  <div
                                    key={cell.id}
                                    className={`group relative flex h-full w-full flex-col overflow-hidden p-1.5 sm:p-2 ${borderClasses}`}
                                  >
                                    <p className="mb-1 shrink-0 truncate text-center text-[7px] leading-tight text-black sm:text-[9.5px]">
                                      <span className="font-bold">{prefix}</span>
                                      <span>{suffix}</span>
                                    </p>

                                    {cell.file ? (
                                      <div className="relative flex min-h-0 flex-1 overflow-hidden bg-white">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onPreviewDocument(
                                              cell.file!,
                                              `${prefix}${suffix}`
                                            )
                                          }
                                          className="flex h-full w-full items-center justify-center overflow-hidden bg-white"
                                        >
                                          <CroppedReportImage
                                            doc={cell.file}
                                            alt={`${prefix}${suffix}`}
                                            crop={cellCrop}
                                          />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setEditingCropCell({
                                              cropKey,
                                              title: `${prefix}${suffix}`,
                                              doc: cell.file!,
                                              kind: 'kpm',
                                              photoSig: getReportPhotoSignature(cell.file!),
                                            });
                                          }}
                                          title={
                                            hasZoom
                                              ? `Auto-Adjust aktif${cellCrop?.reason ? ` — ${cellCrop.reason}` : ''}. Klik untuk atur zoom.`
                                              : 'Atur Mini-Zoom / Crop foto ini'
                                          }
                                          className={`absolute right-1 top-1 inline-flex h-6 w-6 items-center justify-center rounded-md border shadow-xs transition-opacity ${
                                            hasZoom
                                              ? 'border-teal-600 bg-teal-700/90 text-white opacity-85 hover:opacity-100'
                                              : 'border-slate-300 bg-white/90 text-slate-700 opacity-0 group-hover:opacity-100 focus:opacity-100'
                                          }`}
                                        >
                                          <Crop className="h-3 w-3" />
                                        </button>
                                      </div>
                                    ) : (
                                      <div className="flex min-h-0 flex-1 flex-col items-center justify-center border border-dashed border-slate-300 bg-slate-50 px-2 text-center">
                                        <span className="text-[7px] font-semibold text-slate-500 sm:text-[9px]">
                                          Foto Penerima Belum Diunggah
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>

                            {/* Tabel Metadata Bawah (36/300 = 12%) */}
                            <div className="grid h-[12%] w-full shrink-0 grid-rows-[21%_29%_21%_29%] border-t border-black text-center leading-tight">
                              <div className="grid grid-cols-2 border-b border-black text-[6.5px] font-bold sm:text-[8.5px]">
                                <div className="flex items-center justify-center border-r border-black px-1">
                                  PROGRAM
                                </div>
                                <div className="flex items-center justify-center px-1">
                                  LOKASI
                                </div>
                              </div>

                              <div className="grid grid-cols-2 border-b border-black text-[6.5px] uppercase sm:text-[8.5px]">
                                <div className="flex items-center justify-center border-r border-black px-1.5">
                                  <span className="line-clamp-2">
                                    {programName.trim() || DEFAULT_PROPOSAL_PROGRAM_NAME}
                                  </span>
                                </div>
                                <div className="flex items-center justify-center px-1.5">
                                  <span className="line-clamp-2">
                                    {lokasiOverride.trim() || defaultLocationMeta.lokasi}
                                  </span>
                                </div>
                              </div>

                              <div className="grid grid-cols-4 border-b border-black text-[6.5px] font-bold sm:text-[8.5px]">
                                <div className="col-span-2 flex items-center justify-center border-r border-black px-1">
                                  KECAMATAN / KOTA
                                </div>
                                <div className="flex items-center justify-center border-r border-black px-1">
                                  TAHUN
                                </div>
                                <div className="flex items-center justify-center px-1">
                                  HALAMAN
                                </div>
                              </div>

                              <div className="grid grid-cols-4 text-[6.5px] uppercase sm:text-[8.5px]">
                                <div className="col-span-2 flex items-center justify-center border-r border-black px-1.5">
                                  <span className="line-clamp-2 whitespace-pre-line leading-tight">
                                    {kecKotaOverride.trim() || defaultLocationMeta.kecamatanKota}
                                  </span>
                                </div>
                                <div className="flex items-center justify-center border-r border-black px-1 tabular-nums">
                                  {activeProposal.tahun || filterYear}
                                </div>
                                <div className="flex items-center justify-center px-1 tabular-nums">
                                  {activePreviewPage.pageNumber} / {reportPages.length}
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>

                        <p className="mt-2.5 text-center text-[11px] text-slate-500 tabular-nums">
                          Skala pratinjau F4 Portrait (215 × 330 mm) · Margin kiri 2 cm untuk jilid dokumen
                        </p>
                      </div>
                    ) : (
                      /* F4 LANDSCAPE PREVIEW (330 x 215 mm) — Kiri: 2x2 Grid Foto, Kanan: Panel Kop & Identitas */
                      (() => {
                        const totalPhotosInReport = reportPages.reduce((acc, pg) => {
                          return (
                            acc +
                            pg.cells.filter(
                              (c) =>
                                (c.kind === 'intermezzo' && hasRenderableMedia(c.photo.file)) ||
                                (c.kind === 'kpm' && c.file && hasRenderableMedia(c.file))
                            ).length
                          );
                        }, 0);
                        const filledOnPage = activePreviewPage.cells.filter(
                          (c) => c.kind !== 'empty'
                        ).length;
                        const middleHdr =
                          activePreviewPage.kind === 'intermezzo-1'
                            ? 'TOTAL\nGAMBAR'
                            : activePreviewPage.kind === 'intermezzo-2'
                              ? 'TOTAL\nPENERIMA'
                              : 'TOTAL';
                        const middleVal =
                          activePreviewPage.kind === 'intermezzo-1'
                            ? String(totalPhotosInReport)
                            : activePreviewPage.kind === 'intermezzo-2'
                              ? String(kpmStats.totalKpm)
                              : String(filledOnPage);

                        return (
                          <div className="mx-auto max-w-[760px]">
                            {/* Margin F4 Landscape (330x215 mm):
                                Atas/Bawah 15/215 = 6.98% | Kanan 15/330 = 4.55% | Kiri 20/330 = 6.06% */}
                            <div className="aspect-[330/215] w-full bg-white shadow-md ring-1 ring-slate-300 pt-[6.98%] pb-[6.98%] pr-[4.55%] pl-[6.06%]">
                              {/* Bingkai Tabel Hitam Luar (295 x 185 mm) */}
                              <div className="flex h-full w-full border border-black bg-white text-black">
                                {/* Kiri: Grid Foto 2x2 (220/295 = 74.58%) */}
                                <div className="grid h-full w-[74.58%] grid-cols-2 grid-rows-2 border-r border-black">
                                  {activePreviewPage.cells.map((cell, idx) => {
                                    const borderClasses = [
                                      idx % 2 === 0 ? 'border-r border-black' : '',
                                      idx < 2 ? 'border-b border-black' : '',
                                    ].join(' ');

                                    if (cell.kind === 'empty') {
                                      return (
                                        <div
                                          key={cell.id}
                                          className={`h-full w-full bg-white ${borderClasses}`}
                                        />
                                      );
                                    }

                                    if (cell.kind === 'intermezzo') {
                                      const cropKey = getReportPhotoCropKey(cell);
                                      const cellCrop = autoAdjustEnabled
                                        ? getValidCropForCell(cell)
                                        : null;
                                      const hasZoom = Boolean(normalizePhotoSmartCropBox(cellCrop));
                                      return (
                                        <div
                                          key={cell.id}
                                          className={`group relative flex h-full w-full flex-col overflow-hidden p-1 sm:p-1.5 ${borderClasses}`}
                                        >
                                          <button
                                            type="button"
                                            onClick={() =>
                                              onPreviewDocument(
                                                cell.photo.file,
                                                cell.caption || activePreviewPage.label
                                              )
                                            }
                                            className="flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-white"
                                          >
                                            <CroppedReportImage
                                              doc={cell.photo.file}
                                              alt={cell.caption || activePreviewPage.label}
                                              crop={cellCrop}
                                            />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setEditingCropCell({
                                                cropKey,
                                                title: cell.caption || activePreviewPage.label,
                                                doc: cell.photo.file,
                                                kind: 'intermezzo',
                                                photoSig: getReportPhotoSignature(cell.photo.file),
                                              });
                                            }}
                                            title={
                                              hasZoom
                                                ? `Auto-Adjust aktif${cellCrop?.reason ? ` — ${cellCrop.reason}` : ''}. Klik untuk atur zoom.`
                                                : 'Atur Mini-Zoom / Crop foto ini'
                                            }
                                            className={`absolute right-1.5 top-1.5 inline-flex h-5 w-5 items-center justify-center rounded-md border shadow-xs transition-opacity ${
                                              hasZoom
                                                ? 'border-teal-600 bg-teal-700/90 text-white opacity-85 hover:opacity-100'
                                                : 'border-slate-300 bg-white/90 text-slate-700 opacity-0 group-hover:opacity-100 focus:opacity-100'
                                            }`}
                                          >
                                            <Crop className="h-3 w-3" />
                                          </button>
                                          {showIntermezzoCaption && cell.caption?.trim() && (
                                            <p className="mt-0.5 shrink-0 truncate text-center text-[6px] text-black sm:text-[8px]">
                                              {cell.caption}
                                            </p>
                                          )}
                                        </div>
                                      );
                                    }

                                    const { prefix, suffix } = formatLaporanKpmHeaderParts(
                                      cell.slotNumber,
                                      cell.record.nama,
                                      cell.itemCode,
                                      kpmLabelFormat
                                    );
                                    const cropKey = getReportPhotoCropKey(cell);
                                    const cellCrop = autoAdjustEnabled
                                      ? getValidCropForCell(cell)
                                      : null;
                                    const hasZoom = Boolean(normalizePhotoSmartCropBox(cellCrop));

                                    return (
                                      <div
                                        key={cell.id}
                                        className={`group relative flex h-full w-full flex-col overflow-hidden p-1 sm:p-1.5 ${borderClasses}`}
                                      >
                                        <p className="mb-0.5 shrink-0 truncate text-left text-[6.5px] leading-tight text-black sm:text-[8.5px]">
                                          <span className="font-bold">{prefix}</span>
                                          <span>{suffix}</span>
                                        </p>

                                        {cell.file ? (
                                          <div className="relative flex min-h-0 flex-1 overflow-hidden bg-white">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                onPreviewDocument(
                                                  cell.file!,
                                                  `${prefix}${suffix}`
                                                )
                                              }
                                              className="flex h-full w-full items-center justify-center overflow-hidden bg-white"
                                            >
                                              <CroppedReportImage
                                                doc={cell.file}
                                                alt={`${prefix}${suffix}`}
                                                crop={cellCrop}
                                              />
                                            </button>
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                setEditingCropCell({
                                                  cropKey,
                                                  title: `${prefix}${suffix}`,
                                                  doc: cell.file!,
                                                  kind: 'kpm',
                                                  photoSig: getReportPhotoSignature(cell.file!),
                                                });
                                              }}
                                              title={
                                                hasZoom
                                                  ? `Auto-Adjust aktif${cellCrop?.reason ? ` — ${cellCrop.reason}` : ''}. Klik untuk atur zoom.`
                                                  : 'Atur Mini-Zoom / Crop foto ini'
                                              }
                                              className={`absolute right-1 top-1 inline-flex h-5 w-5 items-center justify-center rounded-md border shadow-xs transition-opacity ${
                                                hasZoom
                                                  ? 'border-teal-600 bg-teal-700/90 text-white opacity-85 hover:opacity-100'
                                                  : 'border-slate-300 bg-white/90 text-slate-700 opacity-0 group-hover:opacity-100 focus:opacity-100'
                                              }`}
                                            >
                                              <Crop className="h-3 w-3" />
                                            </button>
                                          </div>
                                        ) : (
                                          <div className="flex min-h-0 flex-1 flex-col items-center justify-center border border-dashed border-slate-300 bg-slate-50 px-1.5 text-center">
                                            <span className="text-[6.5px] font-semibold text-slate-500 sm:text-[8px]">
                                              Foto Penerima Belum Diunggah
                                            </span>
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>

                                {/* Kanan: Panel Kop & Identitas 9 Baris (75/295 = 25.42%) */}
                                <div className="grid h-full w-[25.42%] grid-rows-[21.6%_5.7%_12.2%_5.7%_12.2%_5.7%_14.8%_7.5%_14.6%] text-center leading-tight">
                                  {/* Row 1: Logo + Kop Instansi */}
                                  <div className="flex flex-col items-center justify-center overflow-hidden border-b border-black px-1 py-0.5">
                                    {kopConfig.logoUrl ? (
                                      <img
                                        src={kopConfig.logoUrl}
                                        alt="Logo Pemprov Kalbar"
                                        referrerPolicy="no-referrer"
                                        className="mb-0.5 h-[40%] max-w-[35%] object-contain"
                                      />
                                    ) : null}
                                    <p className="line-clamp-2 text-[5px] font-bold leading-tight sm:text-[6.2px]">
                                      {kopConfig.line1}
                                    </p>
                                    <p className="line-clamp-2 text-[4.5px] leading-tight sm:text-[5.5px]">
                                      {kopConfig.line2} {kopConfig.line3}
                                    </p>
                                    <p className="truncate text-[4.5px] leading-tight sm:text-[5.3px]">
                                      {kopConfig.line4}
                                    </p>
                                  </div>

                                  {/* Row 2-3: PROGRAM */}
                                  <div className="flex items-center justify-center border-b border-black px-1 text-[5.5px] font-bold sm:text-[8px]">
                                    PROGRAM
                                  </div>
                                  <div className="flex items-center justify-center border-b border-black px-1.5 text-[5.5px] uppercase sm:text-[8px]">
                                    <span className="line-clamp-3">
                                      {programName.trim() || DEFAULT_PROPOSAL_PROGRAM_NAME}
                                    </span>
                                  </div>

                                  {/* Row 4-5: LOKASI KEGIATAN */}
                                  <div className="flex items-center justify-center border-b border-black px-1 text-[5.5px] font-bold sm:text-[8px]">
                                    LOKASI KEGIATAN
                                  </div>
                                  <div className="flex items-center justify-center border-b border-black px-1.5 text-[5.5px] uppercase sm:text-[8px]">
                                    <span className="line-clamp-3">
                                      {lokasiOverride.trim() || defaultLocationMeta.lokasi}
                                    </span>
                                  </div>

                                  {/* Row 6-7: KEC / KOTA */}
                                  <div className="flex items-center justify-center border-b border-black px-1 text-[5.5px] font-bold sm:text-[8px]">
                                    KEC / KOTA
                                  </div>
                                  <div className="flex items-center justify-center border-b border-black px-1.5 text-[5.5px] uppercase sm:text-[8px]">
                                    <span className="line-clamp-3 whitespace-pre-line leading-tight">
                                      {kecKotaOverride.trim() || defaultLocationMeta.kecamatanKota}
                                    </span>
                                  </div>

                                  {/* Row 8: HAL | TOTAL | TAHUN */}
                                  <div className="grid grid-cols-3 border-b border-black text-[5px] font-bold sm:text-[7px]">
                                    <div className="flex items-center justify-center border-r border-black px-0.5">
                                      HAL
                                    </div>
                                    <div className="flex items-center justify-center border-r border-black px-0.5 whitespace-pre-line leading-tight">
                                      {middleHdr}
                                    </div>
                                    <div className="flex items-center justify-center px-0.5">
                                      TAHUN
                                    </div>
                                  </div>

                                  {/* Row 9: Values */}
                                  <div className="grid grid-cols-3 text-[6px] sm:text-[8.5px] tabular-nums">
                                    <div className="flex items-center justify-center border-r border-black px-0.5">
                                      {activePreviewPage.pageNumber}
                                    </div>
                                    <div className="flex items-center justify-center border-r border-black px-0.5">
                                      {middleVal}
                                    </div>
                                    <div className="flex items-center justify-center px-0.5">
                                      {activeProposal.tahun || filterYear}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </div>

                            <p className="mt-2.5 text-center text-[11px] text-slate-500 tabular-nums">
                              Skala pratinjau F4 Landscape (330 × 215 mm) · Format resmi panel kanan · Margin kiri 2 cm
                            </p>
                          </div>
                        );
                      })()
                    )}
                  </div>

                  {/* Footer Cetak & Progress Bar */}
                  <div className="space-y-3 border-t border-slate-200 bg-white px-4 py-3.5">
                    {activeLaporanFotoSubmitted && (
                      <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-xs text-amber-950">
                        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                        <span className="leading-snug">
                          <strong>Sudah diserahkan ke Dinas.</strong> Pastikan perlu cetak ulang sebelum mengunduh PDF ini.
                        </span>
                      </div>
                    )}

                    {/* Pemilih Cakupan Halaman PDF */}
                    {reportPages.length > 1 && (
                      <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-800">
                            Cakupan Halaman PDF
                          </span>
                          <span className="text-[11px] text-slate-500 tabular-nums">
                            {targetExportPages.length} hal · {targetExportPhotoCount} foto dimuat
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-200/70 p-1">
                          {(
                            [
                              { id: 'all', label: `Semua (${reportPages.length})` },
                              {
                                id: 'current',
                                label: `Hal Ini (${activePreviewPage?.pageNumber ?? 1})`,
                              },
                              { id: 'custom', label: 'Pilih Halaman' },
                            ] as const
                          ).map((opt) => {
                            const active = exportPageScope === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                disabled={isExporting}
                                onClick={() => {
                                  setExportPageScope(opt.id);
                                  if (
                                    opt.id === 'custom' &&
                                    parsedCustomRange.pageNumbers.length === 0 &&
                                    activePreviewPage
                                  ) {
                                    setCustomPageRangeInput(String(activePreviewPage.pageNumber));
                                  }
                                }}
                                className={`flex min-h-[34px] min-w-0 items-center justify-center overflow-hidden rounded-lg px-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap tabular-nums disabled:opacity-60 sm:px-2 sm:text-xs ${
                                  active
                                    ? 'bg-white text-slate-900 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                <span className="truncate">{opt.label}</span>
                              </button>
                            );
                          })}
                        </div>

                        {exportPageScope === 'custom' && (
                          <div className="space-y-2 pt-0.5">
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                inputMode="text"
                                disabled={isExporting}
                                value={customPageRangeInput}
                                onChange={(e) => setCustomPageRangeInput(e.target.value)}
                                placeholder={`Contoh: 1, 3, 5-${Math.min(8, reportPages.length)}`}
                                aria-label="Nomor halaman PDF yang akan diunduh"
                                className="min-h-[38px] min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 tabular-nums placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15 disabled:bg-slate-100"
                              />
                              <button
                                type="button"
                                disabled={isExporting || !activePreviewPage}
                                onClick={() => {
                                  if (activePreviewPage) {
                                    setCustomPageRangeInput(String(activePreviewPage.pageNumber));
                                  }
                                }}
                                className="min-h-[38px] shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap disabled:opacity-60"
                              >
                                Hal {activePreviewPage?.pageNumber ?? 1}
                              </button>
                            </div>

                            {/* Tombol klik cepat per nomor halaman */}
                            <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto pt-0.5">
                              {reportPages.map((p) => {
                                const isPicked = selectedCustomPageSet.has(p.pageNumber);
                                const isCurrent = activePreviewPage?.pageNumber === p.pageNumber;
                                return (
                                  <button
                                    key={p.pageNumber}
                                    type="button"
                                    disabled={isExporting}
                                    onClick={() => toggleCustomPageNumber(p.pageNumber)}
                                    title={`Halaman ${p.pageNumber}: ${p.label}`}
                                    className={`min-h-[28px] min-w-[32px] rounded-md border px-1.5 text-[11px] font-semibold tabular-nums transition-colors disabled:opacity-60 ${
                                      isPicked
                                        ? 'border-teal-700 bg-teal-700 text-white'
                                        : isCurrent
                                          ? 'border-teal-300 bg-white text-teal-800 hover:bg-teal-50'
                                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-100'
                                    }`}
                                  >
                                    {p.pageNumber}
                                  </button>
                                );
                              })}
                            </div>

                            {parsedCustomRange.invalidTokens.length > 0 ? (
                              <p className="text-[11px] font-medium text-rose-600 tabular-nums">
                                Halaman tidak valid: {parsedCustomRange.invalidTokens.join(', ')} (tersedia 1–{reportPages.length}).
                              </p>
                            ) : targetExportPages.length === 0 ? (
                              <p className="text-[11px] text-slate-500">
                                Ketik nomor/rentang halaman (misal 2, 5-7) atau klik nomor halaman di atas.
                              </p>
                            ) : (
                              <p className="text-[11px] text-slate-600 tabular-nums">
                                Nomor halaman asli tetap terjaga: <strong>Hal {targetExportCompactLabel}</strong> dari {reportPages.length}.
                              </p>
                            )}
                          </div>
                        )}

                        {exportPageScope === 'current' && activePreviewPage && (
                          <p className="text-[11px] text-slate-600 tabular-nums">
                            Hanya memuat foto di <strong>Hal {activePreviewPage.pageNumber}</strong> ({activePreviewPage.label}) dengan nomor halaman asli tetap <strong>{activePreviewPage.pageNumber}/{reportPages.length}</strong>.
                          </p>
                        )}
                      </div>
                    )}

                    {isExporting && exportProgress && (
                      <div>
                        <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
                          <span>Memuat gambar untuk PDF...</span>
                          <span className="font-semibold text-teal-700">
                            {exportProgress.done} / {exportProgress.total} ({progressPct}%)
                          </span>
                        </div>
                        <progress
                          value={progressPct}
                          max={100}
                          aria-label="Progres penyusunan PDF"
                          className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-bar]:bg-slate-100 [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-teal-700 [&::-moz-progress-bar]:rounded-full [&::-moz-progress-bar]:bg-teal-700"
                        />
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={!canExportSelectedPages}
                      onClick={() => void handleExportPdf()}
                      className="inline-flex min-h-[44px] w-full min-w-0 items-center justify-center gap-2 overflow-hidden rounded-xl bg-teal-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-teal-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 sm:px-5 sm:text-sm"
                    >
                      {isExporting ? (
                        <>
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                          <span className="truncate">
                            Sedang Menyusun PDF F4{' '}
                            {orientation === 'landscape' ? 'Landscape' : 'Portrait'}...
                          </span>
                        </>
                      ) : (
                        <>
                          <Download className="h-4 w-4 shrink-0" />
                          <span className="truncate tabular-nums">
                            {exportPageScope === 'all'
                              ? activeLaporanFotoSubmitted
                                ? `Download Ulang PDF (${reportPages.length} Hal · F4 ${orientation === 'landscape' ? 'Landscape' : 'Portrait'})`
                                : `Download PDF (${reportPages.length} Hal · F4 ${orientation === 'landscape' ? 'Landscape' : 'Portrait'})`
                              : exportPageScope === 'current' && activePreviewPage
                                ? `Download PDF Hal ${activePreviewPage.pageNumber} (F4 ${orientation === 'landscape' ? 'Landscape' : 'Portrait'})`
                                : targetExportPages.length > 0
                                  ? `Download PDF ${targetExportPages.length} Hal (Hal ${targetExportCompactLabel})`
                                  : 'Pilih Halaman Terlebih Dahulu'}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </section>
              </>
            )}
          </div>
        </div>
      </div>
      {/* Modal Atur Zoom / Crop Per Foto */}
      {editingCropCell && (
        <ReportPhotoCropModal
          title={editingCropCell.title}
          doc={editingCropCell.doc}
          initialCrop={localPhotoCrops[editingCropCell.cropKey] || null}
          photoSig={editingCropCell.photoSig}
          isAutoDetecting={isAutoAdjusting}
          onAutoDetectSingle={
            canAdjustPhotos
              ? async () =>
                  detectReportPhotoSmartCrop({
                    docFile: editingCropCell.doc,
                    kind: editingCropCell.kind,
                    label: editingCropCell.title,
                  })
              : undefined
          }
          onSave={(nextCrop) => {
            const nextMap = { ...localPhotoCrops };
            if (nextCrop) {
              nextMap[editingCropCell.cropKey] = nextCrop;
            } else {
              delete nextMap[editingCropCell.cropKey];
            }
            persistPhotoCrops(nextMap, true);
          }}
          onClose={() => setEditingCropCell(null)}
        />
      )}
    </div>
  );
}
