import { ProposalChecklist, ProposalDocuments } from '../types/kpm';

export type ManualProposalChecklistKey =
  | 'dinas'
  | 'laporanFoto'
  | 'bast'
  | 'sptjm'
  | 'absensiMakanMinum'
  | 'absensiDinas';

export type ManualProposalChecklistTimeKey =
  | 'dinasAt'
  | 'laporanFotoAt'
  | 'bastAt'
  | 'sptjmAt'
  | 'absensiMakanMinumAt'
  | 'absensiDinasAt';

export type AutoProposalChecklistKey =
  | 'docx'
  | 'rab'
  | 'rt'
  | 'rw'
  | 'lurah'
  | 'camat';

export interface ManualChecklistItemConfig {
  key: ManualProposalChecklistKey;
  timeKey: ManualProposalChecklistTimeKey;
  label: string;
  shortLabel: string;
  description: string;
  donePrefix: string;
}

export interface AutoChecklistItemConfig {
  key: AutoProposalChecklistKey;
  label: string;
  shortLabel: string;
  description: string;
  linkedLabel: string;
}

export const MANUAL_PROPOSAL_CHECKLIST_ITEMS: ManualChecklistItemConfig[] = [
  {
    key: 'dinas',
    timeKey: 'dinasAt',
    label: 'Dinas',
    shortLabel: 'Serah Dinas',
    description: 'Kelengkapan berkas penyerahan bantuan sudah diserahkan ke Dinas terkait',
    donePrefix: 'Diserahkan',
  },
  {
    key: 'laporanFoto',
    timeKey: 'laporanFotoAt',
    label: 'Laporan Foto',
    shortLabel: 'Laporan Foto',
    description: 'Dokumen laporan foto penyaluran sudah lengkap',
    donePrefix: 'Selesai',
  },
  {
    key: 'bast',
    timeKey: 'bastAt',
    label: 'BAST',
    shortLabel: 'BAST',
    description: 'Berita Acara Serah Terima sudah lengkap & ditandatangani',
    donePrefix: 'Selesai',
  },
  {
    key: 'sptjm',
    timeKey: 'sptjmAt',
    label: 'SPTJM',
    shortLabel: 'SPTJM',
    description: 'Surat Pernyataan Tanggung Jawab Mutlak sudah lengkap',
    donePrefix: 'Selesai',
  },
  {
    key: 'absensiMakanMinum',
    timeKey: 'absensiMakanMinumAt',
    label: 'Absensi Makan Minum',
    shortLabel: 'Absensi Makan Minum',
    description: 'Daftar hadir & tanda terima makan minum sudah lengkap',
    donePrefix: 'Selesai',
  },
  {
    key: 'absensiDinas',
    timeKey: 'absensiDinasAt',
    label: 'Absensi Dinas',
    shortLabel: 'Absensi Dinas',
    description: 'Daftar hadir petugas & kegiatan Dinas sudah lengkap',
    donePrefix: 'Selesai',
  },
];

export const AUTO_PROPOSAL_CHECKLIST_ITEMS: AutoChecklistItemConfig[] = [
  {
    key: 'docx',
    label: 'DOCX (Berkas Proposal)',
    shortLabel: 'DOCX',
    description: 'Berkas proposal sudah dibuat & diunggah',
    linkedLabel: 'Otomatis aktif saat Proposal OPD / Lurah & Camat diunggah',
  },
  {
    key: 'rab',
    label: 'RAB (Rencana Anggaran Biaya)',
    shortLabel: 'RAB',
    description: 'Proposal sudah disertai berkas RAB',
    linkedLabel: 'Otomatis aktif saat Berkas RAB diunggah',
  },
  {
    key: 'rt',
    label: 'Cap RT',
    shortLabel: 'Cap RT',
    description: 'Foto cap pengesahan RT sudah diunggah',
    linkedLabel: 'Otomatis aktif saat foto Cap RT diunggah',
  },
  {
    key: 'rw',
    label: 'Cap RW',
    shortLabel: 'Cap RW',
    description: 'Foto cap pengesahan RW sudah diunggah',
    linkedLabel: 'Otomatis aktif saat foto Cap RW diunggah',
  },
  {
    key: 'lurah',
    label: 'Cap Lurah',
    shortLabel: 'Cap Lurah',
    description: 'Foto cap pengesahan Lurah sudah diunggah',
    linkedLabel: 'Otomatis aktif saat foto Cap Lurah diunggah',
  },
  {
    key: 'camat',
    label: 'Cap Camat',
    shortLabel: 'Cap Camat',
    description: 'Foto cap pengesahan Camat sudah diunggah',
    linkedLabel: 'Otomatis aktif saat foto Cap Camat diunggah',
  },
];

export const TOTAL_PROPOSAL_CHECKLIST_ITEMS =
  MANUAL_PROPOSAL_CHECKLIST_ITEMS.length + AUTO_PROPOSAL_CHECKLIST_ITEMS.length;

export function createEmptyProposalChecklist(): ProposalChecklist {
  return {
    docx: false,
    dinas: false,
    laporanFoto: false,
    bast: false,
    sptjm: false,
    absensiMakanMinum: false,
    absensiDinas: false,
    rab: false,
    rt: false,
    rw: false,
    lurah: false,
    camat: false,
  };
}

export function normalizeProposalChecklist(
  raw?: Partial<ProposalChecklist> | null,
  docs?: ProposalDocuments | null
): ProposalChecklist {
  const source = raw || {};
  const hasDocsObject = docs !== undefined && docs !== null;

  const normalized: ProposalChecklist = {
    docx: hasDocsObject
      ? Boolean(docs?.proposalOpd || docs?.proposalLurahCamat)
      : Boolean(source.docx),
    dinas: Boolean(source.dinas),
    laporanFoto: Boolean(source.laporanFoto),
    bast: Boolean(source.bast),
    sptjm: Boolean(source.sptjm),
    absensiMakanMinum: Boolean(source.absensiMakanMinum),
    absensiDinas: Boolean(source.absensiDinas),
    rab: hasDocsObject ? Boolean(docs?.rab) : Boolean(source.rab),
    rt: hasDocsObject ? Boolean(docs?.capRt) : Boolean(source.rt),
    rw: hasDocsObject ? Boolean(docs?.capRw) : Boolean(source.rw),
    lurah: hasDocsObject ? Boolean(docs?.capLurah) : Boolean(source.lurah),
    camat: hasDocsObject ? Boolean(docs?.capCamat) : Boolean(source.camat),
  };

  if (normalized.dinas && source.dinasAt) {
    normalized.dinasAt = source.dinasAt;
  }
  if (normalized.laporanFoto && source.laporanFotoAt) {
    normalized.laporanFotoAt = source.laporanFotoAt;
  }
  if (normalized.bast && source.bastAt) {
    normalized.bastAt = source.bastAt;
  }
  if (normalized.sptjm && source.sptjmAt) {
    normalized.sptjmAt = source.sptjmAt;
  }
  if (normalized.absensiMakanMinum && source.absensiMakanMinumAt) {
    normalized.absensiMakanMinumAt = source.absensiMakanMinumAt;
  }
  if (normalized.absensiDinas && source.absensiDinasAt) {
    normalized.absensiDinasAt = source.absensiDinasAt;
  }

  return normalized;
}

export const DINAS_PREREQUISITE_KEYS: ManualProposalChecklistKey[] = [
  'laporanFoto',
  'bast',
  'sptjm',
  'absensiMakanMinum',
  'absensiDinas',
];

export const DINAS_PREREQUISITE_KEY_SET = new Set<ManualProposalChecklistKey>(
  DINAS_PREREQUISITE_KEYS
);

export interface DinasPrerequisiteStatus {
  ready: boolean;
  doneCount: number;
  totalCount: number;
  missingKeys: ManualProposalChecklistKey[];
  missingLabels: string[];
}

export function getDinasPrerequisiteStatus(
  raw?: Partial<ProposalChecklist> | null,
  docs?: ProposalDocuments | null
): DinasPrerequisiteStatus {
  const normalized = normalizeProposalChecklist(raw, docs);
  const missingKeys: ManualProposalChecklistKey[] = [];
  const missingLabels: string[] = [];

  for (const key of DINAS_PREREQUISITE_KEYS) {
    if (!normalized[key]) {
      missingKeys.push(key);
      const cfg = MANUAL_PROPOSAL_CHECKLIST_ITEMS.find((item) => item.key === key);
      missingLabels.push(cfg?.shortLabel || cfg?.label || key);
    }
  }

  const totalCount = DINAS_PREREQUISITE_KEYS.length;
  const doneCount = totalCount - missingKeys.length;
  return {
    ready: missingKeys.length === 0,
    doneCount,
    totalCount,
    missingKeys,
    missingLabels,
  };
}

export function toggleManualProposalChecklistItem(
  current: Partial<ProposalChecklist> | null | undefined,
  key: ManualProposalChecklistKey,
  nextValue: boolean,
  docs?: ProposalDocuments | null
): ProposalChecklist {
  const base = normalizeProposalChecklist(current, docs);

  // Dinas hanya bisa dicentang jika 5 berkas penyaluran (Laporan Foto, BAST, SPTJM, Absensi Makan Minum, Absensi Dinas) sudah aktif semua
  if (key === 'dinas' && nextValue) {
    const prereq = getDinasPrerequisiteStatus(base, docs);
    if (!prereq.ready) {
      return base;
    }
  }

  const config = MANUAL_PROPOSAL_CHECKLIST_ITEMS.find((item) => item.key === key);
  const next: ProposalChecklist = {
    ...base,
    [key]: nextValue,
  };
  if (config) {
    if (nextValue) {
      next[config.timeKey] = new Date().toISOString();
    } else {
      delete next[config.timeKey];
    }
  }

  // Jika salah satu dari 5 syarat penyaluran dimatikan, otomatis matikan status Dinas agar konsisten
  if (DINAS_PREREQUISITE_KEY_SET.has(key) && !nextValue && next.dinas) {
    next.dinas = false;
    delete next.dinasAt;
  }

  return next;
}

export interface ProposalChecklistStatusItem {
  key: ManualProposalChecklistKey | AutoProposalChecklistKey;
  label: string;
  shortLabel: string;
  done: boolean;
  manual: boolean;
  timestamp?: string;
}

export interface ProposalChecklistSummary {
  normalized: ProposalChecklist;
  doneCount: number;
  totalCount: number;
  manualDoneCount: number;
  manualTotalCount: number;
  autoDoneCount: number;
  autoTotalCount: number;
  isProposalBerkasComplete: boolean;
  dinasPrereqDoneCount: number;
  dinasPrereqTotalCount: number;
  canCheckDinas: boolean;
  dinasMissingLabels: string[];
  manualItems: Array<ProposalChecklistStatusItem & { key: ManualProposalChecklistKey; donePrefix: string }>;
  autoItems: Array<ProposalChecklistStatusItem & { key: AutoProposalChecklistKey }>;
  doneLabels: string[];
  missingLabels: string[];
}

export function getProposalChecklistSummary(
  raw?: Partial<ProposalChecklist> | null,
  docs?: ProposalDocuments | null
): ProposalChecklistSummary {
  const normalized = normalizeProposalChecklist(raw, docs);
  const dinasPrereq = getDinasPrerequisiteStatus(normalized, docs);

  const manualItems = MANUAL_PROPOSAL_CHECKLIST_ITEMS.map((item) => ({
    key: item.key,
    label: item.label,
    shortLabel: item.shortLabel,
    done: Boolean(normalized[item.key]),
    manual: true,
    timestamp: normalized[item.timeKey],
    donePrefix: item.donePrefix,
  }));

  const autoItems = AUTO_PROPOSAL_CHECKLIST_ITEMS.map((item) => ({
    key: item.key,
    label: item.label,
    shortLabel: item.shortLabel,
    done: Boolean(normalized[item.key]),
    manual: false,
  }));

  const allItems: ProposalChecklistStatusItem[] = [...manualItems, ...autoItems];
  const manualDoneCount = manualItems.filter((item) => item.done).length;
  const autoDoneCount = autoItems.filter((item) => item.done).length;
  const doneCount = manualDoneCount + autoDoneCount;
  const totalCount = allItems.length;

  return {
    normalized,
    doneCount,
    totalCount,
    manualDoneCount,
    manualTotalCount: manualItems.length,
    autoDoneCount,
    autoTotalCount: autoItems.length,
    isProposalBerkasComplete: autoDoneCount === autoItems.length && autoItems.length > 0,
    dinasPrereqDoneCount: dinasPrereq.doneCount,
    dinasPrereqTotalCount: dinasPrereq.totalCount,
    canCheckDinas: dinasPrereq.ready,
    dinasMissingLabels: dinasPrereq.missingLabels,
    manualItems,
    autoItems,
    doneLabels: allItems.filter((item) => item.done).map((item) => item.shortLabel),
    missingLabels: allItems.filter((item) => !item.done).map((item) => item.shortLabel),
  };
}
