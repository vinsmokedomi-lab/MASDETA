import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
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
  hasRenderableMedia,
  resolveProposalSlotStateForGroup,
} from '../utils/imageProcessor';
import {
  DEFAULT_LAPORAN_KOP,
  LaporanClosingPlacement,
  LaporanKpmLabelFormat,
  LaporanKopConfig,
  buildLaporanDokumentasiPages,
  exportLaporanDokumentasiPortraitPdf,
  formatLaporanKpmHeaderParts,
  resolveDefaultLaporanLocationMeta,
} from '../utils/pdfExporter';
import { useIsDesktopWeb } from '../utils/platform';
import { useOfflineStatus } from '../contexts/OfflineContext';
import { DriveImage } from './DriveImage';
import {
  ProposalIntermezzoAlbumEditor,
  ProposalProgramSelector,
  normalizeProposalReportAlbum,
} from './ProposalIntermezzoAlbumEditor';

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
  const [selectedProposalId, setSelectedProposalId] = useState<string>('');

  const filteredProposals = useMemo(() => {
    return proposals
      .filter((p) => {
        if (filterYear && p.tahun !== filterYear) return false;
        if (filterTipe !== 'all' && p.tipe !== filterTipe) return false;
        return true;
      })
      .sort((a, b) => a.namaProposal.localeCompare(b.namaProposal, 'id'));
  }, [proposals, filterYear, filterTipe]);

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

  // Hitung ringkasan foto per proposal untuk label dropdown
  const photoCountByProposalId = useMemo(() => {
    const map = new Map<string, { total: number; withPhoto: number }>();
    filteredProposals.forEach((p) => {
      const matched = records.filter((r) => doesRecordBelongToProposal(r, p));
      const withPhoto = matched.filter(
        (r) => r.documents.penerima && hasRenderableMedia(r.documents.penerima)
      ).length;
      map.set(p.id, { total: matched.length, withPhoto });
    });
    return map;
  }, [filteredProposals, records]);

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

  // Opsi susunan halaman
  const [includePage1, setIncludePage1] = useState(true);
  const [includePage2, setIncludePage2] = useState(true);
  const [includeClosing, setIncludeClosing] = useState(true);
  const [closingPlacement, setClosingPlacement] =
    useState<LaporanClosingPlacement>('fill_last_page');
  const [showIntermezzoCaption, setShowIntermezzoCaption] = useState(false);
  const [includeMissingKpmPhoto, setIncludeMissingKpmPhoto] = useState(true);
  const [kpmLabelFormat, setKpmLabelFormat] = useState<LaporanKpmLabelFormat>('number_name');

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

  const handleProgramChange = (nextProgram: string) => {
    setProgramName(nextProgram);
    if (activeProposal && canEditAlbum) {
      onSaveProposalReportMeta?.(activeProposal.id, {
        namaProgram: nextProgram.trim() || DEFAULT_PROPOSAL_PROGRAM_NAME,
      });
    }
  };

  const handleExportPdf = async () => {
    if (!activeProposal || reportPages.length === 0 || isExporting) return;
    setIsExporting(true);
    setExportFeedback(null);
    setExportProgress({ done: 0, total: 1 });
    try {
      const result = await exportLaporanDokumentasiPortraitPdf({
        proposal: activeProposal,
        pages: reportPages,
        programName: programName.trim() || DEFAULT_PROPOSAL_PROGRAM_NAME,
        lokasiName: lokasiOverride.trim() || defaultLocationMeta.lokasi,
        kecamatanKota: kecKotaOverride.trim() || defaultLocationMeta.kecamatanKota,
        tahun: activeProposal.tahun || filterYear,
        kopConfig,
        kpmLabelFormat,
        showIntermezzoCaption,
        onProgress: (done, total) => setExportProgress({ done, total }),
      });
      setExportFeedback({
        type: 'success',
        message: `PDF "${result.savedFileName}" berhasil dibuat (${result.pageCount} halaman F4 Portrait, ${result.photoLoadedCount} foto dimuat).`,
      });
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

  const activePreviewPage = reportPages[previewPageIndex] || null;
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
              disabled={!activeProposal || reportPages.length === 0 || isExporting}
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
                  <span>Download PDF F4</span>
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

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* KOLOM KIRI: Pengaturan Sumber, Identitas, Album Intermezzo & Susunan */}
          <div className="space-y-4 lg:col-span-5">
            {/* 01. Sumber Proposal */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900">01. Pilih Proposal</h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  {filteredProposals.length} proposal
                </span>
              </div>

              <div className="mt-3.5 space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                            className={`min-h-[34px] rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                              active
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {t === 'all' ? 'Semua' : t}
                          </button>
                        );
                      })}
                    </div>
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
                      <option value="">Tidak ada proposal pada tahun ini</option>
                    ) : (
                      filteredProposals.map((p) => {
                        const stats = photoCountByProposalId.get(p.id);
                        const suffix = stats
                          ? ` — ${stats.withPhoto}/${stats.total} Foto Penerima`
                          : '';
                        return (
                          <option key={p.id} value={p.id}>
                            {p.namaProposal} ({p.tipe}){suffix}
                          </option>
                        );
                      })
                    )}
                  </select>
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
                  F4 Portrait (215 × 330 mm) · Margin Atas/Bawah 1,5 cm · Kanan 1,5 cm · Kiri 2 cm
                </p>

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
                          className={`min-h-[34px] rounded-lg px-2 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                            kpmLabelFormat === opt.key
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </section>
            )}
          </div>

          {/* KOLOM KANAN: Ringkasan Kesiapan + Live Pratinjau Kertas F4 Portrait + Tombol Cetak */}
          <div className="space-y-4 lg:sticky lg:top-20 lg:col-span-7">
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
                <section className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="grid grid-cols-2 divide-y divide-slate-100 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                    <div className="pb-2.5 sm:pb-0 sm:pr-4">
                      <p className="text-[11px] font-medium text-slate-500">Total Halaman</p>
                      <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
                        {reportPages.length} Hal
                      </p>
                    </div>
                    <div className="pb-2.5 sm:px-4 sm:pb-0">
                      <p className="text-[11px] font-medium text-slate-500">Intermezzo Pembuka</p>
                      <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
                        {intermezzoOpeningCount}
                        <span className="text-xs font-normal text-slate-400"> / 8 foto</span>
                      </p>
                    </div>
                    <div className="pt-2.5 sm:px-4 sm:pt-0">
                      <p className="text-[11px] font-medium text-slate-500">Foto Penerima KPM</p>
                      <p className="mt-0.5 text-lg font-bold text-teal-700 tabular-nums">
                        {kpmStats.withPhotoCount}
                        <span className="text-xs font-normal text-slate-400">
                          {' '}
                          / {kpmStats.totalKpm}
                        </span>
                      </p>
                    </div>
                    <div className="pt-2.5 sm:pl-4 sm:pt-0">
                      <p className="text-[11px] font-medium text-slate-500">Foto Penutup</p>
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

                {/* Pratinjau Langsung Lembar F4 Portrait */}
                <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                  {/* Toolbar Navigasi Halaman */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900">
                        Pratinjau Kertas F4 Portrait
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {activePreviewPage
                          ? `Halaman ${activePreviewPage.pageNumber} dari ${reportPages.length} · ${activePreviewPage.label}`
                          : 'Belum ada halaman yang ditampilkan'}
                      </p>
                    </div>

                    {reportPages.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {/* Quick Jump */}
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
                      </div>
                    )}
                  </div>

                  {/* Area Meja Kertas F4 Portrait */}
                  <div className="bg-slate-100/90 p-3 sm:p-6">
                    {!activePreviewPage ? (
                      <div className="mx-auto flex aspect-[215/330] max-w-[560px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center">
                        <ImageIcon className="h-9 w-9 text-slate-300" />
                        <p className="mt-2.5 text-sm font-semibold text-slate-700">
                          Belum Ada Foto Untuk Dicetak
                        </p>
                        <p className="mt-1 max-w-xs text-xs text-slate-500">
                          Unggah foto intermezzo di panel kiri atau lengkapi Foto Penerima pada data KPM proposal ini.
                        </p>
                      </div>
                    ) : (
                      <div className="mx-auto max-w-[580px]">
                        {/* Lembar Kertas F4 Proporsional (215x330 mm) dengan Margin Asli:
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
                                  return (
                                    <div
                                      key={cell.id}
                                      className={`flex h-full w-full flex-col overflow-hidden p-1.5 sm:p-2 ${borderClasses}`}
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
                                        <DriveImage
                                          doc={cell.photo.file}
                                          alt={cell.caption || activePreviewPage.label}
                                          className="max-h-full max-w-full object-contain"
                                        />
                                      </button>
                                      {showIntermezzoCaption && cell.caption?.trim() && (
                                        <p className="mt-1 shrink-0 truncate text-center text-[7px] text-black sm:text-[9px]">
                                          {cell.caption}
                                        </p>
                                      )}
                                    </div>
                                  );
                                }

                                // cell.kind === 'kpm'
                                const { prefix, suffix } = formatLaporanKpmHeaderParts(
                                  cell.slotNumber,
                                  cell.record.nama,
                                  cell.itemCode,
                                  kpmLabelFormat
                                );

                                return (
                                  <div
                                    key={cell.id}
                                    className={`flex h-full w-full flex-col overflow-hidden p-1.5 sm:p-2 ${borderClasses}`}
                                  >
                                    <p className="mb-1 shrink-0 truncate text-center text-[7px] leading-tight text-black sm:text-[9.5px]">
                                      <span className="font-bold">{prefix}</span>
                                      <span>{suffix}</span>
                                    </p>

                                    {cell.file ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onPreviewDocument(
                                            cell.file!,
                                            `${prefix}${suffix}`
                                          )
                                        }
                                        className="flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-white"
                                      >
                                        <DriveImage
                                          doc={cell.file}
                                          alt={`${prefix}${suffix}`}
                                          className="max-h-full max-w-full object-contain"
                                        />
                                      </button>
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
                              {/* Row 1: PROGRAM | LOKASI */}
                              <div className="grid grid-cols-2 border-b border-black text-[6.5px] font-bold sm:text-[8.5px]">
                                <div className="flex items-center justify-center border-r border-black px-1">
                                  PROGRAM
                                </div>
                                <div className="flex items-center justify-center px-1">
                                  LOKASI
                                </div>
                              </div>

                              {/* Row 2: Value PROGRAM | Value LOKASI */}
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

                              {/* Row 3: KECAMATAN / KOTA | TAHUN | HALAMAN */}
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

                              {/* Row 4: Value KECAMATAN / KOTA | TAHUN | HALAMAN */}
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
                          Skala pratinjau F4 Portrait · Margin kiri 2 cm disiapkan untuk jilid dokumen
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Footer Cetak & Progress Bar */}
                  <div className="border-t border-slate-200 bg-white px-4 py-3.5">
                    {isExporting && exportProgress && (
                      <div className="mb-3">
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
                      disabled={!activeProposal || reportPages.length === 0 || isExporting}
                      onClick={() => void handleExportPdf()}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-teal-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
                    >
                      {isExporting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Sedang Menyusun PDF F4 Portrait...</span>
                        </>
                      ) : (
                        <>
                          <Download className="h-4 w-4" />
                          <span className="tabular-nums">
                            Download PDF Laporan ({reportPages.length} Halaman · F4 Portrait)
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
    </div>
  );
}
