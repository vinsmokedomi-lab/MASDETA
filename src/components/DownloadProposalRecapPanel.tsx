import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  FileText,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import { INITIAL_WILAYAH_LIST, TAHUN_OPTIONS } from '../data/kpmOptions';
import {
  KpmRecord,
  ProposalRecord,
  ProposalReportMetaMap,
  ProposalTipe,
  ReportTemplateConfig,
  ScheduleBook,
  ScheduleEventItem,
  WilayahKabKota,
} from '../types/kpm';
import {
  resolveProposalKecamatanCategory,
  sortKecamatanCategoryNames,
} from '../utils/imageProcessor';
import {
  ProposalRecapStatusFilter,
  buildProposalRecapDataset,
  exportProposalRecapToPdf,
  exportProposalRecapToXlsx,
} from '../utils/proposalRecapExporter';
import { FilterSelect, SegmentedTabs } from './FormControls';
import { useIsDesktopWeb } from '../utils/platform';

interface DownloadProposalRecapPanelProps {
  proposals: ProposalRecord[];
  records: KpmRecord[];
  wilayahList?: WilayahKabKota[];
  schedules?: ScheduleEventItem[];
  scheduleBooks?: ScheduleBook[];
  scheduleBookMap?: Record<string, string>;
  proposalReportMetaMap?: ProposalReportMetaMap;
  reportTemplate?: ReportTemplateConfig;
}

export function DownloadProposalRecapPanel({
  proposals,
  records,
  wilayahList = INITIAL_WILAYAH_LIST,
  schedules = [],
  scheduleBooks,
  scheduleBookMap = {},
  proposalReportMetaMap = {},
  reportTemplate,
}: DownloadProposalRecapPanelProps) {
  const isDesktopWeb = useIsDesktopWeb();
  const yearOptions = useMemo(() => {
    const set = new Set<string>(TAHUN_OPTIONS);
    proposals.forEach((p) => {
      if (p.tahun) set.add(p.tahun);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [proposals]);

  const defaultYear = useMemo(() => {
    if (yearOptions.includes('2026')) return '2026';
    return yearOptions[0] || '2026';
  }, [yearOptions]);

  const [selectedTahun, setSelectedTahun] = useState<string>(() => defaultYear);
  const [selectedTipe, setSelectedTipe] = useState<'all' | ProposalTipe>('all');
  const [selectedKecamatan, setSelectedKecamatan] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<ProposalRecapStatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [busyFormat, setBusyFormat] = useState<'pdf' | 'xlsx' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const scopedProposalsBeforeKec = useMemo(() => {
    return proposals.filter((p) => {
      if (selectedTahun !== 'all' && p.tahun !== selectedTahun) return false;
      if (selectedTipe !== 'all' && p.tipe !== selectedTipe) return false;
      return true;
    });
  }, [proposals, selectedTahun, selectedTipe]);

  const kecamatanOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of scopedProposalsBeforeKec) {
      set.add(
        resolveProposalKecamatanCategory(p.namaProposal, proposals, p.tahun, wilayahList)
      );
    }
    return Array.from(set).sort(sortKecamatanCategoryNames);
  }, [scopedProposalsBeforeKec, proposals, wilayahList]);

  const scopedProposals = useMemo(() => {
    if (selectedKecamatan === 'all') return scopedProposalsBeforeKec;
    return scopedProposalsBeforeKec.filter(
      (p) =>
        resolveProposalKecamatanCategory(p.namaProposal, proposals, p.tahun, wilayahList) ===
        selectedKecamatan
    );
  }, [scopedProposalsBeforeKec, selectedKecamatan, proposals, wilayahList]);

  const dataset = useMemo(
    () =>
      buildProposalRecapDataset({
        proposals: scopedProposals,
        allProposals: proposals,
        records,
        wilayahList,
        schedules,
        scheduleBooks,
        scheduleBookMap,
        proposalReportMetaMap,
        statusFilter,
        formatTimestamps: true,
      }),
    [
      scopedProposals,
      proposals,
      records,
      wilayahList,
      schedules,
      scheduleBooks,
      scheduleBookMap,
      proposalReportMetaMap,
      statusFilter,
    ]
  );

  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return dataset.filteredRows;
    return dataset.filteredRows.filter(
      (row) =>
        row.namaProposal.toLowerCase().includes(q) ||
        row.kecamatanCategory.toLowerCase().includes(q) ||
        row.statusLabel.toLowerCase().includes(q) ||
        row.executionLabel.toLowerCase().includes(q)
    );
  }, [dataset.filteredRows, searchQuery]);

  const tahunLabel =
    selectedTahun === 'all' ? 'Semua Tahun Anggaran' : `Tahun ${selectedTahun}`;

  const subtitleParts = [
    selectedTahun === 'all' ? 'Semua Tahun Anggaran' : `Tahun Anggaran ${selectedTahun}`,
    selectedTipe === 'all' ? 'Semua Tipe' : `Tipe ${selectedTipe}`,
    selectedKecamatan !== 'all' ? selectedKecamatan : '',
  ].filter(Boolean);

  const buildFileName = () => {
    const statusSlug =
      statusFilter === 'complete_dinas'
        ? 'Lengkap_Dinas'
        : statusFilter === 'dinas_sent'
          ? 'Sudah_Dinas'
          : statusFilter === 'ready_dinas'
            ? 'Siap_Dinas'
            : statusFilter === 'incomplete'
              ? 'Belum_Dinas'
              : 'Semua';
    const yearSlug = selectedTahun === 'all' ? 'Semua_Tahun' : selectedTahun;
    const tipeSlug = selectedTipe === 'all' ? '' : `_${selectedTipe}`;
    return `Rekap_Kelengkapan_Proposal_${statusSlug}_${yearSlug}${tipeSlug}`;
  };

  const handleExport = async (format: 'pdf' | 'xlsx') => {
    if (dataset.filteredRows.length === 0 || busyFormat) return;
    setFeedback(null);
    setBusyFormat(format);
    try {
      const commonOpts = {
        proposals: scopedProposals,
        allProposals: proposals,
        records,
        wilayahList,
        schedules,
        scheduleBooks,
        scheduleBookMap,
        proposalReportMetaMap,
        statusFilter,
        tahunLabel,
        subtitle: subtitleParts.join(' · '),
        fileName: buildFileName(),
        reportTemplate,
      };
      const res =
        format === 'pdf'
          ? await exportProposalRecapToPdf(commonOpts)
          : await exportProposalRecapToXlsx(commonOpts);
      setFeedback({
        type: 'success',
        text: res.openedNative
          ? `${format === 'pdf' ? 'PDF F4' : 'Excel'} "${res.savedFileName}" (${res.count} proposal) berhasil dibuat dan dibuka.`
          : `${format === 'pdf' ? 'PDF F4' : 'Excel'} "${res.savedFileName}" (${res.count} proposal) berhasil diunduh.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal mengekspor rekap kelengkapan proposal.',
      });
    } finally {
      setBusyFormat(null);
    }
  };

  return (
    <div
      className={`space-y-5 ${
        isDesktopWeb ? 'lg:grid lg:grid-cols-12 lg:items-start lg:gap-6 lg:space-y-0' : ''
      }`}
    >
      {/* Kolom Kiri: Filter & Aksi Ekspor */}
      <div className={`space-y-4 ${isDesktopWeb ? 'lg:sticky lg:top-24 lg:col-span-4' : ''}`}>
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 md:p-5">
          <div className="flex items-baseline justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Filter Laporan Proposal</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Pantau proposal yang sudah lengkap berkas &amp; diserahkan ke Dinas.
              </p>
            </div>
            <span className="shrink-0 text-xs font-bold text-teal-800 tabular-nums">
              {dataset.filteredRows.length} Proposal
            </span>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Tahun Anggaran
              </label>
              <FilterSelect
                ariaLabel="Tahun Anggaran"
                value={selectedTahun}
                onChange={(val) => {
                  setSelectedTahun(val);
                  setSelectedKecamatan('all');
                }}
                className="mt-1.5 w-full"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    Tahun {y}
                  </option>
                ))}
                <option value="all">Semua Tahun</option>
              </FilterSelect>
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-700">Tipe Proposal</span>
              <div className="mt-1.5">
                <SegmentedTabs<'all' | ProposalTipe>
                  value={selectedTipe}
                  onChange={(val) => {
                    setSelectedTipe(val);
                    setSelectedKecamatan('all');
                  }}
                  tabs={[
                    { key: 'all', label: 'Semua' },
                    { key: 'Murni', label: 'Murni' },
                    { key: 'Perubahan', label: 'Perubahan' },
                  ]}
                />
              </div>
            </div>

            {kecamatanOptions.length > 1 && (
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Wilayah / Kecamatan
                </label>
                <FilterSelect
                  ariaLabel="Filter Kecamatan"
                  value={selectedKecamatan}
                  onChange={setSelectedKecamatan}
                  className="mt-1.5 w-full"
                >
                  <option value="all">Semua Wilayah ({kecamatanOptions.length})</option>
                  {kecamatanOptions.map((kec) => (
                    <option key={kec} value={kec}>
                      {kec}
                    </option>
                  ))}
                </FilterSelect>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Status Kelengkapan &amp; Dinas
              </label>
              <FilterSelect
                ariaLabel="Filter Status Proposal"
                value={statusFilter}
                onChange={(val) => setStatusFilter(val as ProposalRecapStatusFilter)}
                className="mt-1.5 w-full"
              >
                <option value="all">Semua Proposal ({dataset.totalProposals})</option>
                <option value="complete_dinas">
                  Lengkap 100% &amp; Sudah Dinas ({dataset.fullyCompleteAndDinasCount})
                </option>
                <option value="dinas_sent">
                  Sudah Diserahkan ke Dinas ({dataset.dinasSentCount})
                </option>
                <option value="ready_dinas">
                  Siap Diserahkan — 5/5 Belum Dinas ({dataset.readyForDinasCount})
                </option>
                <option value="incomplete">
                  Belum Diserahkan ke Dinas ({dataset.notDinasCount})
                </option>
              </FilterSelect>
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              disabled={dataset.filteredRows.length === 0 || busyFormat !== null}
              onClick={() => void handleExport('pdf')}
              className="inline-flex min-h-[44px] w-full min-w-0 items-center justify-center gap-2 overflow-hidden rounded-xl bg-teal-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 sm:text-sm"
            >
              {busyFormat === 'pdf' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Menyusun PDF F4 Landscape...</span>
                </>
              ) : (
                <>
                  <FileText className="h-4 w-4" />
                  <span className="tabular-nums">
                    Download PDF F4 ({dataset.filteredRows.length} Proposal)
                  </span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={dataset.filteredRows.length === 0 || busyFormat !== null}
              onClick={() => void handleExport('xlsx')}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
            >
              {busyFormat === 'xlsx' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Menyusun Excel...</span>
                </>
              ) : (
                <>
                  <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
                  <span>Download Excel (.xlsx)</span>
                </>
              )}
            </button>

            {feedback && (
              <div
                role="status"
                className={`rounded-xl border px-3 py-2 text-xs leading-relaxed ${
                  feedback.type === 'success'
                    ? 'border-teal-200 bg-teal-50 text-teal-900'
                    : 'border-rose-200 bg-rose-50 text-rose-900'
                }`}
              >
                {feedback.text}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Kolom Kanan: Ringkasan KPI + Pratinjau Tabel Proposal */}
      <div className={`space-y-4 ${isDesktopWeb ? 'lg:col-span-8' : ''}`}>
        <section
          className={`grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 ${
            isDesktopWeb ? 'sm:grid-cols-5' : ''
          }`}
        >
          <div className="min-w-0 bg-white px-3.5 py-2.5 md:py-3">
            <p className="truncate text-[11px] font-medium text-slate-500">Total Proposal</p>
            <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
              {dataset.totalProposals}
            </p>
          </div>
          <div className="min-w-0 bg-white px-3.5 py-2.5 md:py-3">
            <p className="truncate text-[11px] font-medium text-slate-500">Berkas 6/6</p>
            <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
              {dataset.berkasCompleteCount}
            </p>
          </div>
          <div className="min-w-0 bg-white px-3.5 py-2.5 md:py-3">
            <p className="truncate text-[11px] font-medium text-slate-500">Penyaluran 5/5</p>
            <p className="mt-0.5 text-lg font-bold text-sky-700 tabular-nums">
              {dataset.penyaluranCompleteCount}
            </p>
          </div>
          <div className="min-w-0 bg-white px-3.5 py-2.5 md:py-3">
            <p className="truncate text-[11px] font-medium text-slate-500">Sudah Dinas</p>
            <p className="mt-0.5 text-lg font-bold text-teal-700 tabular-nums">
              {dataset.dinasSentCount}
            </p>
          </div>
          <div className={`col-span-2 min-w-0 bg-white px-3.5 py-2.5 md:py-3 ${isDesktopWeb ? 'sm:col-span-1' : ''}`}>
            <p className="truncate text-[11px] font-medium text-slate-500">Belum Dinas</p>
            <p className="mt-0.5 text-lg font-bold text-amber-700 tabular-nums">
              {dataset.notDinasCount}
            </p>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
            <div className="min-w-0">
              <h3 className="text-xs font-bold text-slate-900">
                Pratinjau Laporan Proposal ({visibleRows.length})
              </h3>
              <p className="truncate text-[11px] text-slate-500 tabular-nums">
                {subtitleParts.join(' · ')}
              </p>
            </div>

            <div className={`relative w-full ${isDesktopWeb ? 'sm:w-56' : ''}`}>
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari proposal..."
                className="min-h-[36px] w-full rounded-lg border border-slate-200 bg-slate-50 pr-7 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:bg-white focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Hapus pencarian"
                  className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {visibleRows.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-semibold text-slate-900">
                Tidak ada proposal pada filter ini
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Ubah tahun anggaran, tipe proposal, atau status kelengkapan untuk melihat data.
              </p>
            </div>
          ) : isDesktopWeb ? (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="px-3 py-2.5 text-center">No</th>
                    <th className="px-3 py-2.5">Proposal</th>
                    <th className="px-2.5 py-2.5 text-right">Kuota</th>
                    <th className="px-2.5 py-2.5 text-right">Foto</th>
                    <th className="px-2.5 py-2.5 text-center">Berkas</th>
                    <th className="px-2.5 py-2.5 text-center">Pelaksanaan</th>
                    <th className="px-2.5 py-2.5 text-center">Penyaluran</th>
                    <th className="px-3 py-2.5 text-right">Status Dinas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleRows.map((row, idx) => (
                    <tr key={row.proposalId} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 text-center text-slate-500 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="font-semibold text-slate-900">{row.namaProposal}</p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {row.kecamatanCategory} · {row.tipe} · {row.tahun}
                        </p>
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                        {row.kuotaDisplay}
                      </td>
                      <td
                        className={`px-2.5 py-2.5 text-right font-semibold tabular-nums whitespace-nowrap ${
                          row.isPhotoComplete
                            ? 'text-teal-700'
                            : row.photoCount > 0
                              ? 'text-amber-700'
                              : 'text-slate-400'
                        }`}
                      >
                        {row.photoDisplay}
                      </td>
                      <td
                        className={`px-2.5 py-2.5 text-center font-semibold tabular-nums whitespace-nowrap ${
                          row.isBerkasComplete ? 'text-emerald-700' : 'text-slate-500'
                        }`}
                        title={
                          row.berkasMissing.length > 0
                            ? `Belum: ${row.berkasMissing.join(', ')}`
                            : 'Semua 6 berkas proposal lengkap'
                        }
                      >
                        {row.berkasDisplay}
                      </td>
                      <td className="px-2.5 py-2.5 text-center whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            row.executionStatus === 'terlaksana'
                              ? 'text-emerald-700'
                              : row.executionStatus === 'pending'
                                ? 'text-amber-700'
                                : row.executionStatus === 'batal'
                                  ? 'text-rose-600'
                                  : 'text-slate-400'
                          }`}
                        >
                          {row.executionLabel}
                        </span>
                      </td>
                      <td
                        className={`px-2.5 py-2.5 text-center font-semibold tabular-nums whitespace-nowrap ${
                          row.isPenyaluranComplete ? 'text-sky-700' : 'text-slate-500'
                        }`}
                        title={
                          row.penyaluranMissing.length > 0
                            ? `Belum: ${row.penyaluranMissing.join(', ')}`
                            : 'Laporan Foto, BAST, SPTJM, Absensi Mamin & Absensi Dinas lengkap'
                        }
                      >
                        {row.penyaluranDisplay}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        {row.dinasSent ? (
                          <div className="inline-flex flex-col items-end">
                            <span className="inline-flex items-center gap-1 font-semibold text-teal-700">
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                              <span>Sudah Dinas</span>
                            </span>
                            {row.dinasAtFormatted !== '-' && (
                              <span className="text-[10px] text-slate-400 tabular-nums">
                                {row.dinasAtFormatted}
                              </span>
                            )}
                          </div>
                        ) : row.isPenyaluranComplete ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-sky-700">
                            <Clock className="h-3.5 w-3.5 shrink-0" />
                            <span>Siap Dinas</span>
                          </span>
                        ) : (
                          <span className="font-medium text-amber-700">Belum</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {visibleRows.map((row, idx) => (
                <div key={row.proposalId} className="space-y-2 px-3.5 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-slate-900">
                        <span className="mr-1 font-mono text-[11px] font-medium text-slate-400 tabular-nums">
                          {idx + 1}.
                        </span>
                        {row.namaProposal}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500 tabular-nums">
                        {row.kecamatanCategory} · {row.tipe} · {row.tahun}
                      </p>
                    </div>
                    <div className="shrink-0 text-right whitespace-nowrap">
                      {row.dinasSent ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-teal-50 px-2 py-0.5 text-[10px] font-semibold text-teal-800">
                          <CheckCircle2 className="h-3 w-3 shrink-0" />
                          <span>Sudah Dinas</span>
                        </span>
                      ) : row.isPenyaluranComplete ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
                          <Clock className="h-3 w-3 shrink-0" />
                          <span>Siap Dinas</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                          Belum Dinas
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-slate-50 px-2.5 py-2 text-center text-[11px] tabular-nums">
                    <div className="min-w-0">
                      <p className="truncate text-[10px] text-slate-400">Kuota</p>
                      <p className="truncate font-bold text-slate-800">{row.kuotaDisplay}</p>
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-[10px] text-slate-400">Foto</p>
                      <p
                        className={`truncate font-semibold ${
                          row.isPhotoComplete
                            ? 'text-teal-700'
                            : row.photoCount > 0
                              ? 'text-amber-700'
                              : 'text-slate-400'
                        }`}
                      >
                        {row.photoDisplay}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-[10px] text-slate-400">Berkas</p>
                      <p
                        className={`truncate font-semibold ${
                          row.isBerkasComplete ? 'text-emerald-700' : 'text-slate-600'
                        }`}
                      >
                        {row.berkasDisplay}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-[10px] text-slate-400">Penyaluran</p>
                      <p
                        className={`truncate font-semibold ${
                          row.isPenyaluranComplete ? 'text-sky-700' : 'text-slate-600'
                        }`}
                      >
                        {row.penyaluranDisplay}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-500">
                      Pelaksanaan:{' '}
                      <strong
                        className={
                          row.executionStatus === 'terlaksana'
                            ? 'text-emerald-700'
                            : row.executionStatus === 'pending'
                              ? 'text-amber-700'
                              : row.executionStatus === 'batal'
                                ? 'text-rose-600'
                                : 'text-slate-500'
                        }
                      >
                        {row.executionLabel}
                      </strong>
                    </span>
                    {row.dinasSent && row.dinasAtFormatted !== '-' && (
                      <span className="truncate text-[10px] text-slate-400 tabular-nums">
                        {row.dinasAtFormatted}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
