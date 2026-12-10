import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Images,
  Lock,
  MapPin,
  Search,
  Settings,
  Trash2,
  Unlock,
  X,
  XCircle,
} from 'lucide-react';
import { INITIAL_WILAYAH_LIST, PROPOSAL_TIPE_OPTIONS, TAHUN_OPTIONS } from '../data/kpmOptions';
import {
  KpmRecord,
  ProposalLockStatus,
  ProposalRecord,
  ProposalReportMetaMap,
  ProposalTipe,
  ScheduleBook,
  ScheduleEventItem,
  WilayahKabKota,
} from '../types/kpm';
import {
  hasRenderableMedia,
  resolveProposalKecamatanCategory,
  sortKecamatanCategoryNames,
  sortProposalsWithinKecamatan,
} from '../utils/imageProcessor';
import {
  EffectiveProposalExecutionStatus,
  resolveEffectiveProposalExecutionStatus,
} from '../utils/pdfFormatHelpers';
import { getProposalChecklistSummary } from '../utils/proposalChecklist';
import { FilterSelect, SegmentedTabs } from './FormControls';
import { SwipeAction, SwipeableRow } from './SwipeableRow';
import { useIsDesktopWeb } from '../utils/platform';
import { useOfflineStatus } from '../contexts/OfflineContext';

interface ProposalListViewProps {
  proposals: ProposalRecord[];
  records: KpmRecord[];
  wilayahList?: WilayahKabKota[];
  schedules?: ScheduleEventItem[];
  scheduleBooks?: ScheduleBook[];
  scheduleBookMap?: Record<string, string>;
  proposalReportMetaMap?: ProposalReportMetaMap;
  yearOptions?: string[];
  selectedYear: string;
  onChangeYear: (year: string) => void;
  canUpdate?: boolean;
  canDelete?: boolean;
  onOpenProposalDetail: (proposalId: string) => void;
  onOpenPhotoGallery?: (proposalId?: string) => void;
  onToggleProposalLock: (proposalId: string) => void;
  onBulkSetProposalLock?: (proposalIds: string[], nextStatus: ProposalLockStatus) => void;
  onDeleteProposal: (proposalId: string) => void;
}

export function ProposalListView({
  proposals,
  records,
  wilayahList = INITIAL_WILAYAH_LIST,
  schedules = [],
  scheduleBooks,
  scheduleBookMap = {},
  proposalReportMetaMap = {},
  yearOptions: extraYearOptions,
  selectedYear,
  onChangeYear,
  canUpdate = true,
  canDelete = true,
  onOpenProposalDetail,
  onOpenPhotoGallery,
  onToggleProposalLock,
  onBulkSetProposalLock,
  onDeleteProposal,
}: ProposalListViewProps) {
  const { isOffline } = useOfflineStatus();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [tipeFilter, setTipeFilter] = useState<'all' | ProposalTipe>('all');

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [query]);
  const [dinasFilter, setDinasFilter] = useState<'all' | 'sent' | 'unsent'>('all');
  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null);
  const [collapsedKecamatans, setCollapsedKecamatans] = useState<Record<string, boolean>>({});
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsScope, setSettingsScope] = useState<'current' | 'all'>(
    selectedYear === 'all' ? 'all' : 'current'
  );
  const [pendingAction, setPendingAction] = useState<{
    type: 'lock' | 'delete';
    proposal: ProposalRecord;
    kpmCount: number;
  } | null>(null);
  const [pendingBulkAction, setPendingBulkAction] = useState<{
    nextStatus: ProposalLockStatus;
    targetProposals: ProposalRecord[];
    scopeLabel: string;
    affectedKpmCount: number;
  } | null>(null);

  const yearOptions = useMemo(() => {
    const set = new Set<string>(TAHUN_OPTIONS);
    (extraYearOptions || []).forEach((y) => {
      if (y) set.add(y);
    });
    proposals.forEach((p) => {
      if (p.tahun) set.add(p.tahun);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [extraYearOptions, proposals]);

  const yearScopedProposals = useMemo(() => {
    if (selectedYear === 'all') return proposals;
    return proposals.filter((p) => p.tahun === selectedYear);
  }, [proposals, selectedYear]);

  // Precompute KPM & Foto Penerima counts per proposal in a single O(N) pass
  const proposalStatsById = useMemo(() => {
    const map = new Map<string, { kpmCount: number; penerimaPhotoCount: number }>();
    const propIds = new Set<string>();
    const propIdByNameYear = new Map<string, string>();
    for (const prop of yearScopedProposals) {
      map.set(prop.id, { kpmCount: 0, penerimaPhotoCount: 0 });
      propIds.add(prop.id);
      propIdByNameYear.set(`${prop.tahun}::${prop.namaProposal}`, prop.id);
    }
    for (const r of records) {
      if (r.validasi !== 'accepted') continue;
      let targetPropId: string | undefined;
      if (r.proposalId) {
        if (propIds.has(r.proposalId)) targetPropId = r.proposalId;
      } else if (r.proposal) {
        if (selectedYear !== 'all' && r.tahun !== selectedYear) continue;
        targetPropId = propIdByNameYear.get(`${r.tahun}::${r.proposal}`);
      }
      if (!targetPropId) continue;
      const entry = map.get(targetPropId);
      if (!entry) continue;
      entry.kpmCount += 1;
      if (hasRenderableMedia(r.documents.penerima)) {
        entry.penerimaPhotoCount += 1;
      }
    }
    return map;
  }, [yearScopedProposals, records, selectedYear]);

  const executionStatusByProposalId = useMemo(() => {
    const map = new Map<string, EffectiveProposalExecutionStatus>();
    for (const prop of yearScopedProposals) {
      const effective = resolveEffectiveProposalExecutionStatus({
        proposalName: prop.namaProposal,
        tahun: prop.tahun,
        reportMeta: proposalReportMetaMap[prop.id],
        schedules,
        scheduleBooks,
        scheduleBookMap,
      });
      if (effective.status) {
        map.set(prop.id, effective);
      }
    }
    return map;
  }, [yearScopedProposals, proposalReportMetaMap, schedules, scheduleBooks, scheduleBookMap]);

  const filteredProposals = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    return yearScopedProposals.filter((prop) => {
      if (tipeFilter !== 'all' && prop.tipe !== tipeFilter) return false;
      if (dinasFilter === 'sent' && !prop.checklist.dinas) return false;
      if (dinasFilter === 'unsent' && prop.checklist.dinas) return false;
      if (!q) return true;
      const resolvedKec = resolveProposalKecamatanCategory(
        prop.namaProposal,
        proposals,
        prop.tahun,
        wilayahList
      ).toLowerCase();
      return (
        prop.namaProposal.toLowerCase().includes(q) ||
        prop.tipe.toLowerCase().includes(q) ||
        resolvedKec.includes(q) ||
        (prop.kecamatan && prop.kecamatan.toLowerCase().includes(q)) ||
        (prop.kelurahan && prop.kelurahan.toLowerCase().includes(q))
      );
    });
  }, [yearScopedProposals, tipeFilter, dinasFilter, debouncedQuery, proposals, wilayahList]);

  const summaryStats = useMemo(() => {
    let totalKpm = 0;
    let totalQuota = 0;
    let totalPenerimaPhoto = 0;
    let sentDinas = 0;
    let lockedCount = 0;

    for (const prop of filteredProposals) {
      const st = proposalStatsById.get(prop.id) ?? { kpmCount: 0, penerimaPhotoCount: 0 };
      totalKpm += st.kpmCount;
      totalQuota += prop.jumlahKpm ?? 66;
      totalPenerimaPhoto += st.penerimaPhotoCount;
      if (prop.checklist.dinas) sentDinas += 1;
      if (prop.status === 'locked') lockedCount += 1;
    }

    return {
      totalProposals: filteredProposals.length,
      totalKpm,
      totalQuota,
      totalPenerimaPhoto,
      sentDinas,
      unsentDinas: Math.max(0, filteredProposals.length - sentDinas),
      lockedCount,
      unlockedCount: Math.max(0, filteredProposals.length - lockedCount),
    };
  }, [filteredProposals, proposalStatsById]);

  const groupedByKecamatan = useMemo(() => {
    const groups = new Map<string, ProposalRecord[]>();
    for (const prop of filteredProposals) {
      const category = resolveProposalKecamatanCategory(
        prop.namaProposal,
        proposals,
        prop.tahun,
        wilayahList
      );
      const list = groups.get(category);
      if (list) {
        list.push(prop);
      } else {
        groups.set(category, [prop]);
      }
    }

    return Array.from(groups.entries())
      .sort(([a], [b]) => sortKecamatanCategoryNames(a, b))
      .map(([kecamatan, items]) => {
        const sortedItems = sortProposalsWithinKecamatan(items, (item) => item.namaProposal);
        let groupKpm = 0;
        let groupQuota = 0;
        for (const item of sortedItems) {
          groupKpm += proposalStatsById.get(item.id)?.kpmCount ?? 0;
          groupQuota += item.jumlahKpm ?? 66;
        }
        return {
          kecamatan,
          proposals: sortedItems,
          groupKpm,
          groupQuota,
        };
      });
  }, [filteredProposals, proposals, wilayahList, proposalStatsById]);

  const isSearching = debouncedQuery.trim().length > 0;
  const areAllCollapsed =
    groupedByKecamatan.length > 0 &&
    groupedByKecamatan.every((g) => Boolean(collapsedKecamatans[g.kecamatan]));

  const toggleAllKecamatans = () => {
    if (areAllCollapsed) {
      setCollapsedKecamatans({});
    } else {
      const next: Record<string, boolean> = {};
      groupedByKecamatan.forEach((g) => {
        next[g.kecamatan] = true;
      });
      setCollapsedKecamatans(next);
    }
  };

  const activeSettingsProposals = useMemo(() => {
    if (selectedYear === 'all' || settingsScope === 'all') return proposals;
    return yearScopedProposals;
  }, [proposals, yearScopedProposals, selectedYear, settingsScope]);

  const unlockedInScope = useMemo(
    () => activeSettingsProposals.filter((p) => p.status !== 'locked'),
    [activeSettingsProposals]
  );

  const lockedInScope = useMemo(
    () => activeSettingsProposals.filter((p) => p.status === 'locked'),
    [activeSettingsProposals]
  );

  const countKpmsInProposals = (list: ProposalRecord[]) => {
    const idSet = new Set(list.map((p) => p.id));
    const keySet = new Set(list.map((p) => `${p.tahun}::${p.namaProposal}`));
    return records.filter(
      (r) =>
        r.validasi === 'accepted' &&
        (r.proposalId ? idSet.has(r.proposalId) : keySet.has(`${r.tahun}::${r.proposal}`))
    ).length;
  };

  const isDesktopWeb = useIsDesktopWeb();
  const isNativeApp = !isDesktopWeb;

  return (
    <div className={`min-h-screen pb-24 ${!isNativeApp ? 'md:pb-12' : ''}`}>
      {/* Sticky Header (Native APK only) */}
      {isNativeApp && (
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate text-base font-bold text-slate-900">Daftar Proposal</h1>
            <span className="text-xs font-medium text-slate-500 tabular-nums">
              · {filteredProposals.length}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {onOpenPhotoGallery && proposals.length > 0 && (
              <button
                type="button"
                onClick={() => onOpenPhotoGallery(filteredProposals[0]?.id)}
                aria-label="Galeri Foto Pembagian"
                title="Galeri Foto Pembagian"
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-2.5 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-100"
              >
                <Images className="h-4 w-4" />
                <span>Foto</span>
              </button>
            )}
            {canUpdate && onBulkSetProposalLock && proposals.length > 0 && (
              <button
                type="button"
                disabled={isOffline}
                onClick={() => {
                  setOpenSwipeId(null);
                  setSettingsScope(selectedYear === 'all' ? 'all' : 'current');
                  setIsSettingsOpen(true);
                }}
                aria-label="Pengaturan Kunci Proposal"
                title={isOffline ? 'Mode Offline (Hanya Baca)' : 'Pengaturan Proposal'}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 active:scale-[0.97] disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
              >
                <Settings className="h-4.5 w-4.5" />
              </button>
            )}
          </div>
        </header>
      )}

      {!isNativeApp && (
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 md:px-6">
            <div className="flex min-w-0 items-baseline gap-2.5">
              <h1 className="truncate text-xl font-bold tracking-tight text-slate-900">
                Daftar Proposal
              </h1>
              <span className="text-xs font-medium text-slate-500 tabular-nums whitespace-nowrap">
                {filteredProposals.length} Proposal · {groupedByKecamatan.length} Kecamatan
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {onOpenPhotoGallery && proposals.length > 0 && (
                <button
                  type="button"
                  onClick={() => onOpenPhotoGallery(filteredProposals[0]?.id)}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50/80 px-3.5 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-100 whitespace-nowrap"
                >
                  <Images className="h-4 w-4" />
                  <span>Galeri Foto Pembagian</span>
                </button>
              )}
              {canUpdate && onBulkSetProposalLock && proposals.length > 0 && (
                <button
                  type="button"
                  disabled={isOffline}
                  onClick={() => {
                    setOpenSwipeId(null);
                    setSettingsScope(selectedYear === 'all' ? 'all' : 'current');
                    setIsSettingsOpen(true);
                  }}
                  aria-label="Pengaturan Kunci Proposal"
                  title={isOffline ? 'Mode Offline (Hanya Baca)' : 'Pengaturan Proposal'}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 whitespace-nowrap"
                >
                  <Settings className="h-4 w-4" />
                  <span>Pengaturan Proposal</span>
                </button>
              )}
            </div>
          </div>
        </header>
      )}

      <div
        className={`space-y-4 px-4 pt-4 ${
          !isNativeApp ? 'md:mx-auto md:max-w-[1440px] md:px-6 md:pt-5' : ''
        }`}
      >

        {/* Clean Summary Strip */}
        <section
          className={`grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 ${
            !isNativeApp ? 'md:grid-cols-4' : ''
          }`}
        >
          <div className="min-w-0 bg-white px-3.5 py-2.5 md:px-4 md:py-3">
            <p className="truncate text-[11px] font-medium text-slate-500">Total Proposal</p>
            <p className="mt-0.5 truncate text-base font-bold text-slate-900 tabular-nums md:text-lg">
              {summaryStats.totalProposals}
              <span className="ml-1 text-[11px] font-medium text-slate-500 md:text-xs">
                ({groupedByKecamatan.length} Kec.)
              </span>
            </p>
          </div>
          <div className="min-w-0 bg-white px-3.5 py-2.5 md:px-4 md:py-3">
            <p className="truncate text-[11px] font-medium text-slate-500">Total KPM Terisi</p>
            <p className="mt-0.5 truncate text-base font-bold text-teal-700 tabular-nums md:text-lg">
              {summaryStats.totalKpm}{' '}
              <span className="text-[11px] font-medium text-slate-500 md:text-xs">
                / {summaryStats.totalQuota}
              </span>
            </p>
          </div>
          <div className="min-w-0 bg-white px-3.5 py-2.5 md:px-4 md:py-3">
            <p className="truncate text-[11px] font-medium text-slate-500">Status ke Dinas</p>
            <p className="mt-0.5 truncate text-xs font-bold text-slate-900 tabular-nums md:text-sm">
              <span className="text-teal-700">{summaryStats.sentDinas} Sudah</span>
              <span className="mx-1 text-slate-300">·</span>
              <span className="text-amber-700">{summaryStats.unsentDinas} Belum</span>
            </p>
          </div>
          <div className="min-w-0 bg-white px-3.5 py-2.5 md:px-4 md:py-3">
            <p className="truncate text-[11px] font-medium text-slate-500">Foto · Kunci</p>
            <p className="mt-0.5 truncate text-xs font-bold text-slate-900 tabular-nums md:text-sm">
              <span>{summaryStats.totalPenerimaPhoto} Foto</span>
              <span className="mx-1 text-slate-300">·</span>
              <span className={summaryStats.lockedCount > 0 ? 'text-rose-600' : 'text-slate-600'}>
                {summaryStats.lockedCount} Kunci
              </span>
            </p>
          </div>
        </section>

        {/* Filter Toolbar */}
        <div className="space-y-2.5">
          {isNativeApp ? (
            <div className="space-y-2">
              <div className="relative w-full">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Cari proposal, kelurahan, atau kecamatan..."
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pr-9 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Hapus pencarian"
                    className="absolute top-1/2 right-2.5 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-2">
                <FilterSelect
                  ariaLabel="Filter status antar ke Dinas"
                  value={dinasFilter}
                  onChange={(val) => setDinasFilter(val as 'all' | 'sent' | 'unsent')}
                  className="w-full"
                >
                  <option value="all">Semua Dinas</option>
                  <option value="unsent">Belum ke Dinas</option>
                  <option value="sent">Sudah ke Dinas</option>
                </FilterSelect>

                <FilterSelect
                  ariaLabel="Filter tahun proposal"
                  value={selectedYear}
                  onChange={onChangeYear}
                  className="w-full"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                  <option value="all">Semua</option>
                </FilterSelect>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Cari proposal, kelurahan, atau kecamatan..."
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white pr-9 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Hapus pencarian"
                    className="absolute top-1/2 right-2.5 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <FilterSelect
                ariaLabel="Filter status antar ke Dinas"
                value={dinasFilter}
                onChange={(val) => setDinasFilter(val as 'all' | 'sent' | 'unsent')}
                className="w-[155px] shrink-0"
              >
                <option value="all">Semua Dinas</option>
                <option value="unsent">Belum ke Dinas</option>
                <option value="sent">Sudah ke Dinas</option>
              </FilterSelect>

              <FilterSelect
                ariaLabel="Filter tahun proposal"
                value={selectedYear}
                onChange={onChangeYear}
                className="w-[96px] shrink-0"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
                <option value="all">Semua</option>
              </FilterSelect>
            </div>
          )}

          <div
            className={
              isNativeApp
                ? 'flex flex-col gap-2'
                : 'flex flex-wrap items-center justify-between gap-2'
            }
          >
            <div className={isNativeApp ? 'w-full' : 'min-w-0 flex-1'}>
              <SegmentedTabs<'all' | ProposalTipe>
                value={tipeFilter}
                onChange={setTipeFilter}
                tabs={(['all', ...PROPOSAL_TIPE_OPTIONS] as ('all' | ProposalTipe)[]).map(
                  (tipe) => ({
                    key: tipe,
                    label: tipe === 'all' ? 'Semua' : tipe,
                  })
                )}
              />
            </div>

            {groupedByKecamatan.length > 1 && !isSearching && (
              <button
                type="button"
                onClick={toggleAllKecamatans}
                className={`inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 whitespace-nowrap ${
                  isNativeApp ? 'self-end' : ''
                }`}
              >
                <span>{areAllCollapsed ? 'Buka Semua Kec.' : 'Tutup Semua Kec.'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Proposal Directory Grouped by Kecamatan */}
        {filteredProposals.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white px-5 py-12 text-center">
            <p className="text-sm font-semibold text-slate-900">Tidak ada proposal ditemukan</p>
            <p className="mt-1 text-xs text-slate-500">
              Ubah filter tahun, tipe, status Dinas, atau kata kunci pencarian.
            </p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {groupedByKecamatan.map((group) => {
              const isCollapsed = !isSearching && Boolean(collapsedKecamatans[group.kecamatan]);
              const groupPct =
                group.groupQuota > 0
                  ? Math.min(100, Math.round((group.groupKpm / group.groupQuota) * 100))
                  : 0;

              return (
                <section
                  key={group.kecamatan}
                  className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
                >
                  {/* Kecamatan Group Header */}
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedKecamatans((prev) => ({
                        ...prev,
                        [group.kecamatan]: !prev[group.kecamatan],
                      }))
                    }
                    aria-expanded={!isCollapsed}
                    className={`flex min-h-[46px] w-full items-center justify-between gap-3 bg-slate-50/80 px-4 py-2.5 text-left transition-colors hover:bg-slate-100/70 ${
                      !isCollapsed ? 'border-b border-slate-200/80' : ''
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700 border border-teal-200/70">
                        <MapPin className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="truncate text-sm font-bold text-slate-900">
                          {group.kecamatan}
                        </h2>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2 text-xs text-slate-600 tabular-nums">
                      <span className="font-semibold text-slate-700 whitespace-nowrap">
                        {group.proposals.length} Proposal
                      </span>
                      {!isNativeApp && (
                        <>
                          <span className="hidden text-slate-300 sm:inline">·</span>
                          <span className="hidden font-medium text-slate-600 sm:inline">
                            {group.groupKpm}/{group.groupQuota} KPM ({groupPct}%)
                          </span>
                        </>
                      )}
                      {!isSearching && (
                        <ChevronDown
                          className={`h-4 w-4 text-slate-400 transition-transform ${
                            isCollapsed ? '-rotate-90' : ''
                          }`}
                        />
                      )}
                    </div>
                  </button>

                  {!isCollapsed && (
                    <>
                      {/* Desktop High-Density Scannable Directory Table */}
                      {!isNativeApp && (
                        <div className="hidden md:block">
                          <div className="grid grid-cols-[minmax(0,2.8fr)_120px_110px_125px_136px] items-center gap-3 border-b border-slate-100 bg-slate-50/40 px-4 py-2 text-[11px] font-semibold text-slate-500">
                            <span>Proposal / Lokasi · Alur Status</span>
                            <span>Tipe · Tahun</span>
                            <span className="text-right">Kuota KPM</span>
                            <span className="text-right">Foto Penerima</span>
                            <span className="text-right">Aksi</span>
                          </div>

                          <div className="divide-y divide-slate-100">
                            {group.proposals.map((prop) => {
                              const st = proposalStatsById.get(prop.id) ?? {
                                kpmCount: 0,
                                penerimaPhotoCount: 0,
                              };
                              const isLocked = prop.status === 'locked';
                              const execStatus = executionStatusByProposalId.get(prop.id);
                              const checklistInfo = getProposalChecklistSummary(
                                prop.checklist,
                                prop.documents
                              );
                              const targetQuota = prop.jumlahKpm ?? 66;
                              const isPhotoComplete =
                                st.kpmCount > 0 && st.penerimaPhotoCount >= st.kpmCount;

                              return (
                                <div
                                  key={`dt-prop-${prop.id}`}
                                  onClick={() => onOpenProposalDetail(prop.id)}
                                  role="button"
                                  tabIndex={0}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      onOpenProposalDetail(prop.id);
                                    }
                                  }}
                                  className="group grid cursor-pointer grid-cols-[minmax(0,2.8fr)_120px_110px_125px_136px] items-center gap-3 px-4 py-3 transition-colors hover:bg-teal-50/40 focus:outline-none focus-visible:bg-teal-50/60"
                                >
                                  {/* Col 1: Nama Proposal + 3-Tahap Alur (Kelengkapan > Terlaksana > Dinas) */}
                                  <div className="min-w-0 pr-2">
                                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                      <p className="truncate text-sm font-semibold text-slate-900 group-hover:text-teal-800">
                                        {prop.namaProposal}
                                      </p>

                                      {/* Tahap 1: Kelengkapan Proposal (Berkas & Cap 6/6) */}
                                      <span
                                        className={`inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                                          checklistInfo.isProposalBerkasComplete
                                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                            : 'bg-slate-100 text-slate-600 border border-slate-200'
                                        }`}
                                        title={`Kelengkapan Berkas Proposal & Cap: ${checklistInfo.autoDoneCount}/${checklistInfo.autoTotalCount}`}
                                      >
                                        {checklistInfo.isProposalBerkasComplete && (
                                          <CheckCircle2 className="h-2.5 w-2.5 text-emerald-600" />
                                        )}
                                        <span>
                                          {checklistInfo.isProposalBerkasComplete
                                            ? 'Berkas Lengkap'
                                            : `Berkas ${checklistInfo.autoDoneCount}/${checklistInfo.autoTotalCount}`}
                                        </span>
                                      </span>

                                      <span className="text-[10px] text-slate-300" aria-hidden="true">
                                        ›
                                      </span>

                                      {/* Tahap 2: Pelaksanaan (Terlaksana / Pending / Batal) */}
                                      {execStatus?.status === 'terlaksana' ? (
                                        <span
                                          className="inline-flex shrink-0 items-center gap-1 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold text-white shadow-xs"
                                          title={
                                            execStatus.pembagianStatus?.formattedDate
                                              ? `Terlaksana · Jadwal Pembagian: ${execStatus.pembagianStatus.formattedDate}`
                                              : 'Terlaksana (Kuota Item Dilindungi)'
                                          }
                                        >
                                          <CheckCircle2 className="h-2.5 w-2.5" />
                                          <span>Terlaksana</span>
                                        </span>
                                      ) : execStatus?.status === 'pending' ? (
                                        <span
                                          className="inline-flex shrink-0 items-center gap-1 rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-semibold text-white shadow-xs"
                                          title="Status Pelaksanaan: Pending"
                                        >
                                          <Clock className="h-2.5 w-2.5" />
                                          <span>Pending</span>
                                        </span>
                                      ) : execStatus?.status === 'batal' ? (
                                        <span
                                          className="inline-flex shrink-0 items-center gap-1 rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-semibold text-white shadow-xs"
                                          title="Status Pelaksanaan: Batal"
                                        >
                                          <XCircle className="h-2.5 w-2.5" />
                                          <span>Batal</span>
                                        </span>
                                      ) : (
                                        <span
                                          className="inline-flex shrink-0 items-center rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-500"
                                          title="Belum Terlaksana"
                                        >
                                          Belum
                                        </span>
                                      )}

                                      <span className="text-[10px] text-slate-300" aria-hidden="true">
                                        ›
                                      </span>

                                      {/* Tahap 3: Status Dinas */}
                                      {prop.checklist.dinas ? (
                                        <span
                                          className="inline-flex shrink-0 items-center gap-1 rounded bg-teal-700 px-1.5 py-0.5 text-[10px] font-semibold text-white shadow-xs"
                                          title="Sudah diserahkan ke Dinas"
                                        >
                                          <CheckCircle2 className="h-2.5 w-2.5" />
                                          <span>Dinas</span>
                                        </span>
                                      ) : checklistInfo.canCheckDinas ? (
                                        <span
                                          className="inline-flex shrink-0 items-center gap-1 rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800"
                                          title="5 berkas penyaluran sudah lengkap, siap diserahkan ke Dinas"
                                        >
                                          <span>Siap Dinas</span>
                                        </span>
                                      ) : (
                                        <span
                                          className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 tabular-nums"
                                          title={`Penyaluran ${checklistInfo.dinasPrereqDoneCount}/${checklistInfo.dinasPrereqTotalCount} · Belum: ${checklistInfo.dinasMissingLabels.join(', ')}`}
                                        >
                                          <span>
                                            Dinas {checklistInfo.dinasPrereqDoneCount}/
                                            {checklistInfo.dinasPrereqTotalCount}
                                          </span>
                                        </span>
                                      )}

                                      {isLocked && (
                                        <span
                                          className="inline-flex shrink-0 items-center gap-1 rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-white"
                                          title="Proposal Terkunci"
                                        >
                                          <Lock className="h-2.5 w-2.5" />
                                          <span>Terkunci</span>
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  {/* Col 2: Tipe · Tahun */}
                                  <div className="text-xs font-medium text-slate-600 tabular-nums whitespace-nowrap">
                                    {prop.tipe} · {prop.tahun}
                                  </div>

                                  {/* Col 3: Kuota KPM (angka/angka tanpa progress bar) */}
                                  <div className="text-right text-xs font-bold text-slate-900 tabular-nums whitespace-nowrap">
                                    {st.kpmCount}/{targetQuota}
                                  </div>

                                  {/* Col 4: Foto Penerima (angka/angka) */}
                                  <div className="text-right text-xs font-semibold tabular-nums whitespace-nowrap">
                                    <span
                                      className={
                                        isPhotoComplete
                                          ? 'text-teal-700'
                                          : st.penerimaPhotoCount > 0
                                            ? 'text-amber-700'
                                            : 'text-slate-400'
                                      }
                                    >
                                      {st.penerimaPhotoCount}/{st.kpmCount}
                                    </span>
                                    <span className="ml-1 text-[11px] font-normal text-slate-400">
                                      Foto
                                    </span>
                                  </div>

                                  {/* Col 5: Quick Actions */}
                                  <div
                                    className="flex items-center justify-end gap-1"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    {onOpenPhotoGallery && (
                                      <button
                                        type="button"
                                        onClick={() => onOpenPhotoGallery(prop.id)}
                                        title={`Galeri Foto (${prop.namaProposal})`}
                                        aria-label={`Galeri Foto ${prop.namaProposal}`}
                                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-teal-700 hover:bg-teal-50"
                                      >
                                        <Images className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                    {canUpdate && (
                                      <button
                                        type="button"
                                        disabled={isOffline}
                                        onClick={() =>
                                          setPendingAction({
                                            type: 'lock',
                                            proposal: prop,
                                            kpmCount: st.kpmCount,
                                          })
                                        }
                                        title={
                                          isOffline
                                            ? 'Mode Offline (Hanya Baca)'
                                            : isLocked
                                              ? 'Buka Kunci'
                                              : 'Kunci Proposal'
                                        }
                                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                                      >
                                        {isLocked ? (
                                          <Unlock className="h-3.5 w-3.5" />
                                        ) : (
                                          <Lock className="h-3.5 w-3.5" />
                                        )}
                                      </button>
                                    )}
                                    {canDelete && (
                                      <button
                                        type="button"
                                        disabled={isOffline}
                                        onClick={() =>
                                          setPendingAction({
                                            type: 'delete',
                                            proposal: prop,
                                            kpmCount: st.kpmCount,
                                          })
                                        }
                                        title={
                                          isOffline ? 'Mode Offline (Hanya Baca)' : 'Hapus Proposal'
                                        }
                                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                    <ChevronRight className="ml-0.5 h-4 w-4 text-slate-300 group-hover:text-teal-700" />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Mobile / Native Compact Directory Rows */}
                      <div className={`divide-y divide-slate-100 ${!isNativeApp ? 'md:hidden' : ''}`}>
                        {group.proposals.map((prop) => {
                          const st = proposalStatsById.get(prop.id) ?? {
                            kpmCount: 0,
                            penerimaPhotoCount: 0,
                          };
                          const isLocked = prop.status === 'locked';
                          const execStatus = executionStatusByProposalId.get(prop.id);
                          const checklistInfo = getProposalChecklistSummary(
                            prop.checklist,
                            prop.documents
                          );
                          const targetQuota = prop.jumlahKpm ?? 66;
                          const isPhotoComplete =
                            st.kpmCount > 0 && st.penerimaPhotoCount >= st.kpmCount;

                          const swipeActions: SwipeAction[] = [];
                          if (canUpdate) {
                            swipeActions.push({
                              key: 'lock',
                              label: isLocked ? 'Buka' : 'Kunci',
                              icon: isLocked ? (
                                <Unlock className="h-4 w-4" />
                              ) : (
                                <Lock className="h-4 w-4" />
                              ),
                              tone: isLocked ? 'amber' : 'neutral',
                              disabled: isOffline,
                              onClick: () =>
                                setPendingAction({
                                  type: 'lock',
                                  proposal: prop,
                                  kpmCount: st.kpmCount,
                                }),
                            });
                          }
                          if (canDelete) {
                            swipeActions.push({
                              key: 'delete',
                              label: 'Hapus',
                              icon: <Trash2 className="h-4 w-4" />,
                              tone: 'danger',
                              disabled: isOffline,
                              onClick: () =>
                                setPendingAction({
                                  type: 'delete',
                                  proposal: prop,
                                  kpmCount: st.kpmCount,
                                }),
                            });
                          }

                          return (
                            <SwipeableRow
                              key={prop.id}
                              id={prop.id}
                              isOpen={openSwipeId === prop.id}
                              onOpen={setOpenSwipeId}
                              onClose={() => setOpenSwipeId(null)}
                              actions={swipeActions}
                            >
                              <div className="flex items-center gap-2 px-3.5 py-3 hover:bg-slate-50 active:bg-slate-100/70">
                                <button
                                  type="button"
                                  onClick={() => onOpenProposalDetail(prop.id)}
                                  className="min-w-0 flex-1 text-left"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <p className="truncate text-sm font-semibold text-slate-900">
                                      {prop.namaProposal}
                                    </p>
                                    <div className="flex shrink-0 items-center gap-1 text-xs tabular-nums whitespace-nowrap">
                                      {isLocked && <Lock className="h-3 w-3 text-rose-600" />}
                                      <span className="font-bold text-slate-900">
                                        {st.kpmCount}/{targetQuota}
                                      </span>
                                    </div>
                                  </div>

                                  {/* Alur 3 Tahap: Berkas > Terlaksana > Dinas */}
                                  <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[10px] font-semibold">
                                    <span
                                      className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 tabular-nums whitespace-nowrap ${
                                        checklistInfo.isProposalBerkasComplete
                                          ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                                          : 'border border-slate-200 bg-slate-100 text-slate-600'
                                      }`}
                                    >
                                      {checklistInfo.isProposalBerkasComplete && (
                                        <CheckCircle2 className="h-2.5 w-2.5 text-emerald-600" />
                                      )}
                                      <span>
                                        {checklistInfo.isProposalBerkasComplete
                                          ? 'Berkas Lengkap'
                                          : `Berkas ${checklistInfo.autoDoneCount}/${checklistInfo.autoTotalCount}`}
                                      </span>
                                    </span>

                                    <span className="text-slate-300" aria-hidden="true">›</span>

                                    {execStatus?.status === 'terlaksana' ? (
                                      <span className="inline-flex items-center gap-0.5 rounded bg-emerald-600 px-1.5 py-0.5 text-white whitespace-nowrap">
                                        <CheckCircle2 className="h-2.5 w-2.5" />
                                        <span>Terlaksana</span>
                                      </span>
                                    ) : execStatus?.status === 'pending' ? (
                                      <span className="inline-flex items-center gap-0.5 rounded bg-amber-500 px-1.5 py-0.5 text-white whitespace-nowrap">
                                        <Clock className="h-2.5 w-2.5" />
                                        <span>Pending</span>
                                      </span>
                                    ) : execStatus?.status === 'batal' ? (
                                      <span className="inline-flex items-center gap-0.5 rounded bg-rose-600 px-1.5 py-0.5 text-white whitespace-nowrap">
                                        <XCircle className="h-2.5 w-2.5" />
                                        <span>Batal</span>
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-medium text-slate-500 whitespace-nowrap">
                                        Belum
                                      </span>
                                    )}

                                    <span className="text-slate-300" aria-hidden="true">›</span>

                                    {prop.checklist.dinas ? (
                                      <span className="inline-flex items-center gap-0.5 rounded bg-teal-700 px-1.5 py-0.5 text-white whitespace-nowrap">
                                        <CheckCircle2 className="h-2.5 w-2.5" />
                                        <span>Dinas</span>
                                      </span>
                                    ) : checklistInfo.canCheckDinas ? (
                                      <span className="inline-flex items-center rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-sky-800 whitespace-nowrap">
                                        Siap Dinas
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-medium text-slate-500 tabular-nums whitespace-nowrap">
                                        Dinas {checklistInfo.dinasPrereqDoneCount}/
                                        {checklistInfo.dinasPrereqTotalCount}
                                      </span>
                                    )}
                                  </div>

                                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] tabular-nums">
                                    <span className="truncate text-slate-500">
                                      {prop.tipe} · {prop.tahun}
                                    </span>
                                    <span
                                      className={`shrink-0 font-semibold whitespace-nowrap ${
                                        isPhotoComplete
                                          ? 'text-teal-700'
                                          : st.penerimaPhotoCount > 0
                                            ? 'text-amber-700'
                                            : 'text-slate-400'
                                      }`}
                                    >
                                      Foto {st.penerimaPhotoCount}/{st.kpmCount}
                                    </span>
                                  </div>
                                </button>

                                {onOpenPhotoGallery && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenPhotoGallery(prop.id)}
                                    aria-label={`Galeri Foto ${prop.namaProposal}`}
                                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-teal-700 hover:bg-teal-50"
                                  >
                                    <Images className="h-4 w-4" />
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => onOpenProposalDetail(prop.id)}
                                  aria-label={`Buka ${prop.namaProposal}`}
                                  className="inline-flex h-8 w-5 shrink-0 items-center justify-center text-slate-400"
                                >
                                  <ChevronRight className="h-4 w-4" />
                                </button>
                              </div>
                            </SwipeableRow>
                          );
                        })}
                      </div>
                    </>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </div>

      {/* Confirmation Modal for Lock/Unlock or Delete */}
      {pendingAction && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => setPendingAction(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi Aksi Proposal"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl space-y-4"
          >
            <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-300 sm:hidden" />

            {pendingAction.type === 'lock' ? (
              <>
                <div className="flex items-start gap-3">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      pendingAction.proposal.status === 'locked'
                        ? 'bg-amber-50 text-amber-700'
                        : 'bg-slate-100 text-slate-800'
                    }`}
                  >
                    {pendingAction.proposal.status === 'locked' ? (
                      <Unlock className="h-5 w-5" />
                    ) : (
                      <Lock className="h-5 w-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-slate-900">
                      {pendingAction.proposal.status === 'locked'
                        ? 'Buka Kunci Proposal?'
                        : 'Kunci Proposal?'}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      Apakah Anda yakin ingin{' '}
                      {pendingAction.proposal.status === 'locked' ? 'membuka kunci' : 'mengunci'}{' '}
                      proposal <strong>&ldquo;{pendingAction.proposal.namaProposal}&rdquo;</strong> (
                      {pendingAction.proposal.tahun})?
                    </p>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                      {pendingAction.proposal.status === 'locked'
                        ? 'Setelah dibuka, data proposal dan seluruh KPM di dalamnya dapat diubah atau dihapus kembali.'
                        : `Saat dikunci, seluruh data proposal dan ${pendingAction.kpmCount} KPM di dalamnya ikut terkunci dan tidak dapat diubah atau dihapus.`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPendingAction(null)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={isOffline}
                    onClick={() => {
                      const id = pendingAction.proposal.id;
                      setPendingAction(null);
                      onToggleProposalLock(id);
                    }}
                    className={`inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-slate-300 ${
                      pendingAction.proposal.status === 'locked'
                        ? 'bg-amber-600 hover:bg-amber-700'
                        : 'bg-slate-900 hover:bg-slate-800'
                    }`}
                  >
                    {pendingAction.proposal.status === 'locked' ? 'Ya, Buka Kunci' : 'Ya, Kunci'}
                  </button>
                </div>
              </>
            ) : pendingAction.proposal.status === 'locked' ? (
              <>
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                    <Lock className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-slate-900">Proposal Sedang Terkunci</h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      Proposal <strong>&ldquo;{pendingAction.proposal.namaProposal}&rdquo;</strong>{' '}
                      sedang berstatus Terkunci sehingga tidak dapat dihapus. Buka kunci proposal
                      terlebih dahulu untuk menghapusnya.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingAction(null)}
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  Mengerti
                </button>
              </>
            ) : (
              <>
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                    <AlertTriangle className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-slate-900">Hapus Proposal?</h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      Apakah Anda yakin ingin menghapus proposal{' '}
                      <strong>&ldquo;{pendingAction.proposal.namaProposal}&rdquo;</strong> (
                      {pendingAction.proposal.tahun})?
                    </p>
                    {pendingAction.kpmCount > 0 && (
                      <p className="mt-1.5 text-[11px] leading-relaxed text-amber-700">
                        Terdapat {pendingAction.kpmCount} data KPM pada proposal ini. Data KPM tetap
                        tersimpan dan tidak ikut terhapus.
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPendingAction(null)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={isOffline}
                    onClick={() => {
                      const id = pendingAction.proposal.id;
                      setPendingAction(null);
                      onDeleteProposal(id);
                    }}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                  >
                    Ya, Hapus
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {/* Proposal Settings Modal (Kunci / Buka Semua Proposal) */}
      {isSettingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => setIsSettingsOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Pengaturan Proposal"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl space-y-4"
          >
            <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-300 sm:hidden" />

            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-800">
                  <Settings className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-slate-900">Pengaturan Proposal</h2>
                  <p className="text-xs text-slate-500">
                    Kunci atau buka semua proposal sekaligus
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsSettingsOpen(false)}
                aria-label="Tutup pengaturan"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>

            {selectedYear !== 'all' && proposals.length !== yearScopedProposals.length && (
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setSettingsScope('current')}
                  className={`min-h-[38px] rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                    settingsScope === 'current'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tahun {selectedYear} ({yearScopedProposals.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsScope('all')}
                  className={`min-h-[38px] rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                    settingsScope === 'all'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Semua Tahun ({proposals.length})
                </button>
              </div>
            )}

            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
              <span className="font-medium text-slate-600">
                {selectedYear === 'all' || settingsScope === 'all'
                  ? 'Semua Tahun'
                  : `Tahun ${selectedYear}`}
              </span>
              <div className="flex items-center gap-3 tabular-nums">
                <span className="inline-flex items-center gap-1 font-semibold text-rose-600">
                  <Lock className="h-3.5 w-3.5" />
                  {lockedInScope.length} Terkunci
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-teal-700">
                  <Unlock className="h-3.5 w-3.5" />
                  {unlockedInScope.length} Terbuka
                </span>
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={unlockedInScope.length === 0}
                onClick={() => {
                  const scopeLabel =
                    selectedYear === 'all' || settingsScope === 'all'
                      ? 'semua tahun'
                      : `tahun ${selectedYear}`;
                  setIsSettingsOpen(false);
                  setPendingBulkAction({
                    nextStatus: 'locked',
                    targetProposals: unlockedInScope,
                    scopeLabel,
                    affectedKpmCount: countKpmsInProposals(unlockedInScope),
                  });
                }}
                className="flex min-h-[52px] w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white">
                  <Lock className="h-4.5 w-4.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-900">Kunci Semua Proposal</p>
                  <p className="text-[11px] text-slate-500">
                    {unlockedInScope.length > 0
                      ? `${unlockedInScope.length} proposal terbuka akan dikunci`
                      : 'Semua proposal pada cakupan ini sudah terkunci'}
                  </p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
              </button>

              <button
                type="button"
                disabled={lockedInScope.length === 0}
                onClick={() => {
                  const scopeLabel =
                    selectedYear === 'all' || settingsScope === 'all'
                      ? 'semua tahun'
                      : `tahun ${selectedYear}`;
                  setIsSettingsOpen(false);
                  setPendingBulkAction({
                    nextStatus: 'unlocked',
                    targetProposals: lockedInScope,
                    scopeLabel,
                    affectedKpmCount: countKpmsInProposals(lockedInScope),
                  });
                }}
                className="flex min-h-[52px] w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                  <Unlock className="h-4.5 w-4.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-900">Buka Semua Proposal</p>
                  <p className="text-[11px] text-slate-500">
                    {lockedInScope.length > 0
                      ? `${lockedInScope.length} proposal terkunci akan dibuka`
                      : 'Tidak ada proposal terkunci pada cakupan ini'}
                  </p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIsSettingsOpen(false)}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Bulk Lock / Unlock All Proposals */}
      {pendingBulkAction && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => setPendingBulkAction(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi Kunci atau Buka Semua Proposal"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl space-y-4"
          >
            <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-300 sm:hidden" />

            <div className="flex items-start gap-3">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  pendingBulkAction.nextStatus === 'locked'
                    ? 'bg-slate-100 text-slate-800'
                    : 'bg-amber-50 text-amber-700'
                }`}
              >
                {pendingBulkAction.nextStatus === 'locked' ? (
                  <Lock className="h-5 w-5" />
                ) : (
                  <Unlock className="h-5 w-5" />
                )}
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900">
                  {pendingBulkAction.nextStatus === 'locked'
                    ? 'Kunci Semua Proposal?'
                    : 'Buka Semua Proposal?'}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Apakah Anda yakin ingin{' '}
                  {pendingBulkAction.nextStatus === 'locked' ? 'mengunci' : 'membuka kunci'}{' '}
                  <strong>{pendingBulkAction.targetProposals.length} proposal</strong> pada{' '}
                  <strong>{pendingBulkAction.scopeLabel}</strong>?
                </p>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                  {pendingBulkAction.nextStatus === 'locked'
                    ? `Seluruh data pada ${pendingBulkAction.targetProposals.length} proposal tersebut dan ${pendingBulkAction.affectedKpmCount} KPM di dalamnya akan ikut terkunci.`
                    : `Setelah dibuka, seluruh data pada ${pendingBulkAction.targetProposals.length} proposal tersebut dan ${pendingBulkAction.affectedKpmCount} KPM di dalamnya dapat diubah kembali.`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setPendingBulkAction(null)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isOffline}
                onClick={() => {
                  const ids = pendingBulkAction.targetProposals.map((p) => p.id);
                  const nextStatus = pendingBulkAction.nextStatus;
                  setPendingBulkAction(null);
                  onBulkSetProposalLock?.(ids, nextStatus);
                }}
                className={`inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-slate-300 ${
                  pendingBulkAction.nextStatus === 'locked'
                    ? 'bg-slate-900 hover:bg-slate-800'
                    : 'bg-amber-600 hover:bg-amber-700'
                }`}
              >
                {pendingBulkAction.nextStatus === 'locked' ? 'Ya, Kunci Semua' : 'Ya, Buka Semua'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
