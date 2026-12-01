import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronRight,
  Info,
  Package,
  RotateCcw,
  Search,
  Sparkles,
  UserMinus,
  UserPlus,
  Wrench,
  X,
} from 'lucide-react';
import type {
  KpmRecord,
  TroubleshootingApplyDetailRecord,
} from '../types/kpm';
import { formatUploadDateTime } from '../utils/imageProcessor';

interface ReconcileApplyDetailModalProps {
  open: boolean;
  detail: TroubleshootingApplyDetailRecord | null;
  fallbackTitle?: string;
  fallbackSummary?: string;
  fallbackTimestamp?: string;
  fallbackActor?: string;
  isUndoEntry?: boolean;
  canUndo?: boolean;
  onRequestUndo?: () => void;
  records?: KpmRecord[];
  onSelectKpm?: (record: KpmRecord) => void;
  onClose: () => void;
}

type DetailTabKey = 'shifted' | 'empty' | 'removed' | 'quota';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function ReconcileApplyDetailModal({
  open,
  detail,
  fallbackTitle,
  fallbackSummary,
  fallbackTimestamp,
  fallbackActor,
  isUndoEntry = false,
  canUndo = false,
  onRequestUndo,
  records = [],
  onSelectKpm,
  onClose,
}: ReconcileApplyDetailModalProps) {
  const [activeTab, setActiveTab] = useState<DetailTabKey>('shifted');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    setSearchQuery('');
    if (detail) {
      if (detail.shiftedKpms.length > 0) {
        setActiveTab('shifted');
      } else if (detail.removedKpms.length > 0) {
        setActiveTab('removed');
      } else if (detail.emptySlots.length > 0 || detail.removedEmptySlots.length > 0) {
        setActiveTab('empty');
      } else {
        setActiveTab('quota');
      }
    }
  }, [open, detail?.snapshotId]);

  const recordById = useMemo(() => {
    const map = new Map<string, KpmRecord>();
    for (const r of records) {
      map.set(r.id, r);
    }
    return map;
  }, [records]);

  const filteredShifted = useMemo(() => {
    if (!detail) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return detail.shiftedKpms;
    return detail.shiftedKpms.filter((item) => {
      const oldTxt = item.oldSlot !== null ? pad2(item.oldSlot) : '';
      const newTxt = pad2(item.newSlot);
      return (
        item.nama.toLowerCase().includes(q) ||
        item.kodeItem.toLowerCase().includes(q) ||
        item.pengelola.toLowerCase().includes(q) ||
        oldTxt.includes(q) ||
        newTxt.includes(q)
      );
    });
  }, [detail, searchQuery]);

  if (!open) return null;

  const emptyTabCount = detail
    ? detail.emptySlots.length + detail.removedEmptySlots.length
    : 0;
  const quotaTabCount = detail
    ? detail.quotaChanges.length + detail.createdFromBast.length
    : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Rincian Apply Rekonsiliasi BAST"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-3xl"
      >
        <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex min-w-0 items-start gap-3">
            <div
              className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                isUndoEntry ? 'bg-amber-100 text-amber-800' : 'bg-teal-100 text-teal-800'
              }`}
            >
              {isUndoEntry ? (
                <RotateCcw className="h-5 w-5" />
              ) : (
                <Wrench className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-slate-900">
                  {isUndoEntry
                    ? 'Rincian Perubahan yang Di-Undo'
                    : fallbackTitle || 'Rincian Apply Rekonsiliasi BAST'}
                </h3>
                {detail?.undoneAt ? (
                  <span className="inline-flex items-center rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                    Sudah Di-Undo
                  </span>
                ) : canUndo ? (
                  <span className="inline-flex items-center rounded-lg border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11px] font-bold text-teal-800">
                    Apply Aktif
                  </span>
                ) : null}
              </div>
              {detail ? (
                <>
                  <p className="mt-0.5 text-xs font-medium text-slate-700">
                    {detail.proposalName} ({detail.tahun}) · BAST: {detail.bastTitle}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                    Diterapkan {formatUploadDateTime(detail.appliedAt)} · Oleh {detail.appliedBy}
                    {detail.undoneAt
                      ? ` · Di-Undo ${formatUploadDateTime(detail.undoneAt)}${detail.undoneBy ? ` (${detail.undoneBy})` : ''}`
                      : ''}
                  </p>
                </>
              ) : (
                <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                  {fallbackTimestamp ? formatUploadDateTime(fallbackTimestamp) : '-'}
                  {fallbackActor ? ` · Oleh ${fallbackActor}` : ''}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Tutup rincian"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {!detail ? (
            <div className="space-y-3">
              {fallbackSummary && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-semibold text-slate-500">Ringkasan Log</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-800">{fallbackSummary}</p>
                </div>
              )}
              <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <p className="leading-relaxed">
                  Entri Apply ini tercatat sebelum pembaruan pelacakan rincian pergeseran per KPM.
                  Apply BAST yang dijalankan setelah pembaruan ini akan menampilkan rincian titik
                  mula pergeseran, daftar KPM yang bergeser, baris kosong, dan perubahan kuota
                  secara lengkap.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Titik Mula Pergeseran */}
              {detail.firstShiftOrigin && (
                <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-3.5">
                  <div className="flex items-start gap-2.5">
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-teal-900">
                        Titik Mula Pergeseran · No. {pad2(detail.firstShiftOrigin.slotNumber)}
                        {detail.firstShiftOrigin.kodeItem
                          ? ` (${detail.firstShiftOrigin.kodeItem})`
                          : ''}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-teal-800">
                        {detail.firstShiftOrigin.reason}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Metrics Strip */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5">
                  <p className="text-[11px] font-medium text-slate-500">KPM Bergeser</p>
                  <p className="mt-0.5 text-base font-bold text-slate-900 tabular-nums">
                    {detail.shiftedKpms.length}
                  </p>
                  <p className="text-[10px] text-slate-500 tabular-nums">
                    {detail.unchangedCount} tetap posisi
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5">
                  <p className="text-[11px] font-medium text-slate-500">Baris Kosong</p>
                  <p className="mt-0.5 text-base font-bold text-amber-700 tabular-nums">
                    {detail.emptySlots.length}
                  </p>
                  <p className="text-[10px] text-slate-500 tabular-nums">
                    {detail.removedEmptySlots.length > 0
                      ? `${detail.removedEmptySlots.length} dihapus`
                      : 'Aktif di proposal'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5">
                  <p className="text-[11px] font-medium text-slate-500">Dikeluarkan</p>
                  <p className="mt-0.5 text-base font-bold text-rose-700 tabular-nums">
                    {detail.removedKpms.length}
                  </p>
                  <p className="text-[10px] text-slate-500">Ke Database KPM</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5">
                  <p className="text-[11px] font-medium text-slate-500">Kuota / BAST Baru</p>
                  <p className="mt-0.5 text-base font-bold text-teal-700 tabular-nums">
                    {detail.quotaChanges.length} / {detail.createdFromBast.length}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    {detail.quotaProtectedReason ? 'Kuota terlindungi' : 'Item ubah / input'}
                  </p>
                </div>
              </div>

              {/* Tabs */}
              <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 pb-3">
                <button
                  type="button"
                  onClick={() => setActiveTab('shifted')}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
                    activeTab === 'shifted'
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>Bergeser ({detail.shiftedKpms.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('empty')}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
                    activeTab === 'empty'
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>Baris Kosong ({emptyTabCount})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('removed')}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
                    activeTab === 'removed'
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>Dikeluarkan ({detail.removedKpms.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('quota')}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
                    activeTab === 'quota'
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>Kuota &amp; BAST Baru ({quotaTabCount})</span>
                </button>
              </div>

              {/* Tab Content: Shifted */}
              {activeTab === 'shifted' && (
                <div className="space-y-2.5">
                  {detail.shiftedKpms.length > 0 && (
                    <div className="relative">
                      <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Cari nama KPM, nomor urut, kode item, atau pengelola..."
                        className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-8 text-xs text-slate-800 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
                      />
                    </div>
                  )}

                  {filteredShifted.length === 0 ? (
                    <p className="rounded-2xl border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-400">
                      {detail.shiftedKpms.length === 0
                        ? 'Tidak ada KPM yang bergeser nomor urut pada Apply ini.'
                        : 'Tidak ada KPM bergeser yang cocok dengan pencarian.'}
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                      {filteredShifted.map((item) => {
                        const liveRec = recordById.get(item.kpmId);
                        const clickable = Boolean(liveRec && onSelectKpm);
                        const deltaLabel =
                          item.delta === null
                            ? 'Baru'
                            : item.delta > 0
                              ? `+${item.delta}`
                              : `${item.delta}`;
                        const deltaClass =
                          item.delta === null
                            ? 'bg-teal-50 text-teal-800 border-teal-200'
                            : item.delta < 0
                              ? 'bg-teal-50 text-teal-800 border-teal-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200';

                        const rowBody = (
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-bold text-slate-900">
                                  {item.nama}
                                </span>
                                <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                                  {item.kodeItem}
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-slate-500">
                                Pengelola: {item.pengelola || '-'}
                                {item.bastOriginalNo
                                  ? ` · No. BAST ${pad2(item.bastOriginalNo)}`
                                  : ''}
                              </p>
                              {item.oldRegisterCode &&
                                item.newRegisterCode &&
                                item.oldRegisterCode !== item.newRegisterCode && (
                                  <p className="mt-0.5 text-[10px] text-slate-400 tabular-nums">
                                    {item.oldRegisterCode} → {item.newRegisterCode}
                                  </p>
                                )}
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              <div className="flex items-center gap-1 text-xs font-bold tabular-nums">
                                <span className="text-slate-400 line-through">
                                  {item.oldSlot !== null ? `No. ${pad2(item.oldSlot)}` : '-'}
                                </span>
                                <ArrowRight className="h-3 w-3 text-slate-400" />
                                <span className="text-teal-800">No. {pad2(item.newSlot)}</span>
                              </div>
                              <span
                                className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${deltaClass}`}
                              >
                                {deltaLabel}
                              </span>
                              {clickable && (
                                <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                              )}
                            </div>
                          </div>
                        );

                        return clickable ? (
                          <button
                            key={item.kpmId}
                            type="button"
                            onClick={() => {
                              if (liveRec && onSelectKpm) {
                                onClose();
                                onSelectKpm(liveRec);
                              }
                            }}
                            className="w-full px-3.5 py-2.5 text-left transition-colors hover:bg-slate-50"
                          >
                            {rowBody}
                          </button>
                        ) : (
                          <div key={item.kpmId} className="px-3.5 py-2.5">
                            {rowBody}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Tab Content: Empty Slots */}
              {activeTab === 'empty' && (
                <div className="space-y-3">
                  {emptyTabCount === 0 ? (
                    <p className="rounded-2xl border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-400">
                      Tidak ada baris kosong yang terbentuk atau dihapus pada Apply ini.
                    </p>
                  ) : (
                    <>
                      {detail.emptySlots.length > 0 && (
                        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                          <div className="border-b border-slate-100 bg-slate-50/70 px-3.5 py-2 text-[11px] font-bold text-slate-700">
                            Baris Kosong Aktif Setelah Apply ({detail.emptySlots.length})
                          </div>
                          <div className="divide-y divide-slate-100">
                            {detail.emptySlots.map((es) => {
                              const statusLabel =
                                es.status === 'added'
                                  ? 'Baru Ditambahkan'
                                  : es.status === 'moved'
                                    ? `Pindah dari No. ${es.previousSlot ? pad2(es.previousSlot) : '-'}`
                                    : 'Sudah Kosong Sebelumnya';
                              const badgeCls =
                                es.status === 'added'
                                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                                  : es.status === 'moved'
                                    ? 'border-sky-200 bg-sky-50 text-sky-800'
                                    : 'border-slate-200 bg-slate-50 text-slate-600';
                              return (
                                <div
                                  key={`es-${es.slotNumber}-${es.kodeItem}`}
                                  className="flex items-center justify-between gap-2 px-3.5 py-2.5"
                                >
                                  <div>
                                    <p className="text-xs font-bold text-slate-900 tabular-nums">
                                      Baris Kosong No. {pad2(es.slotNumber)} · Item {es.kodeItem}
                                    </p>
                                    {es.previousKpmName && (
                                      <p className="mt-0.5 text-[11px] text-slate-500">
                                        Eks slot: {es.previousKpmName}
                                      </p>
                                    )}
                                  </div>
                                  <span
                                    className={`shrink-0 rounded-lg border px-2 py-0.5 text-[10px] font-bold ${badgeCls}`}
                                  >
                                    {statusLabel}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {detail.removedEmptySlots.length > 0 && (
                        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                          <div className="border-b border-slate-100 bg-rose-50/60 px-3.5 py-2 text-[11px] font-bold text-rose-900">
                            Baris Kosong Sebelumnya yang Dihapus / Dirapatkan (
                            {detail.removedEmptySlots.length})
                          </div>
                          <div className="divide-y divide-slate-100">
                            {detail.removedEmptySlots.map((remEs) => (
                              <div
                                key={`rem-es-${remEs.slotNumber}-${remEs.kodeItem}`}
                                className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                              >
                                <span className="font-semibold text-slate-800 tabular-nums">
                                  Eks Baris Kosong No. {pad2(remEs.slotNumber)} · Item{' '}
                                  {remEs.kodeItem}
                                </span>
                                <span className="text-[11px] font-medium text-rose-700">
                                  Dirapatkan ke susunan BAST
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Tab Content: Removed Over-Quota KPMs */}
              {activeTab === 'removed' && (
                <div>
                  {detail.removedKpms.length === 0 ? (
                    <p className="rounded-2xl border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-400">
                      Tidak ada KPM over-kuota yang dipindahkan ke Database KPM pada Apply ini.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                      {detail.removedKpms.map((rem) => {
                        const liveRec = recordById.get(rem.kpmId);
                        const clickable = Boolean(liveRec && onSelectKpm);
                        const body = (
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex min-w-0 items-start gap-2.5">
                              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-700">
                                <UserMinus className="h-3.5 w-3.5" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-xs font-bold text-slate-900">
                                    {rem.nama}
                                  </span>
                                  <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                                    {rem.kodeItem}
                                  </span>
                                  {rem.oldSlot !== null && (
                                    <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                                      (Asal No. {pad2(rem.oldSlot)})
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 text-[11px] text-slate-500">
                                  Pengelola: {rem.pengelola || '-'}
                                </p>
                                <p className="mt-0.5 text-[11px] font-medium text-rose-800">
                                  {rem.reason}
                                </p>
                              </div>
                            </div>
                            {clickable && (
                              <ChevronRight className="mt-1 h-3.5 w-3.5 shrink-0 text-slate-400" />
                            )}
                          </div>
                        );
                        return clickable ? (
                          <button
                            key={rem.kpmId}
                            type="button"
                            onClick={() => {
                              if (liveRec && onSelectKpm) {
                                onClose();
                                onSelectKpm(liveRec);
                              }
                            }}
                            className="w-full px-3.5 py-2.5 text-left transition-colors hover:bg-slate-50"
                          >
                            {body}
                          </button>
                        ) : (
                          <div key={rem.kpmId} className="px-3.5 py-2.5">
                            {body}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Tab Content: Quotas & Created From BAST */}
              {activeTab === 'quota' && (
                <div className="space-y-3">
                  {detail.quotaProtectedReason && (
                    <div className="flex items-start gap-2.5 rounded-2xl border border-teal-200 bg-teal-50/70 p-3.5 text-xs text-teal-900">
                      <Package className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                      <p className="leading-relaxed">{detail.quotaProtectedReason}</p>
                    </div>
                  )}

                  {detail.quotaChanges.length > 0 && (
                    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                      <div className="border-b border-slate-100 bg-slate-50/70 px-3.5 py-2 text-[11px] font-bold text-slate-700">
                        Penyesuaian Kuota Master Item Proposal ({detail.quotaChanges.length})
                      </div>
                      <div className="divide-y divide-slate-100">
                        {detail.quotaChanges.map((qc) => (
                          <div
                            key={qc.kodeItem}
                            className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                          >
                            <div>
                              <span className="font-bold text-slate-900">{qc.kodeItem}</span>
                              {qc.namaItem && qc.namaItem !== qc.kodeItem && (
                                <span className="ml-1.5 text-slate-500">— {qc.namaItem}</span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 font-bold tabular-nums">
                              <span className="text-slate-400 line-through">{qc.oldQuota}</span>
                              <ArrowRight className="h-3 w-3 text-slate-400" />
                              <span className="text-teal-800">{qc.newQuota}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {detail.createdFromBast.length > 0 && (
                    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                      <div className="border-b border-slate-100 bg-teal-50/70 px-3.5 py-2 text-[11px] font-bold text-teal-900">
                        KPM Baru Ditambahkan dari Nama BAST ({detail.createdFromBast.length})
                      </div>
                      <div className="divide-y divide-slate-100">
                        {detail.createdFromBast.map((cb) => {
                          const liveRec = recordById.get(cb.kpmId);
                          const clickable = Boolean(liveRec && onSelectKpm);
                          const content = (
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5">
                                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
                                  <UserPlus className="h-3.5 w-3.5" />
                                </div>
                                <div>
                                  <p className="text-xs font-bold text-slate-900">{cb.nama}</p>
                                  <p className="text-[11px] text-slate-500 tabular-nums">
                                    Slot No. {pad2(cb.newSlot)} · Item {cb.kodeItem}
                                    {cb.bastOriginalNo
                                      ? ` (BAST No. ${pad2(cb.bastOriginalNo)})`
                                      : ''}
                                  </p>
                                </div>
                              </div>
                              {clickable && (
                                <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                              )}
                            </div>
                          );
                          return clickable ? (
                            <button
                              key={cb.kpmId}
                              type="button"
                              onClick={() => {
                                if (liveRec && onSelectKpm) {
                                  onClose();
                                  onSelectKpm(liveRec);
                                }
                              }}
                              className="w-full px-3.5 py-2.5 text-left transition-colors hover:bg-slate-50"
                            >
                              {content}
                            </button>
                          ) : (
                            <div key={cb.kpmId} className="px-3.5 py-2.5">
                              {content}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {!detail.quotaProtectedReason && quotaTabCount === 0 && (
                    <p className="rounded-2xl border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-400">
                      Tidak ada perubahan kuota master item maupun penambahan KPM baru dari BAST.
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center gap-2.5 border-t border-slate-100 bg-slate-50/70 px-5 py-3.5">
          {canUndo && !detail?.undoneAt && onRequestUndo && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onRequestUndo();
              }}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-4 text-xs font-bold text-white transition-colors hover:bg-amber-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Batalkan Apply (Undo)</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="ml-auto inline-flex min-h-[40px] min-w-[96px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
