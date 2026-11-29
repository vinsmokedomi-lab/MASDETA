import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Clock,
  Database,
  ExternalLink,
  FileText,
  Info,
  Pencil,
  StickyNote,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  KpmAuditLogEntry,
  KpmRecord,
  ProposalChangeLogEntry,
  ProposalKpmHistoryEntry,
  ProposalRecord,
  TrashRecordItem,
} from '../types/kpm';
import { formatNikDisplay, formatUploadDateTime } from '../utils/imageProcessor';

interface HistoryKpmReasonModalProps {
  entry: ProposalKpmHistoryEntry | null;
  proposal: ProposalRecord;
  records: KpmRecord[];
  kpmAuditLogs: KpmAuditLogEntry[];
  proposalChangeLogs?: ProposalChangeLogEntry[];
  trashBin?: TrashRecordItem[];
  canUpdate?: boolean;
  onClose: () => void;
  onSelectKpm?: (record: KpmRecord) => void;
  onSaveReasonNote?: (params: {
    entry: ProposalKpmHistoryEntry;
    existingChangeLogId?: string;
    reason: string;
    matchedRecord?: KpmRecord | null;
  }) => void;
}

function normalizeText(value?: string | null): string {
  return (value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function parseTimestampMs(ts?: string): number {
  if (!ts) return 0;
  const parsed = Date.parse(ts);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function resolveReasonPreviewForHistoryEntry(
  entry: ProposalKpmHistoryEntry,
  records: KpmRecord[],
  kpmAuditLogs: KpmAuditLogEntry[],
  proposalChangeLogs: ProposalChangeLogEntry[] = []
): string | null {
  const entryMs = parseTimestampMs(entry.timestamp);
  const entryNameNorm = normalizeText(entry.kpmName);

  // 1. Check matching proposalChangeLogs
  const matchingChange = proposalChangeLogs
    .filter((c) => {
      const idMatch =
        Boolean(entry.kpmId) && (c.oldKpmId === entry.kpmId || c.newKpmId === entry.kpmId);
      const nameMatch =
        Boolean(entryNameNorm) &&
        (normalizeText(c.oldKpmName) === entryNameNorm ||
          normalizeText(c.newKpmName) === entryNameNorm);
      return idMatch || nameMatch;
    })
    .sort((a, b) => {
      const diffA = Math.abs(parseTimestampMs(a.timestamp) - entryMs);
      const diffB = Math.abs(parseTimestampMs(b.timestamp) - entryMs);
      return diffA - diffB;
    })[0];

  if (matchingChange?.reason?.trim()) {
    return matchingChange.reason.trim();
  }

  // 2. Check explicit reason stored in toProposal for 'removed'
  if (entry.action === 'removed' && entry.toProposal?.trim()) {
    return entry.toProposal.trim();
  }

  // 3. Check matching audit log reason around timestamp
  const matchingAudit = kpmAuditLogs
    .filter((l) => Boolean(entry.kpmId) && l.kpmId === entry.kpmId)
    .sort((a, b) => {
      const diffA = Math.abs(parseTimestampMs(a.timestamp) - entryMs);
      const diffB = Math.abs(parseTimestampMs(b.timestamp) - entryMs);
      return diffA - diffB;
    })[0];

  if (matchingAudit) {
    const reasonChange = matchingAudit.changes.find(
      (ch) =>
        /alasan|rekonsiliasi bast/i.test(ch.field) && ch.after && ch.after !== '-'
    );
    if (reasonChange) {
      return reasonChange.after;
    }
  }

  // 4. Fallback to current record catatan if rejected / moved out
  if (entry.action === 'removed' || entry.action === 'moved_out') {
    const rec =
      (entry.kpmId ? records.find((r) => r.id === entry.kpmId) : undefined) ||
      (entryNameNorm
        ? records.find((r) => normalizeText(r.nama) === entryNameNorm)
        : undefined);
    if (rec?.catatan?.trim()) {
      return rec.catatan.trim();
    }
  }

  return null;
}

export function HistoryKpmReasonModal({
  entry,
  proposal,
  records,
  kpmAuditLogs,
  proposalChangeLogs = [],
  trashBin = [],
  canUpdate = false,
  onClose,
  onSelectKpm,
  onSaveReasonNote,
}: HistoryKpmReasonModalProps) {
  const [isEditingReason, setIsEditingReason] = useState(false);
  const [reasonDraft, setReasonDraft] = useState('');

  useEffect(() => {
    setIsEditingReason(false);
    setReasonDraft('');
  }, [entry?.id]);

  const resolved = useMemo(() => {
    if (!entry) return null;

    const entryMs = parseTimestampMs(entry.timestamp);
    const entryNameNorm = normalizeText(entry.kpmName);
    const entryRegNorm = normalizeText(entry.registerCode);

    // 1. Match live KpmRecord
    const matchedRecord =
      (entry.kpmId ? records.find((r) => r.id === entry.kpmId) : undefined) ??
      (entryRegNorm && !entryRegNorm.startsWith('actlog::')
        ? records.find(
            (r) =>
              normalizeText(r.registerCode) === entryRegNorm &&
              (!entryNameNorm || normalizeText(r.nama) === entryNameNorm)
          )
        : undefined) ??
      (entryNameNorm
        ? records.find(
            (r) => normalizeText(r.nama) === entryNameNorm && r.tahun === entry.tahun
          ) ?? records.find((r) => normalizeText(r.nama) === entryNameNorm)
        : undefined) ??
      null;

    // 2. Match TrashRecordItem (if soft-deleted)
    let matchedTrashItem: TrashRecordItem | null = null;
    let matchedTrashKpm: KpmRecord | null = null;
    if (!matchedRecord) {
      for (const item of trashBin) {
        if (item.kpmRecord) {
          const idMatch = Boolean(entry.kpmId) && item.kpmRecord.id === entry.kpmId;
          const nameMatch =
            Boolean(entryNameNorm) && normalizeText(item.kpmRecord.nama) === entryNameNorm;
          if (idMatch || nameMatch) {
            matchedTrashItem = item;
            matchedTrashKpm = item.kpmRecord;
            break;
          }
        }
        if (item.attachedKpms && item.attachedKpms.length > 0) {
          const found = item.attachedKpms.find(
            (k) =>
              (Boolean(entry.kpmId) && k.id === entry.kpmId) ||
              (Boolean(entryNameNorm) && normalizeText(k.nama) === entryNameNorm)
          );
          if (found) {
            matchedTrashItem = item;
            matchedTrashKpm = found;
            break;
          }
        }
      }
    }

    // 3. Match ProposalChangeLogEntry (captures replacement & removal reasons!)
    const matchedChangeLogs = proposalChangeLogs
      .filter((c) => {
        const propMatch =
          (c.proposalId && c.proposalId === proposal.id) ||
          (normalizeText(c.proposalName) === normalizeText(proposal.namaProposal) &&
            (!c.tahun || c.tahun === proposal.tahun));
        if (!propMatch) return false;

        const idMatch =
          Boolean(entry.kpmId) &&
          (c.oldKpmId === entry.kpmId || c.newKpmId === entry.kpmId);
        const nameMatch =
          Boolean(entryNameNorm) &&
          (normalizeText(c.oldKpmName) === entryNameNorm ||
            normalizeText(c.newKpmName) === entryNameNorm);
        return idMatch || nameMatch;
      })
      .sort((a, b) => {
        const diffA = Math.abs(parseTimestampMs(a.timestamp) - entryMs);
        const diffB = Math.abs(parseTimestampMs(b.timestamp) - entryMs);
        return diffA - diffB;
      });

    const primaryChangeLog = matchedChangeLogs[0] ?? null;

    // 4. Match KpmAuditLogEntry
    const targetKpmId = entry.kpmId || matchedRecord?.id || matchedTrashKpm?.id || '';
    const matchedAuditLogs = targetKpmId
      ? kpmAuditLogs
          .filter((l) => l.kpmId === targetKpmId)
          .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      : [];

    const closestAuditLog =
      matchedAuditLogs.length > 0
        ? [...matchedAuditLogs].sort((a, b) => {
            const diffA = Math.abs(parseTimestampMs(a.timestamp) - entryMs);
            const diffB = Math.abs(parseTimestampMs(b.timestamp) - entryMs);
            return diffA - diffB;
          })[0]
        : null;

    const closestAuditNearEvent =
      closestAuditLog && Math.abs(parseTimestampMs(closestAuditLog.timestamp) - entryMs) <= 1000 * 60 * 15
        ? closestAuditLog
        : null;

    // 5. Determine current status / location of the KPM
    let currentStatusLabel = 'Sudah Dihapus Permanen';
    let currentStatusTone: 'teal' | 'amber' | 'rose' | 'slate' = 'rose';
    let currentLocationDetail = 'Data KPM ini sudah tidak berada di sistem aktif.';

    if (matchedRecord) {
      if (matchedRecord.validasi === 'accepted' && matchedRecord.proposal?.trim()) {
        const sameProp =
          matchedRecord.proposalId === proposal.id ||
          (normalizeText(matchedRecord.proposal) === normalizeText(proposal.namaProposal) &&
            matchedRecord.tahun === proposal.tahun);
        currentStatusLabel = sameProp
          ? 'Aktif di Proposal Ini'
          : `Aktif di ${matchedRecord.proposal}`;
        currentStatusTone = 'teal';
        currentLocationDetail = sameProp
          ? `Saat ini masih terdaftar aktif di ${matchedRecord.proposal} (${matchedRecord.tahun}).`
          : `Saat ini terdaftar aktif di proposal ${matchedRecord.proposal}${
              matchedRecord.tahun ? ` (${matchedRecord.tahun})` : ''
            }.`;
      } else if (matchedRecord.validasi === 'rejected') {
        currentStatusLabel = 'Di Arsip Berkas Ditolak';
        currentStatusTone = 'rose';
        currentLocationDetail = 'Data KPM saat ini tersimpan di Arsip Berkas Ditolak.';
      } else {
        currentStatusLabel = 'Di Database KPM';
        currentStatusTone = 'amber';
        currentLocationDetail =
          'Data KPM saat ini berada di Database KPM (siap dipakai ulang untuk proposal lain).';
      }
    } else if (matchedTrashItem) {
      currentStatusLabel = 'Di Tempat Sampah';
      currentStatusTone = 'slate';
      currentLocationDetail = `Dipindahkan ke Tempat Sampah oleh ${matchedTrashItem.deletedBy} pada ${formatUploadDateTime(
        matchedTrashItem.deletedAt
      )}.`;
    }

    // 6. Synthesize clearest human-readable reason(s)
    const isIncoming = entry.action === 'entered' || entry.action === 'moved_in';
    const explicitReasonList: string[] = [];

    if (primaryChangeLog?.reason?.trim()) {
      explicitReasonList.push(primaryChangeLog.reason.trim());
    }

    if (entry.action === 'removed' && entry.toProposal?.trim()) {
      const clean = entry.toProposal.trim();
      if (!explicitReasonList.some((r) => normalizeText(r) === normalizeText(clean))) {
        explicitReasonList.push(clean);
      }
    }

    if (closestAuditNearEvent) {
      for (const ch of closestAuditNearEvent.changes) {
        if (/alasan|rekonsiliasi bast/i.test(ch.field) && ch.after && ch.after !== '-') {
          if (!explicitReasonList.some((r) => normalizeText(r) === normalizeText(ch.after))) {
            explicitReasonList.push(ch.after);
          }
        }
      }
    }

    // Check replacement context from primaryChangeLog or entry.toProposal
    let replacementSummary: string | null = null;
    if (primaryChangeLog?.kind === 'kpm_replaced' && primaryChangeLog.newKpmName) {
      const slotTag =
        primaryChangeLog.slotNumber && primaryChangeLog.slotNumber > 0
          ? ` pada No. Urut #${String(primaryChangeLog.slotNumber).padStart(2, '0')}`
          : '';
      replacementSummary = `Digantikan oleh ${primaryChangeLog.newKpmName}${
        primaryChangeLog.newItem ? ` (${primaryChangeLog.newItem})` : ''
      }${slotTag}.`;
    } else if (entry.toProposal && /\(diganti\s+/i.test(entry.toProposal)) {
      replacementSummary = entry.toProposal;
    }

    // Determine primary action explanation
    let actionHeadline = '';
    if (entry.action === 'removed') {
      actionHeadline =
        entry.id.startsWith('hist-pdel-') || !matchedRecord
          ? 'Dihapus permanen dari daftar proposal'
          : 'Dihapus dari daftar proposal';
    } else if (entry.action === 'moved_out') {
      const dest = entry.toProposal?.trim() || 'tujuan lain';
      if (/ditolak/i.test(dest)) {
        actionHeadline = `Dikeluarkan dan dipindahkan ke ${dest}`;
      } else if (/over kuota bast/i.test(dest)) {
        actionHeadline = `Dikeluarkan karena melebihi kuota BAST → ${dest}`;
      } else if (/database kpm/i.test(dest)) {
        actionHeadline = `Dikeluarkan dari proposal ke ${dest}`;
      } else {
        actionHeadline = `Dipindahkan keluar ke ${dest}`;
      }
    } else if (entry.action === 'moved_in') {
      actionHeadline = `Dipindahkan masuk dari ${entry.fromProposal || 'proposal / sumber lain'}`;
    } else {
      actionHeadline = 'Didaftarkan masuk ke dalam proposal';
    }

    const kpmCatatan = (matchedRecord?.catatan || matchedTrashKpm?.catatan || '').trim();

    return {
      isIncoming,
      matchedRecord,
      matchedTrashItem,
      matchedTrashKpm,
      primaryChangeLog,
      matchedAuditLogs,
      closestAuditNearEvent,
      currentStatusLabel,
      currentStatusTone,
      currentLocationDetail,
      explicitReasonList,
      replacementSummary,
      actionHeadline,
      kpmCatatan,
    };
  }, [entry, proposal.id, proposal.namaProposal, proposal.tahun, records, trashBin, proposalChangeLogs, kpmAuditLogs]);

  if (!entry || !resolved) return null;

  const {
    isIncoming,
    matchedRecord,
    matchedTrashKpm,
    primaryChangeLog,
    matchedAuditLogs,
    closestAuditNearEvent,
    currentStatusLabel,
    currentStatusTone,
    currentLocationDetail,
    explicitReasonList,
    replacementSummary,
    actionHeadline,
    kpmCatatan,
  } = resolved;

  const summaryKpm = matchedRecord || matchedTrashKpm;
  const displayItem = summaryKpm?.item || primaryChangeLog?.oldItem || primaryChangeLog?.newItem || '';
  const displayNik = summaryKpm?.nikKtp || primaryChangeLog?.oldNik || primaryChangeLog?.newNik || '';
  const displayKelurahan =
    summaryKpm?.kelurahan || primaryChangeLog?.oldKelurahan || primaryChangeLog?.newKelurahan || '';
  const displayPengelola = summaryKpm?.pengelola || '';
  const displayAlamat = summaryKpm?.alamat || '';

  const statusBadgeClass =
    currentStatusTone === 'teal'
      ? 'border-teal-200 bg-teal-50 text-teal-800'
      : currentStatusTone === 'amber'
        ? 'border-amber-200 bg-amber-50 text-amber-800'
        : currentStatusTone === 'rose'
          ? 'border-rose-200 bg-rose-50 text-rose-700'
          : 'border-slate-200 bg-slate-100 text-slate-700';

  const handleStartEditReason = () => {
    setReasonDraft(primaryChangeLog?.reason || explicitReasonList[0] || '');
    setIsEditingReason(true);
  };

  const handleSubmitReason = () => {
    const clean = reasonDraft.trim();
    if (!clean || !onSaveReasonNote) return;
    onSaveReasonNote({
      entry,
      existingChangeLogId: primaryChangeLog?.id,
      reason: clean,
      matchedRecord,
    });
    setIsEditingReason(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Detail Rekam Jejak ${entry.kpmName}`}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-3xl"
      >
        {/* Drag handle on mobile */}
        <div className="pt-2.5 sm:hidden">
          <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-300" />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex min-w-0 items-start gap-3">
            <div
              className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                isIncoming ? 'bg-teal-50 text-teal-700' : 'bg-amber-50 text-amber-700'
              }`}
            >
              {isIncoming ? (
                <ArrowDownLeft className="h-5 w-5" />
              ) : (
                <ArrowUpRight className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="truncate text-base font-bold text-slate-900">{entry.kpmName}</h2>
                <span
                  className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                    isIncoming
                      ? 'bg-teal-100 text-teal-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {isIncoming ? 'Masuk' : 'Keluar'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                {formatUploadDateTime(entry.timestamp)} · Oleh {entry.actorName}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass}`}
                >
                  {currentStatusTone === 'amber' ? (
                    <Database className="h-3 w-3" />
                  ) : currentStatusTone === 'rose' && matchedRecord ? (
                    <Archive className="h-3 w-3" />
                  ) : !matchedRecord ? (
                    <Trash2 className="h-3 w-3" />
                  ) : (
                    <User className="h-3 w-3" />
                  )}
                  <span>{currentStatusLabel}</span>
                </span>
                {entry.registerCode && !entry.registerCode.startsWith('ACTLOG::') && (
                  <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600">
                    {entry.registerCode}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Primary Reason Box */}
          <div
            className={`rounded-2xl border p-4 ${
              isIncoming
                ? 'border-teal-200/80 bg-teal-50/50'
                : 'border-amber-200/90 bg-amber-50/60'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {isIncoming ? (
                  <Info className="h-4 w-4 shrink-0 text-teal-700" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
                )}
                <h3
                  className={`text-xs font-bold uppercase tracking-wide ${
                    isIncoming ? 'text-teal-900' : 'text-amber-900'
                  }`}
                >
                  {isIncoming ? 'Keterangan Masuk Proposal' : 'Alasan Dikeluarkan dari Proposal'}
                </h3>
              </div>

              {canUpdate && onSaveReasonNote && !isIncoming && !isEditingReason && (
                <button
                  type="button"
                  onClick={handleStartEditReason}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300/80 bg-white px-2 py-1 text-[11px] font-semibold text-amber-800 transition-colors hover:bg-amber-50"
                >
                  <Pencil className="h-3 w-3" />
                  <span>{explicitReasonList.length > 0 ? 'Edit Alasan' : 'Catat Alasan'}</span>
                </button>
              )}
            </div>

            <p className="mt-2 text-sm font-semibold text-slate-900">{actionHeadline}</p>

            {replacementSummary && (
              <p className="mt-1.5 text-xs font-medium text-teal-800">{replacementSummary}</p>
            )}

            {isEditingReason ? (
              <div className="mt-3 space-y-2">
                <textarea
                  rows={3}
                  value={reasonDraft}
                  onChange={(e) => setReasonDraft(e.target.value)}
                  placeholder="Tulis alasan KPM dikeluarkan (misal: pindah domisili, mengundurkan diri, ganda KK, tidak memenuhi syarat DTSEN...)"
                  className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditingReason(false)}
                    className="inline-flex min-h-[34px] items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={!reasonDraft.trim()}
                    onClick={handleSubmitReason}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Simpan Alasan</span>
                  </button>
                </div>
              </div>
            ) : explicitReasonList.length > 0 ? (
              <div className="mt-2.5 space-y-1.5">
                {explicitReasonList.map((reason, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-white/80 bg-white/90 px-3 py-2 text-xs leading-relaxed text-slate-800"
                  >
                    {reason}
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                {isIncoming
                  ? `Tercatat masuk ke proposal ${proposal.namaProposal} (${proposal.tahun}) oleh ${entry.actorName}.`
                  : `Belum ada alasan khusus yang dicatat saat ${entry.kpmName} dikeluarkan oleh ${entry.actorName}. ${currentLocationDetail}`}
              </p>
            )}

            {/* Show catatan from KPM record if present and distinct from explicitReasonList */}
            {kpmCatatan &&
              !explicitReasonList.some((r) => normalizeText(r) === normalizeText(kpmCatatan)) && (
                <div className="mt-3 rounded-xl border border-slate-200/80 bg-white px-3 py-2.5">
                  <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600">
                    <StickyNote className="h-3.5 w-3.5 text-amber-600" />
                    <span>Catatan pada Data KPM</span>
                  </p>
                  <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-slate-800">
                    {kpmCatatan}
                  </p>
                </div>
              )}
          </div>

          {/* KPM Summary Info */}
          {(summaryKpm || displayItem || displayNik || displayKelurahan) && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Ringkasan Data KPM
              </p>
              <dl className="mt-2 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                <div>
                  <dt className="text-[11px] text-slate-500">Posisi Saat Ini</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">{currentStatusLabel}</dd>
                </div>
                {displayItem && (
                  <div>
                    <dt className="text-[11px] text-slate-500">Item Bantuan</dt>
                    <dd className="mt-0.5 font-mono font-semibold text-slate-900">{displayItem}</dd>
                  </div>
                )}
                {displayNik && (
                  <div>
                    <dt className="text-[11px] text-slate-500">NIK KTP</dt>
                    <dd className="mt-0.5 font-mono text-slate-800">
                      {formatNikDisplay(displayNik)}
                    </dd>
                  </div>
                )}
                {displayPengelola && (
                  <div>
                    <dt className="text-[11px] text-slate-500">Pengelola</dt>
                    <dd className="mt-0.5 font-medium text-slate-800">{displayPengelola}</dd>
                  </div>
                )}
                {(displayAlamat || displayKelurahan) && (
                  <div className="sm:col-span-2">
                    <dt className="text-[11px] text-slate-500">Alamat / Kelurahan</dt>
                    <dd className="mt-0.5 text-slate-800">
                      {[displayAlamat, displayKelurahan ? `Kel. ${displayKelurahan}` : '']
                        .filter(Boolean)
                        .join(' · ')}
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          )}

          {/* Related KPM Audit Logs */}
          {matchedAuditLogs.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2.5">
                <p className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <FileText className="h-3.5 w-3.5 text-slate-500" />
                  <span>Riwayat Perubahan Data KPM</span>
                </p>
                <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                  {matchedAuditLogs.length} catatan
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {matchedAuditLogs.slice(0, 5).map((log) => {
                  const isHighlighted = closestAuditNearEvent?.id === log.id;
                  return (
                    <div
                      key={log.id}
                      className={`px-3.5 py-2.5 text-xs ${
                        isHighlighted ? 'bg-amber-50/40' : ''
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="flex items-center gap-1 font-semibold text-slate-800">
                          <Clock className="h-3 w-3 text-slate-400" />
                          <span>{formatUploadDateTime(log.timestamp)}</span>
                        </span>
                        <span className="text-[11px] text-slate-500">Oleh {log.actorName}</span>
                      </div>
                      {log.changes && log.changes.length > 0 && (
                        <div className="mt-1.5 space-y-1">
                          {log.changes.map((ch, i) => (
                            <div
                              key={i}
                              className="flex flex-wrap items-center gap-1 text-[11px] text-slate-700"
                            >
                              <span className="font-semibold text-slate-800">{ch.field}:</span>
                              <span className="text-slate-500">{ch.before || '-'}</span>
                              <ArrowRight className="h-3 w-3 shrink-0 text-slate-400" />
                              <span className="font-medium text-slate-900">{ch.after || '-'}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center gap-2.5 border-t border-slate-100 bg-slate-50/70 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[42px] flex-1 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
          >
            Tutup
          </button>
          {matchedRecord && onSelectKpm && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onSelectKpm(matchedRecord);
              }}
              className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 text-xs font-bold text-white transition-colors hover:bg-teal-800"
            >
              <span>Buka Detail KPM</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
