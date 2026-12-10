import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Lock,
  Unlock,
  X,
} from 'lucide-react';
import {
  DEFAULT_PROPOSAL_PROGRAM_NAME,
  PROPOSAL_TIPE_OPTIONS,
  TAHUN_OPTIONS,
} from '../data/kpmOptions';
import {
  DEFAULT_PROPOSAL_REPORT_ALBUM,
  KpmDocumentFile,
  ProposalChecklist,
  ProposalDocuments,
  ProposalFormValues,
  ProposalRecord,
  ProposalReportMetaEntry,
  ProposalTipe,
} from '../types/kpm';
import {
  blockNonNumericKeyDown,
  formatUploadDateTime,
  sanitizeDigits,
} from '../utils/imageProcessor';
import { DocumentUploadCard } from './DocumentUploadCard';
import { ProposalDocumentUploadCard } from './ProposalDocumentUploadCard';
import { PlaceholderSelect } from './FormControls';
import {
  ProposalIntermezzoAlbumEditor,
  ProposalProgramSelector,
  normalizeProposalReportAlbum,
} from './ProposalIntermezzoAlbumEditor';
import { useIsDesktopWeb } from '../utils/platform';
import {
  AUTO_PROPOSAL_CHECKLIST_ITEMS,
  MANUAL_PROPOSAL_CHECKLIST_ITEMS,
  ManualProposalChecklistKey,
  getProposalChecklistSummary,
  normalizeProposalChecklist,
  toggleManualProposalChecklistItem,
} from '../utils/proposalChecklist';
import { useOfflineStatus } from '../contexts/OfflineContext';

interface ProposalFormProps {
  proposal: ProposalRecord;
  existingProposals?: ProposalRecord[];
  yearOptions?: string[];
  reportMeta?: ProposalReportMetaEntry;
  onSaveProposalReportMeta?: (
    proposalId: string,
    patch: Partial<ProposalReportMetaEntry>
  ) => void;
  feedback?: { type: 'success' | 'error'; message: string } | null;
  onDismissFeedback?: () => void;
  onBack: () => void;
  onSaveProposal: (proposalId: string, values: ProposalFormValues) => void;
  onQuickSyncProposalDocuments?: (
    proposalId: string,
    documents: ProposalDocuments,
    checklist: ProposalChecklist
  ) => Promise<void> | void;
  onToggleProposalLock: (proposalId: string) => void;
  onPreviewDocument: (file: KpmDocumentFile, title: string) => void;
}

type ProposalErrors = Partial<Record<'tahun' | 'tipe' | 'jumlahKpm', string>>;

function SwitchToggle({
  checked,
  readOnly,
  disabled,
  label,
  onToggle,
}: {
  checked: boolean;
  readOnly?: boolean;
  disabled?: boolean;
  label: string;
  onToggle: () => void;
}) {
  const isBlocked = Boolean(readOnly || disabled);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-readonly={readOnly || undefined}
      aria-label={label}
      disabled={isBlocked}
      onClick={isBlocked ? undefined : onToggle}
      className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-1 transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 shrink-0 ${
        readOnly ? 'cursor-default' : disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
      }`}
    >
      <span
        className={`text-xs font-semibold tabular-nums ${
          checked ? 'text-teal-700' : 'text-slate-500'
        }`}
      >
        {checked ? 'Sudah' : 'Belum'}
      </span>
      <span
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
          checked
            ? 'border-teal-700 bg-teal-700'
            : readOnly
              ? 'border-slate-200 bg-slate-200/80'
              : 'border-slate-300 bg-slate-200'
        }`}
      >
        <span
          className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-0.5'
          }`}
        />
      </span>
    </button>
  );
}

export function ProposalForm({
  proposal,
  existingProposals = [],
  yearOptions,
  reportMeta,
  onSaveProposalReportMeta,
  feedback,
  onDismissFeedback,
  onBack,
  onSaveProposal,
  onQuickSyncProposalDocuments,
  onToggleProposalLock,
  onPreviewDocument,
}: ProposalFormProps) {
  const isDesktopWeb = useIsDesktopWeb();
  const isNativeApp = !isDesktopWeb;
  const { isOffline } = useOfflineStatus();
  const normalizeTipe = (t: string): ProposalTipe =>
    t === 'Perubahan' ? 'Perubahan' : 'Murni';

  const resolvedInitialProgram =
    reportMeta?.namaProgram?.trim() ||
    proposal.namaProgram?.trim() ||
    DEFAULT_PROPOSAL_PROGRAM_NAME;

  const [values, setValues] = useState<ProposalFormValues>({
    tahun: proposal.tahun,
    tipe: normalizeTipe(proposal.tipe),
    kabKota: proposal.kabKota,
    kecamatan: proposal.kecamatan,
    kelurahan: proposal.kelurahan,
    jalan: proposal.jalan,
    namaProposal: proposal.namaProposal,
    namaProgram: resolvedInitialProgram,
    jumlahKpm: proposal.jumlahKpm ?? 66,
    status: proposal.status,
    checklist: normalizeProposalChecklist(proposal.checklist, proposal.documents),
    catatan: proposal.catatan,
    documents: { ...proposal.documents },
  });
  const [jumlahKpmInput, setJumlahKpmInput] = useState<string>(
    String(proposal.jumlahKpm ?? 66)
  );
  const [errors, setErrors] = useState<ProposalErrors>({});

  useEffect(() => {
    setValues({
      tahun: proposal.tahun,
      tipe: normalizeTipe(proposal.tipe),
      kabKota: proposal.kabKota,
      kecamatan: proposal.kecamatan,
      kelurahan: proposal.kelurahan,
      jalan: proposal.jalan,
      namaProposal: proposal.namaProposal,
      namaProgram:
        reportMeta?.namaProgram?.trim() ||
        proposal.namaProgram?.trim() ||
        DEFAULT_PROPOSAL_PROGRAM_NAME,
      jumlahKpm: proposal.jumlahKpm ?? 66,
      status: proposal.status,
      checklist: normalizeProposalChecklist(proposal.checklist, proposal.documents),
      catatan: proposal.catatan,
      documents: { ...proposal.documents },
    });
    setJumlahKpmInput(String(proposal.jumlahKpm ?? 66));
    setErrors({});
  }, [proposal, reportMeta?.namaProgram]);

  const isPersistedLocked = proposal.status === 'locked';
  const isFormReadOnly = isPersistedLocked || isOffline;

  const resolvedYearOptions = useMemo(() => {
    const set = new Set<string>(TAHUN_OPTIONS);
    (yearOptions || []).forEach((y) => {
      if (y) set.add(y);
    });
    existingProposals.forEach((p) => {
      if (p.tahun) set.add(p.tahun);
    });
    if (values.tahun) set.add(values.tahun);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [yearOptions, existingProposals, values.tahun]);

  const checklistSummary = useMemo(
    () => getProposalChecklistSummary(values.checklist, values.documents),
    [values.checklist, values.documents]
  );

  const updateManualChecklist = (key: ManualProposalChecklistKey, nextVal: boolean) => {
    if (isFormReadOnly) return;
    setValues((prev) => ({
      ...prev,
      checklist: toggleManualProposalChecklistItem(prev.checklist, key, nextVal, prev.documents),
    }));
  };

  const handleProposalDocChange = (
    docKey: keyof ProposalDocuments,
    file?: KpmDocumentFile
  ) => {
    if (isFormReadOnly) return;
    setValues((prev) => {
      const nextDocs: ProposalDocuments = {
        ...prev.documents,
        [docKey]: file,
      };
      const nextChecklist = normalizeProposalChecklist(prev.checklist, nextDocs);

      if (onQuickSyncProposalDocuments) {
        void onQuickSyncProposalDocuments(proposal.id, nextDocs, nextChecklist);
      }

      return {
        ...prev,
        documents: nextDocs,
        checklist: nextChecklist,
      };
    });
  };

  const handleTipeChange = (nextTipe: ProposalTipe | '') => {
    if (isFormReadOnly) return;
    setValues((prev) => ({
      ...prev,
      tipe: nextTipe,
    }));
    setErrors((prev) => ({ ...prev, tipe: undefined }));
  };

  const validate = (): ProposalErrors => {
    const nextErrors: ProposalErrors = {};
    if (!values.tahun) {
      nextErrors.tahun = 'Pilih tahun anggaran.';
    } else {
      const targetName = proposal.namaProposal.trim().toLowerCase();
      const hasDuplicate = existingProposals.some(
        (p) =>
          p.id !== proposal.id &&
          p.tahun === values.tahun &&
          p.namaProposal.trim().toLowerCase() === targetName
      );
      if (hasDuplicate) {
        nextErrors.tahun = `Proposal "${proposal.namaProposal}" sudah ada pada tahun ${values.tahun}.`;
      }
    }
    if (!values.tipe) nextErrors.tipe = 'Pilih tipe proposal.';
    const parsedJumlah = Number(jumlahKpmInput);
    if (!jumlahKpmInput || !Number.isFinite(parsedJumlah) || parsedJumlah < 1) {
      nextErrors.jumlahKpm = 'Jumlah KPM wajib diisi (minimal 1).';
    }
    return nextErrors;
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isFormReadOnly) return;

    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      const firstKey = Object.keys(validationErrors)[0];
      document
        .getElementById(`proposal-field-${firstKey}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    onSaveProposal(proposal.id, {
      ...values,
      jumlahKpm: Number(jumlahKpmInput) || 66,
      namaProposal: proposal.namaProposal,
      namaProgram: (values.namaProgram || '').trim() || DEFAULT_PROPOSAL_PROGRAM_NAME,
      catatan: values.catatan.trim(),
    });
  };

  return (
    <div className="min-h-screen pb-24">
      {/* Native Mobile Sub-Screen Header (Native APK only) */}
      {isNativeApp && (
      <header className="sticky top-0 z-20 flex h-14 items-center gap-1.5 border-b border-slate-200 bg-white/95 px-3 backdrop-blur-md">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-100 shrink-0"
          aria-label="Kembali ke formulir KPM"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="truncate text-base font-bold text-slate-900">
          Edit Proposal
        </h1>
      </header>
      )}

      {!isNativeApp && (
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
          <div className="mx-auto flex max-w-[1440px] items-center gap-3 px-4 py-3.5 md:px-6">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              aria-label="Kembali"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Kembali</span>
            </button>
            <h1 className="truncate text-xl font-bold tracking-tight text-slate-900">
              Edit Proposal
            </h1>
          </div>
        </header>
      )}

      <div
        className={`space-y-4 px-4 pt-4 ${
          !isNativeApp ? 'md:mx-auto md:max-w-[1440px] md:px-6 md:pt-5' : ''
        }`}
      >

        {isOffline && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950"
          >
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <p className="font-semibold">Mode Read-Only (Offline)</p>
              <p className="mt-0.5 text-amber-800 leading-relaxed">
                Koneksi internet terputus. Anda tetap dapat meninjau data dan berkas proposal, namun pengeditan dan penyimpanan dinonaktifkan.
              </p>
            </div>
          </div>
        )}

        {/* Locked Proposal Guard Banner */}
        {isPersistedLocked && (
          <div
            role="alert"
            className="space-y-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950"
          >
            <div className="flex items-start gap-2.5">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                <p className="font-semibold">Proposal Berstatus Terkunci</p>
                <p className="mt-0.5 text-amber-800 leading-relaxed">
                  Seluruh data proposal, status kelengkapan, berkas dokumen, serta seluruh data KPM di dalamnya tidak dapat diedit atau dipindahkan.
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={isOffline}
              onClick={() => onToggleProposalLock(proposal.id)}
              className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-amber-400 bg-white px-4 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Unlock className="h-4 w-4" />
              <span>Buka Kunci Proposal</span>
            </button>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          noValidate
          className={
            !isNativeApp
              ? 'space-y-4 md:grid md:grid-cols-12 md:items-start md:gap-6 md:space-y-0'
              : 'space-y-4'
          }
        >
          <div className={!isNativeApp ? 'space-y-4 md:col-span-6 md:space-y-5' : 'space-y-4'}>
          {/* 01. Identitas & Status Kunci Proposal */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-bold text-slate-900">
              01. Identitas &amp; Status Proposal
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Perbarui tahun, tipe, catatan, dan kunci pengeditan proposal. Judul proposal bersifat tetap.
            </p>

            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div id="proposal-field-tahun">
                  <label htmlFor="prop-tahun" className="block text-xs font-semibold text-slate-700">
                    Tahun <span className="text-rose-600">*</span>
                  </label>
                  <PlaceholderSelect
                    placeholder="Tahun"
                    id="prop-tahun"
                    disabled={isFormReadOnly}
                    value={values.tahun}
                    onChange={(v) => {
                      setValues((prev) => ({ ...prev, tahun: v }));
                      setErrors((prev) => ({ ...prev, tahun: undefined }));
                    }}
                    className={`mt-1.5 min-h-[44px] w-full rounded-xl border bg-white px-3 text-sm transition-colors focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600 ${
                      errors.tahun ? 'border-rose-400' : 'border-slate-300'
                    }`}
                  >
                    {resolvedYearOptions.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </PlaceholderSelect>
                  {errors.tahun && <p className="mt-1 text-xs text-rose-600">{errors.tahun}</p>}
                </div>

                <div id="proposal-field-tipe">
                  <label htmlFor="prop-tipe" className="block text-xs font-semibold text-slate-700">
                    Tipe <span className="text-rose-600">*</span>
                  </label>
                  <PlaceholderSelect
                    placeholder="Tipe"
                    id="prop-tipe"
                    disabled={isFormReadOnly}
                    value={values.tipe}
                    onChange={(v) => handleTipeChange(v as ProposalTipe | '')}
                    className={`mt-1.5 min-h-[44px] w-full rounded-xl border bg-white px-3 text-sm transition-colors focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600 ${
                      errors.tipe ? 'border-rose-400' : 'border-slate-300'
                    }`}
                  >
                    {PROPOSAL_TIPE_OPTIONS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </PlaceholderSelect>
                  {errors.tipe && <p className="mt-1 text-xs text-rose-600">{errors.tipe}</p>}
                </div>
              </div>

              {/* Judul Proposal FIXED / Read-Only */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="prop-nama-fixed" className="block text-xs font-semibold text-slate-700">
                    Judul Proposal
                  </label>
                  <span className="text-[11px] font-medium text-slate-400">Tetap (Tidak dapat diubah)</span>
                </div>
                <input
                  id="prop-nama-fixed"
                  type="text"
                  readOnly
                  value={values.namaProposal}
                  className="mt-1.5 min-h-[44px] w-full cursor-not-allowed rounded-xl border border-slate-300 bg-slate-100 px-3.5 text-sm font-semibold text-slate-700 focus:outline-none"
                />
              </div>

              {/* Nama Program */}
              <ProposalProgramSelector
                id="prop-edit-nama-program"
                value={values.namaProgram || ''}
                disabled={isFormReadOnly}
                onChange={(nextProgram) =>
                  setValues((prev) => ({ ...prev, namaProgram: nextProgram }))
                }
              />

              {/* Jumlah KPM */}
              <div id="proposal-field-jumlahKpm">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="prop-jumlah-kpm" className="block text-xs font-semibold text-slate-700">
                    Jumlah KPM <span className="text-rose-600">*</span>
                  </label>
                  <span className="text-[11px] text-slate-400">Default 66</span>
                </div>
                <input
                  id="prop-jumlah-kpm"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={5}
                  disabled={isFormReadOnly}
                  placeholder="66"
                  value={jumlahKpmInput}
                  onKeyDown={blockNonNumericKeyDown}
                  onChange={(e) => {
                    const digits = sanitizeDigits(e.target.value, 5);
                    setJumlahKpmInput(digits);
                    setValues((prev) => ({
                      ...prev,
                      jumlahKpm: Number(digits) || 0,
                    }));
                    setErrors((prev) => ({ ...prev, jumlahKpm: undefined }));
                  }}
                  className={`mt-1.5 min-h-[44px] w-full rounded-xl border bg-white px-3.5 text-sm text-slate-900 tabular-nums placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600 ${
                    errors.jumlahKpm ? 'border-rose-400' : 'border-slate-300'
                  }`}
                />
                {errors.jumlahKpm && (
                  <p className="mt-1 text-xs text-rose-600">{errors.jumlahKpm}</p>
                )}
              </div>

              {/* Status Kunci Proposal */}
              <div>
                <span className="block text-xs font-semibold text-slate-700">
                  Status Proposal
                </span>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
                  <button
                    type="button"
                    disabled={isFormReadOnly}
                    onClick={() => setValues((prev) => ({ ...prev, status: 'unlocked' }))}
                    className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed ${
                      values.status === 'unlocked'
                        ? 'bg-white text-teal-800 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Unlock className="h-4 w-4 shrink-0" />
                    <span>Terbuka</span>
                  </button>

                  <button
                    type="button"
                    disabled={isFormReadOnly}
                    onClick={() => setValues((prev) => ({ ...prev, status: 'locked' }))}
                    className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed ${
                      values.status === 'locked'
                        ? 'bg-slate-900 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Lock className="h-4 w-4 shrink-0" />
                    <span>Terkunci</span>
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500 leading-relaxed">
                  Jika <strong>Terkunci</strong>, seluruh data proposal dan data KPM di dalamnya tidak dapat diedit maupun dipindahkan.
                </p>
              </div>

              {/* Catatan */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="prop-catatan" className="block text-xs font-semibold text-slate-700">
                    Catatan
                  </label>
                  <span className="text-[11px] text-slate-400">Opsional</span>
                </div>
                <textarea
                  id="prop-catatan"
                  rows={2}
                  disabled={isFormReadOnly}
                  placeholder="Keterangan tambahan progres proposal..."
                  value={values.catatan}
                  onChange={(e) => setValues((prev) => ({ ...prev, catatan: e.target.value }))}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600"
                />
              </div>
            </div>
          </section>

          {/* 02. Status Kelengkapan Proposal (Toggle Switches) */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                02. Status Kelengkapan Proposal
              </h2>
              <span className="shrink-0 text-xs font-semibold text-teal-700 tabular-nums whitespace-nowrap">
                {checklistSummary.doneCount} / {checklistSummary.totalCount}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Status pengantaran &amp; berkas penyaluran dapat diubah manual. Berkas proposal &amp; cap aktif otomatis dari unggahan.
            </p>

            {/* Kelompok 1: Status Manual */}
            <div className="mt-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="text-xs font-semibold text-slate-700">
                  Pengantaran &amp; Berkas Penyaluran
                </span>
                <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                  {checklistSummary.manualDoneCount}/{checklistSummary.manualTotalCount} · Manual
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {MANUAL_PROPOSAL_CHECKLIST_ITEMS.map((row) => {
                  const isOn = Boolean(values.checklist[row.key]);
                  const recordedAt = values.checklist[row.timeKey];
                  const isDinasBlocked =
                    row.key === 'dinas' && !isOn && !checklistSummary.canCheckDinas;
                  return (
                    <div
                      key={row.key}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900">{row.label}</p>
                        <p className="text-[11px] text-slate-500">{row.description}</p>
                        {isDinasBlocked && (
                          <p className="mt-0.5 text-[11px] font-medium text-amber-700 leading-snug tabular-nums">
                            Lengkapi 5 berkas penyaluran dulu ({checklistSummary.dinasPrereqDoneCount}/{checklistSummary.dinasPrereqTotalCount}): {checklistSummary.dinasMissingLabels.join(', ')}
                          </p>
                        )}
                        {row.key === 'dinas' && !isOn && checklistSummary.canCheckDinas && (
                          <p className="mt-0.5 text-[11px] font-medium text-teal-700 leading-snug">
                            Semua 5 berkas penyaluran sudah lengkap — siap dicentang ke Dinas.
                          </p>
                        )}
                        {isOn && recordedAt && (
                          <p className="mt-0.5 flex items-center gap-1 text-[11px] text-teal-700 tabular-nums">
                            <Clock className="h-3 w-3 shrink-0" />
                            <span>
                              {row.donePrefix}: {formatUploadDateTime(recordedAt)}
                            </span>
                          </p>
                        )}
                      </div>

                      <SwitchToggle
                        checked={isOn}
                        disabled={isFormReadOnly || isDinasBlocked}
                        label={row.label}
                        onToggle={() => {
                          if (isDinasBlocked) return;
                          updateManualChecklist(row.key, !isOn);
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Kelompok 2: Otomatis dari Unggahan */}
            <div className="mt-4 border-t border-slate-200 pt-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="text-xs font-semibold text-slate-700">
                  Berkas Proposal &amp; Cap
                </span>
                <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                  {checklistSummary.autoDoneCount}/{checklistSummary.autoTotalCount} · Otomatis
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {AUTO_PROPOSAL_CHECKLIST_ITEMS.map((row) => {
                  const isOn = Boolean(values.checklist[row.key]);
                  return (
                    <div
                      key={row.key}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                          <p className="text-xs font-semibold text-slate-900">{row.label}</p>
                          <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap">
                            · Otomatis
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">{row.description}</p>
                        <p className="mt-0.5 text-[11px] text-teal-700/90 leading-snug">
                          {row.linkedLabel}
                        </p>
                      </div>

                      <SwitchToggle
                        checked={isOn}
                        readOnly
                        disabled={isFormReadOnly}
                        label={row.label}
                        onToggle={() => {}}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
          </div>

          <div className={!isNativeApp ? 'space-y-4 md:col-span-6 md:space-y-5' : 'space-y-4'}>
          {/* 03. Berkas Dokumen Proposal & RAB */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-bold text-slate-900">
              03. Berkas Dokumen Proposal &amp; RAB
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Mencatat waktu upload otomatis dan mengaktifkan toggle status terkait.
            </p>

            <div className="mt-4 space-y-5">
              <ProposalDocumentUploadCard
                id="upload-proposal-opd"
                label="Proposal OPD"
                helperText="Unggah berkas Proposal OPD (PDF / DOCX / Scan)"
                accept=".pdf,.doc,.docx,image/*"
                formatLabel="PDF, Word (.doc/.docx), atau Gambar · Maks 15 MB"
                variant="pdf"
                disabled={isFormReadOnly}
                value={values.documents.proposalOpd}
                onChange={(file) => handleProposalDocChange('proposalOpd', file)}
                onPreview={onPreviewDocument}
              />

              <div className="border-t border-slate-100 pt-5">
                <ProposalDocumentUploadCard
                  id="upload-proposal-lurah-camat"
                  label="Proposal Lurah / Camat"
                  helperText="Unggah berkas Proposal Lurah atau Camat"
                  accept=".pdf,.doc,.docx,image/*"
                  formatLabel="PDF, Word (.doc/.docx), atau Gambar · Maks 15 MB"
                  variant="pdf"
                  disabled={isFormReadOnly}
                  value={values.documents.proposalLurahCamat}
                  onChange={(file) => handleProposalDocChange('proposalLurahCamat', file)}
                  onPreview={onPreviewDocument}
                />
              </div>

              <div className="border-t border-slate-100 pt-5">
                <ProposalDocumentUploadCard
                  id="upload-proposal-rab"
                  label="Berkas RAB (Rencana Anggaran Biaya)"
                  helperText="Unggah dokumen RAB yang disertakan dalam proposal"
                  accept=".pdf,.xls,.xlsx,.doc,.docx,image/*"
                  formatLabel="PDF, Excel (.xls/.xlsx), Word, atau Gambar · Maks 15 MB"
                  variant="rab"
                  disabled={isFormReadOnly}
                  value={values.documents.rab}
                  onChange={(file) => handleProposalDocChange('rab', file)}
                  onPreview={onPreviewDocument}
                />
              </div>
            </div>
          </section>

          {/* 04. Bukti Cap Pengesahan (Kamera / Foto) */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-bold text-slate-900">
              04. Bukti Cap Pengesahan
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Foto langsung atau unggah cap RT, RW, Lurah, dan Camat lengkap dengan waktu unggah.
            </p>

            <div className="mt-4 space-y-5">
              <DocumentUploadCard
                id="upload-cap-rt"
                label="Cap RT"
                helperText="Foto bukti cap & tanda tangan RT"
                variant="photo"
                showUploadTime
                disabled={isFormReadOnly}
                value={values.documents.capRt}
                onChange={(file) => handleProposalDocChange('capRt', file)}
                onPreview={onPreviewDocument}
              />

              <div className="border-t border-slate-100 pt-5">
                <DocumentUploadCard
                  id="upload-cap-rw"
                  label="Cap RW"
                  helperText="Foto bukti cap & tanda tangan RW"
                  variant="photo"
                  showUploadTime
                  disabled={isFormReadOnly}
                  value={values.documents.capRw}
                  onChange={(file) => handleProposalDocChange('capRw', file)}
                  onPreview={onPreviewDocument}
                />
              </div>

              <div className="border-t border-slate-100 pt-5">
                <DocumentUploadCard
                  id="upload-cap-lurah"
                  label="Cap Lurah"
                  helperText="Foto bukti cap & tanda tangan Lurah"
                  variant="photo"
                  showUploadTime
                  disabled={isFormReadOnly}
                  value={values.documents.capLurah}
                  onChange={(file) => handleProposalDocChange('capLurah', file)}
                  onPreview={onPreviewDocument}
                />
              </div>

              <div className="border-t border-slate-100 pt-5">
                <DocumentUploadCard
                  id="upload-cap-camat"
                  label="Cap Camat"
                  helperText="Foto bukti cap & tanda tangan Camat"
                  variant="photo"
                  showUploadTime
                  disabled={isFormReadOnly}
                  value={values.documents.capCamat}
                  onChange={(file) => handleProposalDocChange('capCamat', file)}
                  onPreview={onPreviewDocument}
                />
              </div>
            </div>
          </section>

          {/* 05. Album Foto Intermezzo Laporan */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-bold text-slate-900">
              05. Album Foto Intermezzo Laporan
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Foto penyerahan simbolis, dokumentasi barang, dan foto penutup yang otomatis muncul di Halaman Laporan. Perubahan tersimpan otomatis.
            </p>
            <div className="mt-4">
              <ProposalIntermezzoAlbumEditor
                album={normalizeProposalReportAlbum(reportMeta?.album || DEFAULT_PROPOSAL_REPORT_ALBUM)}
                disabled={isFormReadOnly || !onSaveProposalReportMeta}
                onChange={(nextAlbum) => {
                  onSaveProposalReportMeta?.(proposal.id, { album: nextAlbum });
                }}
                onPreviewDocument={onPreviewDocument}
              />
            </div>
          </section>
          </div>

          {/* Sticky Bottom Action Bar constrained to Mobile Screen */}
          <div
            className={`fixed bottom-0 left-1/2 z-30 w-full max-w-md -translate-x-1/2 border-t border-slate-200 bg-white/95 px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] backdrop-blur-md ${
              !isNativeApp ? 'md:left-64 md:right-0 md:w-auto md:max-w-none md:translate-x-0 md:px-6 md:py-2.5' : ''
            }`}
          >
            <div
              className={`flex items-center gap-2.5 ${
                !isNativeApp ? 'md:mx-auto md:max-w-[1440px] md:justify-end' : ''
              }`}
            >
              <button
                type="button"
                onClick={onBack}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 active:scale-[0.98] whitespace-nowrap shrink-0"
              >
                <X className="h-4 w-4" />
                <span>Batal</span>
              </button>

              <button
                type="submit"
                disabled={isFormReadOnly}
                className={`inline-flex min-h-[44px] min-w-0 flex-1 overflow-hidden items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-800 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 whitespace-nowrap ${
                  !isNativeApp ? 'md:flex-none md:min-w-[200px]' : ''
                }`}
              >
                {isPersistedLocked ? (
                  <>
                    <Lock className="h-4 w-4 shrink-0" />
                    <span className="truncate">Terkunci</span>
                  </>
                ) : isOffline ? (
                  <>
                    <Lock className="h-4 w-4 shrink-0" />
                    <span className="truncate">Mode Read-Only</span>
                  </>
                ) : (
                  <>
                    <Check className="h-4 w-4 shrink-0" />
                    <span className="truncate">Simpan Perubahan</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
