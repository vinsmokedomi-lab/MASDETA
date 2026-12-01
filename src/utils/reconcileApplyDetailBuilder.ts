import type {
  KpmAuditLogEntry,
  KpmRecord,
  TroubleshootingApplyCreatedBastItem,
  TroubleshootingApplyDetailRecord,
  TroubleshootingApplyEmptySlotItem,
  TroubleshootingApplyQuotaChangeItem,
  TroubleshootingApplyRemovedKpmItem,
  TroubleshootingApplyShiftedKpmItem,
} from '../types/kpm';
import type { ProposalMergedSlotItem } from './imageProcessor';
import type { TroubleshootingReconcileResult } from './troubleshootingReconciler';

function pad2(num: number): string {
  return String(num).padStart(2, '0');
}

export function buildSlotShiftAuditLogs(params: {
  proposalName: string;
  tahun: string;
  beforeMerged: ProposalMergedSlotItem[];
  afterMerged: ProposalMergedSlotItem[];
  fieldLabel: string;
  reasonSuffix?: string;
  actorName: string;
  actorEmail?: string;
  timestamp: string;
  excludeKpmIds?: Set<string>;
}): {
  auditLogs: KpmAuditLogEntry[];
  shiftedKpmIds: Set<string>;
} {
  const {
    proposalName,
    tahun,
    beforeMerged,
    afterMerged,
    fieldLabel,
    reasonSuffix,
    actorName,
    actorEmail,
    timestamp,
    excludeKpmIds,
  } = params;

  const beforeMap = new Map<string, { slotNumber: number; record: KpmRecord }>();
  for (const entry of beforeMerged) {
    if (entry.kind === 'kpm') {
      beforeMap.set(entry.record.id, {
        slotNumber: entry.slotNumber,
        record: entry.record,
      });
    }
  }

  const auditLogs: KpmAuditLogEntry[] = [];
  const shiftedKpmIds = new Set<string>();
  const cleanProp = proposalName || 'Proposal';
  const cleanSuffix = reasonSuffix ? ` (${reasonSuffix})` : '';

  for (const entry of afterMerged) {
    if (entry.kind !== 'kpm') continue;
    const rec = entry.record;
    if (excludeKpmIds?.has(rec.id)) continue;

    const prev = beforeMap.get(rec.id);
    if (!prev) continue;

    const oldSlot = prev.slotNumber;
    const newSlot = entry.slotNumber;
    const oldItem = (prev.record.item || '').trim() || '-';
    const newItem = (rec.item || '').trim() || '-';
    const oldReg = (prev.record.registerCode || '').trim();
    const newReg = (rec.registerCode || '').trim();

    if (oldSlot === newSlot && oldItem === newItem && oldReg === newReg) {
      continue;
    }

    shiftedKpmIds.add(rec.id);
    const delta = newSlot - oldSlot;
    const deltaTag =
      delta !== 0 ? ` (${delta > 0 ? `+${delta}` : `${delta}`})` : '';
    const changes: KpmAuditLogEntry['changes'] = [
      {
        field: fieldLabel,
        before: `${cleanProp} · No. ${pad2(oldSlot)} · Item ${oldItem}`,
        after: `${cleanProp} · No. ${pad2(newSlot)} · Item ${newItem}${deltaTag}${cleanSuffix}`,
      },
    ];
    if (oldReg !== newReg) {
      changes.push({
        field: 'Kode Register',
        before: oldReg || '-',
        after: newReg || '-',
      });
    }

    auditLogs.push({
      id: `audit-slotshift-${rec.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kpmId: rec.id,
      action: 'updated',
      actorName,
      actorEmail,
      timestamp,
      proposal: cleanProp,
      tahun: tahun || '',
      changes,
    });
  }

  return { auditLogs, shiftedKpmIds };
}

export function buildTroubleshootingApplyDetail(params: {
  snapshotId: string;
  proposalId: string;
  proposalName: string;
  tahun: string;
  appliedAt: string;
  appliedBy: string;
  beforeMerged: ProposalMergedSlotItem[];
  afterMerged: ProposalMergedSlotItem[];
  result: TroubleshootingReconcileResult;
  createdFromBastRecords: Array<{
    record: KpmRecord;
    newSlot: number;
    bastOriginalNo: number | null;
    oldItemCode?: string;
  }>;
  quotaChanges: TroubleshootingApplyQuotaChangeItem[];
  quotaProtectedReason?: string;
}): {
  detail: TroubleshootingApplyDetailRecord;
  shiftedKpmIds: Set<string>;
} {
  const {
    snapshotId,
    proposalId,
    proposalName,
    tahun,
    appliedAt,
    appliedBy,
    beforeMerged,
    afterMerged,
    result,
    createdFromBastRecords,
    quotaChanges,
    quotaProtectedReason,
  } = params;

  const beforeKpmMap = new Map<
    string,
    { slotNumber: number; record: KpmRecord }
  >();
  const beforeEmptyList: Array<{
    slotNumber: number;
    kodeItem: string;
    previousKpmName?: string;
  }> = [];

  for (const item of beforeMerged) {
    if (item.kind === 'kpm') {
      beforeKpmMap.set(item.record.id, {
        slotNumber: item.slotNumber,
        record: item.record,
      });
    } else {
      beforeEmptyList.push({
        slotNumber: item.slotNumber,
        kodeItem: (item.emptySlot.item || '').trim().toUpperCase() || '-',
        previousKpmName: item.emptySlot.previousKpmName,
      });
    }
  }

  const bastNoByKpmId = new Map<string, number | null>();
  const reasonByKpmId = new Map<string, string>();
  for (const row of result.mainRows) {
    if (row.sourceKpmId) {
      bastNoByKpmId.set(row.sourceKpmId, row.bastOriginalNo ?? null);
      if (row.keterangan) {
        reasonByKpmId.set(row.sourceKpmId, row.keterangan);
      }
    }
  }

  const createdIdSet = new Set(createdFromBastRecords.map((c) => c.record.id));
  const afterKpmSlotById = new Map<string, number>();
  const afterEmptyList: Array<{
    slotNumber: number;
    kodeItem: string;
    previousKpmName?: string;
  }> = [];

  for (const item of afterMerged) {
    if (item.kind === 'kpm') {
      afterKpmSlotById.set(item.record.id, item.slotNumber);
    } else {
      afterEmptyList.push({
        slotNumber: item.slotNumber,
        kodeItem: (item.emptySlot.item || '').trim().toUpperCase() || '-',
        previousKpmName: item.emptySlot.previousKpmName,
      });
    }
  }

  // Track empty slot changes (kept vs moved vs added vs removed)
  const matchedBeforeEmptyIndices = new Set<number>();
  const emptySlots: TroubleshootingApplyEmptySlotItem[] = [];

  // Pass 1: exact slotNumber match
  const emptyResultByIdx = new Map<number, TroubleshootingApplyEmptySlotItem>();
  afterEmptyList.forEach((ae, aIdx) => {
    const bIdx = beforeEmptyList.findIndex(
      (be, idx) => !matchedBeforeEmptyIndices.has(idx) && be.slotNumber === ae.slotNumber
    );
    if (bIdx >= 0) {
      matchedBeforeEmptyIndices.add(bIdx);
      emptyResultByIdx.set(aIdx, {
        slotNumber: ae.slotNumber,
        kodeItem: ae.kodeItem,
        status: 'kept',
        previousSlot: beforeEmptyList[bIdx].slotNumber,
        previousKpmName: ae.previousKpmName || beforeEmptyList[bIdx].previousKpmName,
      });
    }
  });

  // Pass 2: moved (same item code) or added
  afterEmptyList.forEach((ae, aIdx) => {
    if (emptyResultByIdx.has(aIdx)) return;
    const bIdx = beforeEmptyList.findIndex(
      (be, idx) =>
        !matchedBeforeEmptyIndices.has(idx) &&
        be.kodeItem.toUpperCase() === ae.kodeItem.toUpperCase()
    );
    if (bIdx >= 0) {
      matchedBeforeEmptyIndices.add(bIdx);
      emptyResultByIdx.set(aIdx, {
        slotNumber: ae.slotNumber,
        kodeItem: ae.kodeItem,
        status: 'moved',
        previousSlot: beforeEmptyList[bIdx].slotNumber,
        previousKpmName: ae.previousKpmName || beforeEmptyList[bIdx].previousKpmName,
      });
    } else {
      emptyResultByIdx.set(aIdx, {
        slotNumber: ae.slotNumber,
        kodeItem: ae.kodeItem,
        status: 'added',
        previousSlot: null,
        previousKpmName: ae.previousKpmName,
      });
    }
  });

  for (let i = 0; i < afterEmptyList.length; i += 1) {
    const built = emptyResultByIdx.get(i);
    if (built) emptySlots.push(built);
  }
  emptySlots.sort((a, b) => a.slotNumber - b.slotNumber);

  const removedEmptySlots = beforeEmptyList
    .filter((_, idx) => !matchedBeforeEmptyIndices.has(idx))
    .map((be) => ({ slotNumber: be.slotNumber, kodeItem: be.kodeItem }))
    .sort((a, b) => a.slotNumber - b.slotNumber);

  // Shifted vs unchanged KPMs
  const shiftedKpms: TroubleshootingApplyShiftedKpmItem[] = [];
  const shiftedKpmIds = new Set<string>();
  let unchangedCount = 0;

  for (const item of afterMerged) {
    if (item.kind !== 'kpm') continue;
    const rec = item.record;
    if (createdIdSet.has(rec.id)) continue;

    const before = beforeKpmMap.get(rec.id);
    const oldSlot = before?.slotNumber ?? null;
    const newSlot = item.slotNumber;
    const oldItem = (before?.record.item || '').trim();
    const newItem = (rec.item || '').trim();
    const oldReg = (before?.record.registerCode || '').trim();
    const newReg = (rec.registerCode || '').trim();

    if (oldSlot !== newSlot || oldItem !== newItem || oldReg !== newReg) {
      shiftedKpmIds.add(rec.id);
      shiftedKpms.push({
        kpmId: rec.id,
        nama: rec.nama,
        kodeItem: newItem || oldItem || '-',
        oldSlot,
        newSlot,
        delta: oldSlot !== null ? newSlot - oldSlot : null,
        pengelola: rec.pengelola || before?.record.pengelola || '-',
        oldRegisterCode: oldReg || undefined,
        newRegisterCode: newReg || undefined,
        bastOriginalNo: bastNoByKpmId.get(rec.id) ?? null,
        reason: reasonByKpmId.get(rec.id),
      });
    } else {
      unchangedCount += 1;
    }
  }

  shiftedKpms.sort((a, b) => a.newSlot - b.newSlot);

  // Removed / over-quota KPMs
  const removedKpms: TroubleshootingApplyRemovedKpmItem[] = result.excludedRows
    .filter((ex) => Boolean(ex.sourceKpmId))
    .map((ex) => {
      const before = ex.sourceKpmId ? beforeKpmMap.get(ex.sourceKpmId) : undefined;
      const parsedAsal = Number(String(ex.noAsalProposal || '').replace(/\D/g, ''));
      const oldSlot =
        before?.slotNumber ??
        (Number.isFinite(parsedAsal) && parsedAsal > 0 ? parsedAsal : null);
      return {
        kpmId: ex.sourceKpmId!,
        nama: ex.nama,
        kodeItem: ex.kodeItem || before?.record.item || '-',
        oldSlot,
        pengelola: ex.pengelola || before?.record.pengelola || '-',
        bastMatchedNo: ex.matchedBastNo ?? null,
        reason: ex.keterangan || `Over kuota BAST ${ex.kodeItem || ''}`.trim(),
      };
    })
    .sort((a, b) => (a.oldSlot ?? 9999) - (b.oldSlot ?? 9999));

  const createdFromBast: TroubleshootingApplyCreatedBastItem[] = createdFromBastRecords
    .map((c) => ({
      kpmId: c.record.id,
      nama: c.record.nama,
      kodeItem: c.record.item,
      newSlot: afterKpmSlotById.get(c.record.id) ?? c.newSlot,
      bastOriginalNo: c.bastOriginalNo,
      oldItemCode: c.oldItemCode,
    }))
    .sort((a, b) => a.newSlot - b.newSlot);

  // Determine exact first shift origin ("titik mula yg bergeser")
  type OriginCandidate = {
    slotNumber: number;
    priority: number; // smaller = higher root-cause priority at same slot
    kodeItem?: string;
    reason: string;
  };
  const candidates: OriginCandidate[] = [];

  for (const rem of removedKpms) {
    if (rem.oldSlot !== null) {
      candidates.push({
        slotNumber: rem.oldSlot,
        priority: 1,
        kodeItem: rem.kodeItem,
        reason: `Titik mula pergeseran dimulai pada No. ${pad2(rem.oldSlot)} (${rem.kodeItem}) karena ${rem.nama} dikeluarkan ke Database KPM (${rem.reason}), sehingga urutan KPM setelahnya ikut bergeser.`,
      });
    }
  }

  for (const es of emptySlots) {
    if (es.status === 'added') {
      candidates.push({
        slotNumber: es.slotNumber,
        priority: 2,
        kodeItem: es.kodeItem,
        reason: `Titik mula pergeseran dimulai pada No. ${pad2(es.slotNumber)} (${es.kodeItem}) karena penambahan Baris Kosong baru mengikuti susunan BAST Dinas, sehingga KPM pada urutan berikutnya bergeser.`,
      });
    } else if (es.status === 'moved') {
      const originSlot =
        es.previousSlot && es.previousSlot > 0
          ? Math.min(es.slotNumber, es.previousSlot)
          : es.slotNumber;
      candidates.push({
        slotNumber: originSlot,
        priority: 2,
        kodeItem: es.kodeItem,
        reason: `Titik mula pergeseran dimulai sekitar No. ${pad2(originSlot)} (${es.kodeItem}) karena posisi Baris Kosong bergeser (${es.previousSlot ? `No. ${pad2(es.previousSlot)} → ` : ''}No. ${pad2(es.slotNumber)}) mengikuti BAST Dinas.`,
      });
    }
  }

  for (const remEs of removedEmptySlots) {
    candidates.push({
      slotNumber: remEs.slotNumber,
      priority: 2,
      kodeItem: remEs.kodeItem,
      reason: `Titik mula pergeseran dimulai pada No. ${pad2(remEs.slotNumber)} (${remEs.kodeItem}) karena Baris Kosong sebelumnya di nomor tersebut dihapus/dirapatkan sesuai BAST Dinas, sehingga KPM setelahnya naik nomor urutnya.`,
    });
  }

  for (const cb of createdFromBast) {
    candidates.push({
      slotNumber: cb.newSlot,
      priority: 3,
      kodeItem: cb.kodeItem,
      reason: `Titik mula perubahan dimulai pada No. ${pad2(cb.newSlot)} (${cb.kodeItem}) karena penambahan KPM baru dari BAST (${cb.nama}).`,
    });
  }

  for (const sh of shiftedKpms) {
    const earliestPos =
      sh.oldSlot !== null ? Math.min(sh.oldSlot, sh.newSlot) : sh.newSlot;
    const fromTxt = sh.oldSlot !== null ? `No. ${pad2(sh.oldSlot)}` : 'baru masuk';
    candidates.push({
      slotNumber: earliestPos,
      priority: 4,
      kodeItem: sh.kodeItem,
      reason: `Titik mula pergeseran dimulai pada No. ${pad2(earliestPos)} (${sh.kodeItem}) saat penataan ulang urutan KPM mengikuti nomor BAST Dinas (${sh.nama}: ${fromTxt} → No. ${pad2(sh.newSlot)}).`,
    });
  }

  candidates.sort((a, b) =>
    a.slotNumber !== b.slotNumber ? a.slotNumber - b.slotNumber : a.priority - b.priority
  );

  const firstShiftOrigin =
    candidates.length > 0
      ? {
          slotNumber: candidates[0].slotNumber,
          kodeItem: candidates[0].kodeItem,
          reason: candidates[0].reason,
        }
      : null;

  const detail: TroubleshootingApplyDetailRecord = {
    snapshotId,
    proposalId,
    proposalName,
    tahun,
    bastTitle: result.bastTitle || 'BAST Dinas',
    appliedAt,
    appliedBy,
    firstShiftOrigin,
    shiftedKpms,
    emptySlots,
    removedEmptySlots,
    removedKpms,
    createdFromBast,
    quotaChanges,
    quotaProtectedReason,
    unchangedCount,
    totalBeforeKpmCount: beforeKpmMap.size,
    totalAfterKpmCount: afterKpmSlotById.size,
  };

  return { detail, shiftedKpmIds };
}
