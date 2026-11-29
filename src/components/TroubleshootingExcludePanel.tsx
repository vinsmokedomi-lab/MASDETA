import { ChangeEvent, DragEvent, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Layers,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ItemBantuan,
  KpmRecord,
  ProposalRecord,
  ProposalSlotMap,
  WilayahKabKota,
} from '../types/kpm';
import {
  EXCLUDE_STATUS_META,
  ExcludeParseResult,
  ExcludeStatusCategory,
  VerifiedBansosRow,
  parseExcludeFiles,
} from '../utils/excludeDetector';
import {
  CROSS_CHECK_STATUS_META,
  CrossCheckAuditResult,
  CrossCheckAuditRow,
  CrossCheckStatus,
  buildExcludeAuditWhatsAppSummary,
  buildProposalCandidatesFromMasdeta,
  crossCheckProposalAgainstExclude,
  exportExcludeAuditToPdf,
  exportExcludeAuditToXlsx,
  parseProposalUploadFile,
} from '../utils/proposalCrossCheck';
import { useOfflineStatus } from '../contexts/OfflineContext';

export interface ExcludeApplyTarget {
  kpmId: string;
  category: 'EXCLUDE_JUDOL' | 'EXCLUDE_LAINNYA';
  rawKeterangan: string;
  excludeReason: string;
}

export interface ExcludeApplyResult {
  ok: boolean;
  movedCount: number;
  affectedProposals: Array<{
    proposalId: string;
    proposalName: string;
    vacatedSlots: number[];
  }>;
  error?: string;
}

interface TroubleshootingExcludePanelProps {
  records: KpmRecord[];
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  wilayahList: WilayahKabKota[];
  proposalSlotMap?: ProposalSlotMap;
  canUpdate?: boolean;
  onApplyExcludeToArsip?: (params: {
    targets: ExcludeApplyTarget[];
    goToProposalId?: string | null;
  }) => Promise<ExcludeApplyResult>;
  onOpenProposalDetail?: (proposalId: string) => void;
}

type Doc1Mode = 'database' | 'file';
type CrossCheckTab = 'findings' | 'all_proposal' | 'prevented' | 'dinas_raw';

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
    lower.endsWith('.xlsx') ||
    lower.endsWith('.xls') ||
    lower.endsWith('.csv') ||
    lower.endsWith('.pdf') ||
    file.type === 'application/pdf'
  );
}

function isSupportedProposalFile(file: File): boolean {
  return isSupportedExcludeFile(file);
}

function formatAutoCatatanPreview(
  category: 'EXCLUDE_JUDOL' | 'EXCLUDE_LAINNYA',
  excludeReason: string,
  rawKeterangan: string
): string {
  const prefix =
    category === 'EXCLUDE_JUDOL'
      ? 'Terdeteksi Judi Online (Audit Exclude Dinas)'
      : `Terdeteksi Exclude Dinas (${excludeReason || 'Exclude'})`;
  const cleanKet = rawKeterangan.trim();
  if (!cleanKet) return prefix;
  return `${prefix} — Ket: ${cleanKet}`;
}

export function TroubleshootingExcludePanel({
  records,
  proposals,
  items,
  wilayahList,
  proposalSlotMap = {},
  canUpdate = true,
  onApplyExcludeToArsip,
  onOpenProposalDetail,
}: TroubleshootingExcludePanelProps) {
  const { isOffline } = useOfflineStatus();

  const doc1InputRef = useRef<HTMLInputElement | null>(null);
  const doc2InputRef = useRef<HTMLInputElement | null>(null);

  // Dokumen 1 (Kiri): Default Database Proposal MASDETA (ALL_ACTIVE)
  const [doc1Mode, setDoc1Mode] = useState<Doc1Mode>('database');
  const [selectedProposalId, setSelectedProposalId] = useState<string>('ALL_ACTIVE');
  const [onlyAccepted, setOnlyAccepted] = useState<boolean>(true);
  const [proposalUploadFile, setProposalUploadFile] = useState<File | null>(null);

  // Dokumen 2 (Kanan): Berkas Exclude / DTSEN Dinas (bisa multi-file)
  const [excludeFiles, setExcludeFiles] = useState<File[]>([]);
  const [dragTarget, setDragTarget] = useState<'doc1' | 'doc2' | null>(null);

  // Proses & hasil
  const [processing, setProcessing] = useState(false);
  const [processingStep, setProcessingStep] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [verificationResult, setVerificationResult] = useState<ExcludeParseResult | null>(null);
  const [crossCheckResult, setCrossCheckResult] = useState<CrossCheckAuditResult | null>(null);

  // Filter & Tab
  const [activeTab, setActiveTab] = useState<CrossCheckTab>('findings');
  const [statusFilter, setStatusFilter] = useState<'all' | CrossCheckStatus>('all');
  const [rawCategoryFilter, setRawCategoryFilter] = useState<'all' | ExcludeStatusCategory>('all');
  const [groupByDesil, setGroupByDesil] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Selection & Apply ke Arsip Ditolak
  const [selectedApplyKeys, setSelectedApplyKeys] = useState<Set<string>>(new Set());
  const [applyModalTargets, setApplyModalTargets] = useState<CrossCheckAuditRow[] | null>(null);
  const [applying, setApplying] = useState(false);
  const [applySuccessResult, setApplySuccessResult] = useState<ExcludeApplyResult | null>(null);

  // Export feedback
  const [copiedWa, setCopiedWa] = useState(false);
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const [exportingPdfMode, setExportingPdfMode] = useState<'findings_only' | 'full' | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const proposalOptions = useMemo(() => {
    const sorted = [...proposals].sort(
      (a, b) =>
        b.tahun.localeCompare(a.tahun, 'id') ||
        a.namaProposal.localeCompare(b.namaProposal, 'id')
    );
    return sorted.map((p) => {
      const kpmCount = records.filter((r) => {
        if (onlyAccepted && r.validasi !== 'accepted') return false;
        if (r.proposalId) return r.proposalId === p.id;
        return (
          r.proposal.trim().toLowerCase() === p.namaProposal.trim().toLowerCase() &&
          r.tahun === p.tahun
        );
      }).length;
      return { proposal: p, kpmCount };
    });
  }, [proposals, records, onlyAccepted]);

  const selectedProposalOption = useMemo(() => {
    if (!selectedProposalId || selectedProposalId === 'ALL_ACTIVE') return null;
    return proposalOptions.find((o) => o.proposal.id === selectedProposalId) ?? null;
  }, [proposalOptions, selectedProposalId]);

  const totalAllActiveKpms = useMemo(
    () => proposalOptions.reduce((sum, o) => sum + o.kpmCount, 0),
    [proposalOptions]
  );

  const proposalStatusMap = useMemo(
    () => new Map(proposals.map((p) => [p.id, p])),
    [proposals]
  );

  const hasAnyWorkspace = Boolean(
    excludeFiles.length > 0 ||
      proposalUploadFile ||
      verificationResult ||
      crossCheckResult ||
      applySuccessResult
  );

  const handleResetAll = () => {
    setDoc1Mode('database');
    setSelectedProposalId('ALL_ACTIVE');
    setOnlyAccepted(true);
    setProposalUploadFile(null);
    setExcludeFiles([]);
    setVerificationResult(null);
    setCrossCheckResult(null);
    setErrorMessage(null);
    setActiveTab('findings');
    setStatusFilter('all');
    setRawCategoryFilter('all');
    setGroupByDesil(false);
    setSearchQuery('');
    setSelectedApplyKeys(new Set());
    setApplyModalTargets(null);
    setApplySuccessResult(null);
    setExportNotice(null);
  };

  const handleDoc1FileSelected = (file: File | null) => {
    if (!file) return;
    if (!isSupportedProposalFile(file)) {
      setErrorMessage('File Proposal harus berformat PDF atau Excel (.xlsx, .xls, .csv).');
      return;
    }
    setProposalUploadFile(file);
    setErrorMessage(null);
  };

  const handleDoc2FilesAdded = (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;
    const valid = incoming.filter(isSupportedExcludeFile);
    if (valid.length === 0) {
      setErrorMessage('Berkas Exclude Dinas harus berformat Excel (.xlsx/.xls/.csv) atau PDF.');
      return;
    }
    setExcludeFiles((prev) => {
      const existingMap = new Map(prev.map((f) => [`${f.name}:${f.size}`, f]));
      for (const f of valid) {
        existingMap.set(`${f.name}:${f.size}`, f);
      }
      return Array.from(existingMap.values());
    });
    setErrorMessage(null);
  };

  const handleRemoveDoc2File = (idx: number) => {
    setExcludeFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const runAudit = async (currentRecordsSnapshot?: KpmRecord[]) => {
    if (excludeFiles.length === 0) {
      setErrorMessage('Unggah minimal 1 file Berkas Exclude Dinas (Excel / PDF) pada Dokumen 2.');
      return;
    }
    if (doc1Mode === 'file' && !proposalUploadFile) {
      setErrorMessage('Unggah file Proposal pada Dokumen 1 atau pindah ke mode Database Proposal.');
      return;
    }

    setProcessing(true);
    setErrorMessage(null);
    setExportNotice(null);

    try {
      setProcessingStep('Membaca Berkas Exclude Dinas...');
      const parsedExclude = await parseExcludeFiles(excludeFiles);
      setVerificationResult(parsedExclude);

      const useRecords = currentRecordsSnapshot || records;
      const hasProposalTarget =
        (doc1Mode === 'database' && Boolean(selectedProposalId)) ||
        (doc1Mode === 'file' && Boolean(proposalUploadFile));

      if (!hasProposalTarget) {
        setCrossCheckResult(null);
        setSelectedApplyKeys(new Set());
        setRawCategoryFilter('all');
        setProcessingStep('');
        return;
      }

      setProcessingStep('Mencocokkan NIK & Nama ke Proposal...');
      let propTitle = '';
      let candidates: ReturnType<typeof buildProposalCandidatesFromMasdeta>['candidates'] = [];
      let sourceType: 'database' | 'file' = 'database';
      let targetId: string | 'ALL_ACTIVE' = 'ALL_ACTIVE';

      if (doc1Mode === 'database') {
        const built = buildProposalCandidatesFromMasdeta({
          records: useRecords,
          proposals,
          items,
          wilayahList,
          proposalSlotMap,
          targetProposalId: selectedProposalId as string | 'ALL_ACTIVE',
          onlyAccepted,
        });
        propTitle = built.proposalTitle;
        candidates = built.candidates;
        sourceType = 'database';
        targetId = selectedProposalId as string | 'ALL_ACTIVE';
        if (candidates.length === 0) {
          throw new Error(
            'Proposal yang dipilih belum memiliki KPM sesuai filter status saat ini.'
          );
        }
      } else if (proposalUploadFile) {
        const uploaded = await parseProposalUploadFile(proposalUploadFile);
        propTitle = uploaded.proposalTitle;
        candidates = uploaded.candidates;
        sourceType = 'file';
        targetId = 'ALL_ACTIVE';
      }

      const audited = crossCheckProposalAgainstExclude({
        proposalTitle: propTitle,
        proposalSourceType: sourceType,
        targetProposalId: targetId,
        candidates,
        verificationResult: parsedExclude,
      });

      setCrossCheckResult(audited);
      setActiveTab('findings');
      setStatusFilter('all');

      // Otomatis centang KPM berstatus JUDOL_TERSELIP yang berasal dari DB MASDETA & belum terkunci & masih di proposal
      const defaultKeys = new Set<string>();
      for (const row of audited.auditRows) {
        if (
          row.status === 'JUDOL_TERSELIP' &&
          row.proposalKpm.sourceType === 'database' &&
          row.proposalKpm.kpmId
        ) {
          const propObj = row.proposalKpm.proposalId
            ? proposalStatusMap.get(row.proposalKpm.proposalId)
            : undefined;
          const liveRec = useRecords.find((r) => r.id === row.proposalKpm.kpmId);
          if (propObj?.status !== 'locked' && liveRec && liveRec.validasi !== 'rejected') {
            defaultKeys.add(row.rowKey);
          }
        }
      }
      setSelectedApplyKeys(defaultKeys);
      setApplySuccessResult(null);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Gagal memproses audit berkas Exclude.'
      );
    } finally {
      setProcessing(false);
      setProcessingStep('');
    }
  };

  // Hitung apakah row cross-check memenuhi syarat tombol Apply ke Arsip Ditolak
  const isRowEligibleForApply = (row: CrossCheckAuditRow): boolean => {
    if (row.proposalKpm.sourceType !== 'database' || !row.proposalKpm.kpmId) return false;
    if (
      row.status !== 'JUDOL_TERSELIP' &&
      row.status !== 'EXCLUDE_TERSELIP' &&
      row.status !== 'SUSPECT_TERSELIP'
    ) {
      return false;
    }
    const cat = row.matchedVerifiedRow?.category;
    if (cat !== 'EXCLUDE_JUDOL' && cat !== 'EXCLUDE_LAINNYA') return false;
    const propObj = row.proposalKpm.proposalId
      ? proposalStatusMap.get(row.proposalKpm.proposalId)
      : undefined;
    if (propObj?.status === 'locked') return false;
    const liveRec = records.find((r) => r.id === row.proposalKpm.kpmId);
    if (!liveRec || liveRec.validasi === 'rejected') return false;
    return true;
  };

  const eligibleApplyRows = useMemo(() => {
    if (!crossCheckResult) return [];
    return crossCheckResult.auditRows.filter(isRowEligibleForApply);
  }, [crossCheckResult, records, proposalStatusMap]);

  const eligibleJudolRows = useMemo(
    () => eligibleApplyRows.filter((r) => r.status === 'JUDOL_TERSELIP'),
    [eligibleApplyRows]
  );

  const selectedApplyRows = useMemo(
    () => eligibleApplyRows.filter((r) => selectedApplyKeys.has(r.rowKey)),
    [eligibleApplyRows, selectedApplyKeys]
  );

  const toggleSelectRow = (rowKey: string) => {
    setSelectedApplyKeys((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) next.delete(rowKey);
      else next.add(rowKey);
      return next;
    });
  };

  const openApplyModal = (rowsToApply: CrossCheckAuditRow[]) => {
    if (!canUpdate || isOffline || !onApplyExcludeToArsip) return;
    const valid = rowsToApply.filter(isRowEligibleForApply);
    if (valid.length === 0) return;
    setApplyModalTargets(valid);
  };

  const handleConfirmApply = async (goToProposalId?: string | null) => {
    if (!applyModalTargets || !onApplyExcludeToArsip) return;
    setApplying(true);
    setErrorMessage(null);

    try {
      const targets: ExcludeApplyTarget[] = [];
      for (const row of applyModalTargets) {
        if (!row.proposalKpm.kpmId || !row.matchedVerifiedRow) continue;
        const cat =
          row.matchedVerifiedRow.category === 'EXCLUDE_JUDOL'
            ? 'EXCLUDE_JUDOL'
            : 'EXCLUDE_LAINNYA';
        targets.push({
          kpmId: row.proposalKpm.kpmId,
          category: cat,
          rawKeterangan: row.matchedVerifiedRow.rawKeterangan,
          excludeReason: row.matchedVerifiedRow.excludeReason,
        });
      }

      const res = await onApplyExcludeToArsip({
        targets,
        goToProposalId,
      });

      if (!res.ok) {
        setErrorMessage(res.error || 'Gagal memindahkan KPM ke Arsip Ditolak.');
      } else {
        setApplySuccessResult(res);
        const appliedIds = new Set(targets.map((t) => t.kpmId));
        setSelectedApplyKeys((prev) => {
          const next = new Set(prev);
          for (const row of applyModalTargets) {
            if (row.proposalKpm.kpmId && appliedIds.has(row.proposalKpm.kpmId)) {
              next.delete(row.rowKey);
            }
          }
          return next;
        });
        setApplyModalTargets(null);
      }
    } finally {
      setApplying(false);
    }
  };

  // Filter rows untuk Cross-Check Mode
  const filteredAuditRows = useMemo(() => {
    if (!crossCheckResult) return [];
    const q = searchQuery.trim().toLowerCase();
    let base = crossCheckResult.auditRows;

    if (activeTab === 'findings') {
      base = base.filter(
        (r) =>
          r.status === 'JUDOL_TERSELIP' ||
          r.status === 'EXCLUDE_TERSELIP' ||
          r.status === 'SUSPECT_TERSELIP'
      );
    }

    if (statusFilter !== 'all') {
      base = base.filter((r) => r.status === statusFilter);
    }

    if (q) {
      base = base.filter(
        (r) =>
          r.proposalKpm.nama.toLowerCase().includes(q) ||
          r.proposalKpm.nik.includes(q) ||
          r.proposalKpm.proposalName.toLowerCase().includes(q) ||
          r.proposalKpm.item.toLowerCase().includes(q) ||
          (r.matchedVerifiedRow?.rawKeterangan || '').toLowerCase().includes(q)
      );
    }

    return base;
  }, [crossCheckResult, activeTab, statusFilter, searchQuery]);

  const filteredPreventedRows = useMemo(() => {
    if (!crossCheckResult) return [];
    const q = searchQuery.trim().toLowerCase();
    return crossCheckResult.excludeNotInProposal.filter((r) => {
      if (!q) return true;
      return (
        r.nama.toLowerCase().includes(q) ||
        r.nik.includes(q) ||
        r.rawKeterangan.toLowerCase().includes(q) ||
        r.alamat.toLowerCase().includes(q)
      );
    });
  }, [crossCheckResult, searchQuery]);

  // Filter rows untuk Raw/Standalone Berkas Dinas
  const filteredRawDinasRows = useMemo(() => {
    if (!verificationResult) return [];
    const q = searchQuery.trim().toLowerCase();
    let list = verificationResult.rows.filter((r) => {
      if (rawCategoryFilter !== 'all' && r.category !== rawCategoryFilter) return false;
      if (!q) return true;
      return (
        r.nama.toLowerCase().includes(q) ||
        r.nik.includes(q) ||
        r.rawKeterangan.toLowerCase().includes(q) ||
        r.alamat.toLowerCase().includes(q) ||
        r.desil.toLowerCase().includes(q)
      );
    });

    if (groupByDesil) {
      const rankDesil = (d: string) => {
        const n = Number(d);
        return Number.isFinite(n) && n > 0 ? n : 999;
      };
      list = [...list].sort(
        (a, b) => rankDesil(a.desil) - rankDesil(b.desil) || a.rowIndex - b.rowIndex
      );
    }

    return list;
  }, [verificationResult, rawCategoryFilter, searchQuery, groupByDesil]);

  const handleCopyWhatsApp = async () => {
    if (!verificationResult) return;
    const text = buildExcludeAuditWhatsAppSummary({
      verificationResult,
      crossCheckResult,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedWa(true);
      window.setTimeout(() => setCopiedWa(false), 2500);
    } catch {
      setErrorMessage('Gagal menyalin ringkasan ke clipboard.');
    }
  };

  const handleExportXlsx = async () => {
    if (!verificationResult) return;
    setExportingXlsx(true);
    setExportNotice(null);
    try {
      const saved = await exportExcludeAuditToXlsx({
        verificationResult,
        crossCheckResult,
      });
      setExportNotice(`File Excel "${saved.savedFileName}" berhasil dibuat.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal ekspor Excel.');
    } finally {
      setExportingXlsx(false);
    }
  };

  const handleExportPdf = async (mode: 'findings_only' | 'full') => {
    if (!verificationResult) return;
    setExportingPdfMode(mode);
    setExportNotice(null);
    try {
      const saved = await exportExcludeAuditToPdf({
        verificationResult,
        crossCheckResult,
        mode,
      });
      setExportNotice(
        `File PDF "${saved.savedFileName}" (${saved.count} baris) berhasil dibuat.`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal ekspor PDF.');
    } finally {
      setExportingPdfMode(null);
    }
  };

  const singleAffectedProposalForModal = useMemo(() => {
    if (!applyModalTargets || applyModalTargets.length === 0) return null;
    const ids = new Set(
      applyModalTargets.map((r) => r.proposalKpm.proposalId).filter((v): v is string => Boolean(v))
    );
    if (ids.size !== 1) return null;
    const onlyId = Array.from(ids)[0];
    return {
      id: onlyId,
      name: applyModalTargets[0]?.proposalKpm.proposalName || 'Proposal',
    };
  }, [applyModalTargets]);

  const affectedJudolProposalNames = useMemo(() => {
    if (!crossCheckResult) return [];
    const names = new Set<string>();
    for (const r of crossCheckResult.auditRows) {
      if (r.status === 'JUDOL_TERSELIP') {
        names.add(r.proposalKpm.proposalName);
      }
    }
    return Array.from(names);
  }, [crossCheckResult]);

  return (
    <div className="space-y-4">
      {isOffline && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <p className="leading-relaxed">
            Mode Offline aktif. Pemeriksaan berkas tetap berjalan lokal, sedangkan aksi Apply ke
            Arsip Ditolak memerlukan koneksi internet.
          </p>
        </div>
      )}

      {/* PANEL INPUT DOKUMEN: 2 KOTAK BERDAMPINGAN (SAMA DENGAN CEK BAST) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 md:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-700">
              <ShieldAlert className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Sumber Dokumen Audit Exclude</h2>
              <p className="text-xs text-slate-500">
                Cek pemain Judi Online &amp; Exclude Dinas yang lolos masuk ke Proposal
              </p>
            </div>
          </div>

          {hasAnyWorkspace && (
            <button
              type="button"
              onClick={handleResetAll}
              className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Cek Exclude Baru</span>
            </button>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* KOTAK KIRI (DOKUMEN 1): PROPOSAL TARGET */}
          <div className="flex flex-col rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-teal-700">
                  Dokumen 1 · Proposal Target
                </span>
                <h3 className="text-sm font-bold text-slate-900">Daftar KPM Proposal</h3>
              </div>

              <div className="inline-flex rounded-xl bg-slate-200/80 p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setDoc1Mode('database');
                    setErrorMessage(null);
                  }}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                    doc1Mode === 'database'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Database className="h-3.5 w-3.5 text-teal-700" />
                  <span>Database Proposal</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDoc1Mode('file');
                    setErrorMessage(null);
                  }}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                    doc1Mode === 'file'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileText className="h-3.5 w-3.5 text-teal-700" />
                  <span>Upload File</span>
                </button>
              </div>
            </div>

            <div className="mt-3 flex-1">
              {doc1Mode === 'database' ? (
                <div className="flex min-h-[138px] flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="space-y-2.5">
                    <div>
                      <label
                        htmlFor="exclude-db-proposal"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Pilih Proposal MASDETA
                      </label>
                      <select
                        id="exclude-db-proposal"
                        value={selectedProposalId}
                        onChange={(e) => {
                          setSelectedProposalId(e.target.value);
                          setErrorMessage(null);
                        }}
                        className="mt-1.5 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                      >
                        <option value="ALL_ACTIVE">
                          SEMUA PROPOSAL AKTIF ({proposalOptions.length} Proposal · {totalAllActiveKpms} KPM)
                        </option>
                        <option value="">-- Tanpa Proposal (Cek Berkas Dinas Saja) --</option>
                        {proposalOptions.map(({ proposal, kpmCount }) => (
                          <option key={proposal.id} value={proposal.id}>
                            {proposal.tahun} · {proposal.namaProposal} ({kpmCount} KPM)
                            {proposal.status === 'locked' ? ' [Terkunci]' : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    {selectedProposalId !== '' && (
                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          checked={onlyAccepted}
                          onChange={(e) => setOnlyAccepted(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                        />
                        <span className="font-medium">
                          Hanya KPM berstatus <strong>Diterima</strong>
                        </span>
                      </label>
                    )}
                  </div>

                  {selectedProposalOption ? (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs">
                      <span className="font-medium text-slate-600 tabular-nums">
                        Target:{' '}
                        <strong
                          className={
                            selectedProposalOption.kpmCount > 0 ? 'text-teal-700' : 'text-rose-600'
                          }
                        >
                          {selectedProposalOption.kpmCount} KPM
                        </strong>
                      </span>
                      {onOpenProposalDetail && (
                        <button
                          type="button"
                          onClick={() => onOpenProposalDetail(selectedProposalOption.proposal.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-800 transition-colors hover:bg-teal-100"
                        >
                          <span>Buka Proposal</span>
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  ) : selectedProposalId === 'ALL_ACTIVE' ? (
                    <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs">
                      <span className="text-slate-600">Audit menyeluruh seluruh proposal aktif</span>
                      <span className="font-bold text-teal-700 tabular-nums">
                        {totalAllActiveKpms} KPM
                      </span>
                    </div>
                  ) : (
                    <p className="mt-3 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                      Hanya membaca dan mengelompokkan file Dinas pada Dokumen 2.
                    </p>
                  )}
                </div>
              ) : (
                <>
                  <input
                    ref={doc1InputRef}
                    type="file"
                    accept=".pdf,.xlsx,.xls,.csv"
                    className="hidden"
                    onChange={(e: ChangeEvent<HTMLInputElement>) => {
                      handleDoc1FileSelected(e.target.files?.[0] ?? null);
                      e.target.value = '';
                    }}
                  />
                  {proposalUploadFile ? (
                    <div className="flex h-full min-h-[138px] flex-col justify-between rounded-xl border border-teal-200 bg-white p-3.5">
                      <div className="flex items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                          <FileCheck2 className="h-5 w-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-slate-900">
                            {proposalUploadFile.name}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                            File Proposal Lama · {formatFileSize(proposalUploadFile.size)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setProposalUploadFile(null)}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          aria-label="Hapus file Proposal"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                        <span className="text-[11px] font-medium text-teal-700">Siap diaudit</span>
                        <button
                          type="button"
                          onClick={() => doc1InputRef.current?.click()}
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
                      onClick={() => doc1InputRef.current?.click()}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          doc1InputRef.current?.click();
                        }
                      }}
                      onDragOver={(e: DragEvent<HTMLDivElement>) => {
                        e.preventDefault();
                        setDragTarget('doc1');
                      }}
                      onDragLeave={() => setDragTarget(null)}
                      onDrop={(e: DragEvent<HTMLDivElement>) => {
                        e.preventDefault();
                        setDragTarget(null);
                        handleDoc1FileSelected(e.dataTransfer.files?.[0] ?? null);
                      }}
                      className={`flex min-h-[138px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-5 text-center transition-colors ${
                        dragTarget === 'doc1'
                          ? 'border-teal-600 bg-teal-50/70'
                          : 'border-slate-300 bg-white hover:border-teal-500 hover:bg-teal-50/30'
                      }`}
                    >
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                        <Upload className="h-5 w-5" />
                      </div>
                      <p className="mt-2.5 text-xs font-bold text-slate-800">
                        Klik atau seret File Proposal (.pdf / .xlsx)
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Untuk audit silang proposal lama atau berkas di luar database
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* KOTAK KANAN (DOKUMEN 2): BERKAS EXCLUDE DINAS / DTSEN */}
          <div className="flex flex-col rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
                  Dokumen 2 · Berkas Dinas
                </span>
                <h3 className="text-sm font-bold text-slate-900">
                  File Exclude / DTSEN Dinas
                </h3>
              </div>
              <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
                Excel (.xlsx) Direkomendasikan · PDF Utuh
              </span>
            </div>

            <div className="mt-3 flex-1">
              <input
                ref={doc2InputRef}
                type="file"
                multiple
                accept=".xlsx,.xls,.csv,.pdf"
                className="hidden"
                onChange={(e: ChangeEvent<HTMLInputElement>) => {
                  if (e.target.files) handleDoc2FilesAdded(e.target.files);
                  e.target.value = '';
                }}
              />

              {excludeFiles.length > 0 ? (
                <div className="flex h-full min-h-[138px] flex-col justify-between rounded-xl border border-teal-200 bg-white p-3.5">
                  <div className="space-y-2">
                    {excludeFiles.map((file, idx) => (
                      <div
                        key={`${file.name}-${file.size}`}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-2"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <FileSpreadsheet className="h-4 w-4 shrink-0 text-teal-700" />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-slate-900">{file.name}</p>
                            <p className="text-[10px] text-slate-500 tabular-nums">
                              {formatFileSize(file.size)}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveDoc2File(idx)}
                          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          aria-label={`Hapus ${file.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                    <span className="text-[11px] font-medium text-teal-700 tabular-nums">
                      {excludeFiles.length} file siap diperiksa
                    </span>
                    <button
                      type="button"
                      onClick={() => doc2InputRef.current?.click()}
                      className="text-xs font-semibold text-teal-700 hover:underline"
                    >
                      + Tambah File
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => doc2InputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      doc2InputRef.current?.click();
                    }
                  }}
                  onDragOver={(e: DragEvent<HTMLDivElement>) => {
                    e.preventDefault();
                    setDragTarget('doc2');
                  }}
                  onDragLeave={() => setDragTarget(null)}
                  onDrop={(e: DragEvent<HTMLDivElement>) => {
                    e.preventDefault();
                    setDragTarget(null);
                    if (e.dataTransfer.files) handleDoc2FilesAdded(e.dataTransfer.files);
                  }}
                  className={`flex min-h-[138px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-5 text-center transition-colors ${
                    dragTarget === 'doc2'
                      ? 'border-rose-500 bg-rose-50/70'
                      : 'border-slate-300 bg-white hover:border-rose-400 hover:bg-rose-50/30'
                  }`}
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-700">
                    <Upload className="h-5 w-5" />
                  </div>
                  <p className="mt-2.5 text-xs font-bold text-slate-800">
                    Klik atau seret File Exclude / DTSEN Dinas
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Mendukung Excel (.xlsx, .xls, .csv) atau PDF tabel utuh (bisa beberapa file)
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* BARIS AKSI UTAMA */}
        <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={processing || excludeFiles.length === 0 || (doc1Mode === 'file' && !proposalUploadFile)}
              onClick={() => void runAudit()}
              className="inline-flex min-h-[40px] items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-teal-700 px-4 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {processing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              <span>
                {processing
                  ? processingStep || 'Memproses...'
                  : verificationResult
                    ? 'Audit Ulang'
                    : 'Proses & Audit Exclude'}
              </span>
            </button>

            {verificationResult && (
              <button
                type="button"
                onClick={handleResetAll}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Cek Exclude Baru</span>
              </button>
            )}
          </div>

          {verificationResult && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyWhatsApp()}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                {copiedWa ? (
                  <Check className="h-4 w-4 text-emerald-600" />
                ) : (
                  <Copy className="h-4 w-4 text-slate-500" />
                )}
                <span>{copiedWa ? 'Tersalin!' : 'Salin WA'}</span>
              </button>

              <button
                type="button"
                disabled={exportingXlsx}
                onClick={() => void handleExportXlsx()}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-700 bg-white px-3 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-50 disabled:opacity-50"
              >
                {exportingXlsx ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileSpreadsheet className="h-4 w-4" />
                )}
                <span>Excel</span>
              </button>

              <button
                type="button"
                disabled={exportingPdfMode !== null}
                onClick={() => void handleExportPdf('findings_only')}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-teal-700 bg-white px-3 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-50 disabled:opacity-50"
              >
                {exportingPdfMode === 'findings_only' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                <span>PDF Temuan</span>
              </button>

              <button
                type="button"
                disabled={exportingPdfMode !== null}
                onClick={() => void handleExportPdf('full')}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
              >
                {exportingPdfMode === 'full' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                <span>PDF Lengkap</span>
              </button>

              {crossCheckResult &&
                crossCheckResult.proposalSourceType === 'database' &&
                canUpdate &&
                onApplyExcludeToArsip &&
                selectedApplyRows.length > 0 && (
                  <button
                    type="button"
                    disabled={isOffline}
                    onClick={() => openApplyModal(selectedApplyRows)}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-rose-700 px-3.5 text-xs font-bold text-white transition-colors hover:bg-rose-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ShieldAlert className="h-4 w-4" />
                    <span>Apply ke Arsip Ditolak ({selectedApplyRows.length})</span>
                  </button>
                )}
            </div>
          )}
        </div>

        {errorMessage && (
          <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-3 text-xs text-rose-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <p className="leading-relaxed font-medium">{errorMessage}</p>
          </div>
        )}

        {exportNotice && (
          <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <p className="leading-relaxed">{exportNotice}</p>
          </div>
        )}
      </section>

      {/* BANNER HASIL APPLY SUKSES */}
      {applySuccessResult && applySuccessResult.ok && (
        <section className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-950">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div>
                <p className="text-sm font-bold text-emerald-950">
                  {applySuccessResult.movedCount} KPM dipindahkan ke Arsip Berkas Ditolak
                </p>
                <p className="mt-0.5 leading-relaxed text-emerald-800">
                  Slot nomor urut di proposal kini menjadi <strong>Baris Kosong</strong> (urutan KPM
                  lain tetap aman). Buka proposal untuk mengisi pengganti dari Database atau daftar
                  baru.
                </p>
                {applySuccessResult.affectedProposals.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {applySuccessResult.affectedProposals.map((ap) => (
                      <div
                        key={ap.proposalId}
                        className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-1.5"
                      >
                        <span className="font-semibold text-slate-800">
                          {ap.proposalName}
                          {ap.vacatedSlots.length > 0
                            ? ` (Baris Kosong No. ${ap.vacatedSlots.join(', ')})`
                            : ''}
                        </span>
                        {onOpenProposalDetail && (
                          <button
                            type="button"
                            onClick={() => onOpenProposalDetail(ap.proposalId)}
                            className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-teal-800"
                          >
                            <span>Buka Proposal</span>
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setApplySuccessResult(null)}
              className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100"
              aria-label="Tutup pemberitahuan"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}

      {/* ==================== HASIL MODE 1: AUDIT SILANG PROPOSAL VS DINAS ==================== */}
      {crossCheckResult && (
        <>
          {/* BANNER JAWABAN UTAMA: ADAKAH JUDOL LOLOS MASUK KE PROPOSAL? */}
          {crossCheckResult.summary.judolTerselip > 0 ? (
            <section className="rounded-2xl border-2 border-rose-400 bg-rose-50 p-4 shadow-xs">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-700 text-white">
                    <ShieldAlert className="h-6 w-6" />
                  </div>
                  <div>
                    <p className="text-base font-extrabold text-rose-950">
                      TERDETEKSI {crossCheckResult.summary.judolTerselip} PEMAIN JUDI ONLINE LOLOS
                      MASUK KE PROPOSAL
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-rose-900">
                      Proposal terdampak:{' '}
                      <strong>{affectedJudolProposalNames.join(', ') || crossCheckResult.proposalTitle}</strong>.
                      {crossCheckResult.summary.excludeTerselip > 0
                        ? ` Ditemukan juga ${crossCheckResult.summary.excludeTerselip} KPM Exclude lain`
                        : ''}
                      {crossCheckResult.summary.suspectTerselip > 0
                        ? ` dan ${crossCheckResult.summary.suspectTerselip} Suspect Typo NIK.`
                        : '.'}
                    </p>
                  </div>
                </div>

                {crossCheckResult.proposalSourceType === 'database' &&
                  canUpdate &&
                  onApplyExcludeToArsip &&
                  eligibleJudolRows.length > 0 && (
                    <button
                      type="button"
                      disabled={isOffline}
                      onClick={() => openApplyModal(eligibleJudolRows)}
                      className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl bg-rose-700 px-4 text-xs font-bold text-white transition-colors hover:bg-rose-800 disabled:opacity-50"
                    >
                      <ShieldAlert className="h-4 w-4" />
                      <span>Apply Semua Judol ke Arsip Ditolak ({eligibleJudolRows.length})</span>
                    </button>
                  )}
              </div>
            </section>
          ) : crossCheckResult.summary.excludeTerselip > 0 ||
            crossCheckResult.summary.suspectTerselip > 0 ? (
            <section className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-600 text-white">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-extrabold text-amber-950">
                    0 Pemain Judi Online di Proposal — Ditemukan{' '}
                    {crossCheckResult.summary.excludeTerselip} Exclude Lain &amp;{' '}
                    {crossCheckResult.summary.suspectTerselip} Suspect Typo NIK
                  </p>
                  <p className="mt-0.5 text-xs text-amber-900">
                    Periksa tab Temuan Kebocoran di bawah sebelum pengajuan atau pencairan.
                  </p>
                </div>
              </div>
            </section>
          ) : (
            <section className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-extrabold text-emerald-950">
                    AMAN — Tidak ada pemain Judi Online atau Exclude Dinas yang lolos ke Proposal
                  </p>
                  <p className="mt-0.5 text-xs text-emerald-800">
                    {crossCheckResult.summary.excludeNotInProposalCount > 0
                      ? `${crossCheckResult.summary.excludeNotInProposalCount} orang berstatus Exclude/Judol di berkas Dinas sudah aman tercegah (tidak ada di proposal).`
                      : `Seluruh ${crossCheckResult.summary.totalProposalKpms} KPM proposal bebas dari temuan exclude.`}
                  </p>
                </div>
              </div>
            </section>
          )}

          {/* 5 KARTU RINGKASAN NON-SCROLLABLE */}
          <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            <button
              type="button"
              onClick={() => {
                setActiveTab('all_proposal');
                setStatusFilter('all');
              }}
              className={`rounded-xl border p-3 text-left transition-colors ${
                activeTab === 'all_proposal' && statusFilter === 'all'
                  ? 'border-teal-600 bg-teal-50/70'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <p className="text-[11px] font-semibold text-slate-500">Total KPM Proposal</p>
              <p className="mt-1 text-xl font-extrabold text-slate-900 tabular-nums">
                {crossCheckResult.summary.totalProposalKpms}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('findings');
                setStatusFilter('JUDOL_TERSELIP');
              }}
              className={`rounded-xl border p-3 text-left transition-colors ${
                statusFilter === 'JUDOL_TERSELIP'
                  ? 'border-rose-600 bg-rose-50'
                  : 'border-rose-200 bg-rose-50/50 hover:bg-rose-50'
              }`}
            >
              <p className="text-[11px] font-bold text-rose-700">Judol Terselip</p>
              <p className="mt-1 text-xl font-extrabold text-rose-700 tabular-nums">
                {crossCheckResult.summary.judolTerselip}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('findings');
                setStatusFilter('EXCLUDE_TERSELIP');
              }}
              className={`rounded-xl border p-3 text-left transition-colors ${
                statusFilter === 'EXCLUDE_TERSELIP'
                  ? 'border-orange-500 bg-orange-50'
                  : 'border-orange-200 bg-orange-50/40 hover:bg-orange-50'
              }`}
            >
              <p className="text-[11px] font-bold text-orange-700">Exclude Terselip</p>
              <p className="mt-1 text-xl font-extrabold text-orange-700 tabular-nums">
                {crossCheckResult.summary.excludeTerselip}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('findings');
                setStatusFilter('SUSPECT_TERSELIP');
              }}
              className={`rounded-xl border p-3 text-left transition-colors ${
                statusFilter === 'SUSPECT_TERSELIP'
                  ? 'border-amber-500 bg-amber-50'
                  : 'border-amber-200 bg-amber-50/40 hover:bg-amber-50'
              }`}
            >
              <p className="text-[11px] font-bold text-amber-700">Cek Typo NIK</p>
              <p className="mt-1 text-xl font-extrabold text-amber-700 tabular-nums">
                {crossCheckResult.summary.suspectTerselip}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('all_proposal');
                setStatusFilter('AMAN_TERVERIFIKASI');
              }}
              className={`rounded-xl border p-3 text-left transition-colors ${
                statusFilter === 'AMAN_TERVERIFIKASI'
                  ? 'border-emerald-600 bg-emerald-50'
                  : 'border-emerald-200 bg-emerald-50/40 hover:bg-emerald-50'
              }`}
            >
              <p className="text-[11px] font-bold text-emerald-700">Aman Bersih</p>
              <p className="mt-1 text-xl font-extrabold text-emerald-700 tabular-nums">
                {crossCheckResult.summary.amanTerverifikasi}
              </p>
            </button>
          </section>

          {/* TAB NAVIGASI & PENCARIAN */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex flex-col gap-3 border-b border-slate-100 pb-3.5 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('findings');
                    setStatusFilter('all');
                  }}
                  className={`rounded-xl px-3 py-2 text-xs font-bold transition-colors ${
                    activeTab === 'findings'
                      ? 'bg-rose-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Temuan Kebocoran (
                  {crossCheckResult.summary.judolTerselip +
                    crossCheckResult.summary.excludeTerselip +
                    crossCheckResult.summary.suspectTerselip}
                  )
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('all_proposal');
                    setStatusFilter('all');
                  }}
                  className={`rounded-xl px-3 py-2 text-xs font-bold transition-colors ${
                    activeTab === 'all_proposal'
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Semua KPM Proposal ({crossCheckResult.summary.totalProposalKpms})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('prevented')}
                  className={`rounded-xl px-3 py-2 text-xs font-bold transition-colors ${
                    activeTab === 'prevented'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Exclude Aman Dicegah ({crossCheckResult.summary.excludeNotInProposalCount})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('dinas_raw')}
                  className={`rounded-xl px-3 py-2 text-xs font-bold transition-colors ${
                    activeTab === 'dinas_raw'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Daftar Berkas Dinas ({verificationResult?.summary.total ?? 0})
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeTab === 'dinas_raw' && (
                  <button
                    type="button"
                    onClick={() => setGroupByDesil((prev) => !prev)}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                      groupByDesil
                        ? 'border-teal-600 bg-teal-50 text-teal-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Layers className="h-3.5 w-3.5" />
                    <span>Urut Desil</span>
                  </button>
                )}

                <div className="relative min-w-[210px] flex-1 sm:w-64">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama, NIK, proposal..."
                    className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-slate-50 pr-3 pl-9 text-xs text-slate-800 focus:border-teal-700 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* TAB 1 & 2: TEMUAN KEBOCORAN / SEMUA KPM PROPOSAL */}
            {(activeTab === 'findings' || activeTab === 'all_proposal') && (
              <div className="mt-3 space-y-2.5">
                {eligibleApplyRows.length > 0 &&
                  crossCheckResult.proposalSourceType === 'database' &&
                  canUpdate &&
                  onApplyExcludeToArsip && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedApplyKeys(new Set(eligibleJudolRows.map((r) => r.rowKey)))
                          }
                          className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-50"
                        >
                          Pilih Semua Judol ({eligibleJudolRows.length})
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedApplyKeys(new Set(eligibleApplyRows.map((r) => r.rowKey)))
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          Pilih Semua Exclude ({eligibleApplyRows.length})
                        </button>
                        {selectedApplyKeys.size > 0 && (
                          <button
                            type="button"
                            onClick={() => setSelectedApplyKeys(new Set())}
                            className="text-[11px] font-semibold text-slate-500 hover:text-slate-800"
                          >
                            Batal Pilih
                          </button>
                        )}
                      </div>

                      {selectedApplyRows.length > 0 && (
                        <button
                          type="button"
                          disabled={isOffline}
                          onClick={() => openApplyModal(selectedApplyRows)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-rose-800 disabled:opacity-50"
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                          <span>Apply Terpilih ke Arsip ({selectedApplyRows.length})</span>
                        </button>
                      )}
                    </div>
                  )}

                {filteredAuditRows.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 py-10 text-center text-xs text-slate-500">
                    {activeTab === 'findings'
                      ? 'Tidak ada temuan Judol, Exclude, atau Suspect pada filter ini.'
                      : 'Tidak ada data KPM yang cocok dengan pencarian.'}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {filteredAuditRows.map((row) => {
                      const eligible = isRowEligibleForApply(row);
                      const isChecked = selectedApplyKeys.has(row.rowKey);
                      const propObj = row.proposalKpm.proposalId
                        ? proposalStatusMap.get(row.proposalKpm.proposalId)
                        : undefined;
                      const isLocked = propObj?.status === 'locked';
                      const liveRec = row.proposalKpm.kpmId
                        ? records.find((r) => r.id === row.proposalKpm.kpmId)
                        : undefined;
                      const alreadyRejected = liveRec?.validasi === 'rejected';

                      const cardTone =
                        row.status === 'JUDOL_TERSELIP'
                          ? 'border-rose-300 bg-rose-50/70'
                          : row.status === 'EXCLUDE_TERSELIP'
                            ? 'border-orange-300 bg-orange-50/60'
                            : row.status === 'SUSPECT_TERSELIP'
                              ? 'border-amber-300 bg-amber-50/60'
                              : row.status === 'AMAN_TERVERIFIKASI'
                                ? 'border-emerald-200 bg-emerald-50/30'
                                : 'border-slate-200 bg-white';

                      const badgeTone =
                        row.status === 'JUDOL_TERSELIP'
                          ? 'bg-rose-700 text-white'
                          : row.status === 'EXCLUDE_TERSELIP'
                            ? 'bg-orange-600 text-white'
                            : row.status === 'SUSPECT_TERSELIP'
                              ? 'bg-amber-600 text-white'
                              : row.status === 'AMAN_TERVERIFIKASI'
                                ? 'bg-emerald-700 text-white'
                                : 'bg-slate-200 text-slate-700';

                      return (
                        <div
                          key={row.rowKey}
                          className={`rounded-xl border p-3.5 transition-colors ${cardTone}`}
                        >
                          <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                            <div className="flex min-w-0 flex-1 items-start gap-2.5">
                              {eligible && canUpdate && onApplyExcludeToArsip && (
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => toggleSelectRow(row.rowKey)}
                                  className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-rose-700 focus:ring-rose-600"
                                  aria-label={`Pilih ${row.proposalKpm.nama}`}
                                />
                              )}

                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${badgeTone}`}
                                  >
                                    {CROSS_CHECK_STATUS_META[row.status].label}
                                  </span>
                                  {row.matchTier === 'SUSPECT_NAME_TYPO_NIK' && (
                                    <span className="rounded-md border border-amber-300 bg-white px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                      Kemiripan Nama {row.nameSimilarityScore}%
                                      {row.nikEditDistance !== null
                                        ? ` · Beda ${row.nikEditDistance} Digit NIK`
                                        : ''}
                                    </span>
                                  )}
                                  {alreadyRejected && (
                                    <span className="rounded-md border border-emerald-300 bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                      Sudah Dipindah ke Arsip Ditolak
                                    </span>
                                  )}
                                  {isLocked && (
                                    <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                      <Lock className="h-3 w-3" /> Proposal Terkunci
                                    </span>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                  <p className="text-sm font-extrabold text-slate-900">
                                    {row.proposalKpm.nama}
                                  </p>
                                  <span className="font-mono text-xs font-semibold text-slate-600">
                                    NIK: {row.proposalKpm.nik || '-'}
                                  </span>
                                  {(row.matchedVerifiedRow?.desil || row.proposalKpm.desil) && (
                                    <span className="rounded bg-white/80 px-1.5 py-0.5 text-[11px] font-bold text-slate-700 ring-1 ring-slate-200">
                                      Desil {row.matchedVerifiedRow?.desil || row.proposalKpm.desil}
                                    </span>
                                  )}
                                </div>

                                <p className="text-xs text-slate-700">
                                  Proposal: <strong>{row.proposalKpm.proposalName}</strong> · Slot{' '}
                                  <strong>No. {row.proposalKpm.noUrutText}</strong>
                                  {row.proposalKpm.item ? ` (${row.proposalKpm.item})` : ''}
                                  {row.proposalKpm.pengelola
                                    ? ` · Pengelola: ${row.proposalKpm.pengelola}`
                                    : ''}
                                </p>

                                {row.matchedVerifiedRow && (
                                  <div className="mt-1.5 rounded-lg border border-slate-200/80 bg-white/90 px-2.5 py-2 text-xs">
                                    <p className="font-semibold text-slate-800">
                                      Keterangan Asli Dinas:{' '}
                                      <span
                                        className={
                                          row.status === 'JUDOL_TERSELIP'
                                            ? 'text-rose-700'
                                            : row.status === 'EXCLUDE_TERSELIP'
                                              ? 'text-orange-700'
                                              : 'text-slate-900'
                                        }
                                      >
                                        {row.matchedVerifiedRow.rawKeterangan || '-'}
                                      </span>
                                    </p>
                                    {row.status === 'SUSPECT_TERSELIP' && (
                                      <p className="mt-0.5 font-mono text-[11px] text-amber-800">
                                        Nama Dinas: {row.matchedVerifiedRow.nama} · NIK Dinas:{' '}
                                        {row.matchedVerifiedRow.nik || '-'}
                                      </p>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex shrink-0 flex-wrap items-center gap-2 md:flex-col md:items-end">
                              {eligible && canUpdate && onApplyExcludeToArsip && (
                                <button
                                  type="button"
                                  disabled={isOffline}
                                  onClick={() => openApplyModal([row])}
                                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-rose-700 px-3 text-xs font-bold text-white transition-colors hover:bg-rose-800 disabled:opacity-50"
                                >
                                  <ShieldAlert className="h-3.5 w-3.5" />
                                  <span>Apply ke Arsip</span>
                                </button>
                              )}
                              {row.proposalKpm.proposalId && onOpenProposalDetail && (
                                <button
                                  type="button"
                                  onClick={() => onOpenProposalDetail(row.proposalKpm.proposalId!)}
                                  className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-teal-200 bg-white px-3 text-xs font-bold text-teal-800 transition-colors hover:bg-teal-50"
                                >
                                  <span>Buka Proposal</span>
                                  <ArrowRight className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: EXCLUDE AMAN DICEGAH (TIDAK MASUK PROPOSAL) */}
            {activeTab === 'prevented' && (
              <div className="mt-3">
                {filteredPreventedRows.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 py-10 text-center text-xs text-slate-500">
                    Tidak ada baris Exclude di luar proposal yang cocok.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                      <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-600">
                        <tr>
                          <th className="px-3 py-2.5">No</th>
                          <th className="px-3 py-2.5">Nama</th>
                          <th className="px-3 py-2.5">NIK</th>
                          <th className="px-3 py-2.5">Desil</th>
                          <th className="px-3 py-2.5">Kategori</th>
                          <th className="px-3 py-2.5">Keterangan Asli Dinas</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {filteredPreventedRows.map((r) => (
                          <tr key={`${r.sourceFile}-${r.rowIndex}`}>
                            <td className="px-3 py-2 font-mono text-slate-500">{r.noFile}</td>
                            <td className="px-3 py-2 font-bold text-slate-900">{r.nama}</td>
                            <td className="px-3 py-2 font-mono text-slate-700">{r.nik || '-'}</td>
                            <td className="px-3 py-2 text-center font-bold">{r.desil || '-'}</td>
                            <td className="px-3 py-2">
                              <span
                                className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                  r.category === 'EXCLUDE_JUDOL'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-orange-100 text-orange-800'
                                }`}
                              >
                                {r.excludeReason}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-slate-700">{r.rawKeterangan}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: DAFTAR BERKAS DINAS LENGKAP */}
            {activeTab === 'dinas_raw' && verificationResult && (
              <RawDinasTable
                rows={filteredRawDinasRows}
                summary={verificationResult.summary}
                rawCategoryFilter={rawCategoryFilter}
                onChangeCategoryFilter={setRawCategoryFilter}
              />
            )}
          </section>
        </>
      )}

      {/* ==================== HASIL MODE 2: STANDALONE BERKAS DINAS ==================== */}
      {!crossCheckResult && verificationResult && (
        <>
          <section
            className={`rounded-2xl border-2 p-4 ${
              verificationResult.summary.judol > 0
                ? 'border-rose-400 bg-rose-50'
                : verificationResult.summary.excludeLainnya > 0
                  ? 'border-amber-300 bg-amber-50'
                  : 'border-emerald-300 bg-emerald-50'
            }`}
          >
            <p className="text-sm font-extrabold text-slate-900">
              Hasil Pemeriksaan Berkas Dinas: {verificationResult.summary.judol} Judi Online ·{' '}
              {verificationResult.summary.excludeLainnya} Exclude Lainnya ·{' '}
              {verificationResult.summary.anomaliData} Anomali Data
            </p>
            <p className="mt-0.5 text-xs text-slate-700">
              Total {verificationResult.summary.total} baris terbaca dari{' '}
              <strong>{verificationResult.sourceFiles.join(', ')}</strong>. Pilih Proposal pada
              Dokumen 1 bila ingin mengecek siapa yang lolos masuk ke Proposal.
            </p>
          </section>

          {/* 6 KPI CARDS */}
          <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {(
              [
                ['all', 'Total Data', verificationResult.summary.total, 'border-slate-200 text-slate-900'],
                ['EXCLUDE_JUDOL', 'Judi Online', verificationResult.summary.judol, 'border-rose-200 text-rose-700'],
                ['EXCLUDE_LAINNYA', 'Exclude Lain', verificationResult.summary.excludeLainnya, 'border-orange-200 text-orange-700'],
                ['ANOMALI_DATA', 'Anomali Data', verificationResult.summary.anomaliData, 'border-amber-200 text-amber-700'],
                ['AKTIF_BANSOS', 'Aktif Bansos', verificationResult.summary.aktifBansos, 'border-emerald-200 text-emerald-700'],
                ['KOSONG', 'Ket. Kosong', verificationResult.summary.kosong, 'border-slate-200 text-slate-600'],
              ] as const
            ).map(([key, label, count, tone]) => (
              <button
                key={key}
                type="button"
                onClick={() => setRawCategoryFilter(key)}
                className={`rounded-xl border bg-white p-3 text-left transition-colors ${
                  rawCategoryFilter === key ? 'ring-2 ring-teal-600' : 'hover:bg-slate-50'
                } ${tone}`}
              >
                <p className="text-[11px] font-semibold opacity-80">{label}</p>
                <p className="mt-1 text-xl font-extrabold tabular-nums">{count}</p>
              </button>
            ))}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setGroupByDesil((prev) => !prev)}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                  groupByDesil
                    ? 'border-teal-600 bg-teal-50 text-teal-800'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Urutkan per Desil</span>
              </button>

              <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama, NIK, keterangan..."
                  className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-slate-50 pr-3 pl-9 text-xs text-slate-800 focus:border-teal-700 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <RawDinasTable
              rows={filteredRawDinasRows}
              summary={verificationResult.summary}
              rawCategoryFilter={rawCategoryFilter}
              onChangeCategoryFilter={setRawCategoryFilter}
            />
          </section>
        </>
      )}

      {/* MODAL KONFIRMASI APPLY KE ARSIP BERKAS DITOLAK */}
      {applyModalTargets && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Pindahkan {applyModalTargets.length} KPM ke Arsip Berkas Ditolak?
                </h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  Status KPM berubah menjadi <strong>Ditolak</strong>, catatan terisi otomatis, dan
                  nomor urut di Proposal menjadi <strong>Baris Kosong</strong> agar nomor KPM lain
                  tidak bergeser.
                </p>
              </div>
              <button
                type="button"
                disabled={applying}
                onClick={() => setApplyModalTargets(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="max-h-[52vh] space-y-2 overflow-y-auto px-5 py-3.5">
              {applyModalTargets.map((row) => {
                const cat =
                  row.matchedVerifiedRow?.category === 'EXCLUDE_JUDOL'
                    ? 'EXCLUDE_JUDOL'
                    : 'EXCLUDE_LAINNYA';
                const previewCatatan = formatAutoCatatanPreview(
                  cat,
                  row.matchedVerifiedRow?.excludeReason || '',
                  row.matchedVerifiedRow?.rawKeterangan || ''
                );
                return (
                  <div
                    key={row.rowKey}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {row.proposalKpm.nama}{' '}
                        <span className="font-mono font-normal text-slate-600">
                          ({row.proposalKpm.nik})
                        </span>
                      </span>
                      <span className="rounded-md bg-white px-2 py-0.5 font-semibold text-slate-700 ring-1 ring-slate-200">
                        {row.proposalKpm.proposalName} · Slot No. {row.proposalKpm.noUrutText} (
                        {row.proposalKpm.item || '-'})
                      </span>
                    </div>
                    <p className="mt-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-900">
                      <strong>Catatan otomatis:</strong> {previewCatatan}
                    </p>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3.5">
              <button
                type="button"
                disabled={applying}
                onClick={() => setApplyModalTargets(null)}
                className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={applying}
                onClick={() => void handleConfirmApply(null)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-700 px-4 text-xs font-bold text-white hover:bg-rose-800 disabled:opacity-50"
              >
                {applying ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                <span>Apply ke Arsip Ditolak</span>
              </button>
              {singleAffectedProposalForModal && onOpenProposalDetail && (
                <button
                  type="button"
                  disabled={applying}
                  onClick={() => void handleConfirmApply(singleAffectedProposalForModal.id)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-teal-700 px-4 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {applying ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ArrowRight className="h-4 w-4" />
                  )}
                  <span>Apply &amp; Buka Proposal</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function RawDinasTable({
  rows,
  summary,
  rawCategoryFilter,
  onChangeCategoryFilter,
}: {
  rows: VerifiedBansosRow[];
  summary: ExcludeParseResult['summary'];
  rawCategoryFilter: 'all' | ExcludeStatusCategory;
  onChangeCategoryFilter: (next: 'all' | ExcludeStatusCategory) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ['all', `Semua (${summary.total})`],
            ['EXCLUDE_JUDOL', `Judol (${summary.judol})`],
            ['EXCLUDE_LAINNYA', `Exclude Lain (${summary.excludeLainnya})`],
            ['ANOMALI_DATA', `Anomali (${summary.anomaliData})`],
            ['AKTIF_BANSOS', `Aktif (${summary.aktifBansos})`],
            ['KOSONG', `Kosong (${summary.kosong})`],
          ] as const
        ).map(([cat, label]) => (
          <button
            key={cat}
            type="button"
            onClick={() => onChangeCategoryFilter(cat)}
            className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
              rawCategoryFilter === cat
                ? 'bg-slate-900 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 py-10 text-center text-xs text-slate-500">
          Tidak ada baris data pada filter ini.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-600">
              <tr>
                <th className="px-3 py-2.5">No</th>
                <th className="px-3 py-2.5">Nama</th>
                <th className="px-3 py-2.5">NIK</th>
                <th className="px-3 py-2.5">Alamat</th>
                <th className="px-3 py-2.5 text-center">Desil</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Keterangan Asli Dinas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {rows.map((r) => {
                const badgeCls =
                  r.category === 'EXCLUDE_JUDOL'
                    ? 'bg-rose-700 text-white'
                    : r.category === 'EXCLUDE_LAINNYA'
                      ? 'bg-orange-100 text-orange-800'
                      : r.category === 'ANOMALI_DATA'
                        ? 'bg-amber-100 text-amber-800'
                        : r.category === 'AKTIF_BANSOS'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-600';
                const rowBg =
                  r.category === 'EXCLUDE_JUDOL'
                    ? 'bg-rose-50/60'
                    : r.category === 'EXCLUDE_LAINNYA'
                      ? 'bg-orange-50/40'
                      : '';
                return (
                  <tr key={`${r.sourceFile}-${r.rowIndex}`} className={rowBg}>
                    <td className="px-3 py-2 font-mono text-slate-500">{r.noFile}</td>
                    <td className="px-3 py-2 font-bold text-slate-900">{r.nama}</td>
                    <td className="px-3 py-2 font-mono text-slate-700">{r.nik || '-'}</td>
                    <td className="max-w-[240px] px-3 py-2 text-slate-600">{r.alamat || '-'}</td>
                    <td className="px-3 py-2 text-center font-bold text-slate-800">
                      {r.desil || '-'}
                    </td>
                    <td className="px-3 py-2">
                      <span className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-bold ${badgeCls}`}>
                        {EXCLUDE_STATUS_META[r.category].shortLabel}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      {r.rawKeterangan || r.anomalyNotes.join(', ') || '-'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
