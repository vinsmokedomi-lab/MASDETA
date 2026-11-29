import { ChangeEvent, DragEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Layers,
  ListOrdered,
  Loader2,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ItemBantuan,
  KpmRecord,
  ProposalRecord,
  ProposalSlotMap,
  WilayahKabKota,
} from '../types/kpm';
import {
  EXCLUDE_CATEGORY_META,
  ExcludeCategory,
  ExcludeParseResult,
  ExcludeReconciledRow,
  buildExcludeWhatsAppSummary,
  exportExcludeResultToXlsx,
  parseExcludeFileLocally,
  reconcileExcludeWithRecords,
} from '../utils/troubleshootingExcludeParser';

interface TroubleshootingExcludePanelProps {
  records: KpmRecord[];
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  wilayahList: WilayahKabKota[];
  proposalSlotMap?: ProposalSlotMap;
  onOpenProposalDetail?: (proposalId: string) => void;
}

type ExcludeFilterTab =
  | 'all'
  | 'exclude_all'
  | 'exclude_judol'
  | 'exclude_other'
  | 'aman'
  | 'masdeta_alert';

type ExcludeSortMode = 'original' | 'desil';

interface ExcludeWorkspaceCache {
  fileName: string;
  fileSize: number;
  parsedSource: ExcludeParseResult | null;
  selectedProposalId: string;
  filterTab: ExcludeFilterTab;
  desilFilter: string;
  sortMode: ExcludeSortMode;
  searchQuery: string;
}

let moduleExcludeWorkspaceCache: ExcludeWorkspaceCache = {
  fileName: '',
  fileSize: 0,
  parsedSource: null,
  selectedProposalId: '',
  filterTab: 'all',
  desilFilter: 'all',
  sortMode: 'original',
  searchQuery: '',
};

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isSupportedExcludeFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return (
    lower.endsWith('.pdf') ||
    lower.endsWith('.xlsx') ||
    lower.endsWith('.xls') ||
    lower.endsWith('.csv') ||
    file.type === 'application/pdf'
  );
}

function getCategoryStyle(category: ExcludeCategory): {
  badgeClass: string;
  rowBgClass: string;
  shortLabel: string;
} {
  switch (category) {
    case 'exclude_judol':
      return {
        badgeClass: 'border-rose-300 bg-rose-100 text-rose-800',
        rowBgClass: 'bg-rose-50/75 hover:bg-rose-50',
        shortLabel: 'JUDI ONLINE',
      };
    case 'exclude_peruntukan':
      return {
        badgeClass: 'border-orange-300 bg-orange-100 text-orange-900',
        rowBgClass: 'bg-orange-50/60 hover:bg-orange-50',
        shortLabel: 'TIDAK SESUAI PERUNTUKAN',
      };
    case 'exclude_listrik':
      return {
        badgeClass: 'border-amber-300 bg-amber-100 text-amber-900',
        rowBgClass: 'bg-amber-50/60 hover:bg-amber-50',
        shortLabel: 'DAYA LISTRIK > 2200',
      };
    case 'exclude_burekol':
      return {
        badgeClass: 'border-amber-300 bg-amber-100 text-amber-900',
        rowBgClass: 'bg-amber-50/60 hover:bg-amber-50',
        shortLabel: 'GAGAL BUREKOL',
      };
    case 'exclude_lainnya':
      return {
        badgeClass: 'border-rose-200 bg-rose-50 text-rose-800',
        rowBgClass: 'bg-rose-50/50 hover:bg-rose-50',
        shortLabel: 'EXCLUDE',
      };
    default:
      return {
        badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
        rowBgClass: 'bg-white hover:bg-slate-50/80',
        shortLabel: 'AMAN',
      };
  }
}

export function TroubleshootingExcludePanel({
  records,
  proposals,
  items,
  wilayahList,
  proposalSlotMap = {},
  onOpenProposalDetail,
}: TroubleshootingExcludePanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fileName, setFileName] = useState<string>(moduleExcludeWorkspaceCache.fileName);
  const [fileSize, setFileSize] = useState<number>(moduleExcludeWorkspaceCache.fileSize);
  const [parsedSource, setParsedSource] = useState<ExcludeParseResult | null>(
    moduleExcludeWorkspaceCache.parsedSource
  );
  const [selectedProposalId, setSelectedProposalId] = useState<string>(
    moduleExcludeWorkspaceCache.selectedProposalId
  );
  const [filterTab, setFilterTab] = useState<ExcludeFilterTab>(
    moduleExcludeWorkspaceCache.filterTab
  );
  const [desilFilter, setDesilFilter] = useState<string>(moduleExcludeWorkspaceCache.desilFilter);
  const [sortMode, setSortMode] = useState<ExcludeSortMode>(moduleExcludeWorkspaceCache.sortMode);
  const [searchQuery, setSearchQuery] = useState<string>(moduleExcludeWorkspaceCache.searchQuery);

  const [isDragging, setIsDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [copiedWa, setCopiedWa] = useState(false);
  const [exportingPdfMode, setExportingPdfMode] = useState<'all' | 'exclude_only' | null>(null);

  // Simpan state ke cache modul agar tidak hilang saat berpindah tab Cek BAST <-> Cek Exclude
  useEffect(() => {
    moduleExcludeWorkspaceCache = {
      fileName,
      fileSize,
      parsedSource,
      selectedProposalId,
      filterTab,
      desilFilter,
      sortMode,
      searchQuery,
    };
  }, [
    fileName,
    fileSize,
    parsedSource,
    selectedProposalId,
    filterTab,
    desilFilter,
    sortMode,
    searchQuery,
  ]);

  const proposalOptions = useMemo(() => {
    return [...proposals]
      .sort((a, b) => {
        const yCmp = (b.tahun || '').localeCompare(a.tahun || '');
        if (yCmp !== 0) return yCmp;
        return a.namaProposal.localeCompare(b.namaProposal, 'id');
      })
      .map((proposal) => {
        const kpmCount = records.filter(
          (r) =>
            r.validasi === 'accepted' &&
            (r.proposalId
              ? r.proposalId === proposal.id
              : r.proposal === proposal.namaProposal && r.tahun === proposal.tahun)
        ).length;
        return { proposal, kpmCount };
      });
  }, [proposals, records]);

  // Otomatis cocokkan judul dokumen Dinas ke proposal MASDETA jika user belum memilih proposal
  const tryAutoSelectProposal = (title: string) => {
    if (!title || selectedProposalId) return;
    const normTitle = title.toUpperCase().replace(/[^A-Z0-9\s]/g, ' ');
    const found = proposalOptions.find(({ proposal }) => {
      const pName = proposal.namaProposal.toUpperCase().replace(/[^A-Z0-9\s]/g, ' ').trim();
      return pName.length >= 6 && normTitle.includes(pName);
    });
    if (found) {
      setSelectedProposalId(found.proposal.id);
    }
  };

  const processFile = async (file: File) => {
    if (!isSupportedExcludeFile(file)) {
      setErrorMessage(
        `Format "${file.name}" tidak didukung. Unggah file PDF digital (.pdf) atau Excel (.xlsx / .xls / .csv) dari Dinas.`
      );
      return;
    }

    setParsing(true);
    setErrorMessage(null);
    setNoticeMessage(null);
    try {
      const parsed = await parseExcludeFileLocally(file);
      setFileName(file.name);
      setFileSize(file.size);
      setParsedSource(parsed);
      setFilterTab('all');
      setDesilFilter('all');
      setSearchQuery('');
      tryAutoSelectProposal(parsed.documentTitle);
      setNoticeMessage(
        `Berhasil membaca ${parsed.rows.length} baris KPM secara presisi (${
          parsed.sourceFormat === 'excel'
            ? 'Sel Spreadsheet Langsung'
            : parsed.parseMethod === 'pdf_grid'
              ? 'Garis Tabel PDF'
              : 'Koordinat NIK PDF'
        }, 100% tanpa AI).`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membaca file daftar Exclude.';
      setErrorMessage(msg);
    } finally {
      setParsing(false);
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      void processFile(file);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processFile(file);
    }
  };

  const handleReset = () => {
    setFileName('');
    setFileSize(0);
    setParsedSource(null);
    setFilterTab('all');
    setDesilFilter('all');
    setSearchQuery('');
    setErrorMessage(null);
    setNoticeMessage(null);
  };

  const reconciled = useMemo(() => {
    if (!parsedSource) return null;
    return reconcileExcludeWithRecords({
      source: parsedSource,
      records,
      proposals,
      items,
      wilayahList,
      proposalSlotMap,
      targetProposalId: selectedProposalId || null,
    });
  }, [parsedSource, records, proposals, items, wilayahList, proposalSlotMap, selectedProposalId]);

  const availableDesils = useMemo(() => {
    if (!reconciled) return [];
    const keys = Object.keys(reconciled.summary.desilCounts);
    return keys.sort((a, b) => {
      const na = Number(a);
      const nb = Number(b);
      if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
      if (Number.isFinite(na)) return -1;
      if (Number.isFinite(nb)) return 1;
      return a.localeCompare(b);
    });
  }, [reconciled]);

  const masdetaAlertCount = useMemo(() => {
    if (!reconciled) return 0;
    return reconciled.rows.filter(
      (r) => r.isDangerActiveOrReceived || r.isCleanButMissingOrRejected
    ).length;
  }, [reconciled]);

  const otherExcludeCount = useMemo(() => {
    if (!reconciled) return 0;
    return reconciled.summary.totalExclude - reconciled.summary.byCategory.exclude_judol;
  }, [reconciled]);

  const displayedRows = useMemo(() => {
    if (!reconciled) return [];
    const q = searchQuery.trim().toLowerCase();
    const filtered = reconciled.rows.filter((r) => {
      if (filterTab === 'exclude_all' && !r.isExclude) return false;
      if (filterTab === 'exclude_judol' && r.category !== 'exclude_judol') return false;
      if (filterTab === 'exclude_other' && (!r.isExclude || r.category === 'exclude_judol')) {
        return false;
      }
      if (filterTab === 'aman' && r.isExclude) return false;
      if (
        filterTab === 'masdeta_alert' &&
        !r.isDangerActiveOrReceived &&
        !r.isCleanButMissingOrRejected
      ) {
        return false;
      }
      if (desilFilter !== 'all' && (r.desil || '-') !== desilFilter) return false;
      if (!q) return true;
      return (
        r.noText.toLowerCase().includes(q) ||
        r.nama.toLowerCase().includes(q) ||
        r.nik.toLowerCase().includes(q) ||
        r.alamat.toLowerCase().includes(q) ||
        r.keteranganBansos.toLowerCase().includes(q) ||
        (r.matched?.record.pengelola || '').toLowerCase().includes(q) ||
        (r.matched?.proposalName || '').toLowerCase().includes(q)
      );
    });

    const sorted = [...filtered];
    if (sortMode === 'desil') {
      const rank = (d: string) => {
        const n = Number(d);
        return Number.isFinite(n) && n > 0 ? n : 999;
      };
      sorted.sort((a, b) => {
        const da = rank(a.desil);
        const db = rank(b.desil);
        if (da !== db) return da - db;
        return a.no - b.no;
      });
    } else {
      sorted.sort((a, b) => a.no - b.no);
    }
    return sorted;
  }, [reconciled, filterTab, desilFilter, sortMode, searchQuery]);

  // Susun item tampilan (disisipkan header grup Desil saat mode Urut per Desil aktif)
  const displayEntries = useMemo(() => {
    const out: Array<
      | { kind: 'group'; key: string; label: string; total: number; excludeCount: number }
      | { kind: 'row'; row: ExcludeReconciledRow }
    > = [];
    if (sortMode === 'desil') {
      let lastKey = '__INIT__';
      for (const row of displayedRows) {
        const dKey = row.desil && row.desil !== '-' ? row.desil : '-';
        if (dKey !== lastKey) {
          const groupRows = displayedRows.filter(
            (x) => (x.desil && x.desil !== '-' ? x.desil : '-') === dKey
          );
          out.push({
            kind: 'group',
            key: `desil-${dKey}`,
            label: dKey === '-' ? 'DESIL TIDAK TERCATAT' : `DESIL ${dKey}`,
            total: groupRows.length,
            excludeCount: groupRows.filter((x) => x.isExclude).length,
          });
          lastKey = dKey;
        }
        out.push({ kind: 'row', row });
      }
    } else {
      for (const row of displayedRows) {
        out.push({ kind: 'row', row });
      }
    }
    return out;
  }, [displayedRows, sortMode]);

  const handleCopyWhatsApp = async () => {
    if (!reconciled) return;
    const text = buildExcludeWhatsAppSummary(reconciled);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedWa(true);
      window.setTimeout(() => setCopiedWa(false), 2400);
    } catch {
      setErrorMessage('Gagal menyalin ringkasan ke clipboard perangkat.');
    }
  };

  const handleExportExcel = () => {
    if (!reconciled) return;
    try {
      const saved = exportExcludeResultToXlsx(reconciled);
      setNoticeMessage(
        `File Excel "${saved}" berhasil diunduh (3 sheet: Semua Data, Exclude & Judol, Aman).`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal membuat file Excel.');
    }
  };

  const handleExportPdf = async (pdfFilterMode: 'all' | 'exclude_only') => {
    if (!reconciled || exportingPdfMode) return;
    setExportingPdfMode(pdfFilterMode);
    setErrorMessage(null);
    try {
      const { exportExcludeVerificationPdf } = await import('../utils/pdfExporter');
      const res = await exportExcludeVerificationPdf({
        result: reconciled,
        sortMode,
        filterMode: pdfFilterMode,
        includeMasdetaColumn: Boolean(selectedProposalId || reconciled.summary.matchedInMasdeta > 0),
      });
      setNoticeMessage(
        res.openedNative
          ? `PDF "${res.savedFileName}" berhasil dibuat (${res.count} baris).`
          : `PDF "${res.savedFileName}" berhasil diunduh (${res.count} baris · ${
              sortMode === 'desil' ? 'Urut per Desil' : 'Urutan Asli'
            }).`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal membuat file PDF Cek Exclude.');
    } finally {
      setExportingPdfMode(null);
    }
  };

  const renderMasdetaStatusCell = (row: ExcludeReconciledRow) => {
    if (!row.matched) {
      return <span className="text-[11px] text-slate-400">Belum ada di MASDETA</span>;
    }
    const { matched } = row;
    const rec = matched.record;
    return (
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          {matched.slotNumber ? (
            <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-800 tabular-nums">
              Slot {String(matched.slotNumber).padStart(2, '0')}
            </span>
          ) : null}
          {rec.item ? (
            <span className="inline-flex items-center rounded-md border border-teal-200 bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold text-teal-800">
              {rec.item}
            </span>
          ) : null}
          {rec.validasi === 'rejected' && (
            <span className="inline-flex items-center rounded-md border border-slate-300 bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
              Ditolak
            </span>
          )}
          {rec.validasi === 'pending' && (
            <span className="inline-flex items-center rounded-md border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-700">
              Database
            </span>
          )}
        </div>

        <p className="text-[11px] leading-snug text-slate-600">
          {matched.proposalName !== '-' ? matched.proposalName : 'Tanpa Proposal'}
          {rec.pengelola ? ` · ${rec.pengelola}` : ''}
        </p>

        {row.isDangerActiveOrReceived && (
          <div className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
            <AlertTriangle className="h-3 w-3 shrink-0" />
            <span>
              {matched.hasReceivedGoods
                ? 'BAHAYA: Exclude Tapi Sudah Hadir/Foto!'
                : 'Masih Aktif di Proposal'}
            </span>
          </div>
        )}

        {row.isCleanButMissingOrRejected && (
          <div className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
            <AlertCircle className="h-3 w-3 shrink-0" />
            <span>
              {rec.validasi === 'rejected'
                ? 'Cek Ulang: Aman Tapi Ditolak'
                : 'Cek Ulang: Aman Tapi Di Luar Proposal'}
            </span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* PANEL INPUT DOKUMEN EXCLUDE (100% DETERMINISTIK TANPA AI) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 md:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-700">
              <ShieldAlert className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900">
                  Cek Exclude / Judi Online &amp; Keterangan Bansos
                </h2>
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                  <ShieldCheck className="h-3 w-3" />
                  100% Tanpa AI · Anti-Geser Baris
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Membaca langsung koordinat NIK &amp; sel tabel asli Dinas (PDF digital atau Excel)
                agar status Judol / Exclude tidak pernah tertukar antar KPM
              </p>
            </div>
          </div>

          {parsedSource && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Cek File Baru</span>
            </button>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* KOTAK 1: UPLOAD FILE EXCLUDE DINAS */}
          <div className="flex flex-col rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
                  Dokumen Dinas · Sumber Asli
                </span>
                <h3 className="text-sm font-bold text-slate-900">
                  File Daftar Exclude / Keterangan Bansos
                </h3>
              </div>
              <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                .PDF / .XLSX / .XLS / .CSV
              </span>
            </div>

            <div className="mt-3 flex-1">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.xlsx,.xls,.csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                className="hidden"
                onChange={handleFileInputChange}
              />

              {parsedSource ? (
                <div className="flex h-full min-h-[126px] flex-col justify-between rounded-xl border border-teal-200 bg-white p-3.5">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                      {parsedSource.sourceFormat === 'excel' ? (
                        <FileSpreadsheet className="h-5 w-5" />
                      ) : (
                        <FileCheck2 className="h-5 w-5" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-slate-900">
                        {fileName || parsedSource.documentTitle}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                        {parsedSource.rows.length} baris KPM · {parsedSource.totalPages} halaman
                        {fileSize > 0 ? ` · ${formatFileSize(fileSize)}` : ''}
                      </p>
                      <p className="mt-1 truncate text-[11px] font-medium text-teal-700">
                        Judul: {parsedSource.documentTitle}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleReset}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label="Hapus file Exclude"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                    <span className="text-[11px] font-medium text-emerald-700">
                      Terverifikasi presisi (0% AI)
                    </span>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-xs font-semibold text-teal-700 hover:underline"
                    >
                      Ganti File
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => !parsing && fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (!parsing && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={`flex min-h-[126px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-5 text-center transition-colors ${
                    isDragging
                      ? 'border-teal-600 bg-teal-50/70'
                      : 'border-slate-300 bg-white hover:border-teal-500 hover:bg-teal-50/30'
                  }`}
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-700">
                    {parsing ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                      <Upload className="h-5 w-5" />
                    )}
                  </div>
                  <p className="mt-2.5 text-xs font-bold text-slate-800">
                    {parsing
                      ? 'Membaca koordinat tabel secara presisi...'
                      : 'Klik atau seret File PDF / Excel Exclude dari Dinas'}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Otomatis memisahkan Judi Online, Tidak Sesuai Peruntukan, Daya Listrik &gt; 2200,
                    Gagal Burekol, dan KPM Aman
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* KOTAK 2: AUDIT SILANG DENGAN PROPOSAL MASDETA */}
          <div className="flex flex-col rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-teal-700">
                  Audit Silang · Opsional
                </span>
                <h3 className="text-sm font-bold text-slate-900">
                  Cocokkan dengan Proposal MASDETA
                </h3>
              </div>
              <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                Cek NIK Otomatis
              </span>
            </div>

            <div className="mt-3 flex min-h-[126px] flex-1 flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5">
              <div>
                <label
                  htmlFor="exclude-target-proposal"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Target Proposal (untuk mendeteksi Exclude yang masih aktif / sudah terima barang)
                </label>
                <select
                  id="exclude-target-proposal"
                  value={selectedProposalId}
                  onChange={(e) => setSelectedProposalId(e.target.value)}
                  className="mt-1.5 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                >
                  <option value="">
                    Semua Data MASDETA (Otomatis cari di seluruh proposal &amp; arsip)
                  </option>
                  {proposalOptions.map(({ proposal, kpmCount }) => (
                    <option key={proposal.id} value={proposal.id}>
                      {proposal.tahun} · {proposal.namaProposal} ({kpmCount} KPM)
                    </option>
                  ))}
                </select>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                <span>
                  Otomatis menandai KPM Judol/Exclude yang masih aktif atau sudah terima barang, serta
                  KPM Aman yang terlanjur ditolak.
                </span>
                {selectedProposalId && onOpenProposalDetail && (
                  <button
                    type="button"
                    onClick={() => onOpenProposalDetail(selectedProposalId)}
                    className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
                  >
                    <span>Buka Proposal</span>
                    <ArrowRight className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {errorMessage && (
          <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <p className="leading-relaxed">{errorMessage}</p>
          </div>
        )}

        {noticeMessage && (
          <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <p className="leading-relaxed">{noticeMessage}</p>
          </div>
        )}

        {parsedSource && parsedSource.warnings.length > 0 && (
          <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div className="space-y-0.5">
              {parsedSource.warnings.map((w, idx) => (
                <p key={idx}>{w}</p>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* HASIL VERIFIKASI & AUDIT */}
      {reconciled && (
        <>
          {/* 4-COLUMN KPI SUMMARY STRIP */}
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Total Data Dinas
              </p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
                {reconciled.summary.totalRows}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                {reconciled.summary.matchedInMasdeta} ditemukan di MASDETA
              </p>
            </div>

            <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
                Terdeteksi Judi Online
              </p>
              <p className="mt-1 text-2xl font-extrabold text-rose-700 tabular-nums">
                {reconciled.summary.byCategory.exclude_judol}
              </p>
              <p className="mt-1 text-[11px] font-medium text-rose-800">
                Total semua Exclude: {reconciled.summary.totalExclude} KPM
              </p>
            </div>

            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                Aman / Bersih
              </p>
              <p className="mt-1 text-2xl font-extrabold text-emerald-700 tabular-nums">
                {reconciled.summary.totalAman}
              </p>
              <p className="mt-1 text-[11px] text-emerald-800">
                Tidak terdeteksi Exclude maupun Judol
              </p>
            </div>

            <div
              className={`rounded-2xl border p-4 ${
                reconciled.summary.excludeAlreadyReceived > 0 ||
                reconciled.summary.excludeStillInProposal > 0
                  ? 'border-rose-300 bg-rose-50/80'
                  : reconciled.summary.cleanButRejectedOrOutside > 0
                    ? 'border-amber-300 bg-amber-50/70'
                    : 'border-slate-200 bg-white'
              }`}
            >
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Audit Silang MASDETA
              </p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
                {masdetaAlertCount}
              </p>
              <p className="mt-1 text-[11px] text-slate-600">
                {reconciled.summary.excludeStillInProposal} Exclude aktif ·{' '}
                {reconciled.summary.cleanButRejectedOrOutside} Aman keluar/ditolak
              </p>
            </div>
          </section>

          {/* RINCIAN KATEGORI EXCLUDE */}
          {reconciled.summary.totalExclude > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Rincian Status Exclude ({reconciled.summary.totalExclude} KPM)
                </h3>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {(
                    [
                      'exclude_judol',
                      'exclude_peruntukan',
                      'exclude_listrik',
                      'exclude_burekol',
                      'exclude_lainnya',
                    ] as ExcludeCategory[]
                  ).map((cat) => {
                    const count = reconciled.summary.byCategory[cat];
                    if (count <= 0) return null;
                    const style = getCategoryStyle(cat);
                    return (
                      <span
                        key={cat}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${style.badgeClass}`}
                      >
                        <span>{EXCLUDE_CATEGORY_META[cat].shortLabel}</span>
                        <span className="tabular-nums">{count}</span>
                      </span>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* BANNER PERINGATAN AUDIT MASDETA (JIKA ADA SALAH BAGI / SALAH TOLAK) */}
          {(reconciled.summary.excludeAlreadyReceived > 0 ||
            reconciled.summary.excludeStillInProposal > 0 ||
            reconciled.summary.cleanButRejectedOrOutside > 0) && (
            <section className="rounded-2xl border-2 border-rose-300 bg-rose-50/90 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white">
                    <AlertTriangle className="h-5 w-5" />
                  </div>
                  <div className="space-y-1 text-xs">
                    <h3 className="text-sm font-bold text-rose-950">
                      Temuan Audit Silang dengan MASDETA ({masdetaAlertCount} KPM Perlu Tindakan)
                    </h3>
                    {reconciled.summary.excludeAlreadyReceived > 0 && (
                      <p className="font-semibold text-rose-800">
                        • {reconciled.summary.excludeAlreadyReceived} KPM berstatus EXCLUDE/JUDOL
                        tercatat SUDAH HADIR atau sudah memiliki foto penerima barang!
                      </p>
                    )}
                    {reconciled.summary.excludeStillInProposal > 0 && (
                      <p className="text-rose-900">
                        • {reconciled.summary.excludeStillInProposal} KPM berstatus EXCLUDE/JUDOL
                        masih berada di daftar aktif proposal.
                      </p>
                    )}
                    {reconciled.summary.cleanButRejectedOrOutside > 0 && (
                      <p className="text-amber-950">
                        • {reconciled.summary.cleanButRejectedOrOutside} KPM yang sebenarnya AMAN /
                        BERSIH tercatat berstatus Ditolak atau di luar proposal target — cek ulang
                        jangan sampai salah dikeluarkan.
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setFilterTab('masdeta_alert')}
                  className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-rose-700 px-3.5 text-xs font-bold text-white transition-colors hover:bg-rose-800"
                >
                  <span>Tampilkan {masdetaAlertCount} Temuan</span>
                </button>
              </div>
            </section>
          )}

          {/* TOOLBAR EKSPOR, URUTAN, & FILTER */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            {/* Baris 1: Pengaturan Urutan & Tombol Download */}
            <div className="flex flex-col gap-3 border-b border-slate-100 pb-3.5 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-500">Urutan Tabel &amp; PDF:</span>
                <div className="inline-flex rounded-xl bg-slate-100 p-0.5">
                  <button
                    type="button"
                    onClick={() => setSortMode('original')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      sortMode === 'original'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ListOrdered className="h-3.5 w-3.5 text-teal-700" />
                    <span>Urutan Asli ({reconciled.summary.totalRows})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSortMode('desil')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      sortMode === 'desil'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Layers className="h-3.5 w-3.5 text-teal-700" />
                    <span>Kelompokkan per Desil</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyWhatsApp()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                >
                  {copiedWa ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-slate-500" />
                  )}
                  <span>{copiedWa ? 'Tersalin!' : 'Salin Ringkasan WA'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportExcel}
                  className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>Excel (.xlsx)</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleExportPdf('exclude_only')}
                  disabled={Boolean(exportingPdfMode) || reconciled.summary.totalExclude === 0}
                  className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-rose-300 bg-rose-50 px-3 text-xs font-semibold text-rose-800 transition-colors hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {exportingPdfMode === 'exclude_only' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileText className="h-3.5 w-3.5" />
                  )}
                  <span>PDF Khusus Exclude</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleExportPdf('all')}
                  disabled={Boolean(exportingPdfMode)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-teal-700 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {exportingPdfMode === 'all' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {sortMode === 'desil' ? 'Download PDF Per Desil' : 'Download PDF Lengkap'}
                  </span>
                </button>
              </div>
            </div>

            {/* Baris 2: Tab Filter + Dropdown Desil + Search */}
            <div className="mt-3.5 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { key: 'all', label: `Semua (${reconciled.summary.totalRows})` },
                    { key: 'exclude_all', label: `Semua Exclude (${reconciled.summary.totalExclude})` },
                    {
                      key: 'exclude_judol',
                      label: `Judi Online (${reconciled.summary.byCategory.exclude_judol})`,
                    },
                    { key: 'exclude_other', label: `Exclude Lainnya (${otherExcludeCount})` },
                    { key: 'aman', label: `Aman / Bersih (${reconciled.summary.totalAman})` },
                    ...(masdetaAlertCount > 0
                      ? [{ key: 'masdeta_alert' as const, label: `Perhatian MASDETA (${masdetaAlertCount})` }]
                      : []),
                  ] as Array<{ key: ExcludeFilterTab; label: string }>
                ).map((tab) => {
                  const active = filterTab === tab.key;
                  const isAlertTab = tab.key === 'exclude_judol' || tab.key === 'masdeta_alert';
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setFilterTab(tab.key)}
                      className={`min-h-[34px] rounded-xl border px-3 text-xs font-semibold transition-colors ${
                        active
                          ? isAlertTab
                            ? 'border-rose-700 bg-rose-700 text-white'
                            : 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {availableDesils.length > 1 && (
                  <select
                    value={desilFilter}
                    onChange={(e) => setDesilFilter(e.target.value)}
                    aria-label="Filter Desil"
                    className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 focus:border-teal-700 focus:outline-none"
                  >
                    <option value="all">Semua Desil</option>
                    {availableDesils.map((d) => (
                      <option key={d} value={d}>
                        {d === '-' ? 'Tanpa Desil' : `Desil ${d}`} (
                        {reconciled.summary.desilCounts[d]})
                      </option>
                    ))}
                  </select>
                )}

                <div className="relative min-w-[220px] flex-1 sm:w-64 sm:flex-none">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama, NIK, atau ket bansos..."
                    className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                  />
                </div>
              </div>
            </div>

            {/* TABEL VERIFIKASI (DESKTOP) */}
            <div className="mt-4 hidden overflow-x-auto rounded-xl border border-slate-200 md:block">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-800 text-[11px] font-bold uppercase tracking-wider text-white">
                    <th className="w-14 px-3 py-2.5 text-center">No</th>
                    <th className="min-w-[180px] px-3 py-2.5">Nama &amp; NIK</th>
                    <th className="min-w-[210px] px-3 py-2.5">Alamat</th>
                    <th className="w-16 px-2.5 py-2.5 text-center">Desil</th>
                    <th className="min-w-[140px] px-3 py-2.5">Status Verifikasi</th>
                    <th className="min-w-[210px] px-3 py-2.5">Keterangan Bansos (Asli Dinas)</th>
                    <th className="min-w-[190px] px-3 py-2.5">Status di MASDETA</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {displayEntries.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-500">
                        Tidak ada baris KPM yang cocok dengan filter pencarian saat ini.
                      </td>
                    </tr>
                  ) : (
                    displayEntries.map((entry) => {
                      if (entry.kind === 'group') {
                        return (
                          <tr key={entry.key} className="bg-slate-100">
                            <td
                              colSpan={7}
                              className="px-3 py-2 text-xs font-extrabold tracking-wide text-slate-800"
                            >
                              {entry.label}{' '}
                              <span className="ml-2 font-semibold text-slate-500">
                                ({entry.total} KPM · {entry.excludeCount} Exclude)
                              </span>
                            </td>
                          </tr>
                        );
                      }

                      const row = entry.row;
                      const style = getCategoryStyle(row.category);
                      return (
                        <tr key={row.rowKey} className={`transition-colors ${style.rowBgClass}`}>
                          <td className="px-3 py-2.5 text-center font-bold text-slate-700 tabular-nums">
                            {row.noText}
                          </td>
                          <td className="px-3 py-2.5">
                            <p className="font-bold text-slate-900">{row.nama}</p>
                            <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                              {row.nik || '-'}
                            </p>
                          </td>
                          <td className="px-3 py-2.5 text-[11px] leading-relaxed text-slate-600">
                            {row.alamat || '-'}
                          </td>
                          <td className="px-2.5 py-2.5 text-center font-bold text-slate-800 tabular-nums">
                            {row.desil || '-'}
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-extrabold ${style.badgeClass}`}
                            >
                              {style.shortLabel}
                            </span>
                          </td>
                          <td
                            className={`px-3 py-2.5 text-[11px] leading-relaxed ${
                              row.category === 'exclude_judol'
                                ? 'font-bold text-rose-800'
                                : row.isExclude
                                  ? 'font-bold text-orange-900'
                                  : row.keteranganBansos !== '-'
                                    ? 'font-semibold text-emerald-800'
                                    : 'text-slate-400'
                            }`}
                          >
                            {row.keteranganBansos}
                          </td>
                          <td className="px-3 py-2.5">{renderMasdetaStatusCell(row)}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* KARTU VERIFIKASI (MOBILE) */}
            <div className="mt-4 space-y-2.5 md:hidden">
              {displayEntries.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-8 text-center text-xs text-slate-500">
                  Tidak ada baris KPM yang cocok dengan filter pencarian saat ini.
                </div>
              ) : (
                displayEntries.map((entry) => {
                  if (entry.kind === 'group') {
                    return (
                      <div
                        key={entry.key}
                        className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-extrabold text-slate-800"
                      >
                        {entry.label}{' '}
                        <span className="font-semibold text-slate-500">
                          ({entry.total} KPM · {entry.excludeCount} Exclude)
                        </span>
                      </div>
                    );
                  }
                  const row = entry.row;
                  const style = getCategoryStyle(row.category);
                  return (
                    <div
                      key={row.rowKey}
                      className={`rounded-xl border p-3 ${
                        row.category === 'exclude_judol'
                          ? 'border-rose-300 bg-rose-50/70'
                          : row.isExclude
                            ? 'border-orange-200 bg-orange-50/50'
                            : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 tabular-nums">
                              No.{row.noText}
                            </span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 tabular-nums">
                              Desil {row.desil}
                            </span>
                          </div>
                          <p className="mt-1 text-sm font-bold text-slate-900">{row.nama}</p>
                          <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                            {row.nik || '-'}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-extrabold ${style.badgeClass}`}
                        >
                          {style.shortLabel}
                        </span>
                      </div>

                      <div className="mt-2 border-t border-slate-200/70 pt-2 text-[11px]">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Keterangan Bansos (Asli Dinas)
                        </p>
                        <p
                          className={`mt-0.5 ${
                            row.category === 'exclude_judol'
                              ? 'font-bold text-rose-800'
                              : row.isExclude
                                ? 'font-bold text-orange-900'
                                : 'font-semibold text-emerald-800'
                          }`}
                        >
                          {row.keteranganBansos}
                        </p>
                      </div>

                      {row.alamat && (
                        <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                          {row.alamat}
                        </p>
                      )}

                      <div className="mt-2 border-t border-slate-200/70 pt-2">
                        {renderMasdetaStatusCell(row)}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
