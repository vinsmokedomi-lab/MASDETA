import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Database,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  ImagePlus,
  Loader2,
  Package,
  Paintbrush,
  Printer,
  Search,
  Tag,
  Ticket,
  Trash2,
  Users,
} from 'lucide-react';
import { DownloadPengelolaPanel } from './DownloadPengelolaPanel';
import { DownloadPhotoRecapPanel } from './DownloadPhotoRecapPanel';
import { DownloadProposalRecapPanel } from './DownloadProposalRecapPanel';
import { DownloadStandalonePanel } from './DownloadStandalonePanel';
import { uploadMediaToDrive } from '../services/driveManager';
import { TAHUN_OPTIONS } from '../data/kpmOptions';
import {
  BastTemplateConfig,
  CouponPrintConfig,
  DEFAULT_BAST_TEMPLATE,
  DEFAULT_COUPON_CONFIG,
  DEFAULT_DPRD_LOGO_URL,
  DEFAULT_KOP_LOGO_URL,
  DEFAULT_PEJABAT_LIST,
  DEFAULT_REPORT_TEMPLATE,
  DEFAULT_SCHEDULE_BOOKS,
  DEFAULT_SPTJM_TEMPLATE,
  ItemBantuan,
  KpmRecord,
  PejabatProfile,
  PengelolaBookingItem,
  PengelolaProfile,
  ProposalBastMap,
  ProposalRecord,
  ProposalReportMetaMap,
  ProposalSlotMap,
  ProposalTipe,
  ReportTemplateConfig,
  ScheduleBook,
  ScheduleEventItem,
  SptjmTemplateConfig,
  WilayahKabKota,
  resolveBastScheduleBook,
} from '../types/kpm';
import {
  buildMergedProposalSlots,
  formatRupiah,
  getItemHierarchyRank,
  getKpmSubItemStatusList,
  isKecamatanProposal,
  resolveKpmDomicile,
  resolvePackageForKpm,
  resolveProposalKecamatanCategory,
  resolveProposalSlotStateForGroup,
  sortKecamatanCategoryNames,
} from '../utils/imageProcessor';
import {
  AbsenDinasVariant,
  ADDON_PDF_COLUMN_DEFINITIONS,
  CatNomorOrientation,
  CatNomorPaperSize,
  DEFAULT_ADDON_PDF_COLUMN_KEYS,
  KpmSubItemStatusFilter,
  MANDATORY_PDF_COLUMN_KEYS,
  MAX_PDF_TOTAL_COLUMNS,
  PDF_COLUMN_DEFINITIONS,
  PdfColumnKey,
  buildCatNomorBarangMatrix,
  doesKpmRecordMatchCheckedColumns,
  formatAbsenDinasLocationText,
  formatAbsensiScheduleFields,
  formatIndonesianDDMonthYYYY,
  formatIndonesianDateWords,
  formatIndonesianShortDate,
  formatNomorDinsosLocationLines,
  formatScheduleDateTimeForCoupon,
  formatSptjmFullDate,
  getSptjmAutoDayFromIso,
  isKecamatanScopedProposalForCoupon,
  normalizeIsoDateInput,
  normalizePejabatNipNumber,
  resolveBastScheduleForProposal,
  resolveCouponScheduleForRecord,
  resolveEffectiveBastConfig,
  resolveScheduleForProposal,
  resolveScheduleForProposalInBook,
  shouldAutoIncludeKelurahanColumn,
} from '../utils/pdfFormatHelpers';
import { SelectionPickerModal, SelectionPickerOption } from './SelectionPickerModal';
import { useIsDesktopWeb } from '../utils/platform';
import { useOfflineStatus } from '../contexts/OfflineContext';

type DownloadPrintMode =
  | 'kpm'
  | 'subitem'
  | 'kupon'
  | 'bast'
  | 'sptjm'
  | 'dinsos'
  | 'cat_nomor'
  | 'absensi';

type DownloadHubMode =
  | DownloadPrintMode
  | 'pengelola'
  | 'standalone'
  | 'rekap_foto'
  | 'rekap_proposal';

interface DownloadFormatCatalogItem {
  id: DownloadHubMode;
  group: 'data' | 'admin' | 'dinsos';
  label: string;
  subtitle: string;
  formatNote: string;
  Icon: typeof Printer;
}

const DOWNLOAD_FORMAT_CATALOG: DownloadFormatCatalogItem[] = [
  {
    id: 'kpm',
    group: 'data',
    label: 'Data KPM',
    subtitle: 'Tabel daftar penerima KPM dengan pilihan kolom fleksibel dan ringkasan item.',
    formatNote: 'PDF F4 · Excel',
    Icon: Printer,
  },
  {
    id: 'pengelola',
    group: 'data',
    label: 'KPM per Pengelola & Booking',
    subtitle: 'Unduh daftar KPM milik pengelola tertentu, semua terpisah, dan daftar booking tahun depan.',
    formatNote: 'PDF F4 · Excel',
    Icon: Users,
  },
  {
    id: 'subitem',
    group: 'data',
    label: 'Rekap Sub-Item',
    subtitle: 'Rincian kelengkapan pengambilan item dan sub-item per KPM (sudah vs belum).',
    formatNote: 'PDF F4',
    Icon: Package,
  },
  {
    id: 'standalone',
    group: 'data',
    label: 'Database & Arsip Ditolak',
    subtitle: 'Ekspor KPM berstatus Menunggu (Database) atau Arsip Ditolak sesuai filter domisili.',
    formatNote: 'PDF F4 · Excel',
    Icon: Database,
  },
  {
    id: 'rekap_foto',
    group: 'data',
    label: 'Rekap Foto Penerima',
    subtitle: 'Cek & unduh daftar KPM yang belum atau sudah memiliki foto penerima per tahun anggaran.',
    formatNote: 'PDF F4 · Excel',
    Icon: Camera,
  },
  {
    id: 'rekap_proposal',
    group: 'data',
    label: 'Rekap Kelengkapan Proposal',
    subtitle: 'Cek & unduh daftar proposal yang sudah lengkap berkasnya dan/atau sudah diserahkan ke Dinas.',
    formatNote: 'PDF F4 · Excel',
    Icon: FileCheck2,
  },
  {
    id: 'kupon',
    group: 'admin',
    label: 'Cetak Kupon',
    subtitle: 'Kartu pengambilan bantuan ukuran 88 × 54 mm (10 kupon/lembar) dengan QR Code.',
    formatNote: 'PDF F4',
    Icon: Ticket,
  },
  {
    id: 'bast',
    group: 'admin',
    label: 'BAST Massal',
    subtitle: 'Berita Acara Serah Terima barang bantuan resmi format Dinas Sosial (1 halaman/KPM).',
    formatNote: 'PDF F4',
    Icon: FileCheck2,
  },
  {
    id: 'sptjm',
    group: 'admin',
    label: 'SPTJM Massal',
    subtitle: 'Surat Pernyataan Tanggung Jawab Mutlak massal per KPM dengan penyimpanan otomatis.',
    formatNote: 'PDF F4',
    Icon: FileText,
  },
  {
    id: 'dinsos',
    group: 'dinsos',
    label: 'Nomor DINSOS',
    subtitle: 'Label tag nomor barang format lipat dua (2 label per lembar F4) lengkap dengan garis potong.',
    formatNote: 'PDF F4',
    Icon: Tag,
  },
  {
    id: 'cat_nomor',
    group: 'dinsos',
    label: 'Cat Nomor Barang',
    subtitle: 'Matriks rentang nomor urut per item untuk keperluan penomoran fisik barang di gudang.',
    formatNote: 'PDF F4 / A4',
    Icon: Paintbrush,
  },
  {
    id: 'absensi',
    group: 'dinsos',
    label: 'Absensi DINSOS',
    subtitle: 'Daftar hadir peserta, makan minum, absensi kegiatan Dinas Sosial, dan absen arsip.',
    formatNote: 'PDF F4',
    Icon: ClipboardCheck,
  },
];

const DOWNLOAD_HUB_GROUPS: {
  id: 'data' | 'admin' | 'dinsos';
  title: string;
  description: string;
}[] = [
  {
    id: 'data',
    title: 'Data & Rekapitulasi',
    description: 'Ekspor daftar penerima KPM, pengelola lapangan, sub-item, dan database mandiri.',
  },
  {
    id: 'admin',
    title: 'Dokumen Administrasi',
    description: 'Dokumen cetak massal untuk proses pembagian dan serah terima bantuan.',
  },
  {
    id: 'dinsos',
    title: 'Operasional Dinas Sosial',
    description: 'Label penomoran barang dan formulir absensi kegiatan lapangan.',
  },
];

type AbsensiVariantState = 'daftar_hadir' | 'makan_minum' | 'kegiatan' | 'arsip';

interface PersistedDownloadWorkspace {
  printMode?: DownloadPrintMode;
  selectedTahun?: string;
  selectedProposalTipe?: 'all' | ProposalTipe;
  selectedProposal?: string;
  selectedPengelola?: string;
  couponBookId?: string;
  absensiBookId?: string;
  absensiVariant?: AbsensiVariantState;
}

const DOWNLOAD_WORKSPACE_SESSION_KEY = 'masdeta_download_workspace_v1';
let cachedDownloadWorkspace: PersistedDownloadWorkspace | null = null;

function readPersistedDownloadWorkspace(): PersistedDownloadWorkspace {
  if (cachedDownloadWorkspace) return cachedDownloadWorkspace;
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.sessionStorage.getItem(DOWNLOAD_WORKSPACE_SESSION_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as PersistedDownloadWorkspace;
    if (parsed && typeof parsed === 'object') {
      cachedDownloadWorkspace = parsed;
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

function writePersistedDownloadWorkspace(next: PersistedDownloadWorkspace) {
  cachedDownloadWorkspace = next;
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(DOWNLOAD_WORKSPACE_SESSION_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

function normalizeSptjmConfigDraft(raw?: Partial<SptjmTemplateConfig>): SptjmTemplateConfig {
  const merged = {
    ...DEFAULT_SPTJM_TEMPLATE,
    ...(raw ?? {}),
  };
  return {
    ...merged,
    tempat: merged.tempat ?? DEFAULT_SPTJM_TEMPLATE.tempat,
    hari: '',
    tanggalIso: normalizeIsoDateInput(merged.tanggalIso) || DEFAULT_SPTJM_TEMPLATE.tanggalIso,
    tanggalCustomText: merged.tanggalCustomText ?? '',
    pejabatJabatan: merged.pejabatJabatan ?? DEFAULT_SPTJM_TEMPLATE.pejabatJabatan,
    pejabatNama: merged.pejabatNama ?? DEFAULT_SPTJM_TEMPLATE.pejabatNama,
    pejabatNip: normalizePejabatNipNumber(merged.pejabatNip ?? DEFAULT_SPTJM_TEMPLATE.pejabatNip).trim(),
  };
}

function normalizeBastConfigDraft(raw: BastTemplateConfig): BastTemplateConfig {
  return {
    ...raw,
    tanggalSerahTerimaIso:
      normalizeIsoDateInput(raw.tanggalSerahTerimaIso) ||
      DEFAULT_BAST_TEMPLATE.tanggalSerahTerimaIso,
    pejabatNip: normalizePejabatNipNumber(raw.pejabatNip).trim(),
  };
}

interface MenuDownloadViewProps {
  records: KpmRecord[];
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  wilayahList: WilayahKabKota[];
  pengelolaList: PengelolaProfile[];
  proposalSlotMap?: ProposalSlotMap;
  schedules?: ScheduleEventItem[];
  scheduleBooks?: ScheduleBook[];
  scheduleBookMap?: Record<string, string>;
  proposalReportMetaMap?: ProposalReportMetaMap;
  reportTemplate?: ReportTemplateConfig;
  onSaveReportTemplate?: (next: ReportTemplateConfig) => void;
  couponConfig?: CouponPrintConfig;
  onSaveCouponConfig?: (next: CouponPrintConfig, options?: { silent?: boolean }) => void;
  bastTemplate?: BastTemplateConfig;
  onSaveBastTemplate?: (next: BastTemplateConfig, options?: { silent?: boolean }) => void;
  sptjmTemplate?: SptjmTemplateConfig;
  onSaveSptjmTemplate?: (next: SptjmTemplateConfig, options?: { silent?: boolean }) => void;
  pejabatList?: PejabatProfile[];
  proposalBastMap?: ProposalBastMap;
  onSaveProposalBastConfig?: (
    proposalId: string,
    config: Partial<BastTemplateConfig> | null,
    options?: { silent?: boolean }
  ) => void;
  pengelolaBookings?: PengelolaBookingItem[];
  onBack: () => void;
}

async function compressKopLogoFile(file: File): Promise<string> {
  const objectUrl =
    typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(file)
      : '';
  const src =
    objectUrl ||
    (await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca file gambar kop.'));
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.readAsDataURL(file);
    }));
  if (!src) {
    throw new Error('File gambar tidak valid.');
  }
  try {
    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar kop tidak didukung.'));
      img.onload = () => {
        const maxDim = 220;
        const scale = Math.min(
          1,
          maxDim / Math.max(img.naturalWidth || maxDim, img.naturalHeight || maxDim)
        );
        const w = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
        const h = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Browser tidak mendukung pemrosesan logo kop.'));
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('Gagal mengompresi file logo kop.'));
              return;
            }
            resolve(blob);
          },
          'image/png'
        );
      };
      img.src = src;
    });
    const logoFile = new File([pngBlob], `logo-template-${Date.now()}.png`, { type: 'image/png' });
    const uploaded = await uploadMediaToDrive(logoFile);
    return uploaded.directUrl || uploaded.thumbnailUrl;
  } finally {
    if (objectUrl) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // ignore
      }
    }
  }
}

export function MenuDownloadView({
  records,
  proposals,
  items,
  wilayahList,
  pengelolaList,
  proposalSlotMap = {},
  schedules = [],
  scheduleBooks = DEFAULT_SCHEDULE_BOOKS,
  scheduleBookMap = {},
  proposalReportMetaMap = {},
  reportTemplate,
  onSaveReportTemplate,
  couponConfig,
  onSaveCouponConfig,
  bastTemplate,
  onSaveBastTemplate,
  sptjmTemplate,
  onSaveSptjmTemplate,
  pejabatList = DEFAULT_PEJABAT_LIST,
  proposalBastMap = {},
  onSaveProposalBastConfig,
  pengelolaBookings = [],
  onBack,
}: MenuDownloadViewProps) {
  const isDesktopWeb = useIsDesktopWeb();
  const isNativeApp = !isDesktopWeb;
  const { isOffline } = useOfflineStatus();
  const kopLogoInputRef = useRef<HTMLInputElement | null>(null);
  const reportKopLogoInputRef = useRef<HTMLInputElement | null>(null);
  const kuponKalbarInputRef = useRef<HTMLInputElement | null>(null);
  const kuponGerindraInputRef = useRef<HTMLInputElement | null>(null);

  const initialWorkspace = useMemo(() => readPersistedDownloadWorkspace(), []);

  const yearOptions = useMemo(() => {
    const set = new Set<string>(TAHUN_OPTIONS);
    proposals.forEach((p) => {
      if (p.tahun) set.add(p.tahun);
    });
    records.forEach((r) => {
      if (r.tahun) set.add(r.tahun);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [proposals, records]);

  const effectiveScheduleBooks = useMemo(
    () => (scheduleBooks && scheduleBooks.length > 0 ? scheduleBooks : DEFAULT_SCHEDULE_BOOKS),
    [scheduleBooks]
  );

  const [activeHubMode, setActiveHubMode] = useState<DownloadHubMode | null>(null);
  const [printMode, setPrintMode] = useState<DownloadPrintMode>(
    () => initialWorkspace.printMode || 'kpm'
  );
  const [selectedTahun, setSelectedTahun] = useState<string>(
    () => initialWorkspace.selectedTahun || yearOptions[0] || '2026'
  );
  const [selectedProposalTipe, setSelectedProposalTipe] = useState<'all' | ProposalTipe>(
    () => initialWorkspace.selectedProposalTipe || 'all'
  );
  const [selectedProposal, setSelectedProposal] = useState<string>(
    () => initialWorkspace.selectedProposal || 'all'
  );
  const [selectedPengelola, setSelectedPengelola] = useState<string>(
    () => initialWorkspace.selectedPengelola || 'all'
  );
  const [couponBookId, setCouponBookId] = useState<string>(
    () => initialWorkspace.couponBookId || 'all'
  );
  const [selectedAddonColumns, setSelectedAddonColumns] = useState<PdfColumnKey[]>(() => {
    const initial: PdfColumnKey[] = DEFAULT_ADDON_PDF_COLUMN_KEYS.includes('kelurahan')
      ? [...DEFAULT_ADDON_PDF_COLUMN_KEYS]
      : [...DEFAULT_ADDON_PDF_COLUMN_KEYS, 'kelurahan'];
    return initial.slice(0, MAX_PDF_TOTAL_COLUMNS - MANDATORY_PDF_COLUMN_KEYS.length);
  });
  const [includeSummary, setIncludeSummary] = useState(true);
  const [splitByPengelola, setSplitByPengelola] = useState(false);
  const [onlyCompleteCheckedColumns, setOnlyCompleteCheckedColumns] = useState(false);
  const [selectedPengelolaChecklistKeys, setSelectedPengelolaChecklistKeys] = useState<
    string[] | null
  >(null);
  const [selectedKelurahanChecklistKeys, setSelectedKelurahanChecklistKeys] = useState<
    string[] | null
  >(null);
  const [isPengelolaChecklistOpen, setIsPengelolaChecklistOpen] = useState(false);
  const [isKelurahanChecklistOpen, setIsKelurahanChecklistOpen] = useState(false);
  const [pengelolaChecklistQuery, setPengelolaChecklistQuery] = useState('');
  const [kelurahanChecklistQuery, setKelurahanChecklistQuery] = useState('');

  const [isTahunModalOpen, setIsTahunModalOpen] = useState(false);
  const [isProposalModalOpen, setIsProposalModalOpen] = useState(false);
  const [isPengelolaModalOpen, setIsPengelolaModalOpen] = useState(false);

  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isGeneratingXlsx, setIsGeneratingXlsx] = useState(false);
  const [isGeneratingSubItem, setIsGeneratingSubItem] = useState(false);
  const [isGeneratingKupon, setIsGeneratingKupon] = useState(false);
  const [isGeneratingBast, setIsGeneratingBast] = useState(false);
  const [isGeneratingSptjm, setIsGeneratingSptjm] = useState(false);
  const [isGeneratingDinsos, setIsGeneratingDinsos] = useState(false);
  const [isGeneratingCatNomor, setIsGeneratingCatNomor] = useState(false);
  const [limitNotice, setLimitNotice] = useState(false);

  const [dinsosProvinsi, setDinsosProvinsi] = useState('PROVINSI KALIMANTAN BARAT');
  const [dinsosPrefix, setDinsosPrefix] = useState('DINSOS');
  const [catNomorOrientation, setCatNomorOrientation] = useState<CatNomorOrientation>('landscape');
  const [catNomorPaperSize, setCatNomorPaperSize] = useState<CatNomorPaperSize>('a4');
  const [catNomorSelectedKeys, setCatNomorSelectedKeys] = useState<string[] | null>(null);
  const [catNomorSearchQuery, setCatNomorSearchQuery] = useState('');

  useEffect(() => {
    setCatNomorSelectedKeys(null);
    setCatNomorSearchQuery('');
  }, [selectedTahun, selectedProposalTipe, selectedProposal]);

  const [subItemStatusFilter, setSubItemStatusFilter] = useState<KpmSubItemStatusFilter>('all');
  const [subItemSelectedCode, setSubItemSelectedCode] = useState<string>('all');
  const [subItemSplitByProposal, setSubItemSplitByProposal] = useState<boolean>(true);
  const [subItemShowKelurahan, setSubItemShowKelurahan] = useState<boolean>(true);
  const [subItemShowPengelola, setSubItemShowPengelola] = useState<boolean>(false);
  const [subItemShowKontak, setSubItemShowKontak] = useState<boolean>(false);
  const [subItemShowProposal, setSubItemShowProposal] = useState<boolean>(false);
  const [showSubItemPreviewList, setShowSubItemPreviewList] = useState<boolean>(false);

  const [pdfFeedback, setPdfFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [subItemFeedback, setSubItemFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [kuponFeedback, setKuponFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [bastFeedback, setBastFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [sptjmFeedback, setSptjmFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [dinsosFeedback, setDinsosFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [catNomorFeedback, setCatNomorFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [showTemplateEditor, setShowTemplateEditor] = useState(false);
  const [templateDraft, setTemplateDraft] = useState<ReportTemplateConfig>(
    () => reportTemplate ?? DEFAULT_REPORT_TEMPLATE
  );
  const [templateSavedNotice, setTemplateSavedNotice] = useState(false);

  const [couponDraft, setCouponDraft] = useState<CouponPrintConfig>(
    () => couponConfig ?? DEFAULT_COUPON_CONFIG
  );
  const [couponManualOverride, setCouponManualOverride] = useState(false);
  const [couponSavedNotice, setCouponSavedNotice] = useState(false);
  const couponDirtyRef = useRef(false);
  const couponLastSavedRef = useRef<string>(
    JSON.stringify(couponConfig ?? DEFAULT_COUPON_CONFIG)
  );

  const [bastDraft, setBastDraft] = useState<BastTemplateConfig>(() =>
    normalizeBastConfigDraft(bastTemplate ?? DEFAULT_BAST_TEMPLATE)
  );
  const [bastSavedNotice, setBastSavedNotice] = useState(false);
  const [bastSavedLabel, setBastSavedLabel] = useState<string>(
    'Tersimpan otomatis'
  );
  const [showBastKopEditor, setShowBastKopEditor] = useState(false);
  const bastDirtyRef = useRef(false);
  const bastHydratedScopeRef = useRef<string>('');
  const bastDraftScopeKeyRef = useRef<string>('__default__');
  const bastLastCommittedRef = useRef<string>('');

  const [sptjmDraft, setSptjmDraft] = useState<SptjmTemplateConfig>(() =>
    normalizeSptjmConfigDraft(sptjmTemplate)
  );
  const [sptjmSavedNotice, setSptjmSavedNotice] = useState(false);
  const sptjmDirtyRef = useRef(false);
  const sptjmLastCommittedRef = useRef<string>(
    JSON.stringify(normalizeSptjmConfigDraft(sptjmTemplate))
  );

  useEffect(() => {
    if (reportTemplate) setTemplateDraft(reportTemplate);
  }, [reportTemplate]);

  useEffect(() => {
    if (!sptjmTemplate) return;
    const incoming = normalizeSptjmConfigDraft(sptjmTemplate);
    const incomingJson = JSON.stringify(incoming);
    if (!sptjmDirtyRef.current && incomingJson !== sptjmLastCommittedRef.current) {
      sptjmLastCommittedRef.current = incomingJson;
      setSptjmDraft(incoming);
    }
  }, [sptjmTemplate]);

  useEffect(() => {
    if (proposals.length > 0 && selectedProposal !== 'all') {
      const exists = proposals.some((p) => p.namaProposal === selectedProposal);
      if (!exists) {
        setSelectedProposal('all');
      }
    }
  }, [proposals, selectedProposal]);

  useEffect(() => {
    if (
      couponBookId !== 'all' &&
      !effectiveScheduleBooks.some((b) => b.id === couponBookId)
    ) {
      setCouponBookId('all');
    }
  }, [effectiveScheduleBooks, couponBookId]);

  const isStandaloneSource =
    selectedTahun === 'database' ||
    selectedTahun === 'arsip' ||
    selectedTahun === 'database_arsip';

  const databaseRecordCount = useMemo(
    () => records.filter((r) => r.validasi === 'pending' && !(r.proposal || '').trim()).length,
    [records]
  );

  const arsipRecordCount = useMemo(
    () => records.filter((r) => r.validasi === 'rejected' && !(r.proposal || '').trim()).length,
    [records]
  );

  const selectedTahunDisplayLabel = useMemo(() => {
    if (selectedTahun === 'all') return 'Semua Data';
    if (selectedTahun === 'database') return 'Database KPM';
    if (selectedTahun === 'arsip') return 'Arsip (Ditolak)';
    if (selectedTahun === 'database_arsip') return 'Database & Arsip';
    return selectedTahun;
  }, [selectedTahun]);

  const yearScopedProposals = useMemo(() => {
    if (isStandaloneSource) return [];
    if (selectedTahun === 'all') return proposals;
    return proposals.filter((p) => p.tahun === selectedTahun);
  }, [proposals, selectedTahun, isStandaloneSource]);

  const tipeScopedProposals = useMemo(() => {
    if (isStandaloneSource) return [];
    if (selectedProposalTipe === 'all') return yearScopedProposals;
    return yearScopedProposals.filter((p) => p.tipe === selectedProposalTipe);
  }, [yearScopedProposals, selectedProposalTipe, isStandaloneSource]);

  const proposalLookup = useMemo(() => {
    const byId = new Map<string, ProposalRecord>();
    const byNameYear = new Map<string, ProposalRecord>();
    const byName = new Map<string, ProposalRecord>();
    for (const p of proposals) {
      if (p.id) byId.set(p.id, p);
      const name = (p.namaProposal || '').trim();
      const year = (p.tahun || '').trim();
      if (name) {
        if (year && !byNameYear.has(`${name}__${year}`)) {
          byNameYear.set(`${name}__${year}`, p);
        }
        if (!byName.has(name)) {
          byName.set(name, p);
        }
      }
    }
    return { byId, byNameYear, byName };
  }, [proposals]);

  const selectedProposalObj = useMemo(() => {
    if (isStandaloneSource || selectedProposal === 'all') return undefined;
    return (
      tipeScopedProposals.find((p) => p.namaProposal === selectedProposal) ??
      yearScopedProposals.find((p) => p.namaProposal === selectedProposal) ??
      proposals.find((p) => p.namaProposal === selectedProposal)
    );
  }, [
    isStandaloneSource,
    selectedProposal,
    tipeScopedProposals,
    yearScopedProposals,
    proposals,
  ]);

  const matchedProposalSchedule = useMemo(() => {
    if (isStandaloneSource || selectedProposal === 'all') return undefined;
    const yr =
      selectedTahun !== 'all'
        ? selectedTahun
        : selectedProposalObj?.tahun;
    return couponBookId !== 'all'
      ? resolveScheduleForProposalInBook(
          selectedProposal,
          yr,
          schedules,
          couponBookId,
          effectiveScheduleBooks,
          scheduleBookMap
        )
      : resolveScheduleForProposal(selectedProposal, yr, schedules);
  }, [
    isStandaloneSource,
    selectedProposal,
    selectedTahun,
    selectedProposalObj,
    schedules,
    couponBookId,
    effectiveScheduleBooks,
    scheduleBookMap,
  ]);

  useEffect(() => {
    const baseCoupon = couponConfig ?? DEFAULT_COUPON_CONFIG;
    const preservedLogos = {
      logoKalbarUrl: baseCoupon.logoKalbarUrl || '',
      logoGerindraUrl: baseCoupon.logoGerindraUrl || '',
    };
    couponDirtyRef.current = false;
    if (selectedProposal !== 'all' && matchedProposalSchedule) {
      setCouponDraft({
        jadwal:
          formatScheduleDateTimeForCoupon(
            matchedProposalSchedule.targetDate,
            matchedProposalSchedule.targetTime,
            matchedProposalSchedule.targetDay
          ) || baseCoupon.jadwal,
        lokasi: (matchedProposalSchedule.location || '').trim() || baseCoupon.lokasi,
        footerText: baseCoupon.footerText || DEFAULT_COUPON_CONFIG.footerText,
        ...preservedLogos,
      });
      setCouponManualOverride(false);
      return;
    }
    setCouponDraft({
      jadwal: baseCoupon.jadwal || '',
      lokasi: baseCoupon.lokasi || '',
      footerText: baseCoupon.footerText || DEFAULT_COUPON_CONFIG.footerText,
      ...preservedLogos,
    });
    setCouponManualOverride(false);
  }, [selectedProposal, couponBookId, matchedProposalSchedule, couponConfig]);

  // Silent auto-save Kupon (hanya ketika user mengubah secara manual agar jadwal proposal tunggal tidak menimpa default global)
  useEffect(() => {
    if (!onSaveCouponConfig || isOffline || !couponDirtyRef.current) return;
    const payloadToSave: CouponPrintConfig =
      selectedProposal === 'all'
        ? couponDraft
        : {
            ...(couponConfig ?? DEFAULT_COUPON_CONFIG),
            footerText: couponDraft.footerText,
            logoKalbarUrl: couponDraft.logoKalbarUrl || '',
            logoGerindraUrl: couponDraft.logoGerindraUrl || '',
          };
    const nextJson = JSON.stringify(payloadToSave);
    if (nextJson === couponLastSavedRef.current) {
      couponDirtyRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      couponDirtyRef.current = false;
      couponLastSavedRef.current = nextJson;
      onSaveCouponConfig(payloadToSave, { silent: true });
      setCouponSavedNotice(true);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [couponDraft, couponConfig, selectedProposal, onSaveCouponConfig, isOffline]);

  // Silent auto-save SPTJM setiap kali ada perubahan tanggal / hari / pejabat
  useEffect(() => {
    if (!onSaveSptjmTemplate || isOffline || !sptjmDirtyRef.current) return;
    const normalized = normalizeSptjmConfigDraft(sptjmDraft);
    const nextJson = JSON.stringify(normalized);
    if (nextJson === sptjmLastCommittedRef.current) {
      sptjmDirtyRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      sptjmDirtyRef.current = false;
      sptjmLastCommittedRef.current = nextJson;
      onSaveSptjmTemplate(normalized, { silent: true });
      setSptjmSavedNotice(true);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [sptjmDraft, onSaveSptjmTemplate, isOffline]);

  const handleKuponLogoUpload = async (
    slot: 'kalbar' | 'gerindra',
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressKopLogoFile(file);
      couponDirtyRef.current = true;
      setCouponSavedNotice(false);
      setCouponDraft((prev) => ({
        ...prev,
        ...(slot === 'kalbar' ? { logoKalbarUrl: dataUrl } : { logoGerindraUrl: dataUrl }),
      }));
    } catch (err) {
      setKuponFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal memproses file logo kupon.',
      });
    }
  };

  useEffect(() => {
    const scopeKey = selectedProposalObj?.id || '__default__';
    const resolved = normalizeBastConfigDraft(
      resolveEffectiveBastConfig(
        bastTemplate,
        proposalBastMap,
        selectedProposalObj?.id,
        reportTemplate,
        selectedProposalObj?.tahun || (selectedTahun !== 'all' ? selectedTahun : undefined)
      )
    );
    const resolvedJson = JSON.stringify(resolved);
    if (bastHydratedScopeRef.current !== scopeKey) {
      bastHydratedScopeRef.current = scopeKey;
      bastDraftScopeKeyRef.current = scopeKey;
      bastDirtyRef.current = false;
      bastLastCommittedRef.current = resolvedJson;
      setBastSavedNotice(false);
      setBastDraft(resolved);
      return;
    }
    if (!bastDirtyRef.current && resolvedJson !== bastLastCommittedRef.current) {
      bastDraftScopeKeyRef.current = scopeKey;
      bastLastCommittedRef.current = resolvedJson;
      setBastDraft(resolved);
    }
  }, [
    bastTemplate,
    proposalBastMap,
    selectedProposalObj?.id,
    selectedProposalObj?.tahun,
    selectedTahun,
    reportTemplate,
  ]);

  // Silent auto-save BAST (otomatis ke proposal aktif atau template default, terkunci per scope agar tidak tertukar)
  useEffect(() => {
    const currentScopeKey = selectedProposalObj?.id || '__default__';
    if (isOffline || !bastDirtyRef.current || bastDraftScopeKeyRef.current !== currentScopeKey) {
      return;
    }
    const normalized = normalizeBastConfigDraft(bastDraft);
    const nextJson = JSON.stringify(normalized);
    if (nextJson === bastLastCommittedRef.current) {
      bastDirtyRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      if (bastDraftScopeKeyRef.current !== currentScopeKey) return;
      bastDirtyRef.current = false;
      bastLastCommittedRef.current = nextJson;
      if (selectedProposalObj && onSaveProposalBastConfig) {
        onSaveProposalBastConfig(selectedProposalObj.id, normalized, { silent: true });
        setBastSavedLabel(`Tersimpan otomatis untuk "${selectedProposalObj.namaProposal}"`);
        setBastSavedNotice(true);
      } else if (onSaveBastTemplate) {
        onSaveBastTemplate(normalized, { silent: true });
        setBastSavedLabel('Template BAST default 2026 tersimpan otomatis');
        setBastSavedNotice(true);
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [bastDraft, selectedProposalObj, onSaveProposalBastConfig, onSaveBastTemplate, isOffline]);

  const availableProposalItems = useMemo(() => {
    const map = new Map<string, { name: string; kecamatanGroup: string; tipe?: string }>();
    for (const p of tipeScopedProposals) {
      const kecGroup = resolveProposalKecamatanCategory(
        p.namaProposal,
        proposals,
        p.tahun,
        wilayahList
      );
      if (!map.has(p.namaProposal)) {
        map.set(p.namaProposal, {
          name: p.namaProposal,
          kecamatanGroup: kecGroup,
          tipe: p.tipe,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      const grp = sortKecamatanCategoryNames(a.kecamatanGroup, b.kecamatanGroup);
      if (grp !== 0) return grp;
      const isKecA = isKecamatanProposal(a.name);
      const isKecB = isKecamatanProposal(b.name);
      if (isKecA !== isKecB) return isKecA ? -1 : 1;
      return a.name.localeCompare(b.name, 'id');
    });
  }, [tipeScopedProposals, proposals, wilayahList]);

  const recordsBeforePengelola = useMemo(() => {
    return records.filter((rec) => {
      if (selectedTahun === 'database') {
        if (rec.validasi !== 'pending' || Boolean((rec.proposal || '').trim())) return false;
      } else if (selectedTahun === 'arsip') {
        if (rec.validasi !== 'rejected' || Boolean((rec.proposal || '').trim())) return false;
      } else if (selectedTahun === 'database_arsip') {
        if (
          (rec.validasi !== 'pending' && rec.validasi !== 'rejected') ||
          Boolean((rec.proposal || '').trim())
        ) {
          return false;
        }
      } else {
        // Sumber Proposal / Tahun Anggaran / Semua Data aktif: wajib hanya KPM Diterima agar KPM Ditolak/Menunggu tidak bocor ke dokumen cetak
        if (rec.validasi !== 'accepted') return false;
        if (selectedTahun !== 'all' && rec.tahun !== selectedTahun) return false;
      }
      if (!isStandaloneSource && selectedProposalTipe !== 'all') {
        const propName = (rec.proposal || '').trim();
        const propYear = (rec.tahun || '').trim();
        const matched =
          (rec.proposalId ? proposalLookup.byId.get(rec.proposalId) : undefined) ??
          (propName && propYear
            ? proposalLookup.byNameYear.get(`${propName}__${propYear}`)
            : undefined) ??
          (propName ? proposalLookup.byName.get(propName) : undefined);
        if (matched?.tipe !== selectedProposalTipe) return false;
      }
      if (!isStandaloneSource && selectedProposal !== 'all' && rec.proposal !== selectedProposal) {
        return false;
      }
      return true;
    });
  }, [
    records,
    selectedTahun,
    isStandaloneSource,
    selectedProposalTipe,
    proposalLookup,
    selectedProposal,
  ]);

  const pengelolaOptions = useMemo(() => {
    const countMap = new Map<string, number>();
    recordsBeforePengelola.forEach((r) => {
      const name = (r.pengelola || '').trim();
      if (!name) return;
      countMap.set(name, (countMap.get(name) || 0) + 1);
    });
    if (countMap.size === 0) {
      pengelolaList.forEach((p) => {
        if (p.displayName) countMap.set(p.displayName, 0);
      });
    }
    return Array.from(countMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0], 'id'))
      .map(([name, count]) => ({ name, count }));
  }, [recordsBeforePengelola, pengelolaList]);

  const filteredRecords = useMemo(() => {
    if (selectedPengelola === 'all') return recordsBeforePengelola;
    return recordsBeforePengelola.filter(
      (r) => r.pengelola.trim().toLowerCase() === selectedPengelola.trim().toLowerCase()
    );
  }, [recordsBeforePengelola, selectedPengelola]);

  // Kupon hanya mencetak KPM Diterima yang terikat ke proposal aktif (jumlah kupon = jumlah KPM per proposal)
  const eligibleKuponRecords = useMemo(
    () =>
      filteredRecords.filter(
        (rec) => rec.validasi === 'accepted' && Boolean((rec.proposal || '').trim())
      ),
    [filteredRecords]
  );

  // Hitung jumlah label Nomor DINSOS (fixed 1..jumlahKpm per proposal termasuk baris kosong jika tidak difilter pengelola)
  const dinsosIncludeEmptySlots = !isStandaloneSource && selectedPengelola === 'all';
  const dinsosTargetProposals = useMemo(
    () =>
      !isStandaloneSource && selectedProposal !== 'all' && selectedProposalObj
        ? [selectedProposalObj]
        : undefined,
    [isStandaloneSource, selectedProposal, selectedProposalObj]
  );

  const dinsosFixedLabelCount = useMemo(() => {
    if (activeHubMode !== 'dinsos') return 0;
    const groups = new Map<
      string,
      { proposalObj?: ProposalRecord; namaProposal: string; tahun: string; recs: KpmRecord[] }
    >();
    for (const rec of eligibleKuponRecords) {
      const pName = (rec.proposal || '').trim();
      const yr = (rec.tahun || '').trim();
      const matched =
        (rec.proposalId ? proposalLookup.byId.get(rec.proposalId) : undefined) ??
        proposalLookup.byNameYear.get(`${pName}__${yr}`) ??
        proposalLookup.byName.get(pName);
      const key = matched ? `id::${matched.id}` : `${yr}::${pName}`;
      const existing = groups.get(key);
      if (existing) {
        existing.recs.push(rec);
      } else {
        groups.set(key, {
          proposalObj: matched,
          namaProposal: matched?.namaProposal || pName,
          tahun: matched?.tahun || yr,
          recs: [rec],
        });
      }
    }
    if (dinsosTargetProposals) {
      for (const prop of dinsosTargetProposals) {
        const key = `id::${prop.id}`;
        if (!groups.has(key)) {
          groups.set(key, {
            proposalObj: prop,
            namaProposal: prop.namaProposal,
            tahun: prop.tahun,
            recs: [],
          });
        }
      }
    }

    let total = 0;
    for (const grp of groups.values()) {
      if (!dinsosIncludeEmptySlots) {
        total += grp.recs.length;
        continue;
      }
      const allAcceptedInProp = records.filter(
        (r) =>
          r.validasi === 'accepted' &&
          Boolean((r.proposal || '').trim()) &&
          (grp.proposalObj
            ? r.proposalId
              ? r.proposalId === grp.proposalObj.id
              : (r.proposal || '').trim() === grp.proposalObj.namaProposal &&
                (r.tahun || '').trim() === grp.proposalObj.tahun
            : (r.proposal || '').trim() === grp.namaProposal &&
              (!grp.tahun || (r.tahun || '').trim() === grp.tahun))
      );
      const { state: slotState } = resolveProposalSlotStateForGroup(
        proposalSlotMap,
        grp.proposalObj?.id,
        grp.namaProposal,
        grp.tahun,
        proposals
      );
      const merged = buildMergedProposalSlots({
        groupRecords: allAcceptedInProp,
        slotState,
        proposals,
        catalog: items,
        wilayahList,
      });
      const maxSlot = merged.reduce((mx, m) => Math.max(mx, m.slotNumber), 0);
      const quota =
        grp.proposalObj?.jumlahKpm && grp.proposalObj.jumlahKpm > 0
          ? grp.proposalObj.jumlahKpm
          : 0;
      total += Math.max(maxSlot, quota, grp.recs.length);
    }
    return total;
  }, [
    activeHubMode,
    eligibleKuponRecords,
    dinsosTargetProposals,
    dinsosIncludeEmptySlots,
    proposalLookup,
    records,
    proposalSlotMap,
    proposals,
    items,
    wilayahList,
  ]);

  // BAST wajib hanya mencetak KPM berstatus Diterima agar KPM Ditolak/Menunggu tidak pernah tercetak
  const eligibleBastRecords = useMemo(
    () => filteredRecords.filter((rec) => rec.validasi === 'accepted'),
    [filteredRecords]
  );

  const previewKuponSample = eligibleKuponRecords[0] || filteredRecords[0] || null;
  const previewKuponShowKelurahan = previewKuponSample
    ? isKecamatanScopedProposalForCoupon(previewKuponSample, proposals)
    : !isStandaloneSource &&
      selectedProposal !== 'all' &&
      isKecamatanScopedProposalForCoupon(
        { proposal: selectedProposal, tahun: selectedTahun === 'all' ? '' : selectedTahun },
        proposals
      );

  const couponBookOptionsArg = useMemo(
    () => ({
      scheduleBookId: couponBookId,
      scheduleBooks: effectiveScheduleBooks,
      scheduleBookMap,
    }),
    [couponBookId, effectiveScheduleBooks, scheduleBookMap]
  );

  const previewKuponConfig = useMemo(() => {
    if (
      previewKuponSample &&
      schedules.length > 0 &&
      (selectedProposal === 'all' || !couponManualOverride)
    ) {
      return resolveCouponScheduleForRecord(
        previewKuponSample,
        schedules,
        proposals,
        couponDraft,
        couponBookOptionsArg
      );
    }
    return couponDraft;
  }, [
    previewKuponSample,
    schedules,
    proposals,
    selectedProposal,
    couponManualOverride,
    couponDraft,
    couponBookOptionsArg,
  ]);

  const scheduledKuponCount = useMemo(() => {
    if (activeHubMode !== 'kupon' || schedules.length === 0) return 0;
    return eligibleKuponRecords.filter((rec) =>
      Boolean(
        resolveCouponScheduleForRecord(
          rec,
          schedules,
          proposals,
          couponDraft,
          couponBookOptionsArg
        ).matchedSchedule
      )
    ).length;
  }, [activeHubMode, eligibleKuponRecords, schedules, proposals, couponDraft, couponBookOptionsArg]);

  const bastScheduleBook = useMemo(
    () => resolveBastScheduleBook(effectiveScheduleBooks),
    [effectiveScheduleBooks]
  );

  const matchedProposalBastSchedule = useMemo(() => {
    if (isStandaloneSource || !selectedProposalObj) return undefined;
    return resolveBastScheduleForProposal(
      selectedProposalObj.namaProposal,
      selectedProposalObj.tahun,
      schedules,
      effectiveScheduleBooks,
      scheduleBookMap
    );
  }, [
    isStandaloneSource,
    selectedProposalObj,
    schedules,
    effectiveScheduleBooks,
    scheduleBookMap,
  ]);

  const matchedBastScheduleDateIso = useMemo(
    () => normalizeIsoDateInput(matchedProposalBastSchedule?.targetDate),
    [matchedProposalBastSchedule]
  );

  const bastScheduleCoverage = useMemo(() => {
    if (activeHubMode !== 'bast' && activeHubMode !== 'sptjm') {
      return { totalProposals: 0, syncedCount: 0, missingNames: [] as string[] };
    }
    const seen = new Map<string, { name: string; tahun: string }>();
    for (const rec of eligibleBastRecords) {
      const matchedProp =
        (rec.proposalId ? proposalLookup.byId.get(rec.proposalId) : undefined) ??
        proposalLookup.byNameYear.get(`${(rec.proposal || '').trim()}__${(rec.tahun || '').trim()}`) ??
        proposalLookup.byName.get((rec.proposal || '').trim());
      const name = (matchedProp?.namaProposal || rec.proposal || '').trim();
      const tahun = (matchedProp?.tahun || rec.tahun || '').trim();
      if (!name) continue;
      const key = `${name.toLowerCase()}__${tahun}`;
      if (!seen.has(key)) {
        seen.set(key, { name, tahun });
      }
    }
    let syncedCount = 0;
    const missingNames: string[] = [];
    seen.forEach(({ name, tahun }) => {
      const ev = resolveBastScheduleForProposal(
        name,
        tahun,
        schedules,
        effectiveScheduleBooks,
        scheduleBookMap
      );
      if (normalizeIsoDateInput(ev?.targetDate)) {
        syncedCount += 1;
      } else {
        missingNames.push(name);
      }
    });
    return {
      totalProposals: seen.size,
      syncedCount,
      missingNames,
    };
  }, [
    activeHubMode,
    eligibleBastRecords,
    proposalLookup,
    schedules,
    effectiveScheduleBooks,
    scheduleBookMap,
  ]);

  const effectiveBastTanggalIso =
    matchedBastScheduleDateIso ||
    normalizeIsoDateInput(bastDraft.tanggalSerahTerimaIso) ||
    DEFAULT_BAST_TEMPLATE.tanggalSerahTerimaIso;

  const effectiveSptjmTanggalIso =
    matchedBastScheduleDateIso ||
    normalizeIsoDateInput(sptjmDraft.tanggalIso) ||
    DEFAULT_SPTJM_TEMPLATE.tanggalIso;

  const bastDatePreviewText = useMemo(() => {
    if (!matchedBastScheduleDateIso && bastDraft.tanggalSerahTerimaCustomText?.trim()) {
      return bastDraft.tanggalSerahTerimaCustomText.trim();
    }
    return formatIndonesianDateWords(effectiveBastTanggalIso);
  }, [
    matchedBastScheduleDateIso,
    bastDraft.tanggalSerahTerimaCustomText,
    effectiveBastTanggalIso,
  ]);

  const sptjmDatePreviewText = useMemo(
    () =>
      formatSptjmFullDate({
        ...sptjmDraft,
        tanggalIso: effectiveSptjmTanggalIso,
        ...(matchedBastScheduleDateIso ? { tanggalCustomText: '' } : {}),
      }),
    [sptjmDraft, effectiveSptjmTanggalIso, matchedBastScheduleDateIso]
  );

  const maxAddonCount = MAX_PDF_TOTAL_COLUMNS - MANDATORY_PDF_COLUMN_KEYS.length; // 6 add-on

  const activeColumns = useMemo(() => {
    const merged = new Set<PdfColumnKey>([...MANDATORY_PDF_COLUMN_KEYS, ...selectedAddonColumns]);
    return PDF_COLUMN_DEFINITIONS.filter((c) => merged.has(c.key)).slice(
      0,
      MAX_PDF_TOTAL_COLUMNS
    );
  }, [selectedAddonColumns]);

  const totalColumnCount = activeColumns.length;
  const isAtColumnLimit = totalColumnCount >= MAX_PDF_TOTAL_COLUMNS;

  const isPengelolaColumnChecked = selectedAddonColumns.includes('pengelola');
  const isKelurahanColumnChecked = selectedAddonColumns.includes('kelurahan');

  const getPengelolaFilterKey = (rec: KpmRecord): string => {
    const raw = (rec.pengelola || '').trim();
    return raw ? raw.toLowerCase() : '__EMPTY__';
  };

  const getKelurahanFilterKey = (rec: KpmRecord): string => {
    const dom = resolveKpmDomicile(rec, proposals, wilayahList);
    const raw = (dom.kelurahan || '').trim();
    return raw ? raw.toLowerCase() : '__EMPTY__';
  };

  const matchedActiveColumnRecords = useMemo(() => {
    if (activeHubMode !== 'kpm') return [];
    const keys = activeColumns.map((c) => c.key);
    return filteredRecords.filter((rec) =>
      doesKpmRecordMatchCheckedColumns(
        rec,
        keys,
        proposals,
        wilayahList,
        selectedProposal === 'all'
      )
    );
  }, [activeHubMode, filteredRecords, activeColumns, proposals, wilayahList, selectedProposal]);

  const checklistSourceRecords = useMemo(
    () => (activeHubMode !== 'kpm' ? [] : onlyCompleteCheckedColumns ? matchedActiveColumnRecords : filteredRecords),
    [activeHubMode, onlyCompleteCheckedColumns, matchedActiveColumnRecords, filteredRecords]
  );

  const pengelolaChecklistItems = useMemo(() => {
    if (activeHubMode !== 'kpm' || !isPengelolaColumnChecked) return [];
    const map = new Map<string, { key: string; label: string; count: number; totalPayment: number }>();
    for (const rec of checklistSourceRecords) {
      const raw = (rec.pengelola || '').trim();
      const key = raw ? raw.toLowerCase() : '__EMPTY__';
      const label = raw || 'Tanpa Pengelola';
      const pay = Math.max(0, Number(rec.payment || 0));
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
        existing.totalPayment += pay;
      } else {
        map.set(key, { key, label, count: 1, totalPayment: pay });
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.key === '__EMPTY__') return 1;
      if (b.key === '__EMPTY__') return -1;
      return a.label.localeCompare(b.label, 'id');
    });
  }, [activeHubMode, isPengelolaColumnChecked, checklistSourceRecords]);

  const kelurahanChecklistItems = useMemo(() => {
    if (activeHubMode !== 'kpm' || !isKelurahanColumnChecked) return [];
    const map = new Map<string, { key: string; label: string; count: number; totalPayment: number }>();
    for (const rec of checklistSourceRecords) {
      const dom = resolveKpmDomicile(rec, proposals, wilayahList);
      const raw = (dom.kelurahan || '').trim();
      const key = raw ? raw.toLowerCase() : '__EMPTY__';
      const label = raw || 'Tanpa Kelurahan';
      const pay = Math.max(0, Number(rec.payment || 0));
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
        existing.totalPayment += pay;
      } else {
        map.set(key, { key, label, count: 1, totalPayment: pay });
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.key === '__EMPTY__') return 1;
      if (b.key === '__EMPTY__') return -1;
      return a.label.localeCompare(b.label, 'id');
    });
  }, [activeHubMode, isKelurahanColumnChecked, checklistSourceRecords, proposals, wilayahList]);

  const validPengelolaKeySet = useMemo(
    () => new Set(pengelolaChecklistItems.map((item) => item.key)),
    [pengelolaChecklistItems]
  );

  const validKelurahanKeySet = useMemo(
    () => new Set(kelurahanChecklistItems.map((item) => item.key)),
    [kelurahanChecklistItems]
  );

  const selectedPengelolaSet = useMemo(() => {
    if (selectedPengelolaChecklistKeys === null) return null;
    return new Set(selectedPengelolaChecklistKeys.filter((k) => validPengelolaKeySet.has(k)));
  }, [selectedPengelolaChecklistKeys, validPengelolaKeySet]);

  const selectedKelurahanSet = useMemo(() => {
    if (selectedKelurahanChecklistKeys === null) return null;
    return new Set(selectedKelurahanChecklistKeys.filter((k) => validKelurahanKeySet.has(k)));
  }, [selectedKelurahanChecklistKeys, validKelurahanKeySet]);

  const activeSelectedPengelolaCount = useMemo(() => {
    if (selectedPengelolaSet === null) return pengelolaChecklistItems.length;
    return pengelolaChecklistItems.filter((item) => selectedPengelolaSet.has(item.key)).length;
  }, [pengelolaChecklistItems, selectedPengelolaSet]);

  const activeSelectedKelurahanCount = useMemo(() => {
    if (selectedKelurahanSet === null) return kelurahanChecklistItems.length;
    return kelurahanChecklistItems.filter((item) => selectedKelurahanSet.has(item.key)).length;
  }, [kelurahanChecklistItems, selectedKelurahanSet]);

  const isPengelolaChecklistFiltered =
    isPengelolaColumnChecked &&
    selectedPengelolaSet !== null &&
    activeSelectedPengelolaCount < pengelolaChecklistItems.length;

  const isKelurahanChecklistFiltered =
    isKelurahanColumnChecked &&
    selectedKelurahanSet !== null &&
    activeSelectedKelurahanCount < kelurahanChecklistItems.length;

  const singleCheckedPengelolaLabel = useMemo(() => {
    if (!isPengelolaChecklistFiltered || activeSelectedPengelolaCount !== 1 || !selectedPengelolaSet) {
      return undefined;
    }
    const found = pengelolaChecklistItems.find((item) => selectedPengelolaSet.has(item.key));
    return found?.label;
  }, [
    isPengelolaChecklistFiltered,
    activeSelectedPengelolaCount,
    selectedPengelolaSet,
    pengelolaChecklistItems,
  ]);

  const togglePengelolaChecklistKey = (key: string) => {
    setPdfFeedback(null);
    const allKeys = pengelolaChecklistItems.map((item) => item.key);
    setSelectedPengelolaChecklistKeys((prev) => {
      const current = prev === null ? allKeys : prev.filter((k) => validPengelolaKeySet.has(k));
      const next = current.includes(key)
        ? current.filter((k) => k !== key)
        : [...current, key];
      return next.length >= allKeys.length ? null : next;
    });
  };

  const toggleKelurahanChecklistKey = (key: string) => {
    setPdfFeedback(null);
    const allKeys = kelurahanChecklistItems.map((item) => item.key);
    setSelectedKelurahanChecklistKeys((prev) => {
      const current = prev === null ? allKeys : prev.filter((k) => validKelurahanKeySet.has(k));
      const next = current.includes(key)
        ? current.filter((k) => k !== key)
        : [...current, key];
      return next.length >= allKeys.length ? null : next;
    });
  };

  const matchedAfterChecklistRecords = useMemo(() => {
    return matchedActiveColumnRecords.filter((rec) => {
      if (
        isPengelolaColumnChecked &&
        selectedPengelolaSet !== null &&
        !selectedPengelolaSet.has(getPengelolaFilterKey(rec))
      ) {
        return false;
      }
      if (
        isKelurahanColumnChecked &&
        selectedKelurahanSet !== null &&
        !selectedKelurahanSet.has(getKelurahanFilterKey(rec))
      ) {
        return false;
      }
      return true;
    });
  }, [
    matchedActiveColumnRecords,
    isPengelolaColumnChecked,
    isKelurahanColumnChecked,
    selectedPengelolaSet,
    selectedKelurahanSet,
    proposals,
    wilayahList,
  ]);

  const pdfPrintRecords = useMemo(() => {
    if (activeHubMode !== 'kpm') return [];
    if (onlyCompleteCheckedColumns) {
      return matchedAfterChecklistRecords;
    }
    return filteredRecords.filter((rec) => {
      if (
        isPengelolaColumnChecked &&
        selectedPengelolaSet !== null &&
        !selectedPengelolaSet.has(getPengelolaFilterKey(rec))
      ) {
        return false;
      }
      if (
        isKelurahanColumnChecked &&
        selectedKelurahanSet !== null &&
        !selectedKelurahanSet.has(getKelurahanFilterKey(rec))
      ) {
        return false;
      }
      return true;
    });
  }, [
    activeHubMode,
    onlyCompleteCheckedColumns,
    matchedAfterChecklistRecords,
    filteredRecords,
    isPengelolaColumnChecked,
    isKelurahanColumnChecked,
    selectedPengelolaSet,
    selectedKelurahanSet,
    proposals,
    wilayahList,
  ]);

  const pdfTotalMoneyIn = useMemo(
    () =>
      pdfPrintRecords.reduce((sum, rec) => sum + Math.max(0, Number(rec.payment || 0)), 0),
    [pdfPrintRecords]
  );

  const pdfPaidCount = useMemo(
    () => pdfPrintRecords.filter((rec) => Number(rec.payment || 0) > 0).length,
    [pdfPrintRecords]
  );

  const subItemCodeOptions = useMemo(() => {
    if (activeHubMode !== 'subitem') return [];
    const map = new Map<string, { code: string; name: string; count: number; rank: number }>();
    for (const rec of filteredRecords) {
      const code = (rec.item || '').trim().toUpperCase();
      if (!code) continue;
      const existing = map.get(code);
      const rank = getItemHierarchyRank(code, rec.tahun, items);
      if (existing) {
        existing.count += 1;
        existing.rank = Math.min(existing.rank, rank);
      } else {
        const pkg = resolvePackageForKpm(items, rec.tahun, code);
        map.set(code, {
          code,
          name: pkg.name && pkg.name !== code ? pkg.name : code,
          count: 1,
          rank,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      return a.code.localeCompare(b.code, 'id');
    });
  }, [activeHubMode, filteredRecords, items]);

  const effectiveSubItemCode = useMemo(() => {
    if (subItemSelectedCode === 'all') return 'all';
    const exists = subItemCodeOptions.some((opt) => opt.code === subItemSelectedCode);
    return exists ? subItemSelectedCode : 'all';
  }, [subItemSelectedCode, subItemCodeOptions]);

  const subItemItemScopedRecords = useMemo(() => {
    if (activeHubMode !== 'subitem') return [];
    if (effectiveSubItemCode === 'all') return filteredRecords;
    return filteredRecords.filter(
      (rec) => (rec.item || '').trim().toUpperCase() === effectiveSubItemCode
    );
  }, [activeHubMode, filteredRecords, effectiveSubItemCode]);

  const subItemClassified = useMemo(() => {
    let completeCount = 0;
    let incompleteCount = 0;
    const incompleteList: KpmRecord[] = [];
    const completeList: KpmRecord[] = [];

    for (const rec of subItemItemScopedRecords) {
      const statuses = getKpmSubItemStatusList(rec, items);
      const hasPending = statuses.some((s) => !s.delivered);
      const isComplete = statuses.length > 0 && !hasPending;
      if (isComplete) {
        completeCount += 1;
        completeList.push(rec);
      } else if (statuses.length > 0 && hasPending) {
        incompleteCount += 1;
        incompleteList.push(rec);
      }
    }

    const activeRecords =
      subItemStatusFilter === 'incomplete'
        ? incompleteList
        : subItemStatusFilter === 'complete'
          ? completeList
          : subItemItemScopedRecords;

    let totalUnits = 0;
    let deliveredUnits = 0;
    let pendingUnits = 0;
    const aggMap = new Map<
      string,
      {
        itemCode: string;
        itemRank: number;
        subName: string;
        subOrder: number;
        satuan: string;
        qtyTotal: number;
        qtyDelivered: number;
        qtyPending: number;
      }
    >();

    for (const rec of activeRecords) {
      const pkg = resolvePackageForKpm(items, rec.tahun, rec.item);
      const statuses = getKpmSubItemStatusList(rec, items);
      const itemCode = (pkg.code || rec.item || '-').trim() || '-';
      const itemRank = getItemHierarchyRank(itemCode, rec.tahun, items);
      statuses.forEach((sub, idx) => {
        const qty = sub.volume > 0 ? sub.volume : 1;
        const satuan = sub.satuan || 'Unit';
        totalUnits += qty;
        if (sub.delivered) deliveredUnits += qty;
        else pendingUnits += qty;

        const key = `${itemCode.toUpperCase()}::${sub.key}`;
        const existing = aggMap.get(key);
        if (existing) {
          existing.qtyTotal += qty;
          if (sub.delivered) existing.qtyDelivered += qty;
          else existing.qtyPending += qty;
        } else {
          aggMap.set(key, {
            itemCode,
            itemRank,
            subName: sub.baseName || sub.name,
            subOrder: idx,
            satuan,
            qtyTotal: qty,
            qtyDelivered: sub.delivered ? qty : 0,
            qtyPending: sub.delivered ? 0 : qty,
          });
        }
      });
    }

    const breakdownPreview = Array.from(aggMap.values()).sort((a, b) => {
      if (a.itemRank !== b.itemRank) return a.itemRank - b.itemRank;
      const codeCmp = a.itemCode.localeCompare(b.itemCode, 'id');
      if (codeCmp !== 0) return codeCmp;
      if (a.subOrder !== b.subOrder) return a.subOrder - b.subOrder;
      return a.subName.localeCompare(b.subName, 'id');
    });

    return {
      allCount: subItemItemScopedRecords.length,
      completeCount,
      incompleteCount,
      activeRecords,
      totalUnits,
      deliveredUnits,
      pendingUnits,
      breakdownPreview,
    };
  }, [subItemItemScopedRecords, items, subItemStatusFilter]);

  const toggleAddonColumn = (key: PdfColumnKey) => {
    setPdfFeedback(null);
    setSelectedAddonColumns((prev) => {
      if (prev.includes(key)) {
        setLimitNotice(false);
        return prev.filter((k) => k !== key);
      }
      if (prev.length >= maxAddonCount) {
        setLimitNotice(true);
        return prev;
      }
      setLimitNotice(false);
      return [...prev, key];
    });
  };

  const applyProposalKelurahanDefault = (
    prev: PdfColumnKey[],
    proposalValue: string
  ): PdfColumnKey[] => {
    const shouldCheckKelurahan =
      proposalValue === 'all' || shouldAutoIncludeKelurahanColumn(proposalValue);
    if (shouldCheckKelurahan) {
      if (prev.includes('kelurahan')) return prev;
      if (prev.length < maxAddonCount) return [...prev, 'kelurahan'];
      const idxToDrop = [...prev].reverse().findIndex((k) => k !== 'catatan');
      if (idxToDrop >= 0) {
        const realIdx = prev.length - 1 - idxToDrop;
        return [...prev.slice(0, realIdx), ...prev.slice(realIdx + 1), 'kelurahan'];
      }
      return [...prev.slice(0, Math.max(0, maxAddonCount - 1)), 'kelurahan'];
    }
    return prev.filter((k) => k !== 'kelurahan');
  };

  const handleSelectTahun = (nextTahun: string) => {
    setSelectedTahun(nextTahun);
    if (nextTahun === 'database' || nextTahun === 'arsip' || nextTahun === 'database_arsip') {
      setSelectedProposalTipe('all');
    }
    setSelectedProposal('all');
    setSelectedPengelola('all');
    setSelectedPengelolaChecklistKeys(null);
    setSelectedKelurahanChecklistKeys(null);
    setPengelolaChecklistQuery('');
    setKelurahanChecklistQuery('');
    setSelectedAddonColumns((prev) => applyProposalKelurahanDefault(prev, 'all'));
    setSubItemShowKelurahan(true);
    setLimitNotice(false);
    setPdfFeedback(null);
    setSubItemFeedback(null);
    setKuponFeedback(null);
    setBastFeedback(null);
    setSptjmFeedback(null);
    setDinsosFeedback(null);
  };

  const handleSelectProposalTipe = (nextTipe: 'all' | ProposalTipe) => {
    setSelectedProposalTipe(nextTipe);
    const shouldKeepSelectedProposal =
      selectedProposal !== 'all' &&
      (nextTipe === 'all' ||
        yearScopedProposals.some(
          (p) => p.namaProposal === selectedProposal && p.tipe === nextTipe
        ));
    const nextProposal = shouldKeepSelectedProposal ? selectedProposal : 'all';
    setSelectedProposal(nextProposal);
    setSelectedPengelola('all');
    setSelectedPengelolaChecklistKeys(null);
    setSelectedKelurahanChecklistKeys(null);
    setPengelolaChecklistQuery('');
    setKelurahanChecklistQuery('');
    setSelectedAddonColumns((prev) => applyProposalKelurahanDefault(prev, nextProposal));
    setSubItemShowKelurahan(nextProposal === 'all' || shouldAutoIncludeKelurahanColumn(nextProposal));
    setLimitNotice(false);
    setPdfFeedback(null);
    setSubItemFeedback(null);
    setKuponFeedback(null);
    setBastFeedback(null);
    setSptjmFeedback(null);
    setDinsosFeedback(null);
  };

  const handleSelectProposal = (nextProp: string) => {
    setSelectedProposal(nextProp);
    setSelectedPengelola('all');
    setSelectedPengelolaChecklistKeys(null);
    setSelectedKelurahanChecklistKeys(null);
    setPengelolaChecklistQuery('');
    setKelurahanChecklistQuery('');
    setSelectedAddonColumns((prev) => applyProposalKelurahanDefault(prev, nextProp));
    setSubItemShowKelurahan(nextProp === 'all' || shouldAutoIncludeKelurahanColumn(nextProp));
    setLimitNotice(false);
    setPdfFeedback(null);
    setSubItemFeedback(null);
    setKuponFeedback(null);
    setBastFeedback(null);
    setSptjmFeedback(null);
    setDinsosFeedback(null);
  };

  const buildScopeTitleAndFileName = (prefix?: string, countOverride?: number) => {
    const scopeSummary = (() => {
      if (selectedTahun === 'database') {
        return {
          title: 'Database KPM MASDETA',
          fileBase: `${prefix ? `${prefix}_` : ''}Database_KPM_MASDETA`,
        };
      }
      if (selectedTahun === 'arsip') {
        return {
          title: 'Arsip Berkas Ditolak MASDETA',
          fileBase: `${prefix ? `${prefix}_` : ''}Arsip_Ditolak_MASDETA`,
        };
      }
      if (selectedTahun === 'database_arsip') {
        return {
          title: 'Database KPM & Arsip Ditolak MASDETA',
          fileBase: `${prefix ? `${prefix}_` : ''}Database_dan_Arsip_MASDETA`,
        };
      }
      const yearSuffix = selectedTahun === 'all' ? 'Semua Data' : selectedTahun;
      const tipeLabel = selectedProposalTipe !== 'all' ? selectedProposalTipe : '';
      const baseScope =
        selectedProposal !== 'all'
          ? selectedProposal
          : tipeLabel
            ? `Daftar KPM ${tipeLabel}`
            : 'Daftar KPM MASDETA';
      return {
        title: `${baseScope} ${yearSuffix}`.trim(),
        fileBase: `${prefix ? `${prefix}_` : ''}${
          selectedTahun === 'all' ? 'Semua_Data' : selectedTahun
        }_${tipeLabel && selectedProposal === 'all' ? `${tipeLabel}_` : ''}${
          selectedProposal !== 'all' ? selectedProposal : 'Daftar_KPM_MASDETA'
        }`,
      };
    })();

    const subParts: string[] = [];
    if (!isStandaloneSource && selectedProposalTipe !== 'all') {
      subParts.push(`Tipe: ${selectedProposalTipe}`);
    }
    if (selectedPengelola !== 'all') {
      subParts.push(`Pengelola: ${selectedPengelola}`);
    }
    subParts.push(`Total: ${countOverride ?? filteredRecords.length} KPM`);

    const fileBase = `${scopeSummary.fileBase}${
      selectedPengelola !== 'all' ? `_${selectedPengelola}` : ''
    }`;

    return {
      title: scopeSummary.title,
      subtitle: subParts.join('  ·  '),
      fileName: fileBase,
    };
  };

  const pengelolaSplitSummary = useMemo(() => {
    const namedSet = new Set<string>();
    let emptyPengelolaCount = 0;
    for (const rec of pdfPrintRecords) {
      const raw = (rec.pengelola || '').trim();
      const lower = raw.toLowerCase();
      if (!raw || raw === '-' || lower === 'tanpa pengelola') {
        emptyPengelolaCount += 1;
      } else {
        namedSet.add(lower);
      }
    }
    return {
      namedCount: namedSet.size,
      emptyPengelolaCount,
    };
  }, [pdfPrintRecords]);

  const handleDownloadPdf = async () => {
    if (pdfPrintRecords.length === 0 || isGeneratingPdf) return;
    setPdfFeedback(null);
    setIsGeneratingPdf(true);
    try {
      const { title, subtitle, fileName } = buildScopeTitleAndFileName(
        undefined,
        pdfPrintRecords.length
      );
      const shouldSplitByProposal =
        !splitByPengelola &&
        selectedProposal === 'all' &&
        selectedTahun !== 'database' &&
        selectedTahun !== 'arsip';
      const includeEmptySlots =
        !isStandaloneSource &&
        selectedPengelola === 'all' &&
        !onlyCompleteCheckedColumns &&
        !isPengelolaChecklistFiltered &&
        !isKelurahanChecklistFiltered;
      const selectedProposalMeta =
        !isStandaloneSource && selectedProposal !== 'all'
          ? proposals.find(
              (p) =>
                p.namaProposal === selectedProposal &&
                (selectedTahun === 'all' || p.tahun === selectedTahun)
            )
          : undefined;
      const effectivePengelolaLabel =
        selectedPengelola !== 'all' ? selectedPengelola : singleCheckedPengelolaLabel;
      const effectiveFileName = splitByPengelola
        ? `${fileName}_Per_Pengelola`
        : effectivePengelolaLabel && selectedPengelola === 'all'
          ? `${fileName}_${effectivePengelolaLabel}`
          : fileName;
      const { exportKpmTableToPdf } = await import('../utils/pdfExporter');
      const res = await exportKpmTableToPdf({
        records: pdfPrintRecords,
        allRecords: records,
        proposals,
        items,
        wilayahList,
        selectedColumns: activeColumns.map((c) => c.key),
        title,
        subtitle,
        fileName: effectiveFileName,
        includeSummary,
        reportTemplate: templateDraft,
        splitByProposal: shouldSplitByProposal,
        splitByPengelola,
        autoExcludeKelurahanWhenInProposalTitle: shouldSplitByProposal && !isStandaloneSource,
        selectedPengelolaLabel: effectivePengelolaLabel,
        proposalSlotMap,
        includeEmptySlots,
        proposalMeta: selectedProposalMeta
          ? {
              id: selectedProposalMeta.id,
              namaProposal: selectedProposalMeta.namaProposal,
              tahun: selectedProposalMeta.tahun,
            }
          : undefined,
      });
      setPdfFeedback({
        type: 'success',
        message: res.openedNative
          ? `PDF "${res.savedFileName}" (${res.count} KPM${splitByPengelola ? ' · 1 Halaman/Pengelola' : ''}) berhasil dibuat dan dibuka.`
          : `PDF "${res.savedFileName}" (${res.count} KPM${splitByPengelola ? ' · 1 Halaman/Pengelola' : ''}) berhasil diunduh.`,
      });
    } catch (err) {
      setPdfFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal membuat file PDF.',
      });
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleDownloadXlsx = async () => {
    if (pdfPrintRecords.length === 0 || isGeneratingXlsx) return;
    setPdfFeedback(null);
    setIsGeneratingXlsx(true);
    try {
      const { title, subtitle, fileName } = buildScopeTitleAndFileName(
        undefined,
        pdfPrintRecords.length
      );
      const shouldSplitByProposal =
        !splitByPengelola &&
        selectedProposal === 'all' &&
        selectedTahun !== 'database' &&
        selectedTahun !== 'arsip' &&
        selectedTahun !== 'database_arsip';
      const includeEmptySlots =
        !isStandaloneSource &&
        selectedPengelola === 'all' &&
        !onlyCompleteCheckedColumns &&
        !isPengelolaChecklistFiltered &&
        !isKelurahanChecklistFiltered;
      const selectedProposalMeta =
        !isStandaloneSource && selectedProposal !== 'all'
          ? proposals.find(
              (p) =>
                p.namaProposal === selectedProposal &&
                (selectedTahun === 'all' || p.tahun === selectedTahun)
            )
          : undefined;
      const effectiveFileName = splitByPengelola
        ? `${fileName}_Per_Pengelola`
        : singleCheckedPengelolaLabel && selectedPengelola === 'all'
          ? `${fileName}_${singleCheckedPengelolaLabel}`
          : fileName;
      const { exportKpmTableToXlsx } = await import('../utils/xlsxExporter');
      const res = await exportKpmTableToXlsx({
        records: pdfPrintRecords,
        allRecords: records,
        proposals,
        items,
        wilayahList,
        proposalSlotMap,
        title,
        subtitle,
        fileName: effectiveFileName,
        includeEmptySlots,
        splitByProposal: shouldSplitByProposal,
        splitByPengelola,
        proposalMeta: selectedProposalMeta
          ? {
              id: selectedProposalMeta.id,
              namaProposal: selectedProposalMeta.namaProposal,
              tahun: selectedProposalMeta.tahun,
            }
          : undefined,
      });
      setPdfFeedback({
        type: 'success',
        message: res.openedNative
          ? `Excel "${res.savedFileName}" (${res.count} KPM${res.emptyCount > 0 ? ` + ${res.emptyCount} baris kosong` : ''}${splitByPengelola ? ' · Sheet/Pengelola' : ''}) berhasil dibuat dan dibuka.`
          : `Excel "${res.savedFileName}" (${res.count} KPM${res.emptyCount > 0 ? ` + ${res.emptyCount} baris kosong` : ''}${splitByPengelola ? ' · Sheet/Pengelola' : ''}) berhasil diunduh.`,
      });
    } catch (err) {
      setPdfFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal membuat file Excel (.xlsx).',
      });
    } finally {
      setIsGeneratingXlsx(false);
    }
  };

  const handleDownloadKuponPdf = async () => {
    if (eligibleKuponRecords.length === 0 || isGeneratingKupon) return;
    setKuponFeedback(null);
    setIsGeneratingKupon(true);
    try {
      const { fileName } = buildScopeTitleAndFileName('Kupon');
      const { exportKuponPdf } = await import('../utils/pdfExporter');
      const res = await exportKuponPdf({
        records: eligibleKuponRecords,
        allRecords: records,
        proposals,
        items,
        wilayahList,
        proposalSlotMap,
        schedules,
        scheduleBookId: couponBookId,
        scheduleBooks: effectiveScheduleBooks,
        scheduleBookMap,
        couponConfig: couponDraft,
        resolvePerProposalSchedule: selectedProposal === 'all' || !couponManualOverride,
        mode: 'bulk',
        fileName,
      });
      setKuponFeedback({
        type: 'success',
        message: res.openedNative
          ? `Kupon "${res.savedFileName}" (${res.count} kupon) berhasil dibuat dan dibuka.`
          : `Kupon "${res.savedFileName}" (${res.count} kupon) berhasil diunduh.`,
      });
    } catch (err) {
      setKuponFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal membuat file PDF Kupon.',
      });
    } finally {
      setIsGeneratingKupon(false);
    }
  };

  const handleDownloadBastBulkPdf = async () => {
    if (eligibleBastRecords.length === 0 || isGeneratingBast) return;
    setBastFeedback(null);
    setIsGeneratingBast(true);
    try {
      const normalizedDraft = normalizeBastConfigDraft({
        ...bastDraft,
        tanggalSerahTerimaIso: effectiveBastTanggalIso,
        ...(matchedBastScheduleDateIso ? { tanggalSerahTerimaCustomText: '' } : {}),
      });
      if (!isOffline && bastDirtyRef.current) {
        bastDirtyRef.current = false;
        bastLastCommittedRef.current = JSON.stringify(normalizedDraft);
        if (selectedProposalObj && onSaveProposalBastConfig) {
          onSaveProposalBastConfig(selectedProposalObj.id, normalizedDraft, { silent: true });
        } else if (onSaveBastTemplate) {
          onSaveBastTemplate(normalizedDraft, { silent: true });
        }
      }
      const { fileName } = buildScopeTitleAndFileName('BAST');
      const effectiveBulkMap: ProposalBastMap = selectedProposalObj
        ? { ...proposalBastMap, [selectedProposalObj.id]: normalizedDraft }
        : proposalBastMap;
      const { exportKpmBastBulkToPdf } = await import('../utils/pdfExporter');
      const res = await exportKpmBastBulkToPdf({
        records: eligibleBastRecords,
        allRecords: records,
        proposals,
        items,
        wilayahList,
        proposalSlotMap,
        schedules,
        scheduleBooks: effectiveScheduleBooks,
        scheduleBookMap,
        reportTemplate: templateDraft,
        bastConfig: normalizedDraft,
        proposalBastMap: effectiveBulkMap,
        fileName,
      });
      setBastFeedback({
        type: 'success',
        message: res.openedNative
          ? `BAST "${res.savedFileName}" (${res.count} halaman KPM) berhasil dibuat dan dibuka.`
          : `BAST "${res.savedFileName}" (${res.count} halaman KPM) berhasil diunduh.`,
      });
    } catch (err) {
      setBastFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal membuat file PDF BAST.',
      });
    } finally {
      setIsGeneratingBast(false);
    }
  };

  const handleDownloadSptjmBulkPdf = async () => {
    if (eligibleBastRecords.length === 0 || isGeneratingSptjm) return;
    setSptjmFeedback(null);
    setIsGeneratingSptjm(true);
    try {
      const normalizedSptjm = normalizeSptjmConfigDraft(sptjmDraft);
      if (!isOffline && sptjmDirtyRef.current && onSaveSptjmTemplate) {
        sptjmDirtyRef.current = false;
        sptjmLastCommittedRef.current = JSON.stringify(normalizedSptjm);
        onSaveSptjmTemplate(normalizedSptjm, { silent: true });
      }
      const effectiveExportSptjm: SptjmTemplateConfig = {
        ...normalizedSptjm,
        hari: '',
        tanggalIso: effectiveSptjmTanggalIso,
        ...(matchedBastScheduleDateIso ? { tanggalCustomText: '' } : {}),
      };
      const { fileName } = buildScopeTitleAndFileName('SPTJM');
      const { exportKpmSptjmBulkToPdf } = await import('../utils/pdfExporter');
      const res = await exportKpmSptjmBulkToPdf({
        records: eligibleBastRecords,
        allRecords: records,
        proposals,
        items,
        wilayahList,
        proposalSlotMap,
        schedules,
        scheduleBooks: effectiveScheduleBooks,
        scheduleBookMap,
        reportTemplate: templateDraft,
        bastConfig: normalizeBastConfigDraft(bastDraft),
        sptjmConfig: effectiveExportSptjm,
        fileName,
      });
      setSptjmFeedback({
        type: 'success',
        message: res.openedNative
          ? `SPTJM "${res.savedFileName}" (${res.count} halaman KPM) berhasil dibuat dan dibuka.`
          : `SPTJM "${res.savedFileName}" (${res.count} halaman KPM) berhasil diunduh.`,
      });
    } catch (err) {
      setSptjmFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal membuat file PDF SPTJM.',
      });
    } finally {
      setIsGeneratingSptjm(false);
    }
  };

  const handleDownloadDinsosPdf = async () => {
    if (dinsosFixedLabelCount === 0 || isGeneratingDinsos) return;
    setDinsosFeedback(null);
    setIsGeneratingDinsos(true);
    try {
      const { fileName } = buildScopeTitleAndFileName('Nomor_DINSOS');
      const { exportNomorDinsosToPdf } = await import('../utils/pdfExporter');
      const res = await exportNomorDinsosToPdf({
        records: eligibleKuponRecords,
        allRecords: records,
        proposals,
        targetProposals: dinsosTargetProposals,
        items,
        wilayahList,
        proposalSlotMap,
        includeEmptySlots: dinsosIncludeEmptySlots,
        provinsiLabel: dinsosProvinsi,
        prefixLabel: dinsosPrefix,
        fileName,
      });
      setDinsosFeedback({
        type: 'success',
        message: res.openedNative
          ? `Nomor DINSOS "${res.savedFileName}" (${res.count} label · F4 216×330 mm) berhasil dibuat dan dibuka.`
          : `Nomor DINSOS "${res.savedFileName}" (${res.count} label · F4 216×330 mm) berhasil diunduh.`,
      });
    } catch (err) {
      setDinsosFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal membuat file PDF Nomor DINSOS.',
      });
    } finally {
      setIsGeneratingDinsos(false);
    }
  };

  // --- Mode 8: Absensi Dinas Sosial (Absen Dinas Daftar Hadir / Makan Minum + Absensi Kegiatan) ---
  const [absensiVariant, setAbsensiVariant] = useState<AbsensiVariantState>(
    () => initialWorkspace.absensiVariant || 'daftar_hadir'
  );
  const [absensiExtraBlankRows, setAbsensiExtraBlankRows] = useState('0');
  const [absensiHandoverName, setAbsensiHandoverName] = useState('');
  const [absensiHandoverNip, setAbsensiHandoverNip] = useState('');
  const [absensiBookId, setAbsensiBookId] = useState<string>(
    () =>
      initialWorkspace.absensiBookId ||
      (scheduleBooks && scheduleBooks[0]?.id) ||
      DEFAULT_SCHEDULE_BOOKS[0].id
  );
  const [absensiFallbackTanggal, setAbsensiFallbackTanggal] = useState('');
  const [absensiFallbackHari, setAbsensiFallbackHari] = useState('');
  const [absensiFallbackPukul, setAbsensiFallbackPukul] = useState('');
  const [absensiFallbackLokasiPembagian, setAbsensiFallbackLokasiPembagian] = useState('');
  const [absensiArsipFooterYear, setAbsensiArsipFooterYear] = useState('');
  const [isGeneratingAbsensi, setIsGeneratingAbsensi] = useState(false);
  const [absensiFeedback, setAbsensiFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    writePersistedDownloadWorkspace({
      printMode,
      selectedTahun,
      selectedProposalTipe,
      selectedProposal,
      selectedPengelola,
      couponBookId,
      absensiBookId,
      absensiVariant,
    });
  }, [
    printMode,
    selectedTahun,
    selectedProposalTipe,
    selectedProposal,
    selectedPengelola,
    couponBookId,
    absensiBookId,
    absensiVariant,
  ]);

  useEffect(() => {
    if (
      effectiveScheduleBooks.length > 0 &&
      !effectiveScheduleBooks.some((b) => b.id === absensiBookId)
    ) {
      setAbsensiBookId(effectiveScheduleBooks[0].id);
    }
  }, [effectiveScheduleBooks, absensiBookId]);

  const absensiTargetProposals = useMemo(() => {
    if (isStandaloneSource) return [];
    const matchedIds = new Set<string>();
    const propById = new Map<string, ProposalRecord>();
    proposals.forEach((p) => propById.set(p.id, p));
    eligibleKuponRecords.forEach((rec) => {
      const m =
        (rec.proposalId ? propById.get(rec.proposalId) : undefined) ??
        proposals.find((p) => p.namaProposal === rec.proposal && p.tahun === rec.tahun) ??
        proposals.find((p) => p.namaProposal === rec.proposal);
      if (m) matchedIds.add(m.id);
    });
    return proposals.filter((p) => matchedIds.has(p.id));
  }, [isStandaloneSource, proposals, eligibleKuponRecords]);

  const absensiMatchStats = useMemo(() => {
    let matchedCount = 0;
    for (const prop of absensiTargetProposals) {
      const ev = resolveScheduleForProposalInBook(
        prop.namaProposal,
        prop.tahun,
        schedules,
        absensiBookId,
        effectiveScheduleBooks,
        scheduleBookMap
      );
      if (ev) matchedCount += 1;
    }

    const firstProp = absensiTargetProposals[0];
    const firstEv = firstProp
      ? resolveScheduleForProposalInBook(
          firstProp.namaProposal,
          firstProp.tahun,
          schedules,
          absensiBookId,
          effectiveScheduleBooks,
          scheduleBookMap
        )
      : undefined;
    const firstFields = formatAbsensiScheduleFields(firstEv);
    const firstPreview = firstProp
      ? {
          proposalName: firstProp.namaProposal,
          dinasLocation: formatAbsenDinasLocationText(
            firstProp.namaProposal,
            proposals,
            firstProp.tahun,
            wilayahList
          ),
          tanggal: firstFields.tanggal || absensiFallbackTanggal.trim(),
          hari: firstFields.hari || absensiFallbackHari.trim(),
          pukul: firstFields.pukul || absensiFallbackPukul.trim(),
          arsipLocation: (firstEv?.location || absensiFallbackLokasiPembagian).trim(),
          arsipFooterYear: absensiArsipFooterYear.trim() || firstProp.tahun || '2025',
          hasSchedule: Boolean(firstEv),
        }
      : null;

    return {
      totalProposals: absensiTargetProposals.length,
      matchedCount,
      firstPreview,
    };
  }, [
    absensiTargetProposals,
    proposals,
    wilayahList,
    schedules,
    absensiBookId,
    effectiveScheduleBooks,
    absensiFallbackTanggal,
    absensiFallbackHari,
    absensiFallbackPukul,
    absensiFallbackLokasiPembagian,
    absensiArsipFooterYear,
  ]);

  const handleDownloadAbsensiPdf = async () => {
    if (absensiTargetProposals.length === 0 || isGeneratingAbsensi) return;
    setAbsensiFeedback(null);
    setIsGeneratingAbsensi(true);
    try {
      const parsedExtra = Math.max(0, Math.min(30, Math.floor(Number(absensiExtraBlankRows) || 0)));
      if (absensiVariant === 'daftar_hadir' || absensiVariant === 'makan_minum') {
        const prefix = absensiVariant === 'makan_minum' ? 'Daftar_Makan_Minum' : 'Daftar_Hadir';
        const { fileName } = buildScopeTitleAndFileName(prefix);
        const { exportAbsenDinasPesertaToPdf } = await import('../utils/pdfExporter');
        const res = await exportAbsenDinasPesertaToPdf({
          variant: absensiVariant as AbsenDinasVariant,
          records: eligibleKuponRecords,
          allRecords: records,
          proposals,
          items,
          wilayahList,
          proposalSlotMap,
          extraBlankRows: parsedExtra,
          handoverName: absensiVariant === 'makan_minum' ? absensiHandoverName : undefined,
          handoverNip: absensiVariant === 'makan_minum' ? absensiHandoverNip : undefined,
          fileName,
        });
        const labelType =
          absensiVariant === 'makan_minum' ? 'Daftar Makan & Minum' : 'Daftar Hadir';
        setAbsensiFeedback({
          type: 'success',
          message: res.openedNative
            ? `${labelType} "${res.savedFileName}" (${res.proposalCount} proposal · ${res.totalRows} baris) berhasil dibuat dan dibuka.`
            : `${labelType} "${res.savedFileName}" (${res.proposalCount} proposal · ${res.totalRows} baris) berhasil diunduh.`,
        });
      } else if (absensiVariant === 'arsip') {
        const { fileName } = buildScopeTitleAndFileName('Absen_Arsip');
        const { exportAbsenArsipToPdf } = await import('../utils/pdfExporter');
        const res = await exportAbsenArsipToPdf({
          records: eligibleKuponRecords,
          allRecords: records,
          proposals,
          items,
          wilayahList,
          proposalSlotMap,
          schedules,
          scheduleBookId: absensiBookId,
          scheduleBooks: effectiveScheduleBooks,
          fallbackFields: {
            tanggal: absensiFallbackTanggal.trim(),
            hari: absensiFallbackHari.trim(),
            pukul: absensiFallbackPukul.trim(),
            lokasiPembagian: absensiFallbackLokasiPembagian.trim(),
          },
          footerYearOverride: absensiArsipFooterYear.trim() || undefined,
          extraBlankRows: parsedExtra,
          fileName,
        });
        setAbsensiFeedback({
          type: 'success',
          message: res.openedNative
            ? `Absen Arsip "${res.savedFileName}" (${res.proposalCount} proposal · ${res.totalRows} baris) berhasil dibuat dan dibuka.`
            : `Absen Arsip "${res.savedFileName}" (${res.proposalCount} proposal · ${res.totalRows} baris) berhasil diunduh.`,
        });
      } else {
        const { fileName } = buildScopeTitleAndFileName('Absensi_DINSOS');
        const { exportAbsensiDinsosToPdf } = await import('../utils/pdfExporter');
        const res = await exportAbsensiDinsosToPdf({
          records: eligibleKuponRecords,
          allRecords: records,
          proposals,
          items,
          wilayahList,
          proposalSlotMap,
          schedules,
          scheduleBookId: absensiBookId,
          scheduleBooks: effectiveScheduleBooks,
          bastConfig: bastTemplate,
          reportTemplate,
          fallbackFields: {
            tanggal: absensiFallbackTanggal.trim(),
            hari: absensiFallbackHari.trim(),
            pukul: absensiFallbackPukul.trim(),
          },
          fileName,
        });
        setAbsensiFeedback({
          type: 'success',
          message: res.openedNative
            ? `Absensi "${res.savedFileName}" (${res.proposalCount} proposal · ${res.totalRows} baris) berhasil dibuat dan dibuka.`
            : `Absensi "${res.savedFileName}" (${res.proposalCount} proposal · ${res.totalRows} baris) berhasil diunduh.`,
        });
      }
    } catch (err) {
      setAbsensiFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal membuat file PDF Absensi.',
      });
    } finally {
      setIsGeneratingAbsensi(false);
    }
  };

  const availableCatNomorMatrix = useMemo(
    () =>
      buildCatNomorBarangMatrix({
        records,
        proposals,
        items,
        wilayahList,
        proposalSlotMap,
        selectedYear: isStandaloneSource ? 'all' : selectedTahun,
        proposalNameFilter: selectedProposal,
        proposalTipeFilter: selectedProposalTipe,
      }),
    [
      records,
      proposals,
      items,
      wilayahList,
      proposalSlotMap,
      isStandaloneSource,
      selectedTahun,
      selectedProposal,
      selectedProposalTipe,
    ]
  );

  const allAvailableCatNomorKeys = useMemo(
    () => availableCatNomorMatrix.rows.map((r) => r.key),
    [availableCatNomorMatrix]
  );

  const effectiveCatNomorSelectedKeys = useMemo(() => {
    if (catNomorSelectedKeys === null) return allAvailableCatNomorKeys;
    const availableSet = new Set(allAvailableCatNomorKeys);
    return catNomorSelectedKeys.filter((k) => availableSet.has(k));
  }, [catNomorSelectedKeys, allAvailableCatNomorKeys]);

  const catNomorSelectedKeySet = useMemo(
    () => new Set(effectiveCatNomorSelectedKeys),
    [effectiveCatNomorSelectedKeys]
  );

  const filteredCatNomorChecklistRows = useMemo(() => {
    const q = catNomorSearchQuery.trim().toLowerCase();
    if (!q) return availableCatNomorMatrix.rows;
    return availableCatNomorMatrix.rows.filter(
      (r) =>
        r.proposalName.toLowerCase().includes(q) ||
        (r.kecamatanCategory || '').toLowerCase().includes(q) ||
        (r.tahun || '').toLowerCase().includes(q)
    );
  }, [availableCatNomorMatrix.rows, catNomorSearchQuery]);

  const toggleCatNomorProposalKey = (key: string) => {
    const nextSet = new Set(effectiveCatNomorSelectedKeys);
    if (nextSet.has(key)) {
      nextSet.delete(key);
    } else {
      nextSet.add(key);
    }
    setCatNomorSelectedKeys(Array.from(nextSet));
  };

  const catNomorMatrix = useMemo(
    () =>
      buildCatNomorBarangMatrix({
        records,
        proposals,
        items,
        wilayahList,
        proposalSlotMap,
        selectedYear: isStandaloneSource ? 'all' : selectedTahun,
        proposalNameFilter: selectedProposal,
        proposalTipeFilter: selectedProposalTipe,
        proposalKeysFilter: effectiveCatNomorSelectedKeys,
      }),
    [
      records,
      proposals,
      items,
      wilayahList,
      proposalSlotMap,
      isStandaloneSource,
      selectedTahun,
      selectedProposal,
      selectedProposalTipe,
      effectiveCatNomorSelectedKeys,
    ]
  );

  const handleDownloadCatNomorPdf = async () => {
    if (catNomorMatrix.rows.length === 0 || isGeneratingCatNomor) return;
    setCatNomorFeedback(null);
    setIsGeneratingCatNomor(true);
    try {
      const orientText = catNomorOrientation === 'landscape' ? 'Landscape' : 'Portrait';
      const paperText = catNomorPaperSize.toUpperCase();
      const { exportCatNomorBarangToPdf } = await import('../utils/pdfExporter');
      const res = await exportCatNomorBarangToPdf({
        records,
        proposals,
        items,
        wilayahList,
        proposalSlotMap,
        selectedYear: isStandaloneSource ? 'all' : selectedTahun,
        proposalNameFilter: selectedProposal,
        proposalTipeFilter: selectedProposalTipe,
        proposalKeysFilter: effectiveCatNomorSelectedKeys,
        orientation: catNomorOrientation,
        paperSize: catNomorPaperSize,
      });
      const modeLabel =
        res.proposalCount === 1
          ? `1 proposal · Format Full 1 Lembar ${orientText} ${paperText}`
          : `${res.proposalCount} lokasi · Matriks ${orientText} ${paperText}`;
      setCatNomorFeedback({
        type: 'success',
        message: res.openedNative
          ? `PDF "${res.savedFileName}" (${modeLabel}) berhasil dibuat dan dibuka.`
          : `PDF "${res.savedFileName}" (${modeLabel}) berhasil diunduh.`,
      });
    } catch (err) {
      setCatNomorFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Gagal membuat file PDF Cat Nomor Barang.',
      });
    } finally {
      setIsGeneratingCatNomor(false);
    }
  };

  const handleDownloadSubItemPdf = async () => {
    const targetRecs = subItemClassified.activeRecords;
    if (targetRecs.length === 0 || isGeneratingSubItem) return;
    setSubItemFeedback(null);
    setIsGeneratingSubItem(true);
    try {
      const itemSuffix = effectiveSubItemCode !== 'all' ? `_${effectiveSubItemCode}` : '';
      const statusSuffix =
        subItemStatusFilter === 'incomplete'
          ? '_Belum_Lengkap'
          : subItemStatusFilter === 'complete'
            ? '_Lengkap'
            : '';
      const { title, subtitle, fileName } = buildScopeTitleAndFileName(
        'Rekap_SubItem',
        targetRecs.length
      );
      const canSplit =
        selectedProposal === 'all' &&
        selectedTahun !== 'database' &&
        selectedTahun !== 'arsip';
      const shouldSplit = canSplit && subItemSplitByProposal;
      const { exportKpmSubItemChecklistToPdf } = await import('../utils/pdfExporter');

      const res = await exportKpmSubItemChecklistToPdf({
        records: targetRecs,
        proposals,
        items,
        wilayahList,
        title: `Rekap Sub-Item KPM · ${title}`,
        subtitle:
          effectiveSubItemCode !== 'all'
            ? `${subtitle}  ·  Item: ${effectiveSubItemCode}`
            : subtitle,
        fileName: `${fileName}${itemSuffix}${statusSuffix}`,
        statusFilter: subItemStatusFilter,
        reportTemplate: templateDraft,
        splitByProposal: shouldSplit,
        autoExcludeKelurahanWhenInProposalTitle: shouldSplit && !isStandaloneSource,
        showProposalColumn: !shouldSplit && subItemShowProposal,
        showKelurahanColumn: subItemShowKelurahan,
        showPengelolaColumn: subItemShowPengelola,
        showKontakColumn: subItemShowKontak,
        selectedPengelolaLabel: selectedPengelola !== 'all' ? selectedPengelola : undefined,
      });

      setSubItemFeedback({
        type: 'success',
        message: res.openedNative
          ? `PDF Rekap Sub-Item "${res.savedFileName}" (${res.count} KPM) berhasil dibuat dan dibuka.`
          : `PDF Rekap Sub-Item "${res.savedFileName}" (${res.count} KPM) berhasil diunduh.`,
      });
    } catch (err) {
      setSubItemFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal membuat file PDF Rekap Sub-Item.',
      });
    } finally {
      setIsGeneratingSubItem(false);
    }
  };

  const handleKopLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressKopLogoFile(file);
      bastDirtyRef.current = true;
      setBastSavedNotice(false);
      setTemplateSavedNotice(false);
      setBastDraft((prev) => ({ ...prev, kopLogoDataUrl: compressed }));
      setTemplateDraft((prev) => ({ ...prev, kopLogoDataUrl: compressed }));
    } catch (err) {
      setBastFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal memproses gambar logo kop.',
      });
    }
  };

  const activeKopLogoSrc =
    (templateDraft.kopLogoDataUrl || '').trim() ||
    (bastDraft.kopLogoDataUrl || '').trim() ||
    DEFAULT_KOP_LOGO_URL;

  const activeFormatMeta = useMemo(
    () => DOWNLOAD_FORMAT_CATALOG.find((item) => item.id === activeHubMode) ?? null,
    [activeHubMode]
  );

  const openDownloadMode = (mode: DownloadHubMode) => {
    setActiveHubMode(mode);
    if (
      mode !== 'pengelola' &&
      mode !== 'standalone' &&
      mode !== 'rekap_foto' &&
      mode !== 'rekap_proposal'
    ) {
      setPrintMode(mode);
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleHeaderBack = () => {
    if (activeHubMode !== null) {
      setActiveHubMode(null);
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }
    onBack();
  };

  return (
    <div className="min-h-screen pb-24">
      {isNativeApp && (
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-3 backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-1.5">
            <button
              type="button"
              onClick={handleHeaderBack}
              className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-100"
              aria-label={activeHubMode ? 'Kembali ke Pusat Download' : 'Kembali ke Menu'}
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold text-slate-900">
                {activeFormatMeta ? activeFormatMeta.label : 'Pusat Download'}
              </h1>
              {activeFormatMeta && (
                <p className="truncate text-[11px] text-slate-500">
                  Pusat Download · {activeFormatMeta.formatNote}
                </p>
              )}
            </div>
          </div>
          {activeHubMode !== null && (
            <select
              aria-label="Pindah format download"
              value={activeHubMode}
              onChange={(e) => openDownloadMode(e.target.value as DownloadHubMode)}
              className="h-9 max-w-[116px] shrink-0 rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 focus:border-teal-700 focus:outline-none"
            >
              {DOWNLOAD_FORMAT_CATALOG.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          )}
        </header>
      )}

      {/* TAMPILAN 1: PUSAT DOWNLOAD (HUB UTAMA YANG LEGA & TERSTRUKTUR) */}
      {activeHubMode === null ? (
        <>
          {!isNativeApp && (
            <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
              <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-4 px-4 py-3.5 md:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <button
                    type="button"
                    onClick={onBack}
                    className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                    aria-label="Kembali ke Menu"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>Menu</span>
                  </button>
                  <div className="min-w-0">
                    <h1 className="text-xl font-bold tracking-tight text-slate-900 md:text-2xl">
                      Pusat Download
                    </h1>
                    <p className="mt-0.5 text-xs text-slate-500 tabular-nums md:text-sm">
                      Pilih jenis dokumen yang ingin dicetak atau diekspor · {records.length} KPM ·{' '}
                      {proposals.length} Proposal · {pengelolaList.length} Pengelola
                    </p>
                  </div>
                </div>
              </div>
            </header>
          )}
          <div
            className={`space-y-7 px-4 pt-5 ${
              !isNativeApp ? 'md:mx-auto md:max-w-[1180px] md:px-6 md:pt-6' : ''
            }`}
          >
            {isNativeApp && (
              <div className="min-w-0">
                <h1 className="text-xl font-bold tracking-tight text-slate-900">
                  Pusat Download
                </h1>
                <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                  Pilih jenis dokumen yang ingin dicetak atau diekspor · {records.length} KPM ·{' '}
                  {proposals.length} Proposal · {pengelolaList.length} Pengelola
                </p>
              </div>
            )}

          {/* 3 Kelompok Kategori Format Download */}
          <div className="space-y-7">
            {DOWNLOAD_HUB_GROUPS.map((group) => {
              const groupItems = DOWNLOAD_FORMAT_CATALOG.filter((item) => item.group === group.id);
              return (
                <section key={group.id} className="space-y-3">
                  <div className="px-0.5">
                    <h2 className="text-sm font-bold text-slate-900">{group.title}</h2>
                    <p className="mt-0.5 text-xs text-slate-500">{group.description}</p>
                  </div>

                  <div className={`grid grid-cols-1 gap-3 ${!isNativeApp ? 'md:grid-cols-2' : ''}`}>
                    {groupItems.map(({ id, label, subtitle, formatNote, Icon }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => openDownloadMode(id)}
                        className="group flex items-start gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 text-left transition-all hover:border-teal-300 hover:bg-teal-50/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/20"
                      >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-teal-700 transition-colors group-hover:border-teal-200 group-hover:bg-teal-50">
                          <Icon className="h-4.5 w-4.5" />
                        </span>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-bold text-slate-900 group-hover:text-teal-900">
                              {label}
                            </span>
                            <span className="shrink-0 text-[11px] font-medium text-slate-400">
                              {formatNote}
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">
                            {subtitle}
                          </p>
                        </div>

                        <ChevronRight className="mt-2.5 h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-teal-700" />
                      </button>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
        </>
      ) : (
        /* TAMPILAN 2: SUB-HALAMAN FOKUS PER FORMAT */
        <>
          {/* Sticky Desktop Breadcrumb & Quick Format Switcher */}
          {!isNativeApp && activeFormatMeta && (
            <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
              <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 md:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveHubMode(null)}
                    className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>Pusat Download</span>
                  </button>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h1 className="truncate text-xl font-bold tracking-tight text-slate-900">
                        {activeFormatMeta.label}
                      </h1>
                      <span className="shrink-0 text-xs font-medium text-slate-400">
                        · {activeFormatMeta.formatNote}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {activeFormatMeta.subtitle}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <label className="text-xs font-medium text-slate-500" htmlFor="quick-switch-format">
                    Format:
                  </label>
                  <select
                    id="quick-switch-format"
                    value={activeHubMode}
                    onChange={(e) => openDownloadMode(e.target.value as DownloadHubMode)}
                    className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:border-slate-300 focus:border-teal-700 focus:outline-none"
                  >
                    {DOWNLOAD_FORMAT_CATALOG.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </header>
          )}

          <div
            className={`space-y-5 px-4 pt-4 ${
              !isNativeApp ? 'md:mx-auto md:max-w-[1280px] md:px-6 md:pt-5' : ''
            }`}
          >
            {/* SUB-HALAMAN BARU 1: KPM PER PENGELOLA & BOOKING */}
            {activeHubMode === 'pengelola' ? (
              <DownloadPengelolaPanel
                records={records}
                proposals={proposals}
                items={items}
                pengelolaList={pengelolaList}
                wilayahList={wilayahList}
                reportTemplate={templateDraft}
                proposalSlotMap={proposalSlotMap}
                pengelolaBookings={pengelolaBookings}
              />
            ) : activeHubMode === 'standalone' ? (
              /* SUB-HALAMAN BARU 2: DATABASE KPM & ARSIP DITOLAK */
              <DownloadStandalonePanel
                records={records}
                proposals={proposals}
                items={items}
                pengelolaList={pengelolaList}
                wilayahList={wilayahList}
                reportTemplate={templateDraft}
                proposalSlotMap={proposalSlotMap}
              />
            ) : activeHubMode === 'rekap_foto' ? (
              /* SUB-HALAMAN BARU 3: REKAP FOTO PENERIMA */
              <DownloadPhotoRecapPanel
                records={records}
                proposals={proposals}
                items={items}
                pengelolaList={pengelolaList}
                wilayahList={wilayahList}
                reportTemplate={templateDraft}
                proposalSlotMap={proposalSlotMap}
              />
            ) : activeHubMode === 'rekap_proposal' ? (
              /* SUB-HALAMAN BARU 4: REKAP KELENGKAPAN & PENYERAHAN PROPOSAL */
              <DownloadProposalRecapPanel
                proposals={proposals}
                records={records}
                wilayahList={wilayahList}
                schedules={schedules}
                scheduleBooks={effectiveScheduleBooks}
                scheduleBookMap={scheduleBookMap}
                proposalReportMetaMap={proposalReportMetaMap}
                reportTemplate={templateDraft}
              />
            ) : (
              /* SUB-HALAMAN 8 FORMAT CETAK PDF/EXCEL (WORKSPACE 2 KOLOM YANG LEGA) */
              <div
                className={`space-y-5 ${
                  !isNativeApp ? 'lg:grid lg:grid-cols-12 lg:items-start lg:gap-6 lg:space-y-0' : ''
                }`}
              >
                {/* Kolom Kiri: Filter Sumber Data & Kop Surat (Sticky di Desktop) */}
                <div
                  className={`space-y-4 ${
                    !isNativeApp ? 'lg:col-span-4 lg:sticky lg:top-24' : ''
                  }`}
                >
                <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4 md:p-5">
                  <div className="flex items-baseline justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">Sumber Data</h2>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Tentukan tahun, proposal, atau pengelola yang dicetak.
                      </p>
                    </div>
                    <span className="shrink-0 text-xs font-bold text-teal-800 tabular-nums">
                      {filteredRecords.length} KPM
                    </span>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <span className="block text-[11px] font-semibold text-slate-600">
                        Tahun / Sumber Data
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsTahunModalOpen(true)}
                        className="mt-1.5 flex min-h-[42px] w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 text-left text-xs font-medium text-slate-900 transition-colors hover:border-slate-300 hover:bg-slate-50"
                      >
                        <span className="truncate">{selectedTahunDisplayLabel}</span>
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      </button>
                    </div>

                    {!isStandaloneSource && (
                      <>
                        <div>
                          <span className="block text-[11px] font-semibold text-slate-600">
                            Tipe Proposal
                          </span>
                          <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1">
                            {(
                              [
                                { value: 'all', label: 'Semua' },
                                { value: 'Murni', label: 'Murni' },
                                { value: 'Perubahan', label: 'Perubahan' },
                              ] as const
                            ).map((opt) => {
                              const active = selectedProposalTipe === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() => handleSelectProposalTipe(opt.value)}
                                  className={`flex min-h-[34px] min-w-0 items-center justify-center overflow-hidden rounded-lg px-1.5 text-[11px] font-semibold transition-all whitespace-nowrap sm:px-2 sm:text-xs ${
                                    active
                                      ? 'bg-teal-700 text-white shadow-xs'
                                      : 'text-slate-600 hover:bg-white/80 hover:text-slate-900'
                                  }`}
                                >
                                  <span className="truncate">{opt.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div>
                          <span className="block text-[11px] font-semibold text-slate-600">
                            Proposal
                          </span>
                          <button
                            type="button"
                            onClick={() => setIsProposalModalOpen(true)}
                            className="mt-1.5 flex min-h-[42px] w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 text-left text-xs font-medium text-slate-900 transition-colors hover:border-slate-300 hover:bg-slate-50"
                          >
                            <span className="truncate">
                              {selectedProposal === 'all'
                                ? selectedProposalTipe === 'all'
                                  ? 'Semua Proposal'
                                  : `Semua Proposal ${selectedProposalTipe}`
                                : selectedProposal}
                            </span>
                            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          </button>
                        </div>
                      </>
                    )}

                    <div>
                      <span className="block text-[11px] font-semibold text-slate-600">
                        Pengelola
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsPengelolaModalOpen(true)}
                        className="mt-1.5 flex min-h-[42px] w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 text-left text-xs font-medium text-slate-900 transition-colors hover:border-slate-300 hover:bg-slate-50"
                      >
                        <span className="truncate">
                          {selectedPengelola === 'all' ? 'Semua Pengelola' : selectedPengelola}
                        </span>
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      </button>
                    </div>
                  </div>
                </section>

                {/* Template Kop Surat & Penandatangan (Collapsible, khusus mode KPM & Rekap Sub-Item) */}
                {(printMode === 'kpm' || printMode === 'subitem') && (
                  <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                    <button
                      type="button"
                      onClick={() => setShowTemplateEditor((prev) => !prev)}
                      className="flex min-h-[54px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <FileText className="h-4 w-4 shrink-0 text-teal-700" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900">
                            Kop Surat &amp; Penandatangan
                          </p>
                          <p className="truncate text-[11px] text-slate-500">
                            {templateDraft.enabled
                              ? `${templateDraft.orgHeaderLine2} · Aktif`
                              : 'Nonaktif · Klik untuk mengatur'}
                          </p>
                        </div>
                      </div>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                          showTemplateEditor ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {showTemplateEditor && (
                      <div className="space-y-3 border-t border-slate-100 px-4 py-4">
                        <label className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-800">
                          <span>Sertakan Kop Surat &amp; Tanda Tangan</span>
                          <input
                            type="checkbox"
                            checked={templateDraft.enabled}
                            onChange={(e) => {
                              setTemplateSavedNotice(false);
                              setTemplateDraft((prev) => ({ ...prev, enabled: e.target.checked }));
                            }}
                            className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                          />
                        </label>

                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                          <p className="text-[11px] font-semibold text-slate-700">
                            Logo Kop Surat Instansi
                          </p>
                          <div className="flex items-center gap-3">
                            <input
                              ref={reportKopLogoInputRef}
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => void handleKopLogoUpload(e)}
                            />
                            <img
                              src={activeKopLogoSrc}
                              alt="Logo Kop Instansi"
                              className="h-12 w-10 shrink-0 rounded-lg border border-slate-200 bg-white p-0.5 object-contain"
                            />
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={isOffline}
                                onClick={() => reportKopLogoInputRef.current?.click()}
                                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <ImagePlus className="h-3.5 w-3.5" />
                                <span>Ganti Logo</span>
                              </button>
                              {activeKopLogoSrc !== DEFAULT_KOP_LOGO_URL && (
                                <button
                                  type="button"
                                  disabled={isOffline}
                                  onClick={() => {
                                    setTemplateSavedNotice(false);
                                    setBastSavedNotice(false);
                                    setTemplateDraft((prev) => ({
                                      ...prev,
                                      kopLogoDataUrl: DEFAULT_KOP_LOGO_URL,
                                    }));
                                    setBastDraft((prev) => ({
                                      ...prev,
                                      kopLogoDataUrl: DEFAULT_KOP_LOGO_URL,
                                    }));
                                  }}
                                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  <span>Default Kalbar</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="space-y-2.5">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Baris Atas Kop Instansi
                            </label>
                            <input
                              type="text"
                              value={templateDraft.orgHeaderLine1}
                              onChange={(e) => {
                                setTemplateSavedNotice(false);
                                setTemplateDraft((prev) => ({ ...prev, orgHeaderLine1: e.target.value }));
                              }}
                              placeholder="PEMERINTAH PROVINSI KALIMANTAN BARAT"
                              className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-200 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Nama Dinas / Unit Pengelola
                            </label>
                            <input
                              type="text"
                              value={templateDraft.orgHeaderLine2}
                              onChange={(e) => {
                                setTemplateSavedNotice(false);
                                setTemplateDraft((prev) => ({ ...prev, orgHeaderLine2: e.target.value }));
                              }}
                              placeholder="DINAS SOSIAL / TIM KOORDINASI MASDETA"
                              className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-200 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Alamat / Kontak Sekretariat
                            </label>
                            <input
                              type="text"
                              value={templateDraft.orgAddress}
                              onChange={(e) => {
                                setTemplateSavedNotice(false);
                                setTemplateDraft((prev) => ({ ...prev, orgAddress: e.target.value }));
                              }}
                              placeholder="Alamat sekretariat"
                              className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-200 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600">
                                Kota
                              </label>
                              <input
                                type="text"
                                value={templateDraft.city}
                                onChange={(e) => {
                                  setTemplateSavedNotice(false);
                                  setTemplateDraft((prev) => ({ ...prev, city: e.target.value }));
                                }}
                                placeholder="Pontianak"
                                className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-200 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600">
                                Jabatan
                              </label>
                              <input
                                type="text"
                                value={templateDraft.signatoryTitle}
                                onChange={(e) => {
                                  setTemplateSavedNotice(false);
                                  setTemplateDraft((prev) => ({ ...prev, signatoryTitle: e.target.value }));
                                }}
                                placeholder="Koordinator Pelaksana"
                                className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-200 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600">
                                Nama Penandatangan
                              </label>
                              <input
                                type="text"
                                value={templateDraft.signatoryName}
                                onChange={(e) => {
                                  setTemplateSavedNotice(false);
                                  setTemplateDraft((prev) => ({ ...prev, signatoryName: e.target.value }));
                                }}
                                placeholder="( ........................ )"
                                className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-200 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600">
                                NIP / NRP
                              </label>
                              <input
                                type="text"
                                value={templateDraft.signatoryNip || ''}
                                onChange={(e) => {
                                  setTemplateSavedNotice(false);
                                  setTemplateDraft((prev) => ({ ...prev, signatoryNip: e.target.value }));
                                }}
                                placeholder="NIP. ..."
                                className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-200 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                              />
                            </div>
                          </div>
                        </div>

                        {templateSavedNotice && (
                          <p className="flex items-center gap-1.5 rounded-xl bg-teal-50 px-3 py-2 text-xs font-medium text-teal-900">
                            <Check className="h-3.5 w-3.5 shrink-0 text-teal-700" />
                            <span>Template tersimpan.</span>
                          </p>
                        )}

                        {onSaveReportTemplate && (
                          <button
                            type="button"
                            disabled={isOffline}
                            onClick={() => {
                              if (isOffline) return;
                              onSaveReportTemplate(templateDraft);
                              if (
                                onSaveBastTemplate &&
                                templateDraft.kopLogoDataUrl &&
                                templateDraft.kopLogoDataUrl !== bastTemplate?.kopLogoDataUrl
                              ) {
                                onSaveBastTemplate({
                                  ...(bastTemplate ?? DEFAULT_BAST_TEMPLATE),
                                  kopLogoDataUrl: templateDraft.kopLogoDataUrl,
                                });
                              }
                              setTemplateSavedNotice(true);
                            }}
                            className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>{isOffline ? 'Mode Read-Only' : 'Simpan Template'}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </section>
                )}
              </div>

              {/* Kolom Kanan: Workspace Pengaturan & Cetak Sub-Halaman */}
              <div className={`${!isNativeApp ? 'lg:col-span-8' : ''}`}>
                {/* MODE 1: PRINT KPM (TABEL DATA KPM) */}
                {printMode === 'kpm' && (
                  <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 md:p-6">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
                      <div>
                        <h2 className="text-sm font-bold text-slate-900">Pengaturan Kolom &amp; Ekspor</h2>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Pilih kolom tambahan yang ingin ditampilkan di PDF F4 Portrait.
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setPdfFeedback(null);
                            setLimitNotice(false);
                            if (selectedAddonColumns.length > 0) {
                              setSelectedAddonColumns([]);
                            } else {
                              setSelectedAddonColumns(
                                applyProposalKelurahanDefault(
                                  [...DEFAULT_ADDON_PDF_COLUMN_KEYS],
                                  selectedProposal
                                )
                              );
                            }
                    }}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    {selectedAddonColumns.length > 0 ? 'Hanya Wajib (4)' : 'Default'}
                  </button>
                  <span
                    className={`text-[11px] font-semibold tabular-nums ${
                      isAtColumnLimit ? 'text-amber-700' : 'text-slate-500'
                    }`}
                  >
                    {totalColumnCount}/{MAX_PDF_TOTAL_COLUMNS} Kolom
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {ADDON_PDF_COLUMN_DEFINITIONS.map((col) => {
                  const checked = selectedAddonColumns.includes(col.key);
                  const blockedByLimit = !checked && isAtColumnLimit;
                  return (
                    <button
                      key={col.key}
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      onClick={() => toggleAddonColumn(col.key)}
                      className={`flex min-h-[42px] items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors ${
                        checked
                          ? 'border-teal-700/50 bg-teal-50/70 text-slate-900'
                          : blockedByLimit
                            ? 'border-slate-200 bg-slate-50 text-slate-400'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                          checked
                            ? 'border-teal-700 bg-teal-700 text-white'
                            : blockedByLimit
                              ? 'border-slate-200 bg-slate-100'
                              : 'border-slate-300 bg-white'
                        }`}
                      >
                        {checked && <Check className="h-3 w-3" />}
                      </span>
                      <span className="truncate text-xs font-semibold">{col.uiLabel}</span>
                      {col.key === 'kelurahan' &&
                        selectedProposal === 'all' &&
                        !isStandaloneSource &&
                        checked && (
                          <span className="ml-auto shrink-0 rounded-md bg-teal-100 px-1.5 py-0.5 text-[9px] font-bold text-teal-800">
                            Auto
                          </span>
                        )}
                    </button>
                  );
                })}
              </div>

              {limitNotice && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                  <span>
                    Maksimal {MAX_PDF_TOTAL_COLUMNS} kolom agar tabel tetap rapi di kertas F4
                    Portrait. Hapus salah satu centang terlebih dahulu.
                  </span>
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Urutan Kolom PDF Aktif
                </p>
                <p className="mt-0.5 text-[11px] font-semibold leading-relaxed text-slate-800">
                  {activeColumns.map((c) => c.pdfHeader).join('  |  ')}
                </p>
                {selectedProposal === 'all' &&
                  !isStandaloneSource &&
                  selectedAddonColumns.includes('kelurahan') && (
                    <p className="mt-1 text-[10px] leading-relaxed text-teal-700">
                      Mode <strong>Semua Proposal</strong>: setiap proposal dicetak dalam tabel terpisah. Proposal yang judulnya mengandung kata <strong>Kelurahan</strong> otomatis tidak menampilkan kolom KELURAHAN, sedangkan proposal Kecamatan/Umum menampilkannya.
                    </p>
                  )}
              </div>

              <button
                type="button"
                role="checkbox"
                aria-checked={onlyCompleteCheckedColumns}
                onClick={() => {
                  setPdfFeedback(null);
                  setOnlyCompleteCheckedColumns((prev) => !prev);
                }}
                className={`flex min-h-[42px] w-full items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                  onlyCompleteCheckedColumns
                    ? 'border-teal-700/50 bg-teal-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <span
                  className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                    onlyCompleteCheckedColumns
                      ? 'border-teal-700 bg-teal-700 text-white'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  {onlyCompleteCheckedColumns && <Check className="h-3 w-3" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold text-slate-800">
                    Hanya cetak KPM yang cocok dengan semua kolom tercentang
                  </span>
                  <span className="mt-0.5 block text-[10px] leading-relaxed text-slate-500">
                    Jika aktif, KPM yang kosong / belum ada nominal pada kolom tercentang tidak ikut tercetak ({matchedAfterChecklistRecords.length} dari {filteredRecords.length} KPM cocok).
                  </span>
                </span>
              </button>

              {/* Opsi Pilih Pengelola yang Dicetak (muncul saat kolom Pengelola dicentang) */}
              {isPengelolaColumnChecked && filteredRecords.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70">
                  {pengelolaChecklistItems.length === 0 ? (
                    <div className="px-3 py-2.5">
                      <p className="text-xs font-semibold text-slate-800">
                        Pilih Pengelola yang Dicetak
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-500">
                        Tidak ada pengelola yang cocok dengan filter kolom saat ini (0 KPM cocok).
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => setIsPengelolaChecklistOpen((prev) => !prev)}
                          className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-800">
                              Pilih Pengelola yang Dicetak
                            </p>
                            <p className="text-[10px] text-slate-500">
                              {!isPengelolaChecklistFiltered
                                ? `Semua pengelola dicetak (${pengelolaChecklistItems.length} pengelola · ${checklistSourceRecords.length} KPM)`
                                : `${activeSelectedPengelolaCount} dari ${pengelolaChecklistItems.length} dipilih · hanya yang dicentang yang dicetak`}
                            </p>
                          </div>
                          <ChevronDown
                            className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${
                              isPengelolaChecklistOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                        {isPengelolaChecklistFiltered && (
                          <button
                            type="button"
                            onClick={() => {
                              setPdfFeedback(null);
                              setSelectedPengelolaChecklistKeys(null);
                            }}
                            className="shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-teal-700 hover:bg-teal-50"
                          >
                            Reset
                          </button>
                        )}
                      </div>

                      {isPengelolaChecklistOpen && (
                        <div className="border-t border-slate-200 bg-white px-3 py-2.5 rounded-b-xl space-y-2">
                          {pengelolaChecklistItems.length > 5 && (
                            <div className="relative">
                              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                              <input
                                type="text"
                                value={pengelolaChecklistQuery}
                                onChange={(e) => setPengelolaChecklistQuery(e.target.value)}
                                placeholder="Cari pengelola..."
                                className="min-h-[34px] w-full rounded-lg border border-slate-300 pl-8 pr-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                              />
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-2 text-[10px]">
                            <button
                              type="button"
                              onClick={() => {
                                setPdfFeedback(null);
                                setSelectedPengelolaChecklistKeys(null);
                              }}
                              className="font-semibold text-teal-700 hover:underline"
                            >
                              Pilih Semua
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPdfFeedback(null);
                                setSelectedPengelolaChecklistKeys([]);
                              }}
                              className="font-semibold text-slate-600 hover:text-rose-700 hover:underline"
                            >
                              Kosongkan
                            </button>
                          </div>
                          <div className="max-h-48 overflow-y-auto space-y-1 pr-0.5">
                            {pengelolaChecklistItems
                              .filter((item) =>
                                !pengelolaChecklistQuery.trim()
                                  ? true
                                  : item.label
                                      .toLowerCase()
                                      .includes(pengelolaChecklistQuery.trim().toLowerCase())
                              )
                              .map((item) => {
                                const included =
                                  selectedPengelolaSet === null ||
                                  selectedPengelolaSet.has(item.key);
                                return (
                                  <button
                                    key={item.key}
                                    type="button"
                                    role="checkbox"
                                    aria-checked={included}
                                    onClick={() => togglePengelolaChecklistKey(item.key)}
                                    className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors ${
                                      included
                                        ? 'border-teal-700/35 bg-teal-50/50 text-slate-900'
                                        : 'border-slate-200 bg-slate-50 text-slate-400'
                                    }`}
                                  >
                                    <span className="flex min-w-0 items-center gap-2">
                                      <span
                                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                          included
                                            ? 'border-teal-700 bg-teal-700 text-white'
                                            : 'border-slate-300 bg-white'
                                        }`}
                                      >
                                        {included && <Check className="h-2.5 w-2.5" />}
                                      </span>
                                      <span className="truncate font-medium">{item.label}</span>
                                    </span>
                                    <span className="shrink-0 text-[10px] font-medium tabular-nums">
                                      {item.count} KPM
                                      {selectedAddonColumns.includes('administrasi') &&
                                        item.totalPayment > 0 &&
                                        ` · ${formatRupiah(item.totalPayment)}`}
                                    </span>
                                  </button>
                                );
                              })}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Opsi Pilih Kelurahan yang Dicetak (muncul saat kolom Kelurahan dicentang) */}
              {isKelurahanColumnChecked && filteredRecords.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70">
                  {kelurahanChecklistItems.length === 0 ? (
                    <div className="px-3 py-2.5">
                      <p className="text-xs font-semibold text-slate-800">
                        Pilih Kelurahan yang Dicetak
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-500">
                        Tidak ada kelurahan yang cocok dengan filter kolom saat ini (0 KPM cocok).
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => setIsKelurahanChecklistOpen((prev) => !prev)}
                          className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-800">
                              Pilih Kelurahan yang Dicetak
                            </p>
                            <p className="text-[10px] text-slate-500">
                              {!isKelurahanChecklistFiltered
                                ? `Semua kelurahan dicetak (${kelurahanChecklistItems.length} kelurahan · ${checklistSourceRecords.length} KPM)`
                                : `${activeSelectedKelurahanCount} dari ${kelurahanChecklistItems.length} dipilih · hanya yang dicentang yang dicetak`}
                            </p>
                          </div>
                          <ChevronDown
                            className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${
                              isKelurahanChecklistOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                        {isKelurahanChecklistFiltered && (
                          <button
                            type="button"
                            onClick={() => {
                              setPdfFeedback(null);
                              setSelectedKelurahanChecklistKeys(null);
                            }}
                            className="shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-teal-700 hover:bg-teal-50"
                          >
                            Reset
                          </button>
                        )}
                      </div>

                      {isKelurahanChecklistOpen && (
                        <div className="border-t border-slate-200 bg-white px-3 py-2.5 rounded-b-xl space-y-2">
                          {kelurahanChecklistItems.length > 5 && (
                            <div className="relative">
                              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                              <input
                                type="text"
                                value={kelurahanChecklistQuery}
                                onChange={(e) => setKelurahanChecklistQuery(e.target.value)}
                                placeholder="Cari kelurahan..."
                                className="min-h-[34px] w-full rounded-lg border border-slate-300 pl-8 pr-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                              />
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-2 text-[10px]">
                            <button
                              type="button"
                              onClick={() => {
                                setPdfFeedback(null);
                                setSelectedKelurahanChecklistKeys(null);
                              }}
                              className="font-semibold text-teal-700 hover:underline"
                            >
                              Pilih Semua
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPdfFeedback(null);
                                setSelectedKelurahanChecklistKeys([]);
                              }}
                              className="font-semibold text-slate-600 hover:text-rose-700 hover:underline"
                            >
                              Kosongkan
                            </button>
                          </div>
                          <div className="max-h-48 overflow-y-auto space-y-1 pr-0.5">
                            {kelurahanChecklistItems
                              .filter((item) =>
                                !kelurahanChecklistQuery.trim()
                                  ? true
                                  : item.label
                                      .toLowerCase()
                                      .includes(kelurahanChecklistQuery.trim().toLowerCase())
                              )
                              .map((item) => {
                                const included =
                                  selectedKelurahanSet === null ||
                                  selectedKelurahanSet.has(item.key);
                                return (
                                  <button
                                    key={item.key}
                                    type="button"
                                    role="checkbox"
                                    aria-checked={included}
                                    onClick={() => toggleKelurahanChecklistKey(item.key)}
                                    className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors ${
                                      included
                                        ? 'border-teal-700/35 bg-teal-50/50 text-slate-900'
                                        : 'border-slate-200 bg-slate-50 text-slate-400'
                                    }`}
                                  >
                                    <span className="flex min-w-0 items-center gap-2">
                                      <span
                                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                          included
                                            ? 'border-teal-700 bg-teal-700 text-white'
                                            : 'border-slate-300 bg-white'
                                        }`}
                                      >
                                        {included && <Check className="h-2.5 w-2.5" />}
                                      </span>
                                      <span className="truncate font-medium">{item.label}</span>
                                    </span>
                                    <span className="shrink-0 text-[10px] font-medium tabular-nums">
                                      {item.count} KPM
                                      {selectedAddonColumns.includes('administrasi') &&
                                        item.totalPayment > 0 &&
                                        ` · ${formatRupiah(item.totalPayment)}`}
                                    </span>
                                  </button>
                                );
                              })}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              <button
                type="button"
                role="checkbox"
                aria-checked={splitByPengelola}
                onClick={() => {
                  setPdfFeedback(null);
                  setSplitByPengelola((prev) => !prev);
                }}
                className={`flex min-h-[42px] w-full items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                  splitByPengelola
                    ? 'border-teal-700/50 bg-teal-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <span
                  className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                    splitByPengelola
                      ? 'border-teal-700 bg-teal-700 text-white'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  {splitByPengelola && <Check className="h-3 w-3" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <span>Download per Pengelola (1 Halaman per Pengelola)</span>
                    {splitByPengelola && pdfPrintRecords.length > 0 && (
                      <span className="rounded-md bg-teal-100 px-1.5 py-0.5 text-[10px] font-bold text-teal-800 tabular-nums">
                        {pengelolaSplitSummary.namedCount} Pengelola
                        {pengelolaSplitSummary.emptyPengelolaCount > 0
                          ? ` + ${pengelolaSplitSummary.emptyPengelolaCount} Kosong`
                          : ''}
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-[10px] leading-relaxed text-slate-500">
                    Tetap menampilkan seluruh KPM, namun setiap pengelola dicetak di halaman terpisah (PDF) atau sheet terpisah (Excel). KPM tanpa pengelola &amp; baris kosong otomatis diletakkan di halaman terakhir.
                  </span>
                </span>
              </button>

              <button
                type="button"
                role="checkbox"
                aria-checked={includeSummary}
                onClick={() => setIncludeSummary((prev) => !prev)}
                className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left hover:bg-slate-50"
              >
                <span
                  className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                    includeSummary
                      ? 'border-teal-700 bg-teal-700 text-white'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  {includeSummary && <Check className="h-3 w-3" />}
                </span>
                <span className="text-xs font-medium text-slate-700">
                  Sertakan ringkasan <strong>Daftar Item</strong>, <strong>Pengelola</strong>
                  {selectedAddonColumns.includes('administrasi') && (
                    <>
                      {' '}
                      &amp; <strong>Akumulasi Uang Masuk</strong>
                    </>
                  )}{' '}
                  di akhir PDF
                </span>
              </button>

              {selectedAddonColumns.includes('administrasi') && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs">
                  <span className="font-medium text-emerald-900">
                    Akumulasi Uang Masuk ({pdfPaidCount} KPM terbayar)
                  </span>
                  <span className="font-bold text-emerald-800 tabular-nums">
                    {formatRupiah(pdfTotalMoneyIn)}
                  </span>
                </div>
              )}

              {pdfFeedback && (
                <div
                  role="status"
                  className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                    pdfFeedback.type === 'success'
                      ? 'border-teal-200 bg-teal-50 text-teal-900'
                      : 'border-rose-200 bg-rose-50 text-rose-900'
                  }`}
                >
                  {pdfFeedback.type === 'success' ? (
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  )}
                  <p className="font-medium leading-snug">{pdfFeedback.message}</p>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={pdfPrintRecords.length === 0 || isGeneratingPdf}
                  onClick={() => void handleDownloadPdf()}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-teal-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
                >
                  {isGeneratingPdf ? (
                    <>
                      <Loader2 className="h-4.5 w-4.5 animate-spin" />
                      <span>Menyiapkan PDF F4...</span>
                    </>
                  ) : (
                    <>
                      <Printer className="h-4.5 w-4.5" />
                      <span>Download PDF F4 ({pdfPrintRecords.length} KPM)</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={pdfPrintRecords.length === 0 || isGeneratingXlsx}
                  onClick={() => void handleDownloadXlsx()}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-700 bg-emerald-50/80 px-4 text-sm font-semibold text-emerald-800 shadow-xs transition-colors hover:bg-emerald-100 active:scale-[0.99] disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400"
                >
                  {isGeneratingXlsx ? (
                    <>
                      <Loader2 className="h-4.5 w-4.5 animate-spin" />
                      <span>Menyiapkan Excel...</span>
                    </>
                  ) : (
                    <>
                      <FileSpreadsheet className="h-4.5 w-4.5" />
                      <span>Download Excel (.xlsx)</span>
                    </>
                  )}
                </button>
              </div>

              <p className="text-center text-[11px] leading-relaxed text-slate-500">
                PDF: Kertas F4 Portrait (216 × 310 mm) · Excel (.xlsx): NIK &amp; No. KK format teks siap salin ke Dinas + sheet Rekap Item
              </p>
            </section>
          )}

          {/* MODE 2: KUPON (10 KUPON PER LEMBAR F4) */}
          {printMode === 'kupon' && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-5 md:p-6">
              <div className="flex items-baseline justify-between gap-3 border-b border-slate-100 pb-3.5">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Pratinjau &amp; Pengaturan Kupon (F4)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Ukuran kartu 88 × 54 mm (10 kupon/halaman) · Susun Tumpuk (Cut &amp; Stack): potong jadi 10 tumpukan lalu susun kiri→kanan, atas→bawah.
                  </p>
                </div>
                <span className="shrink-0 text-xs font-bold text-teal-800 tabular-nums">
                  {eligibleKuponRecords.length} Kupon
                </span>
              </div>

              {/* Pratinjau Kupon Mini (tanpa QR) */}
              {(() => {
                const hasKalbarLogo = Boolean(previewKuponConfig.logoKalbarUrl?.trim());
                const hasGerindraLogo = Boolean(previewKuponConfig.logoGerindraUrl?.trim());
                const hasAnyLogo = hasKalbarLogo || hasGerindraLogo;
                return (
                  <div className="rounded-xl border border-slate-300 bg-white p-3.5 shadow-xs space-y-2">
                    <div className="flex items-center gap-2.5">
                      <div className="flex flex-col items-center shrink-0">
                        <span className="text-[9px] font-medium text-slate-500">No. Kupon</span>
                        <div className="mt-0.5 flex h-9 w-12 items-center justify-center rounded-lg border border-slate-900 text-base font-bold text-slate-900 tabular-nums">
                          01
                        </div>
                      </div>
                      {hasAnyLogo ? (
                        <div className="flex-1 flex items-center justify-between gap-2 min-w-0">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden">
                            {hasKalbarLogo && (
                              <img
                                src={previewKuponConfig.logoKalbarUrl}
                                alt="Logo Kalimantan Barat"
                                className="max-h-full max-w-full object-contain"
                              />
                            )}
                          </div>
                          <div className="flex-1 min-w-0 text-center">
                            <p className="text-[11px] font-bold tracking-wide text-slate-900 leading-tight">
                              KUPON PEMBAGIAN
                            </p>
                            <p className="text-[11px] font-bold tracking-wide text-slate-900 leading-tight">
                              TAHUN {selectedTahun === 'all' ? '2026' : selectedTahun}
                            </p>
                          </div>
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden">
                            {hasGerindraLogo && (
                              <img
                                src={previewKuponConfig.logoGerindraUrl}
                                alt="Logo Gerindra"
                                className="max-h-full max-w-full object-contain"
                              />
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="flex-1 text-center pr-2">
                          <p className="text-sm font-black tracking-wide text-slate-950 leading-tight">
                            KUPON PEMBAGIAN
                          </p>
                          <p className="mt-0.5 text-sm font-black tracking-wide text-slate-950 leading-tight">
                            TAHUN {selectedTahun === 'all' ? '2026' : selectedTahun}
                          </p>
                        </div>
                      )}
                    </div>

                <div className="rounded-lg border border-slate-800 px-3 py-2 text-[11px] text-slate-800 space-y-0.5">
                  <p className="truncate font-bold text-slate-900">
                    Nama : {previewKuponSample?.nama?.toUpperCase() || 'CONTOH NAMA KPM'}
                  </p>
                  <p className="tabular-nums">
                    NIK : {previewKuponSample?.nikKtp || '6171040000000001'}
                  </p>
                  <p className="truncate">
                    Proposal :{' '}
                    {previewKuponSample?.proposal ||
                      (selectedProposal !== 'all' ? selectedProposal : 'Kecamatan Pontianak Barat')}
                  </p>
                  {previewKuponShowKelurahan && (
                    <p className="truncate text-teal-800 font-semibold">
                      Kelurahan : {previewKuponSample?.kelurahan || 'Sungai Jawi Dalam'}
                    </p>
                  )}
                  <p className="truncate">Jadwal : {previewKuponConfig.jadwal || '-'}</p>
                  <p className="truncate">Lokasi : {previewKuponConfig.lokasi || '-'}</p>
                </div>

                <p className="text-center text-[10px] font-bold text-slate-800">
                  {previewKuponConfig.footerText || DEFAULT_COUPON_CONFIG.footerText}
                </p>
                  </div>
                );
              })()}

              {/* Pilihan Buku Jadwal Kupon */}
              {effectiveScheduleBooks.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-700">
                      Sumber Buku Jadwal &amp; Lokasi
                    </span>
                    <span className="text-[11px] font-medium text-teal-700 tabular-nums">
                      {scheduledKuponCount}/{eligibleKuponRecords.length} KPM cocok jadwal
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCouponBookId('all');
                        setKuponFeedback(null);
                      }}
                      className={`min-h-[34px] rounded-xl border px-3 text-[11px] font-semibold transition-colors ${
                        couponBookId === 'all'
                          ? 'border-teal-700 bg-teal-700 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      Otomatis (Semua Buku)
                    </button>
                    {effectiveScheduleBooks.map((book) => {
                      const active = couponBookId === book.id;
                      const matchCount = absensiTargetProposals.filter((prop) =>
                        Boolean(
                          resolveScheduleForProposalInBook(
                            prop.namaProposal,
                            prop.tahun,
                            schedules,
                            book.id,
                            effectiveScheduleBooks,
                            scheduleBookMap
                          )
                        )
                      ).length;
                      return (
                        <button
                          key={book.id}
                          type="button"
                          onClick={() => {
                            setCouponBookId(book.id);
                            setKuponFeedback(null);
                          }}
                          className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 text-[11px] font-semibold transition-colors ${
                            active
                              ? 'border-teal-700 bg-teal-50 text-teal-950 ring-1 ring-teal-700/20'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span>{book.title}</span>
                          {book.subtitle && (
                            <span className="text-[10px] font-normal text-slate-500">
                              · {book.subtitle}
                            </span>
                          )}
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                              matchCount > 0
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {matchCount}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Jadwal Pembagian {selectedProposal === 'all' ? '(Cadangan)' : ''}
                    </label>
                    <input
                      type="text"
                      value={couponDraft.jadwal}
                      onChange={(e) => {
                        couponDirtyRef.current = true;
                        setCouponSavedNotice(false);
                        setCouponManualOverride(true);
                        setCouponDraft((prev) => ({ ...prev, jadwal: e.target.value }));
                      }}
                      placeholder="Contoh: Senin, 12 Oktober 2026 - Pukul : 08.00"
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Lokasi Penyaluran {selectedProposal === 'all' ? '(Cadangan)' : ''}
                    </label>
                    <input
                      type="text"
                      value={couponDraft.lokasi}
                      onChange={(e) => {
                        couponDirtyRef.current = true;
                        setCouponSavedNotice(false);
                        setCouponManualOverride(true);
                        setCouponDraft((prev) => ({ ...prev, lokasi: e.target.value }));
                      }}
                      placeholder="Contoh: Aula Kantor Camat Pontianak Barat"
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    Catatan Kaki Kupon
                  </label>
                  <input
                    type="text"
                    value={couponDraft.footerText}
                    onChange={(e) => {
                      couponDirtyRef.current = true;
                      setCouponSavedNotice(false);
                      setCouponManualOverride(true);
                      setCouponDraft((prev) => ({ ...prev, footerText: e.target.value }));
                    }}
                    placeholder={DEFAULT_COUPON_CONFIG.footerText}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>

                {/* Form Opsional Dual Logo Kupon */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] font-bold text-slate-800">
                      Logo Header Kupon (Opsional)
                    </p>
                    {couponSavedNotice && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700">
                        <Check className="h-3 w-3" />
                        <span>Tersimpan otomatis</span>
                      </span>
                    )}
                  </div>

                  <input
                    ref={kuponKalbarInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleKuponLogoUpload('kalbar', e)}
                  />
                  <input
                    ref={kuponGerindraInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleKuponLogoUpload('gerindra', e)}
                  />

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {/* Slot Logo Kalimantan Barat */}
                    <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-2.5">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                        {couponDraft.logoKalbarUrl ? (
                          <img
                            src={couponDraft.logoKalbarUrl}
                            alt="Logo Kalimantan Barat"
                            className="max-h-full max-w-full object-contain p-0.5"
                          />
                        ) : (
                          <ImagePlus className="h-4.5 w-4.5 text-slate-400" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[11px] font-semibold text-slate-800">
                          Logo Kalimantan Barat
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isOffline}
                            onClick={() => kuponKalbarInputRef.current?.click()}
                            className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2 py-1 text-[10px] font-semibold text-teal-800 hover:bg-teal-100 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <ImagePlus className="h-3 w-3" />
                            <span>{couponDraft.logoKalbarUrl ? 'Ganti' : 'Unggah'}</span>
                          </button>
                          {couponDraft.logoKalbarUrl && (
                            <button
                              type="button"
                              disabled={isOffline}
                              onClick={() => {
                                couponDirtyRef.current = true;
                                setCouponSavedNotice(false);
                                setCouponDraft((prev) => ({ ...prev, logoKalbarUrl: '' }));
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] font-semibold text-rose-700 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Hapus</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Slot Logo Gerindra */}
                    <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-2.5">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                        {couponDraft.logoGerindraUrl ? (
                          <img
                            src={couponDraft.logoGerindraUrl}
                            alt="Logo Gerindra"
                            className="max-h-full max-w-full object-contain p-0.5"
                          />
                        ) : (
                          <ImagePlus className="h-4.5 w-4.5 text-slate-400" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[11px] font-semibold text-slate-800">
                          Logo Gerindra
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isOffline}
                            onClick={() => kuponGerindraInputRef.current?.click()}
                            className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2 py-1 text-[10px] font-semibold text-teal-800 hover:bg-teal-100 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <ImagePlus className="h-3 w-3" />
                            <span>{couponDraft.logoGerindraUrl ? 'Ganti' : 'Unggah'}</span>
                          </button>
                          {couponDraft.logoGerindraUrl && (
                            <button
                              type="button"
                              disabled={isOffline}
                              onClick={() => {
                                couponDirtyRef.current = true;
                                setCouponSavedNotice(false);
                                setCouponDraft((prev) => ({ ...prev, logoGerindraUrl: '' }));
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] font-semibold text-rose-700 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Hapus</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {kuponFeedback && (
                <div
                  role="status"
                  className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                    kuponFeedback.type === 'success'
                      ? 'border-teal-200 bg-teal-50 text-teal-900'
                      : 'border-rose-200 bg-rose-50 text-rose-900'
                  }`}
                >
                  {kuponFeedback.type === 'success' ? (
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  )}
                  <p className="font-medium leading-snug">{kuponFeedback.message}</p>
                </div>
              )}

              <button
                type="button"
                disabled={eligibleKuponRecords.length === 0 || isGeneratingKupon}
                onClick={() => void handleDownloadKuponPdf()}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-teal-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
              >
                {isGeneratingKupon ? (
                  <>
                    <Loader2 className="h-4.5 w-4.5 animate-spin" />
                    <span>Menyiapkan PDF Kupon F4...</span>
                  </>
                ) : (
                  <>
                    <Ticket className="h-4.5 w-4.5" />
                    <span>Download Kupon PDF F4 ({eligibleKuponRecords.length} Kupon)</span>
                  </>
                )}
              </button>

              <p className="text-center text-[11px] leading-relaxed text-slate-500">
                Kertas F4 Portrait (216 × 310 mm) · 10 Kupon / Halaman · Mode Susun Tumpuk (Cut &amp; Stack: tumpuk 1 → 2 → … → 10)
              </p>
            </section>
          )}

          {/* MODE 3: BAST ELEKTRONIK MASSAL (FORMAT RESMI DINAS SOSIAL PROV. KALBAR) */}
          {printMode === 'bast' && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-5 md:p-6">
              <div className="flex items-baseline justify-between gap-3 border-b border-slate-100 pb-3.5">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Pengaturan Berita Acara Serah Terima (BAST)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {selectedProposalObj
                      ? `Pengaturan untuk "${selectedProposalObj.namaProposal}"`
                      : 'Template BAST default · 1 halaman F4 per KPM'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
                  {bastSavedNotice && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-700">
                      <Check className="h-3.5 w-3.5" />
                      <span>{bastSavedLabel}</span>
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={isOffline}
                    onClick={() => {
                      const resetCfg = normalizeBastConfigDraft({
                        ...DEFAULT_BAST_TEMPLATE,
                        kopLogoDataUrl:
                          (bastDraft.kopLogoDataUrl || '').trim() || DEFAULT_KOP_LOGO_URL,
                      });
                      bastDirtyRef.current = false;
                      bastLastCommittedRef.current = JSON.stringify(resetCfg);
                      setBastDraft(resetCfg);
                      if (selectedProposalObj && onSaveProposalBastConfig) {
                        onSaveProposalBastConfig(selectedProposalObj.id, resetCfg, {
                          silent: true,
                        });
                        setBastSavedLabel(
                          `Default 2026 diterapkan untuk "${selectedProposalObj.namaProposal}"`
                        );
                      } else if (onSaveBastTemplate) {
                        onSaveBastTemplate(resetCfg, { silent: true });
                        setBastSavedLabel('Default BAST 2026 diterapkan');
                      }
                      setBastSavedNotice(true);
                    }}
                    className="inline-flex min-h-[30px] items-center rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Default 2026
                  </button>
                  <span className="text-xs font-bold text-teal-800 tabular-nums">
                    {eligibleBastRecords.length} KPM
                  </span>
                </div>
              </div>

              {/* Pengaturan Kop & Logo Dinas BAST */}
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70">
                <button
                  type="button"
                  onClick={() => setShowBastKopEditor((p) => !p)}
                  className="flex min-h-[42px] w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-bold text-slate-800 hover:bg-slate-100"
                >
                  <span className="flex items-center gap-2">
                    <img
                      src={(bastDraft.kopLogoDataUrl || '').trim() || activeKopLogoSrc}
                      alt="Logo BAST"
                      className="h-6 w-5 object-contain"
                    />
                    <span>Kop Surat &amp; Logo Instansi BAST</span>
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 text-slate-500 transition-transform ${
                      showBastKopEditor ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {showBastKopEditor && (
                  <div className="space-y-2.5 border-t border-slate-200 bg-white p-3">
                    <div className="flex items-center gap-3">
                      <input
                        ref={kopLogoInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => void handleKopLogoUpload(e)}
                      />
                      <img
                        src={(bastDraft.kopLogoDataUrl || '').trim() || activeKopLogoSrc}
                        alt="Logo Kop BAST"
                        className="h-12 w-10 shrink-0 rounded-lg border border-slate-200 object-contain bg-white p-0.5"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={isOffline}
                          onClick={() => kopLogoInputRef.current?.click()}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <ImagePlus className="h-3.5 w-3.5" />
                          <span>Ganti Logo</span>
                        </button>
                        {((bastDraft.kopLogoDataUrl || '').trim() || activeKopLogoSrc) !==
                          DEFAULT_KOP_LOGO_URL && (
                          <button
                            type="button"
                            disabled={isOffline}
                            onClick={() => {
                              bastDirtyRef.current = true;
                              setBastSavedNotice(false);
                              setBastDraft((prev) => ({
                                ...prev,
                                kopLogoDataUrl: DEFAULT_KOP_LOGO_URL,
                              }));
                            }}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <span>Reset Logo Kalbar</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600">
                          Baris Kop 1
                        </label>
                        <input
                          type="text"
                          value={bastDraft.orgHeaderLine1}
                          onChange={(e) => {
                            bastDirtyRef.current = true;
                            setBastSavedNotice(false);
                            setBastDraft((prev) => ({ ...prev, orgHeaderLine1: e.target.value }));
                          }}
                          className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600">
                          Baris Kop 2 (Dinas)
                        </label>
                        <input
                          type="text"
                          value={bastDraft.orgHeaderLine2}
                          onChange={(e) => {
                            bastDirtyRef.current = true;
                            setBastSavedNotice(false);
                            setBastDraft((prev) => ({ ...prev, orgHeaderLine2: e.target.value }));
                          }}
                          className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Alamat Baris 1
                      </label>
                      <input
                        type="text"
                        value={bastDraft.orgAddress1}
                        onChange={(e) => {
                          bastDirtyRef.current = true;
                          setBastSavedNotice(false);
                          setBastDraft((prev) => ({ ...prev, orgAddress1: e.target.value }));
                        }}
                        className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600">
                          Alamat Baris 2
                        </label>
                        <input
                          type="text"
                          value={bastDraft.orgAddress2}
                          onChange={(e) => {
                            bastDirtyRef.current = true;
                            setBastSavedNotice(false);
                            setBastDraft((prev) => ({ ...prev, orgAddress2: e.target.value }));
                          }}
                          className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600">
                          Alamat Baris 3
                        </label>
                        <input
                          type="text"
                          value={bastDraft.orgAddress3}
                          onChange={(e) => {
                            bastDirtyRef.current = true;
                            setBastSavedNotice(false);
                            setBastDraft((prev) => ({ ...prev, orgAddress3: e.target.value }));
                          }}
                          className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Field Dinamis BAST */}
              <div className="space-y-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    1. Nomor BAST
                  </label>
                  <input
                    type="text"
                    value={bastDraft.nomorBast}
                    placeholder="Kosongkan agar baris nomor di PDF tetap kosong (tulis tangan)"
                    onChange={(e) => {
                      bastDirtyRef.current = true;
                      setBastSavedNotice(false);
                      setBastDraft((prev) => ({ ...prev, nomorBast: e.target.value }));
                    }}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>

                {selectedProposalObj ? (
                  matchedBastScheduleDateIso ? (
                    <div className="flex items-start gap-2 rounded-xl border border-teal-200 bg-teal-50/80 px-3 py-2 text-[11px] text-teal-900">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-700" />
                      <p className="leading-snug">
                        <strong>Tanggal otomatis dari Buku {bastScheduleBook.title}:</strong>{' '}
                        {formatIndonesianShortDate(matchedBastScheduleDateIso)} (
                        {selectedProposalObj.namaProposal}). Ubah di menu <strong>Jadwal</strong>{' '}
                        jika tanggal BAST berubah.
                      </p>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                      <p className="leading-snug">
                        Proposal <strong>{selectedProposalObj.namaProposal}</strong> belum
                        memiliki tanggal di Buku <strong>{bastScheduleBook.title}</strong>. Wajib
                        isi agenda di menu <strong>Jadwal &rarr; {bastScheduleBook.title}</strong>{' '}
                        agar tanggal BAST &amp; SPTJM otomatis sinkron.
                      </p>
                    </div>
                  )
                ) : (
                  bastScheduleCoverage.totalProposals > 0 && (
                    <div
                      className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] ${
                        bastScheduleCoverage.missingNames.length === 0
                          ? 'border-teal-200 bg-teal-50/80 text-teal-900'
                          : 'border-amber-200 bg-amber-50 text-amber-900'
                      }`}
                    >
                      {bastScheduleCoverage.missingNames.length === 0 ? (
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-700" />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                      )}
                      <p className="leading-snug">
                        <strong>Sinkron Buku {bastScheduleBook.title}:</strong>{' '}
                        {bastScheduleCoverage.syncedCount} dari{' '}
                        {bastScheduleCoverage.totalProposals} proposal otomatis memakai tanggal
                        dari <strong>{bastScheduleBook.title}</strong>.
                        {bastScheduleCoverage.missingNames.length > 0 && (
                          <span>
                            {' '}
                            Belum dijadwalkan:{' '}
                            {bastScheduleCoverage.missingNames.slice(0, 4).join(', ')}
                            {bastScheduleCoverage.missingNames.length > 4
                              ? ` (+${bastScheduleCoverage.missingNames.length - 4} lainnya)`
                              : ''}
                            .
                          </span>
                        )}
                      </p>
                    </div>
                  )
                )}

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      2. Tanggal Serah Terima{' '}
                      {matchedBastScheduleDateIso
                        ? `(Mengikuti ${bastScheduleBook.title})`
                        : '(Otomatis Terbilang)'}
                    </label>
                    <input
                      type="date"
                      value={effectiveBastTanggalIso}
                      disabled={Boolean(matchedBastScheduleDateIso)}
                      onChange={(e) => {
                        if (matchedBastScheduleDateIso) return;
                        bastDirtyRef.current = true;
                        setBastSavedNotice(false);
                        setBastDraft((prev) => ({
                          ...prev,
                          tanggalSerahTerimaIso: e.target.value,
                        }));
                      }}
                      className={`mt-1 min-h-[40px] w-full rounded-xl border px-3 text-xs focus:outline-none ${
                        matchedBastScheduleDateIso
                          ? 'cursor-not-allowed border-teal-200 bg-teal-50/60 font-semibold text-teal-900'
                          : 'border-slate-300 text-slate-900 focus:border-teal-700'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Override Teks Tanggal (Opsional)
                    </label>
                    <input
                      type="text"
                      value={
                        matchedBastScheduleDateIso
                          ? ''
                          : bastDraft.tanggalSerahTerimaCustomText || ''
                      }
                      disabled={Boolean(matchedBastScheduleDateIso)}
                      onChange={(e) => {
                        if (matchedBastScheduleDateIso) return;
                        bastDirtyRef.current = true;
                        setBastSavedNotice(false);
                        setBastDraft((prev) => ({
                          ...prev,
                          tanggalSerahTerimaCustomText: e.target.value,
                        }));
                      }}
                      placeholder={
                        matchedBastScheduleDateIso
                          ? `Terkunci ke ${bastScheduleBook.title}`
                          : 'Kosongkan untuk teks otomatis'
                      }
                      className={`mt-1 min-h-[40px] w-full rounded-xl border px-3 text-xs focus:outline-none ${
                        matchedBastScheduleDateIso
                          ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-500'
                          : 'border-slate-300 text-slate-900 focus:border-teal-700'
                      }`}
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700">
                  <span className="font-semibold text-slate-900">Pratinjau Tanggal:</span>{' '}
                  {bastDatePreviewText}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    3. Nomor SK &amp; Tanggal SK
                  </label>
                  <input
                    type="text"
                    value={bastDraft.nomorSk}
                    onChange={(e) => {
                      bastDirtyRef.current = true;
                      setBastSavedNotice(false);
                      setBastDraft((prev) => ({ ...prev, nomorSk: e.target.value }));
                    }}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      4. Nomor Pesanan (SP)
                    </label>
                    <input
                      type="text"
                      value={bastDraft.nomorPesanan}
                      onChange={(e) => {
                        bastDirtyRef.current = true;
                        setBastSavedNotice(false);
                        setBastDraft((prev) => ({ ...prev, nomorPesanan: e.target.value }));
                      }}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      5. Tanggal Pemesanan
                    </label>
                    <input
                      type="text"
                      value={bastDraft.tanggalPemesanan}
                      onChange={(e) => {
                        bastDirtyRef.current = true;
                        setBastSavedNotice(false);
                        setBastDraft((prev) => ({ ...prev, tanggalPemesanan: e.target.value }));
                      }}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    Pilih Pejabat Dinas
                  </label>
                  <select
                    value={
                      pejabatList.find(
                        (p) =>
                          p.nama.trim().toLowerCase() ===
                          (bastDraft.pejabatNama || '').trim().toLowerCase()
                      )?.id || ''
                    }
                    onChange={(e) => {
                      const picked = pejabatList.find((p) => p.id === e.target.value);
                      if (!picked) return;
                      bastDirtyRef.current = true;
                      setBastSavedNotice(false);
                      setBastDraft((prev) => ({
                        ...prev,
                        pejabatNama: picked.nama,
                        pejabatPangkat: picked.kelas,
                        pejabatJabatan: picked.jabatan,
                        pejabatNip: normalizePejabatNipNumber(picked.nip).trim(),
                      }));
                    }}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 focus:border-teal-700 focus:outline-none"
                  >
                    <option value="">-- Pilih Pejabat atau Ubah Manual di Bawah --</option>
                    {pejabatList.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nama}
                        {p.kelas ? ` (${p.kelas})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      6. Nama Pejabat Dinas (Pihak Pertama)
                    </label>
                    <input
                      type="text"
                      value={bastDraft.pejabatNama}
                      onChange={(e) => {
                        bastDirtyRef.current = true;
                        setBastSavedNotice(false);
                        setBastDraft((prev) => ({ ...prev, pejabatNama: e.target.value }));
                      }}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      7. Jabatan + OPD + Provinsi
                    </label>
                    <input
                      type="text"
                      value={bastDraft.pejabatJabatan}
                      onChange={(e) => {
                        bastDirtyRef.current = true;
                        setBastSavedNotice(false);
                        setBastDraft((prev) => ({ ...prev, pejabatJabatan: e.target.value }));
                      }}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Kelas / Pangkat / Golongan Pejabat
                    </label>
                    <input
                      type="text"
                      value={bastDraft.pejabatPangkat}
                      onChange={(e) => {
                        bastDirtyRef.current = true;
                        setBastSavedNotice(false);
                        setBastDraft((prev) => ({ ...prev, pejabatPangkat: e.target.value }));
                      }}
                      placeholder="Contoh: Pembina / (IV/a)"
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      NIP Pejabat (otomatis &ldquo;NIP.&rdquo;)
                    </label>
                    <div className="mt-1 flex min-h-[40px] w-full items-center overflow-hidden rounded-xl border border-slate-300 bg-white focus-within:border-teal-700">
                      <span className="shrink-0 border-r border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-500">
                        NIP.
                      </span>
                      <input
                        type="text"
                        value={normalizePejabatNipNumber(bastDraft.pejabatNip)}
                        onChange={(e) => {
                          bastDirtyRef.current = true;
                          setBastSavedNotice(false);
                          setBastDraft((prev) => ({
                            ...prev,
                            pejabatNip: normalizePejabatNipNumber(e.target.value),
                          }));
                        }}
                        placeholder="19780327 199612 2 001"
                        className="min-h-[38px] w-full border-0 bg-transparent px-3 text-xs text-slate-900 tabular-nums focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {bastFeedback && (
                <div
                  role="status"
                  className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                    bastFeedback.type === 'success'
                      ? 'border-teal-200 bg-teal-50 text-teal-900'
                      : 'border-rose-200 bg-rose-50 text-rose-900'
                  }`}
                >
                  {bastFeedback.type === 'success' ? (
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  )}
                  <p className="font-medium leading-snug">{bastFeedback.message}</p>
                </div>
              )}

              <button
                type="button"
                disabled={eligibleBastRecords.length === 0 || isGeneratingBast}
                onClick={() => void handleDownloadBastBulkPdf()}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-teal-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
              >
                {isGeneratingBast ? (
                  <>
                    <Loader2 className="h-4.5 w-4.5 animate-spin" />
                    <span>Menyiapkan PDF BAST F4...</span>
                  </>
                ) : (
                  <>
                    <FileCheck2 className="h-4.5 w-4.5" />
                    <span>Download BAST PDF F4 ({eligibleBastRecords.length} KPM)</span>
                  </>
                )}
              </button>

              <p className="text-center text-[11px] leading-relaxed text-slate-500">
                Kertas F4 Portrait (216 × 310 mm) · 1 KPM / Halaman
              </p>
            </section>
          )}

          {/* MODE 4: SPTJM MINIMALIS MASSAL (SURAT PERNYATAAN TANGGUNG JAWAB MUTLAK) */}
          {printMode === 'sptjm' && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-5 md:p-6">
              <div className="flex items-baseline justify-between gap-3 border-b border-slate-100 pb-3.5">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Pengaturan SPTJM Massal (F4)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    1 halaman F4 per KPM · Perubahan otomatis tersimpan.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
                  {sptjmSavedNotice && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-700">
                      <Check className="h-3.5 w-3.5" />
                      <span>Tersimpan</span>
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={isOffline}
                    onClick={() => {
                      const resetSptjm = normalizeSptjmConfigDraft(DEFAULT_SPTJM_TEMPLATE);
                      sptjmDirtyRef.current = false;
                      sptjmLastCommittedRef.current = JSON.stringify(resetSptjm);
                      setSptjmDraft(resetSptjm);
                      onSaveSptjmTemplate?.(resetSptjm, { silent: true });
                      setSptjmSavedNotice(true);
                    }}
                    className="inline-flex min-h-[30px] items-center rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Default 2026
                  </button>
                  <span className="text-xs font-bold text-teal-800 tabular-nums">
                    {eligibleBastRecords.length} KPM
                  </span>
                </div>
              </div>

              <div className="space-y-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    Tempat Penandatanganan
                  </label>
                  <input
                    type="text"
                    value={sptjmDraft.tempat}
                    onChange={(e) => {
                      sptjmDirtyRef.current = true;
                      setSptjmSavedNotice(false);
                      setSptjmDraft((prev) => ({ ...prev, tempat: e.target.value }));
                    }}
                    placeholder="Pontianak"
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>

                {selectedProposalObj ? (
                  matchedBastScheduleDateIso ? (
                    <div className="flex items-start gap-2 rounded-xl border border-teal-200 bg-teal-50/80 px-3 py-2 text-[11px] text-teal-900">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-700" />
                      <p className="leading-snug">
                        <strong>Tanggal SPTJM mengikuti Buku {bastScheduleBook.title}:</strong>{' '}
                        {formatIndonesianShortDate(matchedBastScheduleDateIso)} (
                        {selectedProposalObj.namaProposal}). Ubah di menu <strong>Jadwal</strong>{' '}
                        jika tanggal berubah.
                      </p>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                      <p className="leading-snug">
                        Proposal <strong>{selectedProposalObj.namaProposal}</strong> belum
                        memiliki tanggal di Buku <strong>{bastScheduleBook.title}</strong>. Wajib
                        isi agenda di menu <strong>Jadwal &rarr; {bastScheduleBook.title}</strong>{' '}
                        terlebih dahulu.
                      </p>
                    </div>
                  )
                ) : (
                  bastScheduleCoverage.totalProposals > 0 && (
                    <div
                      className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] ${
                        bastScheduleCoverage.missingNames.length === 0
                          ? 'border-teal-200 bg-teal-50/80 text-teal-900'
                          : 'border-amber-200 bg-amber-50 text-amber-900'
                      }`}
                    >
                      {bastScheduleCoverage.missingNames.length === 0 ? (
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-700" />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                      )}
                      <p className="leading-snug">
                        <strong>Sinkron Buku {bastScheduleBook.title}:</strong>{' '}
                        {bastScheduleCoverage.syncedCount} dari{' '}
                        {bastScheduleCoverage.totalProposals} proposal otomatis memakai tanggal
                        dari <strong>{bastScheduleBook.title}</strong> saat cetak SPTJM massal.
                        {bastScheduleCoverage.missingNames.length > 0 && (
                          <span>
                            {' '}
                            Belum dijadwalkan:{' '}
                            {bastScheduleCoverage.missingNames.slice(0, 4).join(', ')}
                            {bastScheduleCoverage.missingNames.length > 4
                              ? ` (+${bastScheduleCoverage.missingNames.length - 4} lainnya)`
                              : ''}
                            .
                          </span>
                        )}
                      </p>
                    </div>
                  )
                )}

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Tanggal SPTJM{' '}
                      {matchedBastScheduleDateIso ? `(Mengikuti ${bastScheduleBook.title})` : ''}
                    </label>
                    <input
                      type="date"
                      value={effectiveSptjmTanggalIso}
                      disabled={Boolean(matchedBastScheduleDateIso)}
                      onChange={(e) => {
                        if (matchedBastScheduleDateIso) return;
                        sptjmDirtyRef.current = true;
                        setSptjmSavedNotice(false);
                        setSptjmDraft((prev) => ({
                          ...prev,
                          hari: '',
                          tanggalIso: e.target.value,
                          tanggalCustomText: '',
                        }));
                      }}
                      className={`mt-1 min-h-[40px] w-full rounded-xl border px-3 text-xs focus:outline-none ${
                        matchedBastScheduleDateIso
                          ? 'cursor-not-allowed border-teal-200 bg-teal-50/60 font-semibold text-teal-900'
                          : 'border-slate-300 text-slate-900 focus:border-teal-700'
                      }`}
                    />
                    <p className="mt-1 text-[10px] text-slate-500 tabular-nums">
                      Format cetak: {formatIndonesianShortDate(effectiveSptjmTanggalIso)}
                    </p>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Hari (Otomatis dari Tanggal)
                    </label>
                    <div
                      className={`mt-1 flex min-h-[40px] w-full items-center rounded-xl border px-3 text-xs font-semibold ${
                        matchedBastScheduleDateIso
                          ? 'border-teal-200 bg-teal-50/60 text-teal-900'
                          : 'border-slate-200 bg-slate-50 text-slate-700'
                      }`}
                    >
                      {getSptjmAutoDayFromIso(effectiveSptjmTanggalIso)}
                    </div>
                    <p className="mt-1 text-[10px] text-slate-500">
                      Disesuaikan otomatis mengikuti tanggal{' '}
                      {matchedBastScheduleDateIso ? bastScheduleBook.title : 'terpilih'}.
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700">
                  <span className="font-semibold text-slate-900">Pratinjau Tempat &amp; Tanggal:</span>{' '}
                  {(sptjmDraft.tempat || DEFAULT_SPTJM_TEMPLATE.tempat).trim()}, {sptjmDatePreviewText}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    Pilih Pejabat Penandatangan
                  </label>
                  <select
                    value={
                      pejabatList.find(
                        (p) =>
                          p.nama.trim().toLowerCase() ===
                          (sptjmDraft.pejabatNama || '').trim().toLowerCase()
                      )?.id || ''
                    }
                    onChange={(e) => {
                      const picked = pejabatList.find((p) => p.id === e.target.value);
                      if (!picked) return;
                      sptjmDirtyRef.current = true;
                      setSptjmSavedNotice(false);
                      setSptjmDraft((prev) => ({
                        ...prev,
                        pejabatNama: picked.nama,
                        pejabatJabatan: picked.jabatan,
                        pejabatNip: normalizePejabatNipNumber(picked.nip).trim(),
                      }));
                    }}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 focus:border-teal-700 focus:outline-none"
                  >
                    <option value="">-- Pilih Pejabat atau Ubah Manual di Bawah --</option>
                    {pejabatList.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nama}
                        {p.kelas ? ` (${p.kelas})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    Jabatan Pejabat Penandatangan
                  </label>
                  <input
                    type="text"
                    value={sptjmDraft.pejabatJabatan}
                    onChange={(e) => {
                      sptjmDirtyRef.current = true;
                      setSptjmSavedNotice(false);
                      setSptjmDraft((prev) => ({ ...prev, pejabatJabatan: e.target.value }));
                    }}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Nama Pejabat
                    </label>
                    <input
                      type="text"
                      value={sptjmDraft.pejabatNama}
                      onChange={(e) => {
                        sptjmDirtyRef.current = true;
                        setSptjmSavedNotice(false);
                        setSptjmDraft((prev) => ({ ...prev, pejabatNama: e.target.value }));
                      }}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      NIP Pejabat (otomatis &ldquo;NIP.&rdquo;)
                    </label>
                    <div className="mt-1 flex min-h-[40px] w-full items-center overflow-hidden rounded-xl border border-slate-300 bg-white focus-within:border-teal-700">
                      <span className="shrink-0 border-r border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-500">
                        NIP.
                      </span>
                      <input
                        type="text"
                        value={normalizePejabatNipNumber(sptjmDraft.pejabatNip)}
                        onChange={(e) => {
                          sptjmDirtyRef.current = true;
                          setSptjmSavedNotice(false);
                          setSptjmDraft((prev) => ({
                            ...prev,
                            pejabatNip: normalizePejabatNipNumber(e.target.value),
                          }));
                        }}
                        placeholder="19680514 198901 2 002"
                        className="min-h-[38px] w-full border-0 bg-transparent px-3 text-xs text-slate-900 tabular-nums focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {sptjmFeedback && (
                <div
                  role="status"
                  className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                    sptjmFeedback.type === 'success'
                      ? 'border-teal-200 bg-teal-50 text-teal-900'
                      : 'border-rose-200 bg-rose-50 text-rose-900'
                  }`}
                >
                  {sptjmFeedback.type === 'success' ? (
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  )}
                  <p className="font-medium leading-snug">{sptjmFeedback.message}</p>
                </div>
              )}

              <button
                type="button"
                disabled={eligibleBastRecords.length === 0 || isGeneratingSptjm}
                onClick={() => void handleDownloadSptjmBulkPdf()}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-teal-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
              >
                {isGeneratingSptjm ? (
                  <>
                    <Loader2 className="h-4.5 w-4.5 animate-spin" />
                    <span>Menyiapkan PDF SPTJM F4...</span>
                  </>
                ) : (
                  <>
                    <FileText className="h-4.5 w-4.5" />
                    <span>Download SPTJM PDF F4 ({eligibleBastRecords.length} KPM)</span>
                  </>
                )}
              </button>

              <p className="text-center text-[11px] leading-relaxed text-slate-500">
                Kertas F4 Portrait (216 × 310 mm) · Margin Kiri 2 cm · Kanan 1,5 cm · Atas &amp; Bawah 1 cm · 1 KPM / Halaman
              </p>
            </section>
          )}

          {/* MODE 5: REKAP SUB-ITEM KPM (SUDAH & BELUM DITERIMA + TOTAL BAWAH) */}
          {printMode === 'subitem' && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-5 md:p-6">
              <div className="flex items-baseline justify-between gap-3 border-b border-slate-100 pb-3.5">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Filter &amp; Rekap Sub-Item KPM
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Daftar KPM beserta rincian sub-item sudah dan belum diterima, lengkap dengan total rekap di akhir PDF.
                  </p>
                </div>
                <span className="shrink-0 text-xs font-bold text-teal-800 tabular-nums">
                  {subItemClassified.activeRecords.length} KPM
                </span>
              </div>

              {/* Filter Status Penerimaan Sub-Item */}
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Filter Status Sub-Item KPM
                </p>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                  {(
                    [
                      {
                        key: 'all',
                        label: 'Semua KPM',
                        count: subItemClassified.allCount,
                      },
                      {
                        key: 'incomplete',
                        label: 'Belum Lengkap',
                        count: subItemClassified.incompleteCount,
                      },
                      {
                        key: 'complete',
                        label: 'Sudah Lengkap',
                        count: subItemClassified.completeCount,
                      },
                    ] as const
                  ).map((opt) => {
                    const active = subItemStatusFilter === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => {
                          setSubItemFeedback(null);
                          setSubItemStatusFilter(opt.key);
                        }}
                        className={`flex flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition-colors ${
                          active
                            ? 'border-teal-700 bg-teal-50/80 text-teal-950'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="text-[11px] font-bold leading-tight">{opt.label}</span>
                        <span
                          className={`mt-0.5 text-[11px] font-bold tabular-nums ${
                            opt.key === 'incomplete' && opt.count > 0
                              ? 'text-amber-700'
                              : opt.key === 'complete'
                                ? 'text-teal-700'
                                : 'text-slate-500'
                          }`}
                        >
                          {opt.count} KPM
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Filter Paket Item (Opsional) */}
              {subItemCodeOptions.length > 1 && (
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Filter Paket Item Bantuan
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSubItemFeedback(null);
                        setSubItemSelectedCode('all');
                      }}
                      className={`min-h-[32px] rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                        effectiveSubItemCode === 'all'
                          ? 'border-teal-700 bg-teal-700 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      Semua Item ({filteredRecords.length})
                    </button>
                    {subItemCodeOptions.map((opt) => {
                      const active = effectiveSubItemCode === opt.code;
                      return (
                        <button
                          key={opt.code}
                          type="button"
                          onClick={() => {
                            setSubItemFeedback(null);
                            setSubItemSelectedCode(opt.code);
                          }}
                          className={`min-h-[32px] rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                            active
                              ? 'border-teal-700 bg-teal-700 text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {opt.code} ({opt.count})
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Ringkasan Total Sub-Item (Sudah vs Belum) */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2.5">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg border border-slate-200 bg-white px-2 py-2">
                    <p className="text-[10px] font-semibold text-slate-500">Total Unit</p>
                    <p className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
                      {subItemClassified.totalUnits}
                    </p>
                  </div>
                  <div className="rounded-lg border border-teal-200 bg-teal-50/60 px-2 py-2">
                    <p className="text-[10px] font-semibold text-teal-800">Sudah Diterima</p>
                    <p className="mt-0.5 text-sm font-bold text-teal-700 tabular-nums">
                      {subItemClassified.deliveredUnits}
                    </p>
                  </div>
                  <div className="rounded-lg border border-rose-200 bg-rose-50/60 px-2 py-2">
                    <p className="text-[10px] font-semibold text-rose-800">Belum Diterima</p>
                    <p className="mt-0.5 text-sm font-bold text-rose-700 tabular-nums">
                      {subItemClassified.pendingUnits}
                    </p>
                  </div>
                </div>

                {subItemClassified.breakdownPreview.length > 0 && (
                  <div>
                    <button
                      type="button"
                      onClick={() => setShowSubItemPreviewList((prev) => !prev)}
                      className="flex w-full items-center justify-between gap-2 text-left text-[11px] font-semibold text-slate-700 hover:text-teal-800"
                    >
                      <span>
                        Pratinjau Rekap Total per Sub-Item ({subItemClassified.breakdownPreview.length} rincian)
                      </span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform ${
                          showSubItemPreviewList ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {showSubItemPreviewList && (
                      <div className="mt-2 max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
                        {subItemClassified.breakdownPreview.map((row) => (
                          <div
                            key={`${row.itemCode}-${row.subName}`}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px]"
                          >
                            <div className="min-w-0 flex-1">
                              <span className="mr-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                                {row.itemCode}
                              </span>
                              <span className="font-medium text-slate-800">{row.subName}</span>
                            </div>
                            <div className="shrink-0 text-right tabular-nums">
                              <span className="font-semibold text-teal-700">
                                {row.qtyDelivered}
                              </span>
                              <span className="text-slate-400"> / </span>
                              <span
                                className={`font-semibold ${
                                  row.qtyPending > 0 ? 'text-rose-700' : 'text-slate-500'
                                }`}
                              >
                                {row.qtyPending} belum
                              </span>
                              <span className="ml-1 text-[10px] text-slate-400">
                                ({row.qtyTotal} {row.satuan})
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Opsi Kolom Tambahan & Pengelompokan Proposal */}
              <div className="space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Opsi Kolom &amp; Tata Letak PDF
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    {
                      key: 'kelurahan',
                      label: 'Kolom Kelurahan',
                      checked: subItemShowKelurahan,
                      onToggle: () => setSubItemShowKelurahan((p) => !p),
                    },
                    {
                      key: 'pengelola',
                      label: 'Kolom Pengelola',
                      checked: subItemShowPengelola,
                      onToggle: () => setSubItemShowPengelola((p) => !p),
                    },
                    {
                      key: 'kontak',
                      label: 'Kolom No. HP',
                      checked: subItemShowKontak,
                      onToggle: () => setSubItemShowKontak((p) => !p),
                    },
                    {
                      key: 'proposal',
                      label: 'Kolom Proposal',
                      checked:
                        selectedProposal === 'all' &&
                        !isStandaloneSource &&
                        subItemSplitByProposal
                          ? false
                          : subItemShowProposal,
                      disabled:
                        selectedProposal === 'all' &&
                        !isStandaloneSource &&
                        subItemSplitByProposal,
                      onToggle: () => setSubItemShowProposal((p) => !p),
                    },
                  ].map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      disabled={opt.disabled}
                      role="checkbox"
                      aria-checked={opt.checked}
                      onClick={opt.onToggle}
                      className={`flex min-h-[38px] items-center gap-2 rounded-xl border px-3 py-1.5 text-left text-xs transition-colors ${
                        opt.disabled
                          ? 'cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400'
                          : opt.checked
                            ? 'border-teal-700/50 bg-teal-50/70 text-slate-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          opt.checked
                            ? 'border-teal-700 bg-teal-700 text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {opt.checked && <Check className="h-2.5 w-2.5" />}
                      </span>
                      <span className="truncate font-semibold">{opt.label}</span>
                    </button>
                  ))}
                </div>

                {selectedProposal === 'all' && !isStandaloneSource && (
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={subItemSplitByProposal}
                    onClick={() => setSubItemSplitByProposal((prev) => !prev)}
                    className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left hover:bg-slate-50"
                  >
                    <span
                      className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                        subItemSplitByProposal
                          ? 'border-teal-700 bg-teal-700 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {subItemSplitByProposal && <Check className="h-3 w-3" />}
                    </span>
                    <span className="text-xs font-medium text-slate-700">
                      Pisahkan tabel per <strong>Proposal</strong> (tetap sertakan Rekap Total Keseluruhan di paling bawah)
                    </span>
                  </button>
                )}
              </div>

              {subItemFeedback && (
                <div
                  role="status"
                  className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                    subItemFeedback.type === 'success'
                      ? 'border-teal-200 bg-teal-50 text-teal-900'
                      : 'border-rose-200 bg-rose-50 text-rose-900'
                  }`}
                >
                  {subItemFeedback.type === 'success' ? (
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  )}
                  <p className="font-medium leading-snug">{subItemFeedback.message}</p>
                </div>
              )}

              <button
                type="button"
                disabled={subItemClassified.activeRecords.length === 0 || isGeneratingSubItem}
                onClick={() => void handleDownloadSubItemPdf()}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-teal-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
              >
                {isGeneratingSubItem ? (
                  <>
                    <Loader2 className="h-4.5 w-4.5 animate-spin" />
                    <span>Menyiapkan PDF Rekap Sub-Item...</span>
                  </>
                ) : (
                  <>
                    <Package className="h-4.5 w-4.5" />
                    <span>
                      Download Rekap Sub-Item F4 ({subItemClassified.activeRecords.length} KPM)
                    </span>
                  </>
                )}
              </button>

              <p className="text-center text-[11px] leading-relaxed text-slate-500">
                Kertas F4 Portrait (216 × 310 mm) · Margin Kiri 2 cm · Kanan 1,5 cm · Atas &amp; Bawah 1 cm
              </p>
            </section>
          )}

          {/* MODE 6: CETAK PDF NOMOR DINSOS (F4 216x330MM LIPAT 2 + GARIS POTONG TENGAH) */}
          {printMode === 'dinsos' && (() => {
            const sampleRec = previewKuponSample;
            const sampleTahun = (
              sampleRec?.tahun ||
              selectedProposalObj?.tahun ||
              (selectedTahun !== 'all' ? selectedTahun : '') ||
              '2026'
            ).trim();
            const previewProposalName =
              !isStandaloneSource && selectedProposal !== 'all'
                ? selectedProposal
                : sampleRec?.proposal ||
                  selectedProposalObj?.namaProposal ||
                  'Kelurahan Benua Melayu Laut';
            const sampleLocationLines = formatNomorDinsosLocationLines(
              previewProposalName,
              sampleTahun,
              proposals,
              wilayahList,
              sampleRec || undefined
            );
            const cleanPrefixText = (dinsosPrefix || 'DINSOS').trim().toUpperCase();
            const cleanProvText = (dinsosProvinsi || 'PROVINSI KALIMANTAN BARAT')
              .trim()
              .toUpperCase();

            const dinsosPageCount = Math.max(1, Math.ceil(dinsosFixedLabelCount / 2));
            const topRangeEnd = String(dinsosPageCount).padStart(2, '0');
            const bottomStartNum =
              dinsosFixedLabelCount >= 2 ? String(1 + dinsosPageCount).padStart(2, '0') : null;
            const bottomEndNum =
              dinsosFixedLabelCount >= 2 ? String(dinsosFixedLabelCount).padStart(2, '0') : null;

            return (
              <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-5 md:p-6">
                <div className="flex items-baseline justify-between gap-3 border-b border-slate-100 pb-3.5">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      Pratinjau &amp; Label Nomor DINSOS
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Kertas F4 (216 × 330 mm), lipat dua (2 label/lembar). Susun Tumpuk (Cut &amp; Stack): 1× potong tengah langsung urut 01–{bottomEndNum || '01'}.
                    </p>
                  </div>
                  <span className="shrink-0 text-xs font-bold text-teal-800 tabular-nums">
                    {dinsosFixedLabelCount} Label
                  </span>
                </div>

                {/* Live Mini Preview 1 Lembar F4 (2 Label Lipat Dua) */}
                <div className="rounded-xl border border-slate-300 bg-slate-50/70 p-3">
                  <div className="mb-2 flex items-center justify-between text-[10px] font-semibold text-slate-500">
                    <span>Pratinjau Lembar 1 F4 (Cut &amp; Stack)</span>
                    <span className="tabular-nums">
                      {Math.ceil(dinsosFixedLabelCount / 2)} Lembar
                    </span>
                  </div>

                  <div className="mx-auto max-w-[320px] overflow-hidden rounded-lg border border-slate-300 bg-white shadow-xs">
                    {/* Bagian Atas (165mm) */}
                    <div className="flex flex-col items-center justify-center px-3 py-5 text-center">
                      <p className="text-[12px] font-extrabold leading-tight tracking-wide text-black uppercase">
                        {cleanProvText}
                      </p>
                      <p className="text-[12px] font-extrabold leading-tight text-black">
                        TAHUN {sampleTahun}
                      </p>
                      <p className="my-2.5 text-4xl font-black tracking-tight text-black leading-none">
                        {cleanPrefixText} 01
                      </p>
                      <div className="space-y-0.5 text-[11.5px] font-extrabold text-black leading-tight">
                        {sampleLocationLines.map((line, i) => (
                          <p key={`prev-top-${i}`}>{line}</p>
                        ))}
                      </div>
                    </div>

                    {/* Garis Potong Tengah (165mm) */}
                    <div className="relative flex items-center justify-center">
                      <div className="w-full border-t border-dashed border-slate-400" />
                      <span className="absolute bg-white px-2 text-[9px] font-medium text-slate-400">
                        Garis Potong Tengah (165 mm)
                      </span>
                    </div>

                    {/* Bagian Bawah (165mm) */}
                    {bottomStartNum ? (
                      <div className="flex flex-col items-center justify-center px-3 py-5 text-center">
                        <p className="text-[12px] font-extrabold leading-tight tracking-wide text-black uppercase">
                          {cleanProvText}
                        </p>
                        <p className="text-[12px] font-extrabold leading-tight text-black">
                          TAHUN {sampleTahun}
                        </p>
                        <p className="my-2.5 text-4xl font-black tracking-tight text-black leading-none">
                          {cleanPrefixText} {bottomStartNum}
                        </p>
                        <div className="space-y-0.5 text-[11.5px] font-extrabold text-black leading-tight">
                          {sampleLocationLines.map((line, i) => (
                            <p key={`prev-bot-${i}`}>{line}</p>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-center px-3 py-8 text-center text-[11px] font-medium text-slate-400">
                        Bagian bawah kosong (hanya 1 label)
                      </div>
                    )}
                  </div>
                  {bottomStartNum && bottomEndNum && (
                    <p className="mt-2 text-center text-[10px] font-medium text-slate-600 tabular-nums">
                      Setelah 1× potong tengah: tumpukan atas ({cleanPrefixText} 01–{topRangeEnd}) langsung ditaruh di atas tumpukan bawah ({cleanPrefixText} {bottomStartNum}–{bottomEndNum}).
                    </p>
                  )}
                </div>

                {/* Pengaturan Teks Label */}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_140px]">
                  <div>
                    <label
                      htmlFor="dinsos-prov-input"
                      className="block text-[10px] font-bold uppercase tracking-wider text-slate-500"
                    >
                      Header Provinsi
                    </label>
                    <input
                      id="dinsos-prov-input"
                      type="text"
                      value={dinsosProvinsi}
                      onChange={(e) => setDinsosProvinsi(e.target.value)}
                      placeholder="PROVINSI KALIMANTAN BARAT"
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="dinsos-prefix-input"
                      className="block text-[10px] font-bold uppercase tracking-wider text-slate-500"
                    >
                      Prefix Nomor
                    </label>
                    <input
                      id="dinsos-prefix-input"
                      type="text"
                      value={dinsosPrefix}
                      onChange={(e) => setDinsosPrefix(e.target.value)}
                      placeholder="DINSOS"
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                </div>

                {dinsosFeedback && (
                  <div
                    role="status"
                    className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                      dinsosFeedback.type === 'success'
                        ? 'border-teal-200 bg-teal-50 text-teal-900'
                        : 'border-rose-200 bg-rose-50 text-rose-900'
                    }`}
                  >
                    {dinsosFeedback.type === 'success' ? (
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                    )}
                    <p className="font-medium leading-snug">{dinsosFeedback.message}</p>
                  </div>
                )}

                <button
                  type="button"
                  disabled={dinsosFixedLabelCount === 0 || isGeneratingDinsos}
                  onClick={() => void handleDownloadDinsosPdf()}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-teal-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
                >
                  {isGeneratingDinsos ? (
                    <>
                      <Loader2 className="h-4.5 w-4.5 animate-spin" />
                      <span>Menyiapkan PDF Nomor DINSOS...</span>
                    </>
                  ) : (
                    <>
                      <Tag className="h-4.5 w-4.5" />
                      <span>
                        Download Nomor DINSOS F4 ({dinsosFixedLabelCount} Label)
                      </span>
                    </>
                  )}
                </button>

                <p className="text-center text-[11px] leading-relaxed text-slate-500">
                  Kertas F4 (216 × 330 mm) · 2 Label per Lembar · Susun Tumpuk (Cut &amp; Stack) · Garis Potong Tengah (165 mm)
                </p>
              </section>
            );
          })()}

          {/* MODE 7: CAT NOMOR BARANG (1 PROPOSAL FULL 1 LEMBAR BESAR / MULTI-PROPOSAL MATRIKS) */}
          {printMode === 'cat_nomor' && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-5 md:p-6">
              <div className="flex items-baseline justify-between gap-3 border-b border-slate-100 pb-3.5">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Pengaturan Matriks Cat Nomor Barang
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Pilih 1 proposal untuk format penuh 1 lembar, atau beberapa proposal untuk tabel matriks multi-lokasi.
                  </p>
                </div>
                <span className="shrink-0 text-xs font-bold text-teal-800 tabular-nums">
                  {effectiveCatNomorSelectedKeys.length}/{availableCatNomorMatrix.rows.length} Lokasi
                </span>
              </div>

              {/* Pilihan Orientasi & Ukuran Kertas */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Orientasi Halaman
                  </p>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1">
                    {(
                      [
                        { key: 'landscape', label: 'Landscape', desc: 'Mendatar (lebar)' },
                        { key: 'portrait', label: 'Portrait', desc: 'Tegak (ringkas)' },
                      ] as const
                    ).map((opt) => {
                      const active = catNomorOrientation === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setCatNomorOrientation(opt.key)}
                          className={`rounded-lg px-2.5 py-2 text-left transition-all ${
                            active
                              ? 'bg-teal-700 text-white shadow-xs'
                              : 'text-slate-700 hover:bg-white'
                          }`}
                        >
                          <span className="block text-xs font-bold leading-tight">{opt.label}</span>
                          <span
                            className={`mt-0.5 block text-[10px] leading-tight ${
                              active ? 'text-teal-100' : 'text-slate-500'
                            }`}
                          >
                            {opt.desc}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Ukuran Kertas
                  </p>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1">
                    {(
                      [
                        {
                          key: 'a4',
                          label: 'A4',
                          desc: catNomorOrientation === 'landscape' ? '297 × 210 mm' : '210 × 297 mm',
                        },
                        {
                          key: 'f4',
                          label: 'F4',
                          desc: catNomorOrientation === 'landscape' ? '330 × 216 mm' : '216 × 330 mm',
                        },
                      ] as const
                    ).map((opt) => {
                      const active = catNomorPaperSize === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setCatNomorPaperSize(opt.key)}
                          className={`rounded-lg px-2.5 py-2 text-left transition-all ${
                            active
                              ? 'bg-teal-700 text-white shadow-xs'
                              : 'text-slate-700 hover:bg-white'
                          }`}
                        >
                          <span className="block text-xs font-bold leading-tight">{opt.label}</span>
                          <span
                            className={`mt-0.5 block text-[10px] leading-tight tabular-nums ${
                              active ? 'text-teal-100' : 'text-slate-500'
                            }`}
                          >
                            {opt.desc}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Checklist Pemilihan Proposal (Bisa Pilih 1 Satuan atau Banyak Sekaligus) */}
              {availableCatNomorMatrix.rows.length > 0 && (
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50/60">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2.5">
                    <div>
                      <p className="text-xs font-bold text-slate-800">
                        Pilih Lokasi / Proposal ({effectiveCatNomorSelectedKeys.length} dari {availableCatNomorMatrix.rows.length} dicentang)
                      </p>
                      <p className="text-[10.5px] text-slate-500">
                        {effectiveCatNomorSelectedKeys.length === 1
                          ? 'Mode 1 Proposal: dicetak besar memenuhi 1 lembar penuh (grid kartu multi-baris).'
                          : effectiveCatNomorSelectedKeys.length > 1
                            ? `Mode Multi-Lokasi (${effectiveCatNomorSelectedKeys.length} proposal): dicetak sebagai tabel matriks.`
                            : 'Centang minimal 1 proposal untuk melihat pratinjau & mencetak PDF.'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCatNomorSelectedKeys(null)}
                        disabled={
                          effectiveCatNomorSelectedKeys.length === availableCatNomorMatrix.rows.length
                        }
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        Pilih Semua
                      </button>
                      <button
                        type="button"
                        onClick={() => setCatNomorSelectedKeys([])}
                        disabled={effectiveCatNomorSelectedKeys.length === 0}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        Kosongkan
                      </button>
                    </div>
                  </div>

                  {availableCatNomorMatrix.rows.length > 5 && (
                    <div className="border-b border-slate-200 bg-white px-3 py-2">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={catNomorSearchQuery}
                          onChange={(e) => setCatNomorSearchQuery(e.target.value)}
                          placeholder="Cari nama kelurahan atau proposal..."
                          className="min-h-[34px] w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  <div className="max-h-[200px] divide-y divide-slate-200/70 overflow-y-auto bg-white">
                    {filteredCatNomorChecklistRows.length === 0 ? (
                      <p className="px-3 py-4 text-center text-xs text-slate-500">
                        Tidak ada proposal yang cocok dengan pencarian.
                      </p>
                    ) : (
                      filteredCatNomorChecklistRows.map((row) => {
                        const checked = catNomorSelectedKeySet.has(row.key);
                        return (
                          <label
                            key={row.key}
                            className={`flex cursor-pointer items-center justify-between gap-2.5 px-3 py-2 text-xs transition-colors ${
                              checked ? 'bg-teal-50/60 hover:bg-teal-50' : 'hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-2.5">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleCatNomorProposalKey(row.key)}
                                className="h-4 w-4 shrink-0 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-semibold text-slate-900">
                                  {row.proposalName}
                                </p>
                                <p className="truncate text-[10px] text-slate-500">
                                  {[
                                    row.tahun ? `Tahun ${row.tahun}` : '',
                                    row.tipe ? `Proposal ${row.tipe}` : '',
                                    row.kecamatanCategory,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>
                              </div>
                            </div>
                            <span className="shrink-0 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10.5px] font-bold text-slate-700 tabular-nums">
                              {row.totalSlots} No.
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* Pratinjau Langsung: Mode 1 Proposal (Grid Kartu Besar) vs Multi-Proposal (Matriks) */}
              {availableCatNomorMatrix.rows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center">
                  <p className="text-xs font-semibold text-slate-700">
                    Belum ada data proposal pada filter terpilih
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Pilih tahun anggaran yang memiliki proposal &amp; KPM berstatus Diterima.
                  </p>
                </div>
              ) : catNomorMatrix.rows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50/70 px-4 py-7 text-center">
                  <p className="text-xs font-semibold text-amber-900">
                    Belum ada proposal yang dicentang
                  </p>
                  <p className="mt-1 text-[11px] text-amber-700">
                    Centang minimal 1 lokasi/proposal di daftar atas untuk melihat pratinjau dan mencetak PDF.
                  </p>
                </div>
              ) : catNomorMatrix.rows.length === 1 ? (
                (() => {
                  const singleRow = catNomorMatrix.rows[0];
                  return (
                    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-[#1E3A5F] px-3.5 py-2.5 text-white">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-100">
                              Format Full 1 Lembar (Besar)
                            </span>
                            <span className="text-[11px] text-blue-100">
                              {singleRow.tahun ? `Tahun ${singleRow.tahun}` : catNomorMatrix.yearLabel}
                              {singleRow.tipe ? ` · Proposal ${singleRow.tipe}` : ''}
                            </span>
                          </div>
                          <p className="mt-1 text-base font-bold tracking-tight text-white">
                            {singleRow.proposalName}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-lg bg-white/15 px-2.5 py-1 text-xs font-bold text-white tabular-nums">
                          {singleRow.totalSlots} Nomor · {catNomorMatrix.columns.length} Item
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2.5 p-3 sm:grid-cols-3 md:grid-cols-5 bg-slate-50/60">
                        {catNomorMatrix.columns.map((col) => {
                          const rangeText = singleRow.rangesByItem[col.code] || '—';
                          const unitCount = singleRow.countsByItem[col.code] || 0;
                          const hasItems = rangeText !== '—' && unitCount > 0;
                          return (
                            <div
                              key={col.code}
                              className={`flex flex-col overflow-hidden rounded-xl border ${
                                hasItems
                                  ? 'border-[#1E3A5F] bg-white shadow-xs'
                                  : 'border-slate-200 bg-slate-50/80'
                              }`}
                            >
                              <div
                                className={`px-2.5 py-1.5 ${
                                  hasItems
                                    ? 'bg-[#1E3A5F] text-white'
                                    : 'bg-slate-200/80 text-slate-600'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-xs font-extrabold tracking-wide">
                                    {col.code}
                                  </span>
                                  <span
                                    className={`text-[10px] font-bold tabular-nums ${
                                      hasItems ? 'text-blue-200' : 'text-slate-500'
                                    }`}
                                  >
                                    {hasItems ? `${unitCount} Unit` : 'Kosong'}
                                  </span>
                                </div>
                                <p
                                  className={`truncate text-[10px] ${
                                    hasItems ? 'text-blue-100' : 'text-slate-500'
                                  }`}
                                >
                                  {col.name || col.shortLabel}
                                </p>
                              </div>
                              <div className="flex min-h-[58px] flex-1 items-center justify-center px-2 py-2.5 text-center">
                                {hasItems ? (
                                  <span className="whitespace-pre-line text-lg font-extrabold leading-tight tracking-tight text-slate-900 tabular-nums">
                                    {rangeText}
                                  </span>
                                ) : (
                                  <span className="text-sm font-medium text-slate-400">—</span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()
              ) : (
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-[11px]">
                    <span className="font-bold text-slate-800">
                      Pratinjau Matriks Multi-Lokasi · {catNomorMatrix.yearLabel}
                    </span>
                    <span className="text-slate-500 tabular-nums">
                      {catNomorMatrix.totalProposals} Lokasi · {catNomorMatrix.columns.length} Item · {catNomorMatrix.totalSlots} Nomor
                    </span>
                  </div>
                  <div className="max-h-[340px] overflow-auto">
                    <table className="w-full border-collapse text-left text-[11px]">
                      <thead className="sticky top-0 z-10 bg-[#1E3A5F] text-white">
                        <tr>
                          <th rowSpan={2} className="w-9 border border-slate-600/60 px-1.5 py-2 text-center font-bold">
                            No.
                          </th>
                          <th rowSpan={2} className="min-w-[155px] border border-slate-600/60 px-2.5 py-2 text-center font-bold">
                            <span className="block">Lokasi</span>
                            <span className="block text-[9.5px] font-normal text-slate-200">
                              {catNomorMatrix.yearLabel === 'Semua Tahun'
                                ? 'Semua Tahun'
                                : `Tahun ${catNomorMatrix.yearLabel}`}
                            </span>
                          </th>
                          <th
                            colSpan={catNomorMatrix.columns.length}
                            className="border border-slate-600/60 px-2 py-1 text-center text-[10px] font-bold tracking-wider uppercase"
                          >
                            ITEM
                          </th>
                        </tr>
                        <tr>
                          {catNomorMatrix.columns.map((col) => (
                            <th
                              key={col.code}
                              className="min-w-[66px] border border-slate-600/60 px-1.5 py-1.5 text-center align-middle"
                            >
                              <span className="block text-[10.5px] font-bold leading-tight">
                                {col.code}
                              </span>
                              <span className="block text-[9px] font-normal text-blue-100 leading-tight">
                                {col.shortLabel}
                              </span>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 bg-white">
                        {catNomorMatrix.rows.map((row, idx) => (
                          <tr
                            key={row.key || `${row.proposalName}-${row.tahun}-${idx}`}
                            className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}
                          >
                            <td className="border-r border-slate-200 px-1.5 py-2 text-center font-mono font-bold text-slate-600 tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="border-r border-slate-200 px-2.5 py-2 font-semibold text-slate-900">
                              {row.proposalName}
                              {catNomorMatrix.yearLabel === 'Semua Tahun' && row.tahun ? (
                                <span className="ml-1 text-[10px] font-normal text-slate-400">
                                  ({row.tahun})
                                </span>
                              ) : null}
                            </td>
                            {catNomorMatrix.columns.map((col) => {
                              const rangeText = row.rangesByItem[col.code] || '—';
                              const isEmpty = rangeText === '—';
                              return (
                                <td
                                  key={col.code}
                                  className={`border-r border-slate-200 px-1.5 py-2 text-center whitespace-pre-line tabular-nums ${
                                    isEmpty
                                      ? 'font-normal text-slate-400'
                                      : 'font-bold text-slate-900'
                                  }`}
                                >
                                  {rangeText}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {catNomorFeedback && (
                <div
                  role="status"
                  className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                    catNomorFeedback.type === 'success'
                      ? 'border-teal-200 bg-teal-50 text-teal-900'
                      : 'border-rose-200 bg-rose-50 text-rose-900'
                  }`}
                >
                  {catNomorFeedback.type === 'success' ? (
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  )}
                  <p className="font-medium leading-snug">{catNomorFeedback.message}</p>
                </div>
              )}

              <button
                type="button"
                disabled={catNomorMatrix.rows.length === 0 || isGeneratingCatNomor}
                onClick={() => void handleDownloadCatNomorPdf()}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-teal-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
              >
                {isGeneratingCatNomor ? (
                  <>
                    <Loader2 className="h-4.5 w-4.5 animate-spin" />
                    <span>Menyiapkan PDF Cat Nomor Barang...</span>
                  </>
                ) : catNomorMatrix.rows.length === 0 ? (
                  <>
                    <Paintbrush className="h-4.5 w-4.5" />
                    <span>Centang Minimal 1 Proposal untuk Download</span>
                  </>
                ) : (
                  <>
                    <Paintbrush className="h-4.5 w-4.5" />
                    <span>
                      {catNomorMatrix.rows.length === 1
                        ? `Download Cat Nomor Barang (1 Proposal · Full Page ${catNomorOrientation === 'landscape' ? 'Landscape' : 'Portrait'} · ${catNomorPaperSize.toUpperCase()})`
                        : `Download Cat Nomor Barang (${catNomorMatrix.rows.length} Lokasi · ${catNomorOrientation === 'landscape' ? 'Landscape' : 'Portrait'} · ${catNomorPaperSize.toUpperCase()})`}
                    </span>
                  </>
                )}
              </button>

              <p className="text-center text-[11px] leading-relaxed text-slate-500">
                1 proposal = grid kartu besar 1 lembar penuh · 2+ proposal = tabel matriks multi-lokasi · Rentang nomor otomatis dari urutan slot proposal
              </p>
            </section>
          )}

          {/* Mode 8: Absensi Dinas Sosial (Daftar Hadir / Daftar Makan Minum + Absensi Kegiatan + Absen Arsip) */}
          {printMode === 'absensi' && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-5 md:p-6">
              <div className="flex items-baseline justify-between gap-3 border-b border-slate-100 pb-3.5">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Pengaturan Absensi Dinas Sosial (F4)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Daftar Hadir, Makan &amp; Minum, Absensi Kegiatan (DINSOS), atau Absen Arsip (DPRD Kalbar).
                  </p>
                </div>
                <span className="shrink-0 text-xs font-bold text-teal-800 tabular-nums">
                  {absensiMatchStats.totalProposals} Proposal
                </span>
              </div>

              {isStandaloneSource && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <p className="leading-snug">
                    Absensi hanya tersedia untuk sumber data Proposal (bukan Database/Arsip Standalone). Silakan pilih Tahun Anggaran di filter atas.
                  </p>
                </div>
              )}

              {/* 1. Pilih Tipe Format Absensi */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-800">
                  1. Pilih Jenis Format PDF Absensi
                </label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {(
                    [
                      {
                        id: 'daftar_hadir',
                        title: 'Absen Dinas · Daftar Hadir',
                        desc: 'Judul DAFTAR HADIR PESERTA · Tanpa blok Yang Menyerahkan',
                      },
                      {
                        id: 'makan_minum',
                        title: 'Absen Dinas · Makan & Minum',
                        desc: 'Judul DAFTAR MAKAN MINUM · Ada YANG MENYERAHKAN & NIP di akhir',
                      },
                      {
                        id: 'kegiatan',
                        title: 'Absensi Kegiatan (DINSOS)',
                        desc: 'Kop Dinas Sosial Kalbar + Tanggal, Hari & Pukul dari Jadwal',
                      },
                      {
                        id: 'arsip',
                        title: 'Absen Arsip (DPRD Kalbar)',
                        desc: 'Kop DPRD Kalbar · TTD, No. WA, Item, Stat, Ket · Footer ARSP',
                      },
                    ] as const
                  ).map((opt) => {
                    const active = absensiVariant === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setAbsensiVariant(opt.id);
                          setAbsensiFeedback(null);
                        }}
                        className={`rounded-xl border px-3 py-2.5 text-left transition-all ${
                          active
                            ? 'border-teal-700 bg-teal-50/90 text-teal-950 ring-1 ring-teal-700/20'
                            : 'border-slate-200 bg-slate-50/50 text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <p className="text-xs font-bold leading-snug">{opt.title}</p>
                        <p className="mt-0.5 text-[10px] leading-snug text-slate-500">
                          {opt.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {absensiVariant === 'daftar_hadir' || absensiVariant === 'makan_minum' ? (
                <div className="space-y-3">
                  {/* Pratinjau Struktur Absen Dinas */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-700">
                        Pratinjau Format ({absensiVariant === 'makan_minum' ? 'Daftar Makan & Minum' : 'Daftar Hadir'})
                      </span>
                      <span className="rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 border border-slate-200">
                        F4 Portrait · 216 × 330 mm{absensiVariant === 'makan_minum' ? ' · Auto s/d No. 70' : ''}
                      </span>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-white p-3 text-slate-900 space-y-2.5">
                      <p className="text-center text-[10.5px] font-bold leading-snug uppercase">
                        {absensiVariant === 'makan_minum'
                          ? 'DAFTAR MAKAN MINUM PESERTA PENERIMA BANTUAN PERALATAN KERJA DI'
                          : 'DAFTAR HADIR PESERTA PENERIMA BANTUAN PERALATAN KERJA DI'}{' '}
                        {absensiMatchStats.firstPreview?.dinasLocation || 'LOKASI PROPOSAL'}
                      </p>

                      <div className="overflow-hidden rounded border border-slate-800 text-[9.5px]">
                        <div className="grid grid-cols-[26px_1fr_76px_1fr_74px] divide-x divide-slate-800 border-b border-slate-800 bg-slate-50 font-bold text-center py-1">
                          <span>NO</span>
                          <span>NAMA</span>
                          <span>NIK</span>
                          <span>ALAMAT</span>
                          <span>TANDA TANGAN</span>
                        </div>
                        <div className="grid grid-cols-[26px_1fr_76px_1fr_74px] divide-x divide-slate-800 text-slate-500 py-1.5">
                          <span className="text-center tabular-nums">1</span>
                          <span className="px-1.5 truncate">NAMA PENERIMA</span>
                          <span className="px-1 text-center tabular-nums">617103...</span>
                          <span className="px-1.5 truncate">JL. / RT RW / KEL / KEC</span>
                          <span className="text-center">&nbsp;</span>
                        </div>
                      </div>

                      {absensiVariant === 'makan_minum' && (
                        <div className="flex justify-end pt-1 pr-3">
                          <div className="text-left text-[10px] leading-snug">
                            <p>YANG MENYERAHKAN,</p>
                            <p className="mt-5 font-bold">
                              {absensiHandoverName.trim()
                                ? `( ${absensiHandoverName.trim()} )`
                                : '( .............................. )'}
                            </p>
                            <p>
                              {absensiHandoverNip.trim()
                                ? `NIP. ${normalizePejabatNipNumber(absensiHandoverNip.trim())}`
                                : 'NIP.'}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Pengaturan Baris Kosong Tambahan & Yang Menyerahkan (khusus Makan & Minum) */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                        Baris Kosong Tambahan
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={30}
                        value={absensiExtraBlankRows}
                        onChange={(e) => setAbsensiExtraBlankRows(e.target.value)}
                        className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-800 focus:border-teal-600 focus:outline-none tabular-nums"
                      />
                      <p className="mt-1 text-[10px] text-slate-500">
                        {absensiVariant === 'makan_minum'
                          ? 'Khusus Makan & Minum otomatis menambah baris kosong s/d No. 70 (isi jika butuh >70).'
                          : 'Tambah nomor urut kosong di akhir tabel (cth: 4 baris ekstra = 67–70)'}
                      </p>
                    </div>

                    {absensiVariant === 'makan_minum' && (
                      <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50/50 p-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="text-[11px] font-bold text-slate-800">
                            Penandatangan YANG MENYERAHKAN (Opsional)
                          </label>
                          {pejabatList.length > 0 && (
                            <select
                              value=""
                              onChange={(e) => {
                                const found = pejabatList.find((p) => p.id === e.target.value);
                                if (found) {
                                  setAbsensiHandoverName(found.nama);
                                  setAbsensiHandoverNip(found.nip || '');
                                }
                              }}
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 focus:border-teal-600 focus:outline-none"
                            >
                              <option value="">Isi dari Data Pejabat...</option>
                              {pejabatList.map((pj) => (
                                <option key={pj.id} value={pj.id}>
                                  {pj.nama}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <input
                            type="text"
                            value={absensiHandoverName}
                            onChange={(e) => setAbsensiHandoverName(e.target.value)}
                            placeholder="Nama (kosongkan agar garis kosong)"
                            className="min-h-[36px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 focus:border-teal-600 focus:outline-none"
                          />
                          <input
                            type="text"
                            value={absensiHandoverNip}
                            onChange={(e) => setAbsensiHandoverNip(e.target.value)}
                            placeholder="NIP (kosongkan agar cetak NIP.)"
                            className="min-h-[36px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 focus:border-teal-600 focus:outline-none"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {/* Pilihan Buku Jadwal */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-slate-800">
                        2. Pilih Buku Jadwal ({absensiVariant === 'arsip' ? 'Sumber Tanggal, Hari, Pukul & Lokasi' : 'Sumber Tanggal, Hari & Pukul'})
                      </label>
                      <span className="text-[11px] font-semibold text-teal-700 tabular-nums">
                        {absensiMatchStats.matchedCount}/{absensiMatchStats.totalProposals} proposal cocok jadwal
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {effectiveScheduleBooks.map((book) => {
                        const active = absensiBookId === book.id;
                        const countInBook = absensiTargetProposals.filter((prop) =>
                          Boolean(
                            resolveScheduleForProposalInBook(
                              prop.namaProposal,
                              prop.tahun,
                              schedules,
                              book.id,
                              effectiveScheduleBooks,
                              scheduleBookMap
                            )
                          )
                        ).length;
                        return (
                          <button
                            key={book.id}
                            type="button"
                            onClick={() => {
                              setAbsensiBookId(book.id);
                              setAbsensiFeedback(null);
                            }}
                            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-all ${
                              active
                                ? 'border-teal-700 bg-teal-50/90 text-teal-950 ring-1 ring-teal-700/20'
                                : 'border-slate-200 bg-slate-50/50 text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold">{book.title}</p>
                              {book.subtitle && (
                                <p className="truncate text-[10px] text-slate-500">{book.subtitle}</p>
                              )}
                            </div>
                            <span
                              className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                                countInBook > 0
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-slate-200/80 text-slate-600'
                              }`}
                            >
                              {countInBook} cocok
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Preview Mini Kop & Metadata Absensi */}
                  {absensiMatchStats.firstPreview && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-700">
                          Pratinjau Kepala Dokumen (Proposal Pertama)
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            absensiMatchStats.firstPreview.hasSchedule
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {absensiMatchStats.firstPreview.hasSchedule
                            ? 'Jadwal Terisi Otomatis'
                            : 'Belum Ada Jadwal di Buku Ini'}
                        </span>
                      </div>
                      {absensiVariant === 'arsip' ? (
                        <div className="rounded-lg border border-slate-200 bg-white p-3 text-slate-900 space-y-2.5">
                          <div className="text-center leading-tight pb-1">
                            <p className="text-[10.5px] font-bold tracking-wide">
                              DEWAN PERWAKILAN RAKYAT DAERAH
                            </p>
                            <p className="text-[10.5px] font-bold tracking-wide">
                              PROVINSI KALIMANTAN BARAT
                            </p>
                          </div>
                          <div className="flex items-center gap-3 pt-0.5">
                            <div className="flex h-16 w-13 shrink-0 items-center justify-center rounded border border-slate-100 bg-slate-50 p-1">
                              <img
                                src={DEFAULT_DPRD_LOGO_URL}
                                alt="Logo DPRD Provinsi Kalimantan Barat"
                                className="max-h-full max-w-full object-contain"
                              />
                            </div>
                            <div className="min-w-0 flex-1 border-t border-b border-slate-800 divide-y divide-slate-800 text-[10px]">
                              <div className="grid grid-cols-[96px_10px_1fr] py-0.5">
                                <span>Tanggal</span>
                                <span>:</span>
                                <span className="truncate font-medium">
                                  {absensiMatchStats.firstPreview.tanggal || '—'}
                                </span>
                              </div>
                              <div className="grid grid-cols-[96px_10px_1fr] py-0.5">
                                <span>Hari</span>
                                <span>:</span>
                                <span className="truncate font-medium">
                                  {absensiMatchStats.firstPreview.hari || '—'}
                                </span>
                              </div>
                              <div className="grid grid-cols-[96px_10px_1fr] py-0.5">
                                <span>Pukul</span>
                                <span>:</span>
                                <span className="truncate font-medium">
                                  {absensiMatchStats.firstPreview.pukul || '—'}
                                </span>
                              </div>
                              <div className="grid grid-cols-[96px_10px_1fr] py-0.5">
                                <span>Judul Kegiatan</span>
                                <span>:</span>
                                <span className="truncate font-semibold">
                                  {absensiMatchStats.firstPreview.proposalName}
                                </span>
                              </div>
                              <div className="grid grid-cols-[96px_10px_1fr] py-0.5">
                                <span>Lokasi Pembagian</span>
                                <span>:</span>
                                <span className="truncate font-medium">
                                  {absensiMatchStats.firstPreview.arsipLocation || '—'}
                                </span>
                              </div>
                              <div className="grid grid-cols-[96px_10px_1fr] py-0.5">
                                <span>&nbsp;</span>
                                <span>:</span>
                                <span>&nbsp;</span>
                              </div>
                            </div>
                          </div>

                          <div className="overflow-hidden rounded border border-slate-800 text-[9px]">
                            <div className="grid grid-cols-[24px_1fr_70px_68px_36px_30px_30px] divide-x divide-slate-800 border-b border-slate-800 bg-white font-bold text-center py-1">
                              <span>No.</span>
                              <span>Nama</span>
                              <span>Tanda Tangan</span>
                              <span>No. Whatsapp</span>
                              <span>Item</span>
                              <span>Stat</span>
                              <span>Ket</span>
                            </div>
                            <div className="grid grid-cols-[24px_1fr_70px_68px_36px_30px_30px] divide-x divide-slate-800 text-slate-600 py-1">
                              <span className="text-center tabular-nums">01</span>
                              <span className="px-1 truncate">NAMA PENERIMA</span>
                              <span>&nbsp;</span>
                              <span className="px-1 text-center truncate tabular-nums">0812-xxxx</span>
                              <span className="text-center font-medium">KPR</span>
                              <span>&nbsp;</span>
                              <span>&nbsp;</span>
                            </div>
                          </div>

                          <div className="text-center text-[9.5px] leading-tight text-slate-700 pt-0.5">
                            <p className="tracking-widest font-semibold">
                              - - - - - - - - - - A R S P - - - - - - - - - -
                            </p>
                            <p className="font-bold">
                              DPRD PROVINSI KALIMANTAN BARAT {absensiMatchStats.firstPreview.arsipFooterYear}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-lg border border-slate-200 bg-white p-3 text-slate-900">
                          <div className="text-center leading-tight pb-2">
                            <p className="text-[10px] tracking-wide">
                              PEMERINTAH PROVINSI KALIMANTAN BARAT
                            </p>
                            <p className="text-xs font-extrabold tracking-wide">DINAS SOSIAL</p>
                          </div>
                          <div className="flex items-center gap-3 pt-1">
                            <div className="flex h-14 w-12 shrink-0 items-center justify-center rounded border border-slate-100 bg-slate-50 p-1">
                              <img
                                src={(bastTemplate?.kopLogoDataUrl || '').trim() || DEFAULT_KOP_LOGO_URL}
                                alt="Logo Provinsi Kalimantan Barat"
                                className="max-h-full max-w-full object-contain"
                              />
                            </div>
                            <div className="min-w-0 flex-1 border-t border-b border-slate-800 divide-y divide-slate-800 text-[10.5px]">
                              <div className="grid grid-cols-[88px_10px_1fr] py-0.5">
                                <span>Tanggal</span>
                                <span>:</span>
                                <span className="truncate font-medium">
                                  {absensiMatchStats.firstPreview.tanggal || '—'}
                                </span>
                              </div>
                              <div className="grid grid-cols-[88px_10px_1fr] py-0.5">
                                <span>Hari</span>
                                <span>:</span>
                                <span className="truncate font-medium">
                                  {absensiMatchStats.firstPreview.hari || '—'}
                                </span>
                              </div>
                              <div className="grid grid-cols-[88px_10px_1fr] py-0.5">
                                <span>Pukul</span>
                                <span>:</span>
                                <span className="truncate font-medium">
                                  {absensiMatchStats.firstPreview.pukul || '—'}
                                </span>
                              </div>
                              <div className="grid grid-cols-[88px_10px_1fr] py-0.5">
                                <span>Lokasi Kegiatan</span>
                                <span>:</span>
                                <span className="truncate font-semibold">
                                  {absensiMatchStats.firstPreview.proposalName}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Isian Cadangan Opsional bila Proposal Belum Punya Jadwal */}
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-3 space-y-2">
                    <p className="text-[11px] font-bold text-slate-700">
                      Isian Cadangan Opsional (Dipakai hanya jika proposal belum punya jadwal di buku terpilih)
                    </p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-[10.5px] font-semibold text-slate-600">
                          Tanggal Cadangan
                        </label>
                        <input
                          type="text"
                          value={absensiFallbackTanggal}
                          onChange={(e) => setAbsensiFallbackTanggal(e.target.value)}
                          placeholder="Kosongkan agar garis kosong"
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-teal-600 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10.5px] font-semibold text-slate-600">
                          Hari Cadangan
                        </label>
                        <input
                          type="text"
                          value={absensiFallbackHari}
                          onChange={(e) => setAbsensiFallbackHari(e.target.value)}
                          placeholder="cth: Senin"
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-teal-600 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10.5px] font-semibold text-slate-600">
                          Pukul Cadangan
                        </label>
                        <input
                          type="text"
                          value={absensiFallbackPukul}
                          onChange={(e) => setAbsensiFallbackPukul(e.target.value)}
                          placeholder="cth: 09:00 WIB"
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-teal-600 focus:outline-none"
                        />
                      </div>
                    </div>

                    {absensiVariant === 'arsip' && (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 pt-1">
                        <div>
                          <label className="mb-1 block text-[10.5px] font-semibold text-slate-600">
                            Lokasi Pembagian Cadangan
                          </label>
                          <input
                            type="text"
                            value={absensiFallbackLokasiPembagian}
                            onChange={(e) => setAbsensiFallbackLokasiPembagian(e.target.value)}
                            placeholder="Otomatis dari Lokasi Jadwal"
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-teal-600 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[10.5px] font-semibold text-slate-600">
                            Tahun Footer ARSP
                          </label>
                          <input
                            type="text"
                            value={absensiArsipFooterYear}
                            onChange={(e) => setAbsensiArsipFooterYear(e.target.value)}
                            placeholder="Otomatis tahun proposal"
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-teal-600 focus:outline-none tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[10.5px] font-semibold text-slate-600">
                            Baris Kosong Tambahan
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={30}
                            value={absensiExtraBlankRows}
                            onChange={(e) => setAbsensiExtraBlankRows(e.target.value)}
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-teal-600 focus:outline-none tabular-nums"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}

              {absensiFeedback && (
                <div
                  role="status"
                  className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                    absensiFeedback.type === 'success'
                      ? 'border-teal-200 bg-teal-50 text-teal-900'
                      : 'border-rose-200 bg-rose-50 text-rose-900'
                  }`}
                >
                  {absensiFeedback.type === 'success' ? (
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  )}
                  <p className="font-medium leading-snug">{absensiFeedback.message}</p>
                </div>
              )}

              <button
                type="button"
                disabled={absensiTargetProposals.length === 0 || isGeneratingAbsensi}
                onClick={() => void handleDownloadAbsensiPdf()}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-teal-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
              >
                {isGeneratingAbsensi ? (
                  <>
                    <Loader2 className="h-4.5 w-4.5 animate-spin" />
                    <span>Menyiapkan PDF Absensi...</span>
                  </>
                ) : (
                  <>
                    <ClipboardCheck className="h-4.5 w-4.5" />
                    <span>
                      {absensiVariant === 'daftar_hadir'
                        ? `Download Daftar Hadir (${absensiMatchStats.totalProposals} Proposal · F4)`
                        : absensiVariant === 'makan_minum'
                          ? `Download Daftar Makan & Minum (${absensiMatchStats.totalProposals} Proposal · F4)`
                          : absensiVariant === 'arsip'
                            ? `Download Absen Arsip (${absensiMatchStats.totalProposals} Proposal · F4)`
                            : `Download Absensi Kegiatan (${absensiMatchStats.totalProposals} Proposal · F4)`}
                    </span>
                  </>
                )}
              </button>

              <p className="text-center text-[11px] leading-relaxed text-slate-500">
                Tiap proposal mulai di halaman baru · Nomor urut mengikuti slot proposal &amp; baris kosong · Ukuran kertas F4 Portrait
              </p>
            </section>
          )}
              </div>
            </div>
          )}
        </div>
        </>
      )}

      {/* Pop-up Pilihan Tahun / Sumber Data */}
      <SelectionPickerModal
        isOpen={isTahunModalOpen}
        title="Pilih Tahun / Sumber Data"
        options={[
          {
            value: 'all',
            label: 'Semua (Tahun, Database & Arsip)',
            subtitle: 'Gabungkan seluruh tahun anggaran, Database KPM & Arsip Ditolak',
          },
          {
            value: 'database_arsip',
            label: 'Database & Arsip (Ditolak)',
            subtitle: `Gabungkan Database KPM & Arsip Berkas Ditolak (${databaseRecordCount + arsipRecordCount} KPM)`,
          },
          {
            value: 'database',
            label: 'Database KPM',
            subtitle: `Hanya data di Database KPM / status Menunggu (${databaseRecordCount} KPM)`,
          },
          {
            value: 'arsip',
            label: 'Arsip (Ditolak)',
            subtitle: `Hanya berkas KPM berstatus Ditolak (${arsipRecordCount} KPM)`,
          },
          ...yearOptions.map(
            (yr): SelectionPickerOption => ({
              value: yr,
              label: `Tahun ${yr}`,
            })
          ),
        ]}
        selectedValue={selectedTahun}
        onClose={() => setIsTahunModalOpen(false)}
        onSelect={handleSelectTahun}
      />

      {/* Pop-up Pilihan Proposal (Terkelompok per Kecamatan) */}
      <SelectionPickerModal
        isOpen={isProposalModalOpen}
        title="Pilih Proposal"
        options={[
          {
            value: 'all',
            label:
              selectedProposalTipe === 'all'
                ? 'Semua Proposal'
                : `Semua Proposal ${selectedProposalTipe}`,
            group: 'Pilihan Umum',
            subtitle:
              selectedProposalTipe === 'all'
                ? 'Gabungkan semua proposal yang cocok'
                : `Gabungkan semua proposal tipe ${selectedProposalTipe}`,
          },
          ...availableProposalItems.map(
            (item): SelectionPickerOption => ({
              value: item.name,
              label: item.name,
              group: item.kecamatanGroup,
              subtitle: item.tipe ? `Proposal ${item.tipe}` : undefined,
            })
          ),
        ]}
        selectedValue={selectedProposal}
        onClose={() => setIsProposalModalOpen(false)}
        onSelect={handleSelectProposal}
        searchable
        searchPlaceholder="Pencarian..."
      />

      {/* Pop-up Pilihan Pengelola */}
      <SelectionPickerModal
        isOpen={isPengelolaModalOpen}
        title="Pilih Pengelola"
        options={[
          {
            value: 'all',
            label: 'Semua Pengelola',
            subtitle: `${recordsBeforePengelola.length} KPM tersedia`,
          },
          ...pengelolaOptions.map(
            (p): SelectionPickerOption => ({
              value: p.name,
              label: p.name,
              subtitle: `${p.count} KPM sesuai filter`,
            })
          ),
        ]}
        selectedValue={selectedPengelola}
        onClose={() => setIsPengelolaModalOpen(false)}
        onSelect={(val) => {
          setSelectedPengelola(val);
          setSelectedPengelolaChecklistKeys(null);
          setSelectedKelurahanChecklistKeys(null);
          setPengelolaChecklistQuery('');
          setKelurahanChecklistQuery('');
          setPdfFeedback(null);
          setSubItemFeedback(null);
          setKuponFeedback(null);
          setBastFeedback(null);
          setSptjmFeedback(null);
          setDinsosFeedback(null);
        }}
        searchable
        searchPlaceholder="Pencarian..."
      />
    </div>
  );
}
