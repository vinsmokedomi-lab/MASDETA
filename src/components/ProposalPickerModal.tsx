import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  FolderOpen,
  Lock,
  MapPin,
  Package,
  Search,
  X,
} from 'lucide-react';
import { INITIAL_WILAYAH_LIST, TAHUN_OPTIONS } from '../data/kpmOptions';
import {
  ItemBantuan,
  KpmRecord,
  ProposalRecord,
  ProposalReportMetaMap,
  ProposalSlotMap,
  WilayahKabKota,
} from '../types/kpm';
import {
  analyzeProposalSlotAvailability,
  isLegacyDummyProposal,
  resolveProposalKecamatanCategory,
  sortKecamatanCategoryNames,
  sortProposalsWithinKecamatan,
} from '../utils/imageProcessor';
import { FilterSelect } from './FormControls';

export interface ProposalSlotPlacementSelection {
  targetSlotNumber?: number | null;
  targetItem?: string;
}

interface ProposalPickerModalProps {
  isOpen: boolean;
  title?: string;
  subtitle?: string;
  confirmLabel?: string;
  proposals: ProposalRecord[];
  records: KpmRecord[];
  items?: ItemBantuan[];
  proposalSlotMap?: ProposalSlotMap;
  proposalReportMetaMap?: ProposalReportMetaMap;
  targetRecord?: KpmRecord | null;
  wilayahList?: WilayahKabKota[];
  initialYear?: string;
  onClose: () => void;
  onSelectProposal: (
    proposal: ProposalRecord,
    slotPlacement?: ProposalSlotPlacementSelection
  ) => void;
}

export function ProposalPickerModal({
  isOpen,
  title = 'Pilih Proposal Tujuan',
  subtitle = 'Pilih proposal aktif (Murni / Perubahan) untuk menampung KPM berstatus Diterima.',
  confirmLabel = 'Masukkan ke Proposal',
  proposals,
  records,
  items = [],
  proposalSlotMap = {},
  proposalReportMetaMap = {},
  targetRecord = null,
  wilayahList = INITIAL_WILAYAH_LIST,
  initialYear = 'all',
  onClose,
  onSelectProposal,
}: ProposalPickerModalProps) {
  const [query, setQuery] = useState('');
  const [yearFilter, setYearFilter] = useState<string>(initialYear || 'all');
  const [selectedId, setSelectedId] = useState<string>('');
  const [step, setStep] = useState<'proposal' | 'slot'>('proposal');
  const [selectedItemCode, setSelectedItemCode] = useState<string>('');
  const [selectedSlotNumber, setSelectedSlotNumber] = useState<number | null>(null);

  const isSingleSlotMode = Boolean(targetRecord);

  const activeUnlockedProposals = useMemo(
    () =>
      proposals.filter(
        (p) => !isLegacyDummyProposal(p) && p.status !== 'locked'
      ),
    [proposals]
  );

  const yearOptions = useMemo(() => {
    const set = new Set<string>(TAHUN_OPTIONS);
    activeUnlockedProposals.forEach((p) => {
      if (p.tahun) set.add(p.tahun);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [activeUnlockedProposals]);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setSelectedId('');
    setStep('proposal');
    setSelectedItemCode('');
    setSelectedSlotNumber(null);
    if (
      initialYear &&
      initialYear !== 'all' &&
      activeUnlockedProposals.some((p) => p.tahun === initialYear)
    ) {
      setYearFilter(initialYear);
    } else {
      setYearFilter('all');
    }
  }, [isOpen, initialYear, activeUnlockedProposals]);

  const availabilityByProposalId = useMemo(() => {
    const map = new Map<
      string,
      ReturnType<typeof analyzeProposalSlotAvailability>
    >();
    for (const prop of activeUnlockedProposals) {
      map.set(
        prop.id,
        analyzeProposalSlotAvailability(
          prop,
          records,
          items,
          wilayahList,
          proposalSlotMap,
          targetRecord?.id,
          proposalReportMetaMap
        )
      );
    }
    return map;
  }, [
    activeUnlockedProposals,
    records,
    items,
    wilayahList,
    proposalSlotMap,
    targetRecord?.id,
    proposalReportMetaMap,
  ]);

  const filteredProposals = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activeUnlockedProposals.filter((prop) => {
      if (yearFilter !== 'all' && prop.tahun !== yearFilter) return false;
      if (!q) return true;
      const kecCat = resolveProposalKecamatanCategory(
        prop.namaProposal,
        proposals,
        prop.tahun,
        wilayahList
      ).toLowerCase();
      return (
        prop.namaProposal.toLowerCase().includes(q) ||
        prop.tipe.toLowerCase().includes(q) ||
        prop.tahun.toLowerCase().includes(q) ||
        kecCat.includes(q) ||
        (prop.kecamatan && prop.kecamatan.toLowerCase().includes(q)) ||
        (prop.kelurahan && prop.kelurahan.toLowerCase().includes(q))
      );
    });
  }, [activeUnlockedProposals, yearFilter, query, proposals, wilayahList]);

  const groupedProposals = useMemo(() => {
    const groups = new Map<string, ProposalRecord[]>();
    for (const prop of filteredProposals) {
      const cat = resolveProposalKecamatanCategory(
        prop.namaProposal,
        proposals,
        prop.tahun,
        wilayahList
      );
      const list = groups.get(cat) ?? [];
      list.push(prop);
      groups.set(cat, list);
    }
    return Array.from(groups.entries())
      .sort(([a], [b]) => sortKecamatanCategoryNames(a, b))
      .map(([kecamatan, propItems]) => ({
        kecamatan,
        items: sortProposalsWithinKecamatan(propItems, (p) => p.namaProposal),
      }));
  }, [filteredProposals, proposals, wilayahList]);

  const selectedProposal = useMemo(
    () => activeUnlockedProposals.find((p) => p.id === selectedId) || null,
    [activeUnlockedProposals, selectedId]
  );

  const selectedAvailability = useMemo(
    () =>
      selectedProposal
        ? availabilityByProposalId.get(selectedProposal.id) ?? null
        : null,
    [selectedProposal, availabilityByProposalId]
  );

  const selectedZone = useMemo(
    () =>
      selectedAvailability?.zones.find((z) => z.code === selectedItemCode) ?? null,
    [selectedAvailability, selectedItemCode]
  );

  const selectableSlotsForZone = useMemo(() => {
    if (!selectedAvailability || !selectedZone) return [];
    if (selectedZone.emptySlots.length > 0) {
      return selectedZone.emptySlots.map((s) => ({
        slotNumber: s.slotNumber,
        label: s.previousKpmName
          ? `Slot Kosong #${String(s.slotNumber).padStart(2, '0')} (Ex: ${s.previousKpmName})`
          : `Slot Kosong #${String(s.slotNumber).padStart(2, '0')}`,
      }));
    }
    if (selectedAvailability.untypedEmptySlots.length > 0) {
      return selectedAvailability.untypedEmptySlots.map((s) => ({
        slotNumber: s.slotNumber,
        label: s.previousKpmName
          ? `Baris Kosong #${String(s.slotNumber).padStart(2, '0')} (Ex: ${s.previousKpmName})`
          : `Baris Kosong #${String(s.slotNumber).padStart(2, '0')}`,
      }));
    }
    if (selectedZone.isOpen && selectedZone.suggestedAppendSlotNumber >= 1) {
      return [
        {
          slotNumber: selectedZone.suggestedAppendSlotNumber,
          label: `Nomor Urut #${String(selectedZone.suggestedAppendSlotNumber).padStart(2, '0')} (Slot Tersisa)`,
        },
      ];
    }
    return [];
  }, [selectedAvailability, selectedZone]);

  // Helper when entering Step 2 for a chosen proposal
  const enterSlotStepForProposal = (prop: ProposalRecord) => {
    const avail = availabilityByProposalId.get(prop.id);
    setSelectedId(prop.id);
    setStep('slot');
    if (!avail || !avail.hasAnyOpenSlot) {
      setSelectedItemCode('');
      setSelectedSlotNumber(null);
      return;
    }

    const openZones = avail.zones.filter((z) => z.isOpen);
    const originItemUpper = (targetRecord?.item || '').trim().toUpperCase();
    const matchingOpenZone = originItemUpper
      ? openZones.find((z) => z.code === originItemUpper)
      : undefined;

    const autoZone =
      matchingOpenZone || (openZones.length === 1 ? openZones[0] : undefined);

    if (autoZone) {
      setSelectedItemCode(autoZone.code);
      const firstSlot =
        autoZone.emptySlots[0]?.slotNumber ??
        avail.untypedEmptySlots[0]?.slotNumber ??
        autoZone.suggestedAppendSlotNumber;
      setSelectedSlotNumber(firstSlot ?? null);
    } else {
      setSelectedItemCode('');
      setSelectedSlotNumber(null);
    }
  };

  const handleChooseZone = (zoneCode: string) => {
    if (!selectedAvailability) return;
    const zone = selectedAvailability.zones.find((z) => z.code === zoneCode);
    if (!zone || !zone.isOpen) return;
    setSelectedItemCode(zone.code);
    const nextSlot =
      zone.emptySlots[0]?.slotNumber ??
      selectedAvailability.untypedEmptySlots[0]?.slotNumber ??
      zone.suggestedAppendSlotNumber;
    setSelectedSlotNumber(nextSlot ?? null);
  };

  if (!isOpen) return null;

  const originItemUpper = (targetRecord?.item || '').trim().toUpperCase();
  const originZoneInSelected = selectedAvailability?.zones.find(
    (z) => z.code === originItemUpper
  );
  const originItemLockedInSelected =
    Boolean(originItemUpper) &&
    Boolean(selectedAvailability) &&
    (!originZoneInSelected || !originZoneInSelected.isOpen);

  return (
    <div
      className="fixed inset-0 z-[140] flex items-end justify-center bg-slate-950/55 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-3xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            {step === 'slot' && isSingleSlotMode ? (
              <button
                type="button"
                onClick={() => setStep('proposal')}
                aria-label="Kembali ke daftar proposal"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50"
              >
                <ArrowLeft className="h-4.5 w-4.5" />
              </button>
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                {step === 'slot' ? (
                  <Package className="h-5 w-5" />
                ) : (
                  <FolderOpen className="h-5 w-5" />
                )}
              </div>
            )}
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold text-slate-900">
                {step === 'slot' && selectedProposal
                  ? 'Pilih Item & Nomor Urut'
                  : title}
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                {step === 'slot' && selectedProposal
                  ? `${selectedProposal.namaProposal} (${selectedProposal.tahun}) · ${targetRecord?.nama || 'KPM'}`
                  : subtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal pilih proposal"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {step === 'proposal' ? (
          <>
            {/* Search & Year Filter */}
            <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-3">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Cari nama proposal atau wilayah..."
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pr-3 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                />
              </div>
              <FilterSelect
                ariaLabel="Filter tahun proposal tujuan"
                value={yearFilter}
                onChange={setYearFilter}
                className="w-[104px] shrink-0"
              >
                <option value="all">Semua</option>
                {yearOptions.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </FilterSelect>
            </div>

            {/* Proposal List */}
            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {groupedProposals.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/60 px-4 py-8 text-center">
                  <p className="text-sm font-semibold text-slate-900">
                    Tidak ada proposal aktif tersedia
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Pastikan ada proposal bertipe Murni atau Perubahan dengan status Terbuka.
                  </p>
                </div>
              ) : (
                groupedProposals.map((group) => (
                  <div key={group.kecamatan} className="space-y-1.5">
                    <div className="flex items-center gap-1.5 px-1 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                      <MapPin className="h-3.5 w-3.5 text-teal-700" />
                      <span>{group.kecamatan}</span>
                    </div>
                    <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                      {group.items.map((prop) => {
                        const isSelected = selectedId === prop.id;
                        const avail = availabilityByProposalId.get(prop.id);
                        const count = avail?.activeCount ?? 0;
                        const quota = avail?.quotaLimit ?? prop.jumlahKpm ?? 66;
                        const emptyCount = avail?.emptySlots.length ?? 0;
                        const isFull = avail ? !avail.hasAnyOpenSlot : false;
                        return (
                          <button
                            key={prop.id}
                            type="button"
                            onClick={() => {
                              setSelectedId(prop.id);
                              if (isSingleSlotMode && !isFull) {
                                enterSlotStepForProposal(prop);
                              }
                            }}
                            className={`flex min-h-[56px] w-full items-center gap-3 px-4 py-3 text-left transition-colors ${
                              isSelected ? 'bg-teal-50/90' : 'hover:bg-slate-50'
                            } ${isSingleSlotMode && isFull ? 'opacity-65' : ''}`}
                          >
                            <div
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                                isSelected
                                  ? 'border-teal-700 bg-teal-700 text-white'
                                  : 'border-slate-300 bg-white'
                              }`}
                            >
                              {isSelected && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-slate-900">
                                {prop.namaProposal}
                              </p>
                              <p className="mt-0.5 truncate text-xs text-slate-500 tabular-nums">
                                {prop.tipe} · {prop.tahun} · Terisi {count}/{quota} KPM
                                {emptyCount > 0 ? (
                                  <span className="font-semibold text-amber-700">
                                    {' '}
                                    · {emptyCount} Baris Kosong
                                  </span>
                                ) : isFull ? (
                                  <span className="font-semibold text-rose-600">
                                    {' '}
                                    · Kuota Penuh
                                  </span>
                                ) : null}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Footer Actions Step 1 */}
            <div className="flex items-center gap-2.5 border-t border-slate-100 bg-white px-4 py-3">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!selectedProposal}
                onClick={() => {
                  if (!selectedProposal) return;
                  if (isSingleSlotMode) {
                    enterSlotStepForProposal(selectedProposal);
                  } else {
                    onSelectProposal(selectedProposal);
                  }
                }}
                className="inline-flex min-h-[44px] flex-[1.5] items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
              >
                <Check className="h-4 w-4" />
                <span>
                  {isSingleSlotMode ? 'Lanjut Pilih Item & Slot' : confirmLabel}
                </span>
              </button>
            </div>
          </>
        ) : (
          <>
            {/* Step 2: Pilih Item & Nomor Urut (Single KPM Mode) */}
            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {selectedAvailability && !selectedAvailability.hasAnyOpenSlot ? (
                <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-4 text-xs text-rose-800">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                    <div className="space-y-1">
                      <p className="font-bold">Kuota Proposal Ini Sudah Penuh</p>
                      <p className="leading-relaxed">
                        Semua {selectedAvailability.activeCount}/{selectedAvailability.quotaLimit} slot di{' '}
                        <strong>{selectedProposal?.namaProposal}</strong> sudah terisi dan tidak ada Baris Kosong tersisa. Silakan pilih proposal lain atau kosongkan salah satu baris terlebih dahulu.
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {originItemLockedInSelected && (
                    <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                      <p className="leading-relaxed">
                        Item asal <strong>{originItemUpper}</strong> sudah penuh/terkunci di proposal ini. Pilih item & nomor urut yang masih terbuka di bawah:
                      </p>
                    </div>
                  )}

                  {selectedAvailability && selectedAvailability.zones.length > 0 && (
                    <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                      {selectedAvailability.zones.map((zone) => {
                        const isSelected = selectedItemCode === zone.code;
                        const isDisabled = !zone.isOpen;
                        const slotNums = zone.emptySlots.map(
                          (s) => `#${String(s.slotNumber).padStart(2, '0')}`
                        );
                        const subtitleText = isDisabled
                          ? `Terkunci BAST / Kuota Penuh (${zone.filledCount}/${zone.quota})`
                          : zone.emptySlots.length > 0
                            ? `Terbuka · ${zone.emptySlots.length} Baris Kosong (${slotNums.join(', ')})`
                            : selectedAvailability.untypedEmptySlots.length > 0
                              ? `Terbuka · ${selectedAvailability.untypedEmptySlots.length} Baris Kosong Umum`
                              : `Terbuka · Slot tersisa #${String(zone.suggestedAppendSlotNumber).padStart(2, '0')}`;

                        return (
                          <button
                            key={zone.code}
                            type="button"
                            disabled={isDisabled}
                            onClick={() => handleChooseZone(zone.code)}
                            className={`flex min-h-[54px] w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors ${
                              isSelected
                                ? 'bg-teal-50/90'
                                : isDisabled
                                  ? 'cursor-not-allowed bg-slate-50/70 opacity-60'
                                  : 'hover:bg-slate-50'
                            }`}
                          >
                            <span
                              className={`inline-flex h-9 w-11 shrink-0 items-center justify-center rounded-xl text-xs font-bold ${
                                isSelected
                                  ? 'bg-teal-700 text-white'
                                  : isDisabled
                                    ? 'bg-slate-200 text-slate-500'
                                    : 'bg-teal-50 text-teal-800'
                              }`}
                            >
                              {zone.code}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <p className="truncate text-sm font-semibold text-slate-900">
                                  {zone.name}
                                </p>
                                {isDisabled && (
                                  <span className="inline-flex shrink-0 items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                    <Lock className="h-2.5 w-2.5" />
                                    Terkunci
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 truncate text-xs text-slate-500 tabular-nums">
                                {subtitleText}
                              </p>
                            </div>
                            <div
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                                isSelected
                                  ? 'border-teal-700 bg-teal-700 text-white'
                                  : 'border-slate-300 bg-white'
                              }`}
                            >
                              {isSelected && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Slot Picker Chips when item selected */}
                  {selectedZone && selectableSlotsForZone.length > 0 && (
                    <div className="rounded-2xl border border-teal-200 bg-teal-50/60 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-teal-950">
                          {selectableSlotsForZone.length === 1
                            ? 'Nomor Urut Tujuan (Otomatis)'
                            : 'Pilih Nomor Urut Tujuan'}
                        </p>
                        {selectedSlotNumber !== null && (
                          <span className="rounded-lg bg-teal-700 px-2 py-0.5 text-[11px] font-bold text-white tabular-nums">
                            No. {String(selectedSlotNumber).padStart(2, '0')}
                          </span>
                        )}
                      </div>

                      {selectableSlotsForZone.length === 1 ? (
                        <p className="text-xs text-teal-800">
                          Akan langsung menempati{' '}
                          <strong>{selectableSlotsForZone[0].label}</strong> dengan item{' '}
                          <strong>{selectedZone.code}</strong>.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {selectableSlotsForZone.map((slotOpt) => {
                            const active = selectedSlotNumber === slotOpt.slotNumber;
                            return (
                              <button
                                key={slotOpt.slotNumber}
                                type="button"
                                onClick={() => setSelectedSlotNumber(slotOpt.slotNumber)}
                                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                                  active
                                    ? 'border-teal-700 bg-teal-700 text-white shadow-xs'
                                    : 'border-teal-200 bg-white text-teal-900 hover:bg-teal-100/60'
                                }`}
                              >
                                <span className="tabular-nums">{slotOpt.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Footer Actions Step 2 */}
            <div className="flex items-center gap-2.5 border-t border-slate-100 bg-white px-4 py-3">
              <button
                type="button"
                onClick={() => setStep('proposal')}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                Ganti Proposal
              </button>
              <button
                type="button"
                disabled={
                  !selectedProposal ||
                  !selectedAvailability?.hasAnyOpenSlot ||
                  !selectedItemCode ||
                  !selectedSlotNumber
                }
                onClick={() => {
                  if (!selectedProposal || !selectedItemCode || !selectedSlotNumber) return;
                  onSelectProposal(selectedProposal, {
                    targetSlotNumber: selectedSlotNumber,
                    targetItem: selectedItemCode,
                  });
                }}
                className="inline-flex min-h-[44px] flex-[1.5] items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
              >
                <Check className="h-4 w-4" />
                <span>
                  {selectedSlotNumber
                    ? `Tempatkan di No. ${String(selectedSlotNumber).padStart(2, '0')}`
                    : confirmLabel}
                </span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
