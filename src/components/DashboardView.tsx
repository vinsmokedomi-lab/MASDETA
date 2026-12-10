import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Clock,
  FileCheck2,
  FolderPlus,
  Layers,
  Lock,
  LogOut,
  MessageSquare,
  Package,
  RefreshCw,
  Search,
  Trash2,
  User,
  UserCheck,
  UserPlus,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import {
  AppNotificationItem,
  InternalUser,
  ItemBantuan,
  KpmRecord,
  ProposalRecord,
  ProposalReportMetaMap,
  ProposalSlotMap,
  SCHEDULE_CATEGORY_LABELS,
  ScheduleEventItem,
  ValidationStatus,
} from '../types/kpm';
import { TAHUN_OPTIONS } from '../data/kpmOptions';
import {
  computeSubItemRecap,
  formatUploadDateTime,
  getItemHierarchyRank,
  hasRenderableMedia,
  resolvePackageForKpm,
  resolveProposalSlotStateForGroup,
} from '../utils/imageProcessor';
import { formatScheduleIndonesianDate, getTodayLocalIsoDate } from '../utils/pdfFormatHelpers';
import { getProposalChecklistSummary } from '../utils/proposalChecklist';
import { useIsDesktopWeb } from '../utils/platform';
import { DriveImage } from './DriveImage';
import { PresenceDot } from './PresenceDot';
import { useOfflineStatus } from '../contexts/OfflineContext';

interface DashboardViewProps {
  logo: React.ReactNode;
  currentUser: InternalUser;
  unreadChatCount: number;
  selectedYear: string;
  onChangeYear: (year: string) => void;
  records: KpmRecord[];
  proposals: ProposalRecord[];
  proposalSlotMap?: ProposalSlotMap;
  proposalReportMetaMap?: ProposalReportMetaMap;
  items: ItemBantuan[];
  pendingUsersCount: number;
  duplicateNikCount: number;
  appNotifications?: AppNotificationItem[];
  bellHasUnread?: boolean;
  onOpenBell?: () => void;
  onMarkNotificationsRead?: () => void;
  onDismissNotification?: (id: string) => void;
  onClearNotifications?: () => void;
  feedback?: { type: 'success' | 'error'; message: string } | null;
  onDismissFeedback?: () => void;
  isLoading?: boolean;
  isRefreshing?: boolean;
  onRefresh?: () => void;
  isOnline?: boolean;
  offlineQueueCount?: number;
  onSyncOfflineQueue?: () => void;
  schedules?: ScheduleEventItem[];
  onOpenSchedules?: () => void;
  onOpenChat: () => void;
  onOpenProfile: () => void;
  onLogout: () => void;
  onOpenKpmList: (filter?: { status?: 'all' | ValidationStatus; item?: string }) => void;
  onOpenKpmDetail?: (record: KpmRecord) => void;
  onOpenSubItemRecap?: () => void;
  onOpenProposalList?: () => void;
  onOpenProposalDetail: (proposalId: string) => void;
  onOpenAddProposal?: () => void;
  onOpenUserApproval: () => void;
  onOpenDuplicateCheck: () => void;
  onOpenArsip?: () => void;
  onOpenDatabaseKpm?: () => void;
  onOpenDtsen?: () => void;
  onOpenPengelolaList?: () => void;
}

type MatrixFilterKey = 'all' | 'belum_dibagi' | 'kuota_kurang' | 'foto_kurang' | 'berkas_kurang';

interface ProposalMatrixRow {
  proposal: ProposalRecord;
  acceptedCount: number;
  target: number;
  quotaShortage: number;
  emptySlotsCount: number;
  distributedCount: number;
  belumDibagiCount: number;
  distributionState: 'belum_dibagi' | 'sebagian' | 'selesai' | 'kosong';
  penerimaPhotoCount: number;
  missingPenerimaCount: number;
  missingKtpCount: number;
  missingKkCount: number;
  checklistDone: number;
  checklistTotal: number;
  missingChecklistLabels: string[];
  intermezzoCount: number;
  closingCount: number;
  hasAnyIssue: boolean;
  priorityScore: number;
}

export function DashboardView({
  logo,
  currentUser,
  unreadChatCount,
  selectedYear,
  onChangeYear,
  records,
  proposals,
  proposalSlotMap = {},
  proposalReportMetaMap = {},
  items,
  pendingUsersCount,
  duplicateNikCount,
  appNotifications = [],
  bellHasUnread,
  onOpenBell,
  onMarkNotificationsRead,
  onDismissNotification,
  onClearNotifications,
  feedback,
  onDismissFeedback,
  isLoading = false,
  isRefreshing = false,
  onRefresh,
  isOnline = true,
  offlineQueueCount = 0,
  onSyncOfflineQueue,
  schedules = [],
  onOpenSchedules,
  onOpenChat,
  onOpenProfile,
  onLogout,
  onOpenKpmList,
  onOpenKpmDetail,
  onOpenSubItemRecap,
  onOpenProposalList,
  onOpenProposalDetail,
  onOpenAddProposal,
  onOpenUserApproval,
  onOpenDuplicateCheck,
  onOpenArsip,
  onOpenDatabaseKpm,
  onOpenDtsen,
  onOpenPengelolaList,
}: DashboardViewProps) {
  const [openHeaderMenu, setOpenHeaderMenu] = useState<'none' | 'notifications' | 'profile'>('none');
  const [dismissedPendingBellCount, setDismissedPendingBellCount] = useState(0);
  const [matrixFilter, setMatrixFilter] = useState<MatrixFilterKey>('all');
  const [matrixSearch, setMatrixSearch] = useState('');
  const [showAllMatrixRows, setShowAllMatrixRows] = useState(false);
  const headerActionsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (pendingUsersCount < dismissedPendingBellCount) {
      setDismissedPendingBellCount(pendingUsersCount);
    }
  }, [pendingUsersCount, dismissedPendingBellCount]);

  useEffect(() => {
    if (openHeaderMenu === 'none') return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (headerActionsRef.current && !headerActionsRef.current.contains(e.target as Node)) {
        setOpenHeaderMenu('none');
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenHeaderMenu('none');
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openHeaderMenu]);

  const yearOptions = useMemo(() => {
    const set = new Set<string>(TAHUN_OPTIONS);
    records.forEach((r) => {
      if (r.tahun) set.add(r.tahun);
    });
    proposals.forEach((p) => {
      if (p.tahun) set.add(p.tahun);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [records, proposals]);

  const filteredRecords = useMemo(() => {
    if (selectedYear === 'all') return records;
    return records.filter((r) => r.tahun === selectedYear);
  }, [records, selectedYear]);

  const filteredProposals = useMemo(() => {
    if (selectedYear === 'all') return proposals;
    return proposals.filter((p) => p.tahun === selectedYear);
  }, [proposals, selectedYear]);

  const acceptedYearRecords = useMemo(
    () => filteredRecords.filter((r) => r.validasi === 'accepted'),
    [filteredRecords]
  );

  const kpmStats = useMemo(() => {
    const accepted = acceptedYearRecords.length;
    const pending = records.filter((r) => r.validasi === 'pending' && !(r.proposal || '').trim()).length;
    const rejected = records.filter((r) => r.validasi === 'rejected' && !(r.proposal || '').trim()).length;
    return {
      accepted,
      pending,
      rejected,
      total: accepted,
    };
  }, [acceptedYearRecords, records]);

  // Item package delivery overview (per-KPM completed item package & sub-item unit status)
  const itemDeliveryOverview = useMemo(() => {
    const recap = computeSubItemRecap(acceptedYearRecords, items);
    const completeIds = new Set<string>();
    for (const row of recap.kpmRows) {
      if (row.debtStatus === 'complete') {
        completeIds.add(row.record.id);
      }
    }
    const totalPackages = recap.kpmRows.length;
    const deliveredPackages = completeIds.size;
    const pendingPackages = Math.max(0, totalPackages - deliveredPackages);
    const pctDelivered =
      totalPackages > 0 ? Math.round((deliveredPackages / totalPackages) * 100) : 0;
    const pctUnits =
      recap.totalUnits > 0 ? Math.round((recap.totalDelivered / recap.totalUnits) * 100) : 0;
    return {
      completeIds,
      totalPackages,
      deliveredPackages,
      pendingPackages,
      pctDelivered,
      totalDeliveredUnits: recap.totalDelivered,
      totalUnits: recap.totalUnits,
      totalPendingUnits: recap.totalPending,
      pctUnits,
    };
  }, [acceptedYearRecords, items]);

  // DTSEN classification breakdown (khusus KPM aktif berstatus Diterima)
  const dtsenStats = useMemo(() => {
    let priorityCount = 0;
    let reviewCount = 0;
    let highCount = 0;
    let notFoundCount = 0;
    let unassignedCount = 0;

    for (const r of acceptedYearRecords) {
      const raw = (r.dtsen || '').trim();
      const d = raw.replace(/^desil\s+/i, '').trim();
      if (d === '1 - 5' || d === '1-5' || d === '1' || d === '2' || d === '3' || d === '4') {
        priorityCount += 1;
      } else if (d === '5') {
        reviewCount += 1;
      } else if (
        d === '6' ||
        d === '7' ||
        d === '8' ||
        d === '9' ||
        d === '10' ||
        d === '6 - 10' ||
        d === '6-10'
      ) {
        highCount += 1;
      } else if (raw.toLowerCase() === 'data tidak ditemukan') {
        notFoundCount += 1;
      } else {
        unassignedCount += 1;
      }
    }

    const total = acceptedYearRecords.length;
    const priorityPct = total > 0 ? Math.round((priorityCount / total) * 100) : 0;
    const rawSegments = [
      { key: 'd14', label: 'Desil 1–4', count: priorityCount, barClass: 'bg-teal-700' },
      { key: 'd5', label: 'Desil 5', count: reviewCount, barClass: 'bg-amber-500' },
      { key: 'd610', label: 'Desil 6–10', count: highCount, barClass: 'bg-rose-600' },
      { key: 'notfound', label: 'Tidak Ditemukan', count: notFoundCount, barClass: 'bg-slate-900' },
      { key: 'unassigned', label: 'Belum Ada Desil', count: unassignedCount, barClass: 'bg-slate-300' },
    ];
    const segments = rawSegments
      .filter((s) => s.count > 0)
      .map((s) => ({
        ...s,
        pct: total > 0 ? (s.count / total) * 100 : 0,
      }));

    return {
      priorityCount,
      reviewCount,
      highCount,
      notFoundCount,
      unassignedCount,
      total,
      priorityPct,
      segments,
    };
  }, [acceptedYearRecords]);

  // Comprehensive Proposal Readiness Matrix ("Kisi-Kisi Kekurangan & Belum Dibagi")
  const proposalMatrixRows = useMemo<ProposalMatrixRow[]>(() => {
    const recordsByPropId = new Map<string, KpmRecord[]>();
    const recordsByNameYear = new Map<string, KpmRecord[]>();
    const proposalIds = new Set(filteredProposals.map((p) => p.id));

    for (const r of acceptedYearRecords) {
      if (r.proposalId && proposalIds.has(r.proposalId)) {
        const list = recordsByPropId.get(r.proposalId) ?? [];
        list.push(r);
        recordsByPropId.set(r.proposalId, list);
      } else if (r.proposal) {
        const key = `${r.tahun}::${r.proposal.trim().toLowerCase()}`;
        const list = recordsByNameYear.get(key) ?? [];
        list.push(r);
        recordsByNameYear.set(key, list);
      }
    }

    const mapped = filteredProposals.map((prop) => {
      const byId = recordsByPropId.get(prop.id) ?? [];
      const byName =
        recordsByNameYear.get(`${prop.tahun}::${prop.namaProposal.trim().toLowerCase()}`) ?? [];
      const groupRecords = byId.length > 0 && byName.length > 0 ? [...byId, ...byName] : byId.length > 0 ? byId : byName;

      const acceptedCount = groupRecords.length;
      const target = prop.jumlahKpm ?? 66;
      const quotaShortage = Math.max(0, target - acceptedCount);

      const { state: slotState } = resolveProposalSlotStateForGroup(
        proposalSlotMap,
        prop.id,
        prop.namaProposal,
        prop.tahun,
        proposals
      );
      const emptySlotsCount = slotState?.emptySlots?.length ?? 0;

      let distributedCount = 0;
      let penerimaPhotoCount = 0;
      let missingKtpCount = 0;
      let missingKkCount = 0;

      for (const rec of groupRecords) {
        const hasPenerima = hasRenderableMedia(rec.documents?.penerima);
        if (hasPenerima) penerimaPhotoCount += 1;
        if (!hasRenderableMedia(rec.documents?.ktp)) missingKtpCount += 1;
        if (!hasRenderableMedia(rec.documents?.kk)) missingKkCount += 1;

        const isDistributed =
          Boolean(rec.attendance?.present) ||
          hasPenerima ||
          itemDeliveryOverview.completeIds.has(rec.id);
        if (isDistributed) distributedCount += 1;
      }

      const belumDibagiCount = Math.max(0, acceptedCount - distributedCount);
      const missingPenerimaCount = Math.max(0, acceptedCount - penerimaPhotoCount);

      let distributionState: ProposalMatrixRow['distributionState'] = 'selesai';
      if (acceptedCount === 0) {
        distributionState = 'kosong';
      } else if (distributedCount === 0) {
        distributionState = 'belum_dibagi';
      } else if (distributedCount < acceptedCount) {
        distributionState = 'sebagian';
      }

      const checklistSummary = getProposalChecklistSummary(prop.checklist, prop.documents);
      const missingChecklistLabels = checklistSummary.missingLabels;
      const checklistDone = checklistSummary.doneCount;
      const checklistTotal = checklistSummary.totalCount;

      const album = proposalReportMetaMap[prop.id]?.album;
      const intermezzoCount =
        (album?.page1Photos?.length ?? 0) + (album?.page2Photos?.length ?? 0);
      const closingCount = album?.closingPhotos?.length ?? 0;

      const hasAnyIssue =
        distributionState === 'belum_dibagi' ||
        distributionState === 'sebagian' ||
        quotaShortage > 0 ||
        emptySlotsCount > 0 ||
        missingPenerimaCount > 0 ||
        missingChecklistLabels.length > 0;

      // Priority ordering: Belum Dibagi > Sebagian > Kurang Kuota/Slot > Kurang Foto > Kurang Berkas > Selesai
      let priorityScore = 0;
      if (distributionState === 'belum_dibagi') priorityScore += 1000;
      else if (distributionState === 'sebagian') priorityScore += 700;
      else if (distributionState === 'kosong') priorityScore += 650;
      if (emptySlotsCount > 0) priorityScore += 200 + emptySlotsCount * 5;
      if (quotaShortage > 0) priorityScore += 120 + quotaShortage;
      if (missingPenerimaCount > 0) priorityScore += 60;
      if (!prop.checklist.dinas) priorityScore += 45;
      if (missingChecklistLabels.length > 0) priorityScore += missingChecklistLabels.length * 4;

      return {
        proposal: prop,
        acceptedCount,
        target,
        quotaShortage,
        emptySlotsCount,
        distributedCount,
        belumDibagiCount,
        distributionState,
        penerimaPhotoCount,
        missingPenerimaCount,
        missingKtpCount,
        missingKkCount,
        checklistDone,
        checklistTotal,
        missingChecklistLabels,
        intermezzoCount,
        closingCount,
        hasAnyIssue,
        priorityScore,
      };
    });

    return mapped.sort((a, b) => {
      if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
      return (b.proposal.updatedAt || b.proposal.createdAt).localeCompare(
        a.proposal.updatedAt || a.proposal.createdAt
      );
    });
  }, [
    filteredProposals,
    acceptedYearRecords,
    proposalSlotMap,
    proposals,
    itemDeliveryOverview.completeIds,
    proposalReportMetaMap,
  ]);

  // Executive KPI Summaries derived directly from the matrix & accepted records
  const executiveMetrics = useMemo(() => {
    let totalQuota = 0;
    let totalShortage = 0;
    let totalEmptySlots = 0;
    let proposalsZeroDistributed = 0;
    let proposalsPartialDistributed = 0;
    let proposalsWithIntermezzo = 0;
    let pendingDinasCount = 0;

    for (const row of proposalMatrixRows) {
      totalQuota += row.target;
      totalShortage += row.quotaShortage;
      totalEmptySlots += row.emptySlotsCount;
      if (row.distributionState === 'belum_dibagi' || row.distributionState === 'kosong') {
        proposalsZeroDistributed += 1;
      } else if (row.distributionState === 'sebagian') {
        proposalsPartialDistributed += 1;
      }
      if (row.intermezzoCount > 0) proposalsWithIntermezzo += 1;
      if (!row.proposal.checklist.dinas) pendingDinasCount += 1;
    }

    let distributedCount = 0;
    let penerimaCount = 0;
    let missingKtpCount = 0;
    let missingKkCount = 0;

    for (const rec of acceptedYearRecords) {
      const hasPenerima = hasRenderableMedia(rec.documents?.penerima);
      if (hasPenerima) penerimaCount += 1;
      if (!hasRenderableMedia(rec.documents?.ktp)) missingKtpCount += 1;
      if (!hasRenderableMedia(rec.documents?.kk)) missingKkCount += 1;
      if (
        Boolean(rec.attendance?.present) ||
        hasPenerima ||
        itemDeliveryOverview.completeIds.has(rec.id)
      ) {
        distributedCount += 1;
      }
    }

    const totalAccepted = acceptedYearRecords.length;
    const belumDibagiCount = Math.max(0, totalAccepted - distributedCount);
    const missingPenerimaCount = Math.max(0, totalAccepted - penerimaCount);
    const fillPct = totalQuota > 0 ? Math.min(100, Math.round((totalAccepted / totalQuota) * 100)) : 0;
    const distributedPct =
      totalAccepted > 0 ? Math.round((distributedCount / totalAccepted) * 100) : 0;
    const penerimaPct = totalAccepted > 0 ? Math.round((penerimaCount / totalAccepted) * 100) : 0;

    return {
      totalQuota,
      totalShortage,
      totalEmptySlots,
      fillPct,
      distributedCount,
      belumDibagiCount,
      distributedPct,
      proposalsZeroDistributed,
      proposalsPartialDistributed,
      proposalsBelumSelesaiBagi: proposalsZeroDistributed + proposalsPartialDistributed,
      penerimaCount,
      missingPenerimaCount,
      penerimaPct,
      missingKtpCount,
      missingKkCount,
      proposalsWithIntermezzo,
      pendingDinasCount,
    };
  }, [proposalMatrixRows, acceptedYearRecords, itemDeliveryOverview.completeIds]);

  const matrixCounts = useMemo(() => {
    let belumDibagi = 0;
    let kuotaKurang = 0;
    let fotoKurang = 0;
    let berkasKurang = 0;
    for (const row of proposalMatrixRows) {
      if (
        row.distributionState === 'belum_dibagi' ||
        row.distributionState === 'sebagian' ||
        row.distributionState === 'kosong'
      ) {
        belumDibagi += 1;
      }
      if (row.quotaShortage > 0 || row.emptySlotsCount > 0) {
        kuotaKurang += 1;
      }
      if (row.missingPenerimaCount > 0) {
        fotoKurang += 1;
      }
      if (row.missingChecklistLabels.length > 0) {
        berkasKurang += 1;
      }
    }
    return { belumDibagi, kuotaKurang, fotoKurang, berkasKurang };
  }, [proposalMatrixRows]);

  const filteredMatrixRows = useMemo(() => {
    const q = matrixSearch.trim().toLowerCase();
    return proposalMatrixRows.filter((row) => {
      if (matrixFilter === 'belum_dibagi') {
        if (row.distributionState === 'selesai') return false;
      } else if (matrixFilter === 'kuota_kurang') {
        if (row.quotaShortage === 0 && row.emptySlotsCount === 0) return false;
      } else if (matrixFilter === 'foto_kurang') {
        if (row.missingPenerimaCount === 0) return false;
      } else if (matrixFilter === 'berkas_kurang') {
        if (row.missingChecklistLabels.length === 0) return false;
      }

      if (q) {
        const hay = `${row.proposal.namaProposal} ${row.proposal.kecamatan || ''} ${row.proposal.kelurahan || ''} ${row.proposal.tipe} ${row.proposal.tahun}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [proposalMatrixRows, matrixFilter, matrixSearch]);

  const visibleMatrixRows = useMemo(() => {
    if (showAllMatrixRows || matrixSearch.trim()) return filteredMatrixRows;
    return filteredMatrixRows.slice(0, 10);
  }, [filteredMatrixRows, showAllMatrixRows, matrixSearch]);

  // Item packages breakdown
  const itemBreakdown = useMemo(() => {
    const itemMap = new Map<
      string,
      {
        code: string;
        name: string;
        total: number;
      }
    >();

    for (const rec of acceptedYearRecords) {
      const code = (rec.item || '').trim();
      if (!code) continue;
      const pkg = resolvePackageForKpm(items, rec.tahun, code);
      const existing = itemMap.get(code) ?? {
        code,
        name: pkg.name || code,
        total: 0,
      };
      existing.total += 1;
      itemMap.set(code, existing);
    }

    const list = Array.from(itemMap.values()).sort((a, b) => {
      const rankA = getItemHierarchyRank(a.code, selectedYear, items);
      const rankB = getItemHierarchyRank(b.code, selectedYear, items);
      if (rankA !== rankB) return rankA - rankB;
      return a.code.localeCompare(b.code, 'id');
    });
    const maxTotal = list.reduce((m, item) => Math.max(m, item.total), 1);
    return { list, maxTotal };
  }, [acceptedYearRecords, items, selectedYear]);

  const missingItemCount = useMemo(
    () => acceptedYearRecords.filter((r) => !(r.item || '').trim()).length,
    [acceptedYearRecords]
  );

  // Top field coordinators
  const pengelolaBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of acceptedYearRecords) {
      const name = (r.pengelola || '').trim();
      if (!name) continue;
      map.set(name, (map.get(name) ?? 0) + 1);
    }
    const sorted = Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'id'));
    const maxCount = sorted[0]?.count || 1;
    return {
      top: sorted.slice(0, 5),
      totalCoordinators: sorted.length,
      maxCount,
    };
  }, [acceptedYearRecords]);

  const recentActivityRecords = useMemo(() => {
    return [...filteredRecords]
      .sort((a, b) =>
        (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '')
      )
      .slice(0, 3);
  }, [filteredRecords]);

  const yearDisplayLabel = selectedYear === 'all' ? 'Semua Tahun' : `Tahun ${selectedYear}`;

  const incompleteQuotaProposals = useMemo(
    () => proposalMatrixRows.filter((row) => row.quotaShortage > 0),
    [proposalMatrixRows]
  );

  const proposalsWithEmptySlots = useMemo(
    () => proposalMatrixRows.filter((row) => row.emptySlotsCount > 0),
    [proposalMatrixRows]
  );

  const urgentSchedules = useMemo(() => {
    const limitDate = getTodayLocalIsoDate(3);
    return schedules
      .filter((s) => !s.completed && s.targetDate <= limitDate)
      .sort((a, b) => a.targetDate.localeCompare(b.targetDate));
  }, [schedules]);

  const upcomingSchedules = useMemo(() => {
    return schedules
      .filter((s) => !s.completed)
      .sort((a, b) => a.targetDate.localeCompare(b.targetDate))
      .slice(0, 4);
  }, [schedules]);

  const hasAttentionItems =
    (currentUser.role === 'SuperAdmin' && pendingUsersCount > 0) ||
    duplicateNikCount > 0 ||
    missingItemCount > 0 ||
    executiveMetrics.totalEmptySlots > 0 ||
    executiveMetrics.pendingDinasCount > 0 ||
    incompleteQuotaProposals.length > 0 ||
    urgentSchedules.length > 0;

  const visibleNotifications = useMemo(
    () =>
      appNotifications.filter(
        (n) => n.type !== 'user_registered' || currentUser.role === 'SuperAdmin'
      ),
    [appNotifications, currentUser.role]
  );

  const unreadAppNotifCount = useMemo(
    () => visibleNotifications.filter((n) => !n.read).length,
    [visibleNotifications]
  );

  const showBellRedDot =
    bellHasUnread !== undefined
      ? bellHasUnread
      : unreadChatCount > 0 || unreadAppNotifCount > 0;

  const { isOffline } = useOfflineStatus();
  const isDesktopWeb = useIsDesktopWeb();

  const matrixFilterTabs: Array<{ key: MatrixFilterKey; label: string; count: number }> = [
    { key: 'all', label: 'Semua', count: proposalMatrixRows.length },
    { key: 'belum_dibagi', label: 'Belum Dibagi', count: matrixCounts.belumDibagi },
    { key: 'kuota_kurang', label: 'Kuota / Slot', count: matrixCounts.kuotaKurang },
    { key: 'foto_kurang', label: 'Foto Kurang', count: matrixCounts.fotoKurang },
    { key: 'berkas_kurang', label: 'Berkas / Dinas', count: matrixCounts.berkasKurang },
  ];

  return (
    <div className={`min-h-screen pb-24 ${isDesktopWeb ? 'md:pb-12' : ''}`}>
      {/* Mobile / Android Top Bar */}
      {!isDesktopWeb && (
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-2.5">
            <div>{logo}</div>
            <h1 className="whitespace-nowrap text-base font-bold tracking-tight text-slate-900">
              MASDETA
            </h1>
          </div>

          <div ref={headerActionsRef} className="relative flex shrink-0 items-center gap-2">
            {onRefresh && (
              <button
                type="button"
                disabled={isOffline || isRefreshing}
                onClick={onRefresh}
                aria-label="Segarkan data"
                title={isOffline ? 'Mode Offline' : 'Segarkan data terbaru'}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin text-teal-700' : ''}`} />
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                setOpenHeaderMenu((prev) => {
                  const next = prev === 'notifications' ? 'none' : 'notifications';
                  if (next === 'notifications') {
                    onOpenBell?.();
                    if (unreadAppNotifCount > 0) {
                      onMarkNotificationsRead?.();
                    }
                  }
                  return next;
                })
              }
              aria-label="Notifikasi"
              aria-expanded={openHeaderMenu === 'notifications'}
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50"
            >
              <Bell className="h-4.5 w-4.5" />
              {showBellRedDot && (
                <span className="absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-rose-600" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setOpenHeaderMenu((prev) => (prev === 'profile' ? 'none' : 'profile'))}
              aria-label="Menu akun dan chat"
              aria-expanded={openHeaderMenu === 'profile'}
              className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white transition-colors hover:bg-slate-50"
            >
              <div className="relative flex h-8 w-8 items-center justify-center overflow-visible rounded-lg bg-teal-50 text-teal-800">
                {currentUser.fotoDataUrl ? (
                  <DriveImage
                    src={currentUser.fotoDataUrl}
                    thumbnailUrl={currentUser.fotoThumbnailUrl}
                    alt={currentUser.nama}
                    className="h-full w-full rounded-lg object-cover"
                  />
                ) : (
                  <User className="h-4 w-4" />
                )}
                <PresenceDot
                  status={currentUser.presenceStatus}
                  size="sm"
                  className="absolute -right-0.5 -bottom-0.5"
                />
              </div>
            </button>

            {openHeaderMenu === 'notifications' && (
              <div className="absolute top-12 right-0 z-40 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg">
                <div className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-900">Notifikasi</span>
                    {unreadChatCount > 0 && (
                      <span className="text-[11px] font-semibold text-rose-600 tabular-nums">
                        {unreadChatCount} chat
                      </span>
                    )}
                  </div>
                  {(visibleNotifications.length > 0 ||
                    unreadChatCount > 0 ||
                    (currentUser.role === 'SuperAdmin' &&
                      pendingUsersCount > dismissedPendingBellCount)) &&
                    onClearNotifications && (
                      <button
                        type="button"
                        onClick={() => {
                          setDismissedPendingBellCount(pendingUsersCount);
                          onClearNotifications();
                        }}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-rose-600 transition-colors hover:bg-rose-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Bersihkan</span>
                      </button>
                    )}
                </div>

                <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                  {unreadChatCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenHeaderMenu('none');
                        onOpenChat();
                      }}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-slate-50"
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
                        <MessageSquare className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-900">
                          {unreadChatCount} Pesan Chat Baru
                        </p>
                        <p className="text-[11px] text-slate-500">Ketuk untuk membuka Chat</p>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                    </button>
                  )}

                  {visibleNotifications.map((notif) => (
                    <div
                      key={notif.id}
                      className={`flex items-start gap-2.5 px-3.5 py-2.5 transition-colors hover:bg-slate-50 ${
                        !notif.read ? 'bg-teal-50/35' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setOpenHeaderMenu('none');
                          if (notif.targetAction === 'users' && currentUser.role === 'SuperAdmin') {
                            onOpenUserApproval();
                          } else if (notif.targetAction === 'proposals') {
                            onOpenProposalList?.();
                          }
                        }}
                        className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                      >
                        <div
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                            notif.type === 'proposal_deleted'
                              ? 'bg-rose-50 text-rose-600'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {notif.type === 'proposal_deleted' ? (
                            <Trash2 className="h-4 w-4" />
                          ) : (
                            <UserPlus className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-slate-900">{notif.title}</p>
                          <p className="mt-0.5 text-[11px] leading-snug text-slate-600">
                            {notif.message}
                          </p>
                          <p className="mt-0.5 text-[10px] text-slate-400">
                            {formatUploadDateTime(notif.createdAt)}
                          </p>
                        </div>
                      </button>
                      {onDismissNotification && (
                        <button
                          type="button"
                          onClick={() => onDismissNotification(notif.id)}
                          aria-label="Hapus notifikasi"
                          className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}

                  {pendingUsersCount > dismissedPendingBellCount &&
                    currentUser.role === 'SuperAdmin' &&
                    !visibleNotifications.some((n) => n.type === 'user_registered') && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpenHeaderMenu('none');
                          onOpenUserApproval();
                        }}
                        className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-slate-50"
                      >
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                          <UserCheck className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-slate-900">
                            {pendingUsersCount} Pendaftar User Baru
                          </p>
                          <p className="text-[11px] text-slate-500">Menunggu persetujuan SuperAdmin</p>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                      </button>
                    )}

                  {unreadChatCount === 0 &&
                    visibleNotifications.length === 0 &&
                    (currentUser.role !== 'SuperAdmin' ||
                      pendingUsersCount <= dismissedPendingBellCount) && (
                      <div className="px-4 py-7 text-center text-xs text-slate-500">
                        Tidak ada notifikasi.
                      </div>
                    )}
                </div>
              </div>
            )}

            {openHeaderMenu === 'profile' && (
              <div className="absolute top-12 right-0 z-40 w-52 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg">
                <div className="border-b border-slate-100 px-3.5 py-2.5">
                  <p className="truncate text-xs font-bold text-slate-900">{currentUser.nama}</p>
                  <p className="truncate text-[11px] text-slate-500">{currentUser.role}</p>
                </div>
                <div className="divide-y divide-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenHeaderMenu('none');
                      onOpenProfile();
                    }}
                    className="flex min-h-[44px] w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50"
                  >
                    <User className="h-4 w-4 text-teal-700" />
                    <span>Buka Profil</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenHeaderMenu('none');
                      onOpenChat();
                    }}
                    className="flex min-h-[44px] w-full items-center justify-between gap-2.5 px-3.5 py-2.5 text-left text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50"
                  >
                    <span className="flex items-center gap-2.5">
                      <MessageSquare className="h-4 w-4 text-teal-700" />
                      <span>Obrolan</span>
                    </span>
                    {unreadChatCount > 0 && (
                      <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-600 px-1.5 text-[10px] font-bold text-white tabular-nums">
                        {unreadChatCount}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenHeaderMenu('none');
                      onLogout();
                    }}
                    className="flex min-h-[44px] w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50"
                  >
                    <LogOut className="h-4 w-4 text-rose-600" />
                    <span>Keluar</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </header>
      )}

      {/* Desktop Sticky Header */}
      {isDesktopWeb && (
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-md">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-6">
            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold tracking-tight text-slate-900">
                Dashboard Operasional · {yearDisplayLabel}
              </h1>
              <p className="mt-0.5 truncate text-xs text-slate-500 tabular-nums">
                {currentUser.nama} · {currentUser.role} · {filteredProposals.length} Proposal ·{' '}
                {kpmStats.accepted} KPM Diterima
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <label htmlFor="dashboard-web-year" className="text-xs font-medium text-slate-500">
                Tahun
              </label>
              <div className="relative inline-flex min-h-[38px] min-w-[126px] items-center rounded-xl border border-slate-200 bg-white transition-colors hover:border-slate-300">
                <select
                  id="dashboard-web-year"
                  aria-label="Pilih tahun anggaran"
                  value={selectedYear}
                  onChange={(e) => onChangeYear(e.target.value)}
                  className="h-full min-h-[38px] w-full cursor-pointer appearance-none bg-transparent py-1.5 pr-8 pl-3 text-xs font-bold text-slate-800 focus:outline-none tabular-nums"
                >
                  {yearOptions.map((year) => (
                    <option key={year} value={year} className="text-slate-900">
                      {year}
                    </option>
                  ))}
                  <option value="all" className="text-slate-900">
                    Semua Tahun
                  </option>
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 h-4 w-4 text-slate-500" />
              </div>
              {onRefresh && (
                <button
                  type="button"
                  disabled={isOffline || isRefreshing}
                  onClick={onRefresh}
                  title={isOffline ? 'Mode Offline' : 'Muat ulang data terbaru dari server'}
                  className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:border-teal-200 hover:bg-teal-50 hover:text-teal-800 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin text-teal-700' : ''}`} />
                  <span>{isRefreshing ? 'Menyegarkan...' : 'Segarkan'}</span>
                </button>
              )}
            </div>
          </div>
        </header>
      )}

      <main
        className={`space-y-4 px-4 pt-4 ${
          isDesktopWeb ? 'md:mx-auto md:max-w-[1440px] md:px-6 md:pt-5' : ''
        }`}
      >
        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              feedback.type === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-800'
                : 'border-teal-200 bg-teal-50 text-teal-900'
            }`}
          >
            <span>{feedback.message}</span>
            {onDismissFeedback && (
              <button
                type="button"
                onClick={onDismissFeedback}
                aria-label="Tutup pemberitahuan"
                className="shrink-0 rounded-lg p-1 hover:bg-black/5"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Offline / Sync Banner */}
        {(!isOnline || offlineQueueCount > 0) && (
          <section className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                {!isOnline ? <WifiOff className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />}
              </div>
              <div className="min-w-0">
                <p className="font-bold">
                  {!isOnline
                    ? 'Mode Offline Aktif'
                    : `${offlineQueueCount} Perubahan Menunggu Sinkronisasi`}
                </p>
                <p className="text-[11px] text-amber-800">
                  {!isOnline
                    ? offlineQueueCount > 0
                      ? `${offlineQueueCount} antrean tersimpan lokal dan siap dikirim otomatis.`
                      : 'Perubahan data akan disimpan sementara di perangkat.'
                    : 'Koneksi kembali aktif. Kirim antrean perubahan ke server sekarang.'}
                </p>
              </div>
            </div>
            {isOnline && offlineQueueCount > 0 && onSyncOfflineQueue && (
              <button
                type="button"
                onClick={onSyncOfflineQueue}
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-amber-700 px-3 text-[11px] font-semibold text-white hover:bg-amber-800"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Sinkronkan</span>
              </button>
            )}
          </section>
        )}

        {/* Mobile Compact Context & Year Selector Strip */}
        {!isDesktopWeb && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-slate-900">Halo, {currentUser.nama}</p>
              <p className="truncate text-[11px] text-slate-500 tabular-nums">
                {currentUser.role} · {filteredProposals.length} Proposal · {kpmStats.accepted} KPM
              </p>
            </div>
            <div className="relative inline-flex min-h-[38px] min-w-[106px] shrink-0 items-center rounded-lg border border-slate-200 bg-slate-50">
              <select
                aria-label="Pilih tahun anggaran"
                value={selectedYear}
                onChange={(e) => onChangeYear(e.target.value)}
                className="h-full min-h-[38px] w-full cursor-pointer appearance-none bg-transparent py-1.5 pr-8 pl-3 text-xs font-bold text-slate-800 focus:outline-none tabular-nums"
              >
                {yearOptions.map((year) => (
                  <option key={year} value={year} className="text-slate-900">
                    {year}
                  </option>
                ))}
                <option value="all" className="text-slate-900">
                  Semua Tahun
                </option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-slate-500" />
            </div>
          </div>
        )}

        {isLoading && records.length === 0 ? (
          <div className="space-y-4 animate-pulse">
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              <div className="h-32 rounded-xl bg-slate-200" />
              <div className="h-32 rounded-xl bg-slate-200" />
              <div className="h-32 rounded-xl bg-slate-200" />
              <div className="h-32 rounded-xl bg-slate-200" />
            </div>
            <div className="h-72 rounded-xl bg-slate-200" />
          </div>
        ) : (
          <>
            {/* 1. EXECUTIVE 4-COLUMN KPI STRIP */}
            <section
              className={
                isDesktopWeb
                  ? 'grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4'
                  : 'grid grid-cols-1 gap-3'
              }
            >
              {/* KPI 1: Kuota & Keterisian */}
              <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-500">Kuota &amp; Keterisian</span>
                    <button
                      type="button"
                      onClick={() => onOpenKpmList({ status: 'accepted' })}
                      className="text-xs font-semibold text-teal-700 hover:underline whitespace-nowrap"
                    >
                      Daftar KPM
                    </button>
                  </div>
                  <div className="mt-1.5 flex items-baseline justify-between gap-2">
                    <p className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
                      {kpmStats.accepted}
                      <span className="text-sm font-medium text-slate-400">
                        /{executiveMetrics.totalQuota}
                      </span>
                    </p>
                    <span className="text-xs font-semibold text-teal-700 tabular-nums">
                      {executiveMetrics.fillPct}% terisi
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-teal-700"
                      style={{ width: `${executiveMetrics.fillPct}%` }}
                    />
                  </div>
                </div>

                <div className="mt-3 space-y-1 border-t border-slate-100 pt-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-slate-500">Kekurangan Kuota</span>
                    <span
                      className={`shrink-0 text-right font-semibold tabular-nums whitespace-nowrap ${
                        executiveMetrics.totalShortage > 0 || executiveMetrics.totalEmptySlots > 0
                          ? 'text-amber-700'
                          : 'text-teal-700'
                      }`}
                    >
                      {executiveMetrics.totalShortage > 0
                        ? `-${executiveMetrics.totalShortage} KPM`
                        : 'Kuota penuh'}
                      {executiveMetrics.totalEmptySlots > 0
                        ? ` · ${executiveMetrics.totalEmptySlots} slot`
                        : ''}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenDatabaseKpm ? onOpenDatabaseKpm() : onOpenKpmList({ status: 'pending' })
                      }
                      className="hover:text-slate-900 hover:underline"
                    >
                      Database: <strong className="text-slate-800">{kpmStats.pending}</strong>
                    </button>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenArsip ? onOpenArsip() : onOpenKpmList({ status: 'rejected' })
                      }
                      className="hover:text-slate-900 hover:underline"
                    >
                      Arsip Ditolak: <strong className="text-slate-800">{kpmStats.rejected}</strong>
                    </button>
                  </div>
                </div>
              </div>

              {/* KPI 2: Penyaluran & Belum Dibagi */}
              <button
                type="button"
                onClick={() => {
                  setMatrixFilter('belum_dibagi');
                }}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-slate-300 hover:bg-slate-50/60"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-500">Penyaluran Bantuan</span>
                    <Package className="h-4 w-4 shrink-0 text-teal-700" />
                  </div>
                  <div className="mt-1.5 flex items-baseline justify-between gap-2">
                    <p
                      className={`text-2xl font-bold tracking-tight tabular-nums ${
                        executiveMetrics.belumDibagiCount > 0 ? 'text-rose-700' : 'text-teal-700'
                      }`}
                    >
                      {executiveMetrics.belumDibagiCount}
                      <span className="ml-1 text-xs font-medium text-slate-500">belum dibagi</span>
                    </p>
                    <span className="text-xs font-semibold text-slate-700 tabular-nums">
                      {executiveMetrics.distributedPct}%
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-teal-700"
                      style={{ width: `${executiveMetrics.distributedPct}%` }}
                    />
                  </div>
                </div>

                <div className="mt-3 space-y-1 border-t border-slate-100 pt-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-slate-500">Proposal Belum Selesai</span>
                    <span
                      className={`shrink-0 text-right font-semibold tabular-nums whitespace-nowrap ${
                        executiveMetrics.proposalsBelumSelesaiBagi > 0
                          ? 'text-rose-700'
                          : 'text-teal-700'
                      }`}
                    >
                      {executiveMetrics.proposalsBelumSelesaiBagi}/{filteredProposals.length} proposal
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums">
                    <span>
                      Sudah diterima: <strong className="text-slate-800">{executiveMetrics.distributedCount}</strong>
                    </span>
                    <span>
                      Sub-item: <strong className="text-slate-800">{itemDeliveryOverview.pctUnits}%</strong>
                    </span>
                  </div>
                </div>
              </button>

              {/* KPI 3: Dokumentasi & Laporan F4 */}
              <button
                type="button"
                onClick={() => {
                  setMatrixFilter('foto_kurang');
                }}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-slate-300 hover:bg-slate-50/60"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-500">Dokumentasi &amp; Laporan</span>
                    <Camera className="h-4 w-4 shrink-0 text-teal-700" />
                  </div>
                  <div className="mt-1.5 flex items-baseline justify-between gap-2">
                    <p className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
                      {executiveMetrics.penerimaCount}
                      <span className="text-sm font-medium text-slate-400">
                        /{kpmStats.accepted}
                      </span>
                    </p>
                    <span
                      className={`text-xs font-semibold tabular-nums ${
                        executiveMetrics.missingPenerimaCount > 0 ? 'text-amber-700' : 'text-teal-700'
                      }`}
                    >
                      {executiveMetrics.missingPenerimaCount > 0
                        ? `-${executiveMetrics.missingPenerimaCount} foto`
                        : 'Foto lengkap'}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-teal-700"
                      style={{ width: `${executiveMetrics.penerimaPct}%` }}
                    />
                  </div>
                </div>

                <div className="mt-3 space-y-1 border-t border-slate-100 pt-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-slate-500">Kurang Berkas KPM</span>
                    <span className="shrink-0 text-right font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                      {executiveMetrics.missingKtpCount} KTP · {executiveMetrics.missingKkCount} KK
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums">
                    <span className="min-w-0 truncate">Album Intermezzo F4</span>
                    <strong className="shrink-0 text-right text-slate-800 whitespace-nowrap">
                      {executiveMetrics.proposalsWithIntermezzo}/{filteredProposals.length} proposal
                    </strong>
                  </div>
                </div>
              </button>

              {/* KPI 4: Kelayakan DTSEN & Integritas */}
              <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4">
                <button
                  type="button"
                  onClick={() => onOpenDtsen?.()}
                  className="text-left transition-opacity hover:opacity-85"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-500">Kelayakan DTSEN</span>
                    <Layers className="h-4 w-4 shrink-0 text-teal-700" />
                  </div>
                  <div className="mt-1.5 flex items-baseline justify-between gap-2">
                    <p className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
                      {dtsenStats.priorityCount}
                      <span className="ml-1 text-xs font-medium text-slate-500">Desil 1–4</span>
                    </p>
                    <span className="text-xs font-semibold text-teal-700 tabular-nums">
                      {dtsenStats.priorityPct}%
                    </span>
                  </div>
                  <div className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    {dtsenStats.segments.map((seg) => (
                      <div
                        key={seg.key}
                        title={`${seg.label}: ${seg.count} (${Math.round(seg.pct)}%)`}
                        className={`h-full ${seg.barClass}`}
                        style={{
                          width: `${seg.pct}%`,
                          minWidth: seg.count > 0 ? '3px' : undefined,
                        }}
                      />
                    ))}
                  </div>
                </button>

                <div className="mt-3 space-y-1 border-t border-slate-100 pt-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-slate-500">Desil 5 / Lainnya</span>
                    <span className="shrink-0 text-right font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                      {dtsenStats.reviewCount} D5 ·{' '}
                      {dtsenStats.highCount + dtsenStats.notFoundCount + dtsenStats.unassignedCount}{' '}
                      lain
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                    <button
                      type="button"
                      onClick={onOpenDuplicateCheck}
                      className={`hover:underline ${
                        duplicateNikCount > 0 ? 'font-semibold text-rose-700' : 'text-slate-500'
                      }`}
                    >
                      Duplikat NIK: {duplicateNikCount}
                    </button>
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenKpmList({ status: 'accepted', item: '__missing__' })}
                      className={`hover:underline ${
                        missingItemCount > 0 ? 'font-semibold text-amber-700' : 'text-slate-500'
                      }`}
                    >
                      Tanpa Item: {missingItemCount}
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* 2. FOCAL ANCHOR: KISI-KISI KEKURANGAN & BELUM DIBAGI (MATRIKS PROPOSAL) */}
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-slate-900">
                    Kisi-Kisi Kekurangan &amp; Status Penyaluran Proposal
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                    {filteredProposals.length} Proposal · {matrixCounts.belumDibagi} Belum Selesai
                    Dibagi · {matrixCounts.kuotaKurang} Kuota/Slot Kurang · {matrixCounts.fotoKurang}{' '}
                    Foto Kurang · {matrixCounts.berkasKurang} Berkas/Dinas Kurang
                  </p>
                </div>

                <div
                  className={`flex shrink-0 items-center gap-2 ${
                    !isDesktopWeb ? 'w-full justify-between pt-0.5' : ''
                  }`}
                >
                  {onOpenAddProposal && (
                    <button
                      type="button"
                      disabled={isOffline}
                      onClick={onOpenAddProposal}
                      className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:border-teal-200 hover:bg-teal-50 hover:text-teal-800 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <FolderPlus className="h-3.5 w-3.5" />
                      <span>Proposal Baru</span>
                    </button>
                  )}
                  {onOpenProposalList && (
                    <button
                      type="button"
                      onClick={onOpenProposalList}
                      className="inline-flex min-h-[36px] items-center gap-0.5 whitespace-nowrap rounded-lg px-2 text-xs font-semibold text-teal-700 hover:bg-teal-50"
                    >
                      <span>Semua Proposal</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Filter Tabs + Quick Search */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5">
                <div
                  className={`no-scrollbar flex max-w-full items-center gap-1 overflow-x-auto rounded-lg bg-slate-200/70 p-0.5 ${
                    !isDesktopWeb ? 'w-full' : ''
                  }`}
                >
                  {matrixFilterTabs.map((tab) => {
                    const active = matrixFilter === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => {
                          setMatrixFilter(tab.key);
                          setShowAllMatrixRows(false);
                        }}
                        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors tabular-nums ${
                          active
                            ? 'bg-white font-semibold text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <span>{tab.label}</span>
                        <span
                          className={`text-[11px] tabular-nums ${
                            active
                              ? tab.key === 'belum_dibagi' && tab.count > 0
                                ? 'font-bold text-rose-700'
                                : 'font-bold text-teal-700'
                              : 'text-slate-500'
                          }`}
                        >
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className={isDesktopWeb ? 'relative w-full sm:w-56' : 'relative w-full'}>
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={matrixSearch}
                    onChange={(e) => setMatrixSearch(e.target.value)}
                    placeholder="Cari nama proposal..."
                    aria-label="Cari proposal pada kisi-kisi"
                    className="h-8 w-full rounded-lg border border-slate-200 bg-white pr-7 pl-8 text-xs text-slate-800 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
                  />
                  {matrixSearch && (
                    <button
                      type="button"
                      onClick={() => setMatrixSearch('')}
                      aria-label="Hapus pencarian proposal"
                      className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {filteredMatrixRows.length === 0 ? (
                <div className="px-4 py-8 text-center">
                  <p className="text-xs font-semibold text-slate-800">
                    {proposalMatrixRows.length === 0
                      ? `Belum ada proposal terdaftar di ${yearDisplayLabel}`
                      : 'Tidak ada proposal yang cocok dengan filter ini'}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {proposalMatrixRows.length === 0
                      ? 'Buat proposal terlebih dahulu untuk memantau kuota, penyaluran, dan kelengkapan berkas.'
                      : 'Semua proposal pada kategori ini sudah terpenuhi atau coba ubah kata kunci pencarian.'}
                  </p>
                  {proposalMatrixRows.length === 0 && onOpenAddProposal && (
                    <button
                      type="button"
                      disabled={isOffline}
                      onClick={onOpenAddProposal}
                      className="mt-3 inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <FolderPlus className="h-3.5 w-3.5" />
                      <span>Tambah Proposal</span>
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {/* Desktop Compact Data Grid (Desktop Web only) */}
                  {isDesktopWeb ? (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/60 text-[11px] font-semibold text-slate-500">
                          <th className="py-2.5 pr-3 pl-4">Proposal</th>
                          <th className="px-3 py-2.5 text-right whitespace-nowrap">Kuota &amp; Slot</th>
                          <th className="px-3 py-2.5 text-right whitespace-nowrap">Status Penyaluran</th>
                          <th className="px-3 py-2.5 text-right whitespace-nowrap">Foto Penerima</th>
                          <th className="px-3 py-2.5">Kekurangan Berkas / Dinas</th>
                          <th className="px-3 py-2.5 text-right whitespace-nowrap">Laporan F4</th>
                          <th className="w-8 py-2.5 pr-3 pl-1" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {visibleMatrixRows.map((row) => {
                          const prop = row.proposal;
                          return (
                            <tr
                              key={prop.id}
                              onClick={() => onOpenProposalDetail(prop.id)}
                              className="cursor-pointer transition-colors hover:bg-slate-50/90"
                            >
                              <td className="max-w-[260px] py-2.5 pr-3 pl-4 align-middle">
                                <div className="flex items-center gap-1.5">
                                  <span className="truncate font-semibold text-slate-900">
                                    {prop.namaProposal}
                                  </span>
                                  {prop.status === 'locked' && (
                                    <Lock
                                      className="h-3 w-3 shrink-0 text-slate-400"
                                      aria-label="Proposal terkunci"
                                    />
                                  )}
                                </div>
                                <p className="mt-0.5 truncate text-[11px] text-slate-500 tabular-nums">
                                  {prop.tipe} · {prop.tahun}
                                  {prop.namaProgram ? ` · ${prop.namaProgram}` : ''}
                                </p>
                              </td>

                              <td className="px-3 py-2.5 text-right align-middle whitespace-nowrap tabular-nums">
                                <p className="font-semibold text-slate-900">
                                  {row.acceptedCount}/{row.target}
                                </p>
                                <p
                                  className={`mt-0.5 text-[11px] ${
                                    row.quotaShortage > 0 || row.emptySlotsCount > 0
                                      ? 'font-medium text-amber-700'
                                      : 'text-teal-700'
                                  }`}
                                >
                                  {row.quotaShortage > 0 || row.emptySlotsCount > 0
                                    ? [
                                        row.quotaShortage > 0 ? `-${row.quotaShortage}` : '',
                                        row.emptySlotsCount > 0
                                          ? `${row.emptySlotsCount} kosong`
                                          : '',
                                      ]
                                        .filter(Boolean)
                                        .join(' · ')
                                    : 'Penuh'}
                                </p>
                              </td>

                              <td className="px-3 py-2.5 text-right align-middle whitespace-nowrap tabular-nums">
                                <p
                                  className={`font-semibold ${
                                    row.distributionState === 'belum_dibagi' ||
                                    row.distributionState === 'kosong'
                                      ? 'text-rose-700'
                                      : row.distributionState === 'sebagian'
                                        ? 'text-amber-700'
                                        : 'text-teal-700'
                                  }`}
                                >
                                  {row.distributionState === 'kosong'
                                    ? 'Belum Ada KPM'
                                    : row.distributionState === 'belum_dibagi'
                                      ? 'Belum Dibagi'
                                      : row.distributionState === 'sebagian'
                                        ? `Kurang ${row.belumDibagiCount}`
                                        : 'Selesai'}
                                </p>
                                <p className="mt-0.5 text-[11px] text-slate-500">
                                  {row.distributedCount}/{row.acceptedCount} KPM
                                </p>
                              </td>

                              <td className="px-3 py-2.5 text-right align-middle whitespace-nowrap tabular-nums">
                                <p className="font-semibold text-slate-900">
                                  {row.penerimaPhotoCount}/{row.acceptedCount}
                                </p>
                                <p
                                  className={`mt-0.5 text-[11px] ${
                                    row.missingPenerimaCount > 0
                                      ? 'font-medium text-amber-700'
                                      : 'text-teal-700'
                                  }`}
                                >
                                  {row.acceptedCount === 0
                                    ? '—'
                                    : row.missingPenerimaCount > 0
                                      ? `-${row.missingPenerimaCount} kurang`
                                      : 'Lengkap'}
                                </p>
                              </td>

                              <td className="max-w-[230px] px-3 py-2.5 align-middle">
                                {row.missingChecklistLabels.length === 0 ? (
                                  <span className="font-medium text-teal-700 tabular-nums">
                                    Lengkap {row.checklistTotal}/{row.checklistTotal}
                                  </span>
                                ) : (
                                  <div>
                                    <p className="truncate font-medium text-amber-800">
                                      {row.missingChecklistLabels.slice(0, 3).join(', ')}
                                      {row.missingChecklistLabels.length > 3
                                        ? ` +${row.missingChecklistLabels.length - 3}`
                                        : ''}
                                    </p>
                                    <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                                      Terpenuhi {row.checklistDone}/{row.checklistTotal} berkas
                                    </p>
                                  </div>
                                )}
                              </td>

                              <td className="px-3 py-2.5 text-right align-middle whitespace-nowrap tabular-nums">
                                <p
                                  className={`font-medium ${
                                    row.intermezzoCount > 0 ? 'text-slate-900' : 'text-slate-400'
                                  }`}
                                >
                                  Intermezzo {row.intermezzoCount}/8
                                </p>
                                <p className="mt-0.5 text-[11px] text-slate-500">
                                  {row.closingCount > 0
                                    ? `Penutup ${row.closingCount} foto`
                                    : 'Belum ada penutup'}
                                </p>
                              </td>

                              <td className="py-2.5 pr-3 pl-1 text-right align-middle">
                                <ChevronRight className="inline h-4 w-4 text-slate-400" />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  ) : (
                  /* Mobile / Native APK Dense Scannable List */
                  <div className="divide-y divide-slate-100">
                    {visibleMatrixRows.map((row) => {
                      const prop = row.proposal;
                      const summaryDeficits: string[] = [];
                      if (row.emptySlotsCount > 0) {
                        summaryDeficits.push(`${row.emptySlotsCount} slot kosong`);
                      } else if (row.quotaShortage > 0) {
                        summaryDeficits.push(`kuota -${row.quotaShortage}`);
                      }
                      if (row.missingPenerimaCount > 0) {
                        summaryDeficits.push(`foto -${row.missingPenerimaCount}`);
                      }
                      if (row.missingChecklistLabels.length > 0) {
                        summaryDeficits.push(
                          `berkas: ${row.missingChecklistLabels.slice(0, 2).join(', ')}${
                            row.missingChecklistLabels.length > 2
                              ? ` +${row.missingChecklistLabels.length - 2}`
                              : ''
                          }`
                        );
                      }

                      return (
                        <button
                          key={prop.id}
                          type="button"
                          onClick={() => onOpenProposalDetail(prop.id)}
                          className="flex w-full items-start justify-between gap-2.5 px-4 py-3 text-left transition-colors hover:bg-slate-50 active:bg-slate-100/70"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <p className="truncate text-xs font-bold text-slate-900">
                                {prop.namaProposal}
                              </p>
                              <span
                                className={`shrink-0 text-[11px] font-semibold whitespace-nowrap ${
                                  row.distributionState === 'belum_dibagi' ||
                                  row.distributionState === 'kosong'
                                    ? 'text-rose-700'
                                    : row.distributionState === 'sebagian'
                                      ? 'text-amber-700'
                                      : 'text-teal-700'
                                }`}
                              >
                                {row.distributionState === 'kosong'
                                  ? 'Belum Ada KPM'
                                  : row.distributionState === 'belum_dibagi'
                                    ? 'Belum Dibagi'
                                    : row.distributionState === 'sebagian'
                                      ? `Sisa ${row.belumDibagiCount}`
                                      : 'Sudah Dibagi'}
                              </span>
                            </div>

                            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-600 tabular-nums">
                              <span>
                                Kuota{' '}
                                <strong className="text-slate-900">
                                  {row.acceptedCount}/{row.target}
                                </strong>
                              </span>
                              <span className="text-slate-300" aria-hidden="true">
                                ·
                              </span>
                              <span>
                                Dibagi{' '}
                                <strong className="text-slate-900">
                                  {row.distributedCount}/{row.acceptedCount}
                                </strong>
                              </span>
                              <span className="text-slate-300" aria-hidden="true">
                                ·
                              </span>
                              <span>
                                Foto{' '}
                                <strong className="text-slate-900">
                                  {row.penerimaPhotoCount}/{row.acceptedCount}
                                </strong>
                              </span>
                            </div>

                            <p
                              className={`mt-1 truncate text-[11px] tabular-nums ${
                                summaryDeficits.length > 0 ? 'text-amber-800' : 'text-teal-700'
                              }`}
                            >
                              {summaryDeficits.length > 0
                                ? `Kurang: ${summaryDeficits.join(' · ')}`
                                : `Berkas lengkap ${row.checklistTotal}/${row.checklistTotal} · Intermezzo ${row.intermezzoCount}/8`}
                            </p>
                          </div>
                          <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                        </button>
                      );
                    })}
                  </div>
                  )}

                  {filteredMatrixRows.length > 10 && !matrixSearch.trim() && (
                    <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => setShowAllMatrixRows((prev) => !prev)}
                        className="text-xs font-semibold text-teal-700 hover:underline tabular-nums"
                      >
                        {showAllMatrixRows
                          ? 'Ringkas tampilan (10 proposal teratas)'
                          : `Tampilkan semua (${filteredMatrixRows.length} proposal)`}
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>

            {/* 3. LOWER 2-COLUMN OPERATIONAL GRID */}
            <div
              className={
                isDesktopWeb
                  ? 'grid grid-cols-1 items-start gap-4 lg:grid-cols-12'
                  : 'grid grid-cols-1 items-start gap-4'
              }
            >
              {/* LEFT COLUMN: Perlu Tindakan Cepat + Jadwal Terdekat */}
              <div className={isDesktopWeb ? 'space-y-4 lg:col-span-7' : 'space-y-4'}>
                {/* Perlu Tindakan Cepat */}
                <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                    <h2 className="text-sm font-bold text-slate-900">Perlu Tindakan Cepat</h2>
                    <span className="text-xs text-slate-500">Prioritas tindak lanjut</span>
                  </div>

                  {!hasAttentionItems ? (
                    <div className="flex items-center gap-2.5 px-4 py-4 text-xs text-teal-800">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-700" />
                      <span>
                        Tidak ada temuan mendesak (duplikasi NIK, baris kosong, item kosong, atau
                        tenggat jadwal) untuk {yearDisplayLabel}.
                      </span>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {currentUser.role === 'SuperAdmin' && pendingUsersCount > 0 && (
                        <button
                          type="button"
                          onClick={onOpenUserApproval}
                          className="flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-slate-50"
                        >
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                            <UserCheck className="h-4 w-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-slate-900">
                              Pendaftar User Menunggu Persetujuan
                            </p>
                            <p className="truncate text-[11px] text-slate-500">
                              Tinjau akun baru pada Kontrol SuperAdmin
                            </p>
                          </div>
                          <span className="text-xs font-bold text-amber-700 tabular-nums">
                            {pendingUsersCount}
                          </span>
                          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                        </button>
                      )}

                      {duplicateNikCount > 0 && (
                        <button
                          type="button"
                          onClick={onOpenDuplicateCheck}
                          className="flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-slate-50"
                        >
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
                            <AlertTriangle className="h-4 w-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-slate-900">
                              Duplikasi NIK / KK Terdeteksi
                            </p>
                            <p className="truncate text-[11px] text-slate-500">
                              Periksa kesamaan data lintas tahun anggaran
                            </p>
                          </div>
                          <span className="text-xs font-bold text-rose-600 tabular-nums">
                            {duplicateNikCount}
                          </span>
                          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                        </button>
                      )}

                      {executiveMetrics.totalEmptySlots > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            if (proposalsWithEmptySlots.length === 1) {
                              onOpenProposalDetail(proposalsWithEmptySlots[0].proposal.id);
                            } else {
                              setMatrixFilter('kuota_kurang');
                            }
                          }}
                          className="flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-slate-50"
                        >
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                            <ClipboardList className="h-4 w-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-slate-900">
                              Baris Kosong BAST Belum Terisi
                            </p>
                            <p className="truncate text-[11px] text-slate-500 tabular-nums">
                              Tersebar di {proposalsWithEmptySlots.length} proposal · isi agar
                              urutan BAST terpenuhi
                            </p>
                          </div>
                          <span className="shrink-0 whitespace-nowrap text-xs font-bold text-amber-700 tabular-nums">
                            {executiveMetrics.totalEmptySlots} slot
                          </span>
                          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                        </button>
                      )}

                      {missingItemCount > 0 && (
                        <button
                          type="button"
                          onClick={() => onOpenKpmList({ status: 'accepted', item: '__missing__' })}
                          className="flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-slate-50"
                        >
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                            <Package className="h-4 w-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-slate-900">
                              KPM Belum Memiliki Item Bantuan
                            </p>
                            <p className="truncate text-[11px] text-slate-500">
                              Lengkapi penetapan paket bantuan penerima
                            </p>
                          </div>
                          <span className="shrink-0 whitespace-nowrap text-xs font-bold text-amber-700 tabular-nums">
                            {missingItemCount}
                          </span>
                          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                        </button>
                      )}

                      {incompleteQuotaProposals.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            if (incompleteQuotaProposals.length === 1) {
                              onOpenProposalDetail(incompleteQuotaProposals[0].proposal.id);
                            } else {
                              setMatrixFilter('kuota_kurang');
                            }
                          }}
                          className="flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-slate-50"
                        >
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                            <ClipboardList className="h-4 w-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-slate-900">
                              Proposal Belum Terisi Penuh
                            </p>
                            <p className="truncate text-[11px] text-slate-500 tabular-nums">
                              Total kekurangan {executiveMetrics.totalShortage} KPM dari target
                              kuota
                            </p>
                          </div>
                          <span className="shrink-0 whitespace-nowrap text-xs font-bold text-slate-800 tabular-nums">
                            {incompleteQuotaProposals.length} proposal
                          </span>
                          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                        </button>
                      )}

                      {executiveMetrics.pendingDinasCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setMatrixFilter('berkas_kurang')}
                          className="flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-slate-50"
                        >
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                            <FileCheck2 className="h-4 w-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-slate-900">
                              Berkas Belum Diserahkan ke Dinas
                            </p>
                            <p className="truncate text-[11px] text-slate-500">
                              Perbarui ceklis kelengkapan berkas penyerahan bantuan
                            </p>
                          </div>
                          <span className="shrink-0 whitespace-nowrap text-xs font-bold text-slate-800 tabular-nums">
                            {executiveMetrics.pendingDinasCount}
                          </span>
                          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                        </button>
                      )}

                      {urgentSchedules.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onOpenSchedules?.()}
                          className="flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-slate-50"
                        >
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
                            <CalendarClock className="h-4 w-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-slate-900">
                              {urgentSchedules.length === 1
                                ? urgentSchedules[0].proposalName?.trim()
                                  ? `${urgentSchedules[0].proposalName.trim()} · ${
                                      SCHEDULE_CATEGORY_LABELS[urgentSchedules[0].category] ||
                                      urgentSchedules[0].title
                                    }`
                                  : SCHEDULE_CATEGORY_LABELS[urgentSchedules[0].category] ||
                                    urgentSchedules[0].title
                                : 'Jadwal Kegiatan Mendekati Tenggat'}
                            </p>
                            <p className="truncate text-[11px] text-slate-500 tabular-nums">
                              {urgentSchedules.length === 1
                                ? formatScheduleIndonesianDate(
                                    urgentSchedules[0].targetDate,
                                    urgentSchedules[0].targetDay
                                  )
                                : 'Agenda operasional dalam 3 hari ke depan'}
                            </p>
                          </div>
                          <span className="shrink-0 whitespace-nowrap text-xs font-bold text-teal-700 tabular-nums">
                            {urgentSchedules.length}
                          </span>
                          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                        </button>
                      )}
                    </div>
                  )}
                </section>

                {/* Jadwal Terdekat */}
                <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                    <div className="flex items-center gap-2">
                      <CalendarClock className="h-4 w-4 text-teal-700" />
                      <h2 className="text-sm font-bold text-slate-900">Jadwal Terdekat</h2>
                    </div>
                    {onOpenSchedules && (
                      <button
                        type="button"
                        onClick={onOpenSchedules}
                        className="inline-flex items-center gap-0.5 text-xs font-semibold text-teal-700 hover:underline whitespace-nowrap"
                      >
                        <span>Buku Jadwal</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {upcomingSchedules.length === 0 ? (
                    <div className="px-4 py-5 text-center text-xs text-slate-500">
                      Belum ada agenda jadwal aktif. Tambahkan jadwal BAST, pembagian, atau
                      pengambilan barang di menu Jadwal.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {upcomingSchedules.map((ev) => {
                        const isDueSoon = ev.targetDate <= getTodayLocalIsoDate(3);
                        return (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={() => onOpenSchedules?.()}
                            className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-slate-50"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-semibold text-slate-900">
                                {ev.proposalName?.trim()
                                  ? `${ev.proposalName.trim()} · ${
                                      SCHEDULE_CATEGORY_LABELS[ev.category] || ev.title
                                    }`
                                  : ev.title || SCHEDULE_CATEGORY_LABELS[ev.category]}
                              </p>
                              <p className="mt-0.5 truncate text-[11px] text-slate-500">
                                {ev.location?.trim() || SCHEDULE_CATEGORY_LABELS[ev.category]}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 text-[11px] font-semibold whitespace-nowrap tabular-nums ${
                                isDueSoon ? 'text-rose-700' : 'text-slate-700'
                              }`}
                            >
                              {formatScheduleIndonesianDate(ev.targetDate, ev.targetDay)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>

              {/* RIGHT COLUMN: Rekap Paket Bantuan + Pengelola Teraktif + Pembaruan Terbaru */}
              <div className="space-y-4 lg:col-span-5">
                {/* Rekap Paket Bantuan */}
                <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                    <h2 className="text-sm font-bold text-slate-900">Rekap Paket Bantuan</h2>
                    {itemBreakdown.list.length > 0 && onOpenSubItemRecap && (
                      <button
                        type="button"
                        onClick={onOpenSubItemRecap}
                        className="inline-flex items-center gap-0.5 text-xs font-semibold text-teal-700 hover:underline whitespace-nowrap"
                      >
                        <span>Rekap Item</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {itemBreakdown.list.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-slate-500">
                      Belum ada usulan paket bantuan pada {yearDisplayLabel}.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {itemBreakdown.list.map((item) => {
                        const widthPct = Math.max(
                          4,
                          Math.round((item.total / itemBreakdown.maxTotal) * 100)
                        );
                        return (
                          <button
                            key={item.code}
                            type="button"
                            onClick={() => onOpenKpmList({ item: item.code })}
                            className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-slate-50"
                          >
                            <span className="w-12 shrink-0 font-mono text-xs font-bold text-teal-800">
                              {item.code}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="truncate font-medium text-slate-900">
                                  {item.name}
                                </span>
                                <span className="shrink-0 font-semibold text-slate-900 tabular-nums">
                                  {item.total}
                                </span>
                              </div>
                              <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-100">
                                <div
                                  className="h-full rounded-full bg-teal-700/80"
                                  style={{ width: `${widthPct}%` }}
                                />
                              </div>
                            </div>
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Pengelola Teraktif */}
                {pengelolaBreakdown.top.length > 0 && (
                  <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                    <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Users className="h-4 w-4 text-teal-700" />
                        <h2 className="text-sm font-bold text-slate-900">Pengelola Teraktif</h2>
                      </div>
                      {onOpenPengelolaList ? (
                        <button
                          type="button"
                          onClick={onOpenPengelolaList}
                          className="inline-flex items-center gap-0.5 text-xs font-semibold text-teal-700 hover:underline whitespace-nowrap"
                        >
                          <span>Semua ({pengelolaBreakdown.totalCoordinators})</span>
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <span className="text-xs text-slate-500 tabular-nums">
                          {pengelolaBreakdown.totalCoordinators} pengelola
                        </span>
                      )}
                    </div>
                    <div className="divide-y divide-slate-100">
                      {pengelolaBreakdown.top.map((row) => {
                        const widthPct = Math.round(
                          (row.count / pengelolaBreakdown.maxCount) * 100
                        );
                        return (
                          <div key={row.name} className="px-4 py-2">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="truncate font-medium text-slate-800">{row.name}</span>
                              <span className="shrink-0 font-semibold text-slate-900 tabular-nums">
                                {row.count} KPM
                              </span>
                            </div>
                            <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full bg-slate-700/75"
                                style={{ width: `${widthPct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Pembaruan Terbaru */}
                {recentActivityRecords.length > 0 && (
                  <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                    <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                      <h2 className="text-sm font-bold text-slate-900">Pembaruan Terbaru</h2>
                      <button
                        type="button"
                        onClick={() => onOpenKpmList({ status: 'all' })}
                        className="inline-flex items-center gap-0.5 text-xs font-semibold text-teal-700 hover:underline whitespace-nowrap"
                      >
                        <span>Semua</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {recentActivityRecords.map((rec) => {
                        const statusText =
                          rec.validasi === 'accepted'
                            ? 'Diterima'
                            : rec.validasi === 'rejected'
                              ? 'Ditolak'
                              : 'Menunggu';
                        const statusColor =
                          rec.validasi === 'accepted'
                            ? 'text-teal-700'
                            : rec.validasi === 'rejected'
                              ? 'text-rose-700'
                              : 'text-amber-700';

                        return (
                          <button
                            key={rec.id}
                            type="button"
                            onClick={() => onOpenKpmDetail?.(rec)}
                            className="flex w-full items-center justify-between gap-2.5 px-4 py-2.5 text-left transition-colors hover:bg-slate-50"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <p className="truncate text-xs font-semibold text-slate-900">
                                  {rec.nama}
                                </p>
                                <span className={`shrink-0 text-[11px] font-semibold ${statusColor}`}>
                                  {statusText}
                                </span>
                              </div>
                              <p className="mt-0.5 truncate text-[11px] text-slate-500 tabular-nums">
                                {rec.item?.trim() ? `${rec.item} · ` : ''}
                                {rec.proposal ||
                                  (rec.validasi === 'rejected'
                                    ? 'Arsip Ditolak'
                                    : 'Database KPM')}{' '}
                                ·{' '}
                                <span className="inline-flex items-center gap-0.5">
                                  <Clock className="inline h-2.5 w-2.5" />{' '}
                                  {formatUploadDateTime(rec.updatedAt || rec.createdAt)}
                                </span>
                              </p>
                            </div>
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
