import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  KpmAuditLogEntry,
  KpmRecord,
  ProposalChangeLogEntry,
  ProposalKpmHistoryEntry,
  ProposalRecord,
  TrashRecordItem,
} from '../types/kpm';

function resolveReasonDetails(
  entry: ProposalKpmHistoryEntry,
  records: KpmRecord[],
  _kpmAuditLogs: KpmAuditLogEntry[],
  proposalChangeLogs: ProposalChangeLogEntry[]
): {
  text: string;
  changeLogId?: string;
  matchedRecord?: KpmRecord;
} {
  const matchedChange = proposalChangeLogs.find(
    (c) => (entry.kpmId && c.oldKpmId === entry.kpmId) || (c.oldKpmName && c.oldKpmName === entry.kpmName)
  );
  const matchedRecord = records.find(
    (r) => (entry.kpmId && r.id === entry.kpmId) || r.nama === entry.kpmName
  );
  if (matchedChange?.reason?.trim()) {
    return {
      text: matchedChange.reason.trim(),
      changeLogId: matchedChange.id,
      matchedRecord,
    };
  }
  if (matchedRecord?.catatan?.trim()) {
    return {
      text: matchedRecord.catatan.trim(),
      matchedRecord,
    };
  }
  return { text: '', matchedRecord };
}

export function resolveReasonPreviewForHistoryEntry(
  entry: ProposalKpmHistoryEntry,
  records: KpmRecord[],
  kpmAuditLogs: KpmAuditLogEntry[],
  proposalChangeLogs: ProposalChangeLogEntry[]
): string {
  return resolveReasonDetails(entry, records, kpmAuditLogs, proposalChangeLogs).text;
}

export function HistoryKpmReasonModal({
  entry,
  records,
  kpmAuditLogs,
  proposalChangeLogs,
  canUpdate,
  onClose,
  onSaveReasonNote,
}: {
  entry: ProposalKpmHistoryEntry | null;
  proposal: ProposalRecord;
  records: KpmRecord[];
  kpmAuditLogs: KpmAuditLogEntry[];
  proposalChangeLogs: ProposalChangeLogEntry[];
  trashBin?: TrashRecordItem[];
  canUpdate?: boolean;
  onClose: () => void;
  onSelectKpm?: (rec: KpmRecord) => void;
  onSaveReasonNote?: (params: {
    entry: ProposalKpmHistoryEntry;
    existingChangeLogId?: string;
    reason: string;
    matchedRecord?: KpmRecord;
  }) => void;
}) {
  const [reasonDraft, setReasonDraft] = useState('');

  useEffect(() => {
    if (!entry) return;
    const prev = resolveReasonDetails(entry, records, kpmAuditLogs, proposalChangeLogs);
    setReasonDraft(prev.text);
  }, [entry, records, kpmAuditLogs, proposalChangeLogs]);

  if (!entry) return null;
  const preview = resolveReasonDetails(entry, records, kpmAuditLogs, proposalChangeLogs);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">{entry.kpmName}</h3>
            <p className="mt-0.5 text-xs text-slate-500">Keterangan Riwayat KPM</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <textarea
          rows={3}
          value={reasonDraft}
          disabled={!canUpdate}
          onChange={(e) => setReasonDraft(e.target.value)}
          placeholder="Catatan / alasan perpindahan KPM..."
          className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-teal-700 focus:outline-none disabled:bg-slate-100"
        />

        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700">
            Tutup
          </button>
          {canUpdate && onSaveReasonNote && (
            <button
              type="button"
              onClick={() => {
                onSaveReasonNote({
                  entry,
                  existingChangeLogId: preview.changeLogId,
                  reason: reasonDraft,
                  matchedRecord: preview.matchedRecord,
                });
                onClose();
              }}
              className="rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-800"
            >
              Simpan
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
