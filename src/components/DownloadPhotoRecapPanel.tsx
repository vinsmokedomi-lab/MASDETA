import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import { INITIAL_WILAYAH_LIST, TAHUN_OPTIONS } from '../data/kpmOptions';
import {
  ItemBantuan,
  KpmRecord,
  PengelolaProfile,
  ProposalRecord,
  ProposalSlotMap,
  ProposalTipe,
  ReportTemplateConfig,
  WilayahKabKota,
} from '../types/kpm';
import {
  isKecamatanProposal,
  resolveProposalKecamatanCategory,
  sortKecamatanCategoryNames,
} from '../utils/imageProcessor';
import {
  PhotoRecapStatusFilter,
  buildPhotoRecapDataset,
  exportPhotoRecapToPdf,
  exportPhotoRecapToXlsx,
} from '../utils/photoRecapExporter';
import { FilterSelect, SegmentedTabs } from './FormControls';
import { useIsDesktopWeb } from '../utils/platform';

interface DownloadPhotoRecapPanelProps {
  records: KpmRecord[];
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  pengelolaList: PengelolaProfile[];
  wilayahList?: WilayahKabKota[];
  reportTemplate?: ReportTemplateConfig;
  proposalSlotMap?: ProposalSlotMap;
}

export function DownloadPhotoRecapPanel({
  records,
  proposals,
  items,
  pengelolaList,
  wilayahList = INITIAL_WILAYAH_LIST,
  reportTemplate,
  proposalSlotMap = {},
}: DownloadPhotoRecapPanelProps) {
  const isDesktopWeb = useIsDesktopWeb();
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

  const defaultYear = useMemo(() => {
    const acceptedYears = new Set<string>();
    records.forEach((r) => {
      if (r.validasi === 'accepted' && (r.proposal || '').trim() && r.tahun) {
        acceptedYears.add(r.tahun);
      }
    });
    const sorted = Array.from(acceptedYears).sort((a, b) => b.localeCompare(a));
    return sorted[0] || yearOptions[0] || '2026';
  }, [records, yearOptions]);

  const [selectedTahun, setSelectedTahun] = useState<string>(() => defaultYear);
  const [selectedTipe, setSelectedTipe] = useState<'all' | ProposalTipe>('all');
  const [selectedProposal, setSelectedProposal] = useState<string>('all');
  const [selectedPengelola, setSelectedPengelola] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<PhotoRecapStatusFilter>('missing');
  const [includeProposalSummary, setIncludeProposalSummary] = useState<boolean>(true);
  const [splitByProposal, setSplitByProposal] = useState<boolean>(true);

  const [previewTab, setPreviewTab] = useState<'proposals' | 'kpm'>('proposals');
  const [previewQuery, setPreviewQuery] = useState<string>('');
  const [showAllPreviewRows, setShowAllPreviewRows] = useState<boolean>(false);

  const [busyFormat, setBusyFormat] = useState<'pdf' | 'xlsx' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const proposalLookup = useMemo(() => {
    const byId = new Map<string, ProposalRecord>();
    const byNameYear = new Map<string, ProposalRecord>();
    const byName = new Map<string, ProposalRecord>();
    for (const p of proposals) {
      if (p.id) byId.set(p.id, p);
      const name = (p.namaProposal || '').trim();
      const yr = (p.tahun || '').trim();
      if (name) {
        if (yr && !byNameYear.has(`${name}__${yr}`)) byNameYear.set(`${name}__${yr}`, p);
        if (!byName.has(name)) byName.set(name, p);
      }
    }
    return { byId, byNameYear, byName };
  }, [proposals]);

  const yearScopedProposals = useMemo(() => {
    if (selectedTahun === 'all') return proposals;
    return proposals.filter((p) => p.tahun === selectedTahun);
  }, [proposals, selectedTahun]);

  const tipeScopedProposals = useMemo(() => {
    if (selectedTipe === 'all') return yearScopedProposals;
    return yearScopedProposals.filter((p) => p.tipe === selectedTipe);
  }, [yearScopedProposals, selectedTipe]);

  const proposalOptions = useMemo(() => {
    const map = new Map<string, { name: string; kecamatanGroup: string; tipe: string }>();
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

  const scopedAcceptedRecords = useMemo(() => {
    return records.filter((rec) => {
      if (rec.validasi !== 'accepted') return false;
      const propName = (rec.proposal || '').trim();
      if (!propName) return false;
      if (selectedTahun !== 'all' && (rec.tahun || '').trim() !== selectedTahun) return false;

      if (selectedTipe !== 'all') {
        const matched =
          (rec.proposalId ? proposalLookup.byId.get(rec.proposalId) : undefined) ??
          proposalLookup.byNameYear.get(`${propName}__${(rec.tahun || '').trim()}`) ??
          proposalLookup.byName.get(propName);
        if (matched?.tipe !== selectedTipe) return false;
      }

      if (selectedProposal !== 'all' && propName !== selectedProposal) return false;
      return true;
    });
  }, [records, selectedTahun, selectedTipe, selectedProposal, proposalLookup]);

  const pengelolaOptions = useMemo(() => {
    const countMap = new Map<string, number>();
    scopedAcceptedRecords.forEach((r) => {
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
  }, [scopedAcceptedRecords, pengelolaList]);

  const finalScopedRecords = useMemo(() => {
    if (selectedPengelola === 'all') return scopedAcceptedRecords;
    const target = selectedPengelola.trim().toLowerCase();
    return scopedAcceptedRecords.filter((r) => (r.pengelola || '').trim().toLowerCase() === target);
  }, [scopedAcceptedRecords, selectedPengelola]);

  const dataset = useMemo(
    () =>
      buildPhotoRecapDataset({
        records: finalScopedRecords,
        allRecords: records,
        proposals,
        items,
        wilayahList,
        proposalSlotMap,
        statusFilter,
      }),
    [finalScopedRecords, records, proposals, items, wilayahList, proposalSlotMap, statusFilter]
  );

  const visibleProposalSummaries = useMemo(() => {
    const q = previewQuery.trim().toLowerCase();
    const base =
      statusFilter === 'missing'
        ? dataset.proposalSummaries.filter((s) => s.missingPhoto > 0)
        : statusFilter === 'complete'
          ? dataset.proposalSummaries.filter((s) => s.withPhoto > 0)
          : dataset.proposalSummaries;
    if (!q) return base;
    return base.filter(
      (s) =>
        s.proposalName.toLowerCase().includes(q) ||
        s.kecamatanCategory.toLowerCase().includes(q) ||
        s.proposalTipe.toLowerCase().includes(q)
    );
  }, [dataset.proposalSummaries, statusFilter, previewQuery]);

  const visibleKpmRows = useMemo(() => {
    const q = previewQuery.trim().toLowerCase();
    if (!q) return dataset.filteredRows;
    return dataset.filteredRows.filter(
      (r) =>
        (r.record.nama || '').toLowerCase().includes(q) ||
        r.proposalName.toLowerCase().includes(q) ||
        (r.record.pengelola || '').toLowerCase().includes(q) ||
        r.kelurahan.toLowerCase().includes(q) ||
        r.itemCode.toLowerCase().includes(q)
    );
  }, [dataset.filteredRows, previewQuery]);

  const activeFiltersCount = [
    selectedTipe !== 'all',
    selectedProposal !== 'all',
    selectedPengelola !== 'all',
  ].filter(Boolean).length;

  const resetFilters = () => {
    setSelectedTipe('all');
    setSelectedProposal('all');
    setSelectedPengelola('all');
    setFeedback(null);
  };

  const tahunLabel = selectedTahun === 'all' ? 'Semua Tahun' : selectedTahun;

  const handleExport = async (format: 'pdf' | 'xlsx') => {
    if (dataset.filteredRows.length === 0 || busyFormat) return;
    setBusyFormat(format);
    setFeedback(null);

    const filterParts: string[] = [];
    filterParts.push(selectedTahun === 'all' ? 'Semua Tahun Anggaran' : `Tahun Anggaran ${selectedTahun}`);
    if (selectedTipe !== 'all') filterParts.push(`Tipe ${selectedTipe}`);
    if (selectedProposal !== 'all') filterParts.push(selectedProposal);
    if (selectedPengelola !== 'all') filterParts.push(`Pengelola: ${selectedPengelola}`);
    const subtitle = filterParts.join(' · ');

    const statusSlug =
      statusFilter === 'missing'
        ? 'Belum_Ada_Foto'
        : statusFilter === 'complete'
          ? 'Sudah_Ada_Foto'
          : 'Semua_Status_Foto';
    const propSlug =
      selectedProposal !== 'all'
        ? `_${selectedProposal.replace(/\s+/g, '_')}`
        : '';
    const fileName = `Rekap_Foto_Penerima_${selectedTahun === 'all' ? 'Semua_Tahun' : selectedTahun}_${statusSlug}${propSlug}`;

    try {
      if (format === 'pdf') {
        const res = await exportPhotoRecapToPdf({
          records: finalScopedRecords,
          allRecords: records,
          proposals,
          items,
          wilayahList,
          proposalSlotMap,
          statusFilter,
          tahunLabel,
          subtitle,
          fileName,
          includeProposalSummary,
          splitByProposal,
          reportTemplate,
        });
        setFeedback({
          type: 'success',
          text: `PDF berhasil diunduh (${res.count} KPM) — ${res.savedFileName}`,
        });
      } else {
        const res = await exportPhotoRecapToXlsx({
          records: finalScopedRecords,
          allRecords: records,
          proposals,
          items,
          wilayahList,
          proposalSlotMap,
          statusFilter,
          tahunLabel,
          subtitle,
          fileName,
          includeProposalSummary,
          splitByProposal,
          reportTemplate,
        });
        setFeedback({
          type: 'success',
          text: `Excel berhasil diunduh (${res.count} KPM) — ${res.savedFileName}`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal membuat dokumen Rekap Foto Penerima.',
      });
    } finally {
      setBusyFormat(null);
    }
  };

  const displayedKpmRows = showAllPreviewRows
    ? visibleKpmRows
    : visibleKpmRows.slice(0, 30);

  return (
    <div className="space-y-5">
      {/* Status Filter Tabs */}
      <div className={isDesktopWeb ? 'max-w-xl' : 'w-full'}>
        <SegmentedTabs
          value={statusFilter}
          stacked={!isDesktopWeb}
          onChange={(v) => {
            setStatusFilter(v);
            setShowAllPreviewRows(false);
            setFeedback(null);
          }}
          tabs={[
            { key: 'missing', label: 'Belum Ada Foto', count: dataset.totalMissingPhoto },
            { key: 'all', label: 'Semua KPM', count: dataset.totalKpm },
            { key: 'complete', label: 'Sudah Ada Foto', count: dataset.totalWithPhoto },
          ]}
        />
      </div>

      <div
        className={`grid grid-cols-1 gap-5 ${
          isDesktopWeb ? 'lg:grid-cols-12 lg:items-start lg:gap-6' : ''
        }`}
      >
        {/* Kolom Kiri: Filter & Opsi Dokumen */}
        <div className={`space-y-4 ${isDesktopWeb ? 'lg:col-span-7 lg:space-y-5' : ''}`}>
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 md:p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900">
                  Filter Tahun Anggaran &amp; Proposal
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Hanya menghitung KPM aktif (berstatus Diterima) yang terdaftar pada proposal.
                </p>
              </div>
              {activeFiltersCount > 0 && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-50 whitespace-nowrap"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Reset ({activeFiltersCount})</span>
                </button>
              )}
            </div>

            <div className={`grid grid-cols-1 gap-3 ${isDesktopWeb ? 'sm:grid-cols-2' : ''}`}>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Tahun Anggaran
                </label>
                <FilterSelect
                  ariaLabel="Filter tahun anggaran"
                  value={selectedTahun}
                  onChange={(v) => {
                    setSelectedTahun(v);
                    setSelectedProposal('all');
                    setSelectedPengelola('all');
                    setFeedback(null);
                  }}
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
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Tipe Proposal
                </label>
                <FilterSelect
                  ariaLabel="Filter tipe proposal"
                  value={selectedTipe}
                  onChange={(v) => {
                    setSelectedTipe(v as 'all' | ProposalTipe);
                    setSelectedProposal('all');
                    setFeedback(null);
                  }}
                >
                  <option value="all">Semua Tipe (Murni &amp; Perubahan)</option>
                  <option value="Murni">Murni</option>
                  <option value="Perubahan">Perubahan</option>
                </FilterSelect>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Proposal
                </label>
                <FilterSelect
                  ariaLabel="Filter proposal"
                  value={selectedProposal}
                  onChange={(v) => {
                    setSelectedProposal(v);
                    setSelectedPengelola('all');
                    setFeedback(null);
                  }}
                >
                  <option value="all">
                    Semua Proposal ({proposalOptions.length})
                  </option>
                  {proposalOptions.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.name} ({p.tipe})
                    </option>
                  ))}
                </FilterSelect>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Pengelola Lapangan
                </label>
                <FilterSelect
                  ariaLabel="Filter pengelola"
                  value={selectedPengelola}
                  onChange={(v) => {
                    setSelectedPengelola(v);
                    setFeedback(null);
                  }}
                >
                  <option value="all">Semua Pengelola</option>
                  {pengelolaOptions.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.name} ({p.count})
                    </option>
                  ))}
                </FilterSelect>
              </div>
            </div>

            <div className="space-y-3 border-t border-slate-100 pt-3.5">
              <label className="flex cursor-pointer items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-800">
                    Sertakan ringkasan kelengkapan per Proposal
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Menampilkan tabel rekap jumlah ada/belum foto tiap proposal di awal dokumen.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={includeProposalSummary}
                  onChange={(e) => setIncludeProposalSummary(e.target.checked)}
                  className="h-4 w-4 shrink-0 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-slate-100 pt-3">
                <div>
                  <p className="text-xs font-semibold text-slate-800">
                    Kelompokkan tabel / sheet per Proposal
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Daftar KPM dikelompokkan rapi berdasarkan masing-masing proposal.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={splitByProposal}
                  onChange={(e) => setSplitByProposal(e.target.checked)}
                  className="h-4 w-4 shrink-0 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                />
              </label>
            </div>
          </section>

          {/* Pratinjau Langsung (Ringkasan Proposal / Daftar KPM) */}
          <section className="space-y-3.5 rounded-2xl border border-slate-200 bg-white p-4 md:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900">Pratinjau Data</h2>
                <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                  {statusFilter === 'missing'
                    ? `${dataset.totalMissingPhoto} KPM belum memiliki foto penerima`
                    : statusFilter === 'complete'
                      ? `${dataset.totalWithPhoto} KPM sudah memiliki foto penerima`
                      : `${dataset.totalKpm} total KPM terdaftar`}
                </p>
              </div>

              <div
                className={`rounded-xl bg-slate-100 p-1 ${
                  isDesktopWeb ? 'inline-flex' : 'grid w-full grid-cols-2 gap-1'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setPreviewTab('proposals')}
                  className={`min-w-0 overflow-hidden rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    previewTab === 'proposals'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <span className="truncate block">Per Proposal ({visibleProposalSummaries.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTab('kpm')}
                  className={`min-w-0 overflow-hidden rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    previewTab === 'kpm'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <span className="truncate block">Daftar KPM ({visibleKpmRows.length})</span>
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={previewQuery}
                onChange={(e) => {
                  setPreviewQuery(e.target.value);
                  setShowAllPreviewRows(false);
                }}
                placeholder={
                  previewTab === 'proposals'
                    ? 'Cari nama proposal atau kecamatan...'
                    : 'Cari nama KPM, proposal, pengelola, atau item...'
                }
                className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50/70 pr-8 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-700/15"
              />
              {previewQuery && (
                <button
                  type="button"
                  onClick={() => setPreviewQuery('')}
                  aria-label="Hapus pencarian"
                  className="absolute top-1/2 right-2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {previewTab === 'proposals' ? (
              visibleProposalSummaries.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">
                  {statusFilter === 'missing'
                    ? 'Semua KPM pada filter ini sudah memiliki foto penerima.'
                    : 'Tidak ada proposal yang sesuai filter saat ini.'}
                </p>
              ) : (
                <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100 border-t border-slate-100">
                  {visibleProposalSummaries.map((s) => (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() => {
                        setSelectedProposal(s.proposalName);
                        setPreviewTab('kpm');
                      }}
                      className="flex w-full items-center justify-between gap-3 py-2.5 px-1 text-left transition-colors hover:bg-slate-50"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-slate-900">
                          {s.proposalName}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                          {s.proposalTipe} · {s.tahun} · Ada Foto {s.withPhoto}/{s.totalKpm} ({s.pctComplete}%)
                        </p>
                      </div>
                      <span
                        className={`shrink-0 text-xs font-semibold tabular-nums whitespace-nowrap ${
                          s.missingPhoto > 0 ? 'text-rose-700' : 'text-teal-700'
                        }`}
                      >
                        {s.missingPhoto > 0 ? `${s.missingPhoto} belum` : 'Lengkap'}
                      </span>
                    </button>
                  ))}
                </div>
              )
            ) : visibleKpmRows.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">
                {statusFilter === 'missing'
                  ? 'Semua KPM pada filter ini sudah memiliki foto penerima.'
                  : 'Tidak ada KPM yang sesuai filter saat ini.'}
              </p>
            ) : (
              <div>
                <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100 border-t border-slate-100">
                  {displayedKpmRows.map((row) => (
                    <div
                      key={row.record.id}
                      className="flex items-center justify-between gap-3 py-2.5 px-1"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-slate-900">
                          <span className="mr-1.5 font-mono text-[11px] font-medium text-slate-400 tabular-nums">
                            #{row.noDisplay}
                          </span>
                          {row.record.nama}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-slate-500">
                          {row.proposalName} · {row.itemCode}
                          {row.record.pengelola ? ` · ${row.record.pengelola}` : ''}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 text-[11px] font-semibold whitespace-nowrap ${
                          row.hasPhoto ? 'text-teal-700' : 'text-rose-700'
                        }`}
                      >
                        {row.hasPhoto ? 'Ada Foto' : 'Belum Ada'}
                      </span>
                    </div>
                  ))}
                </div>
                {visibleKpmRows.length > 30 && (
                  <div className="border-t border-slate-100 pt-2.5 text-center">
                    <button
                      type="button"
                      onClick={() => setShowAllPreviewRows((prev) => !prev)}
                      className="text-xs font-semibold text-teal-700 hover:underline tabular-nums"
                    >
                      {showAllPreviewRows
                        ? 'Ringkas pratinjau (30 baris)'
                        : `Tampilkan semua (${visibleKpmRows.length} KPM)`}
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Kolom Kanan: Ringkasan & Tombol Unduh */}
        <div
          className={`space-y-4 rounded-2xl border border-slate-200 bg-white p-4 md:p-5 ${
            isDesktopWeb ? 'lg:sticky lg:top-24 lg:col-span-5' : ''
          }`}
        >
          <div>
            <p className="text-xs font-semibold text-teal-700">Ringkasan Kelengkapan Foto</p>
            <h3 className="mt-0.5 text-base font-bold text-slate-900">
              {selectedProposal !== 'all'
                ? selectedProposal
                : selectedTahun === 'all'
                  ? 'Semua Tahun Anggaran'
                  : `Tahun Anggaran ${selectedTahun}`}
            </h3>
            {selectedPengelola !== 'all' && (
              <p className="mt-0.5 text-xs text-slate-500">Pengelola: {selectedPengelola}</p>
            )}
          </div>

          <div className="grid grid-cols-3 divide-x divide-slate-100 border-y border-slate-100 py-3">
            <div className="px-2 text-center">
              <p className="text-[11px] font-medium text-slate-500">Total KPM</p>
              <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
                {dataset.totalKpm}
              </p>
            </div>
            <div className="px-2 text-center">
              <p className="text-[11px] font-medium text-slate-500">Ada Foto</p>
              <p className="mt-1 text-lg font-bold text-teal-700 tabular-nums">
                {dataset.totalWithPhoto}
              </p>
            </div>
            <div className="px-2 text-center">
              <p className="text-[11px] font-medium text-slate-500">Belum Ada</p>
              <p
                className={`mt-1 text-lg font-bold tabular-nums ${
                  dataset.totalMissingPhoto > 0 ? 'text-rose-700' : 'text-slate-700'
                }`}
              >
                {dataset.totalMissingPhoto}
              </p>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span className="font-medium text-slate-600">Progres Foto Penerima</span>
              <span className="font-semibold text-slate-900">{dataset.pctComplete}%</span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-teal-600 transition-all duration-300"
                style={{ width: `${dataset.pctComplete}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-slate-500 tabular-nums">
              Siap diekspor:{' '}
              <strong className="text-slate-900">{dataset.filteredRows.length} KPM</strong>
              {statusFilter === 'missing'
                ? ' (Belum Ada Foto)'
                : statusFilter === 'complete'
                  ? ' (Sudah Ada Foto)'
                  : ' (Semua Status)'}
            </p>
          </div>

          {feedback && (
            <div
              className={`flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800'
                  : 'bg-rose-50 text-rose-700'
              }`}
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{feedback.text}</span>
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              disabled={dataset.filteredRows.length === 0 || busyFormat !== null}
              onClick={() => void handleExport('pdf')}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-800 whitespace-nowrap disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
            >
              {busyFormat === 'pdf' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileText className="h-4 w-4" />
              )}
              <span>Unduh PDF F4 ({dataset.filteredRows.length} KPM)</span>
            </button>

            <button
              type="button"
              disabled={dataset.filteredRows.length === 0 || busyFormat !== null}
              onClick={() => void handleExport('xlsx')}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-45"
            >
              {busyFormat === 'xlsx' ? (
                <Loader2 className="h-4 w-4 animate-spin text-emerald-700" />
              ) : (
                <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
              )}
              <span>Unduh Excel (.xlsx)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
