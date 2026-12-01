import {
  ItemBantuan,
  KpmRecord,
  ProposalRecord,
  ProposalReportMetaEntry,
  ProposalSlotMap,
  WilayahKabKota,
} from '../types/kpm';
import {
  buildMergedProposalSlots,
  formatAlamatLengkap,
  getAbsenSeq,
  getItemHierarchyRank,
  getItemsForYear,
  getKpmSlotNumberInProposal,
  resolveProposalSlotStateForGroup,
} from './imageProcessor';

export interface BastExtractedRow {
  no: number;
  nama: string;
  nik: string;
  alamat: string;
  barangList: string[];
}

export interface ProposalExtractedRow {
  sourceKpmId?: string;
  no: string;
  item: string;
  nama: string;
  alamat: string;
  rtRw: string;
  kelurahan: string;
  pengelola: string;
  nik?: string;
}

export interface TroubleshootingItemMeta {
  code: string;
  name: string;
  defaultBastDescription: string;
}

export const TROUBLESHOOTING_ITEM_META: Record<string, TroubleshootingItemMeta> = {
  OV: {
    code: 'OV',
    name: 'Oven Kue',
    defaultBastDescription: 'Mixer, Oven Gas, Blender, Teflon Kue',
  },
  KPR: {
    code: 'KPR',
    name: 'Kompor Gas',
    defaultBastDescription: 'Selang Gas, Regulator, Kompor Gas, Dispenser, Blender, Rice Cooker',
  },
  JHT: {
    code: 'JHT',
    name: 'Mesin Jahit',
    defaultBastDescription: 'Mesin Jahit',
  },
  MC: {
    code: 'MC',
    name: 'Mesin Cuci',
    defaultBastDescription: 'Mesin Cuci, Keranjang Pakaian',
  },
  TKG: {
    code: 'TKG',
    name: 'Peralatan Tukang',
    defaultBastDescription:
      'Mesin Potong Papan, Mesin Gerinda Kayu, Mesin Serut Kayu, Mesin Amplas, Mesin Bor',
  },
  ES: {
    code: 'ES',
    name: 'Paket Es',
    defaultBastDescription: 'Alat Cup Es, Alat Serut Es, Termos Es, Blender',
  },
  CMT: {
    code: 'CMT',
    name: 'Cuci Motor',
    defaultBastDescription: 'Mesin Cuci Kendaraan',
  },
  TBS: {
    code: 'TBS',
    name: 'Peralatan Tebas',
    defaultBastDescription: 'Mesin Potong Rumput, Mini Chainsaw, Alat Semprot',
  },
  MSK: {
    code: 'MSK',
    name: 'Peralatan Masak',
    defaultBastDescription:
      'Kompor 1000, Panci 30 cm, Panci 28 cm, Panci 26 cm, Panci 24 cm, Teko Siul, Termos, Blender',
  },
  TND: {
    code: 'TND',
    name: 'Tenda & Kursi',
    defaultBastDescription: 'Tenda Lipat, Kursi Plastik',
  },
  LE: {
    code: 'LE',
    name: 'Lemari Es',
    defaultBastDescription: 'Lemari Es / Kulkas',
  },
};

export const TROUBLESHOOTING_ITEM_BADGE_CLASSES: Record<string, string> = {
  OV: 'bg-teal-50 text-teal-800 border-teal-200',
  KPR: 'bg-sky-50 text-sky-800 border-sky-200',
  JHT: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  MC: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  TKG: 'bg-amber-50 text-amber-800 border-amber-200',
  ES: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  CMT: 'bg-slate-100 text-slate-800 border-slate-300',
  TBS: 'bg-lime-50 text-lime-800 border-lime-200',
  MSK: 'bg-orange-50 text-orange-800 border-orange-200',
};

export function getTroubleshootingItemBadgeClass(code: string): string {
  return (
    TROUBLESHOOTING_ITEM_BADGE_CLASSES[code.trim().toUpperCase()] ||
    'bg-slate-100 text-slate-700 border-slate-200'
  );
}

export function getTroubleshootingItemName(
  code: string,
  catalog: ItemBantuan[] = [],
  tahun = ''
): string {
  const upper = code.trim().toUpperCase();
  const scopedCatalog = tahun ? getItemsForYear(catalog, tahun) : catalog;
  const found =
    scopedCatalog.find((it) => it.code.trim().toUpperCase() === upper) ??
    catalog.find((it) => it.code.trim().toUpperCase() === upper);
  if (TROUBLESHOOTING_ITEM_META[upper]) {
    return TROUBLESHOOTING_ITEM_META[upper].name;
  }
  return found?.name || upper || '-';
}

function normalizeTextUpper(value: string): string {
  return (value || '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function detectYearFromText(text: string): string {
  const m = (text || '').match(/\b(20\d{2})\b/);
  return m ? m[1] : '';
}

function expandSubItemMatchTokens(rawSubItem: string): string[] {
  const cleaned = normalizeTextUpper(rawSubItem)
    .replace(/\(.*?\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return [];
  const tokens = new Set<string>([cleaned]);
  const ampParts = cleaned.split(/\s*(?:&|\/|,|\bDAN\b)\s*/).map((s) => s.trim());
  for (const part of ampParts) {
    if (part.length >= 4 && !/^(UNIT|SET|PAKET|BUAH|PCS)$/i.test(part)) {
      tokens.add(part);
    }
  }
  return Array.from(tokens);
}

const BAST_SUBITEM_SCORING_RULES: {
  code: string;
  strongKeywords: string[];
  mediumKeywords?: string[];
  weakKeywords?: string[];
  excludeIfContains?: string[];
}[] = [
  {
    code: 'OV',
    strongKeywords: ['OVEN GAS', 'OVEN', 'MIXER', 'MIKSER', 'TEFLON KUE', 'TEFLON', 'LOYANG'],
  },
  {
    code: 'KPR',
    strongKeywords: [
      'SELANG GAS',
      'REGULATOR',
      'KOMPOR GAS',
      'DISPENSER',
      'RICE COOKER',
      'MAGIC COM',
      'MAGICCOM',
      'PENANAK NASI',
    ],
    excludeIfContains: ['KOMPOR 1000', 'KOMPOR SERIBU', 'MATA SERIBU', '1000 MATA'],
  },
  {
    code: 'JHT',
    strongKeywords: ['MESIN JAHIT', 'OBRAS'],
    mediumKeywords: ['JAHIT'],
  },
  {
    code: 'CMT',
    strongKeywords: [
      'MESIN CUCI KENDARAAN',
      'MESIN CUCI MOTOR',
      'CUCI KENDARAAN',
      'CUCI MOTOR',
      'JET CLEANER',
      'DOORSMEER',
      'STEAM MOTOR',
      'STEAM MOBIL',
    ],
    mediumKeywords: ['STEAM', 'KOMPRESOR'],
  },
  {
    code: 'MC',
    strongKeywords: ['KERANJANG PAKAIAN', 'KERANJANG'],
    mediumKeywords: ['MESIN CUCI'],
    excludeIfContains: [
      'CUCI KENDARAAN',
      'CUCI MOTOR',
      'KENDARAAN',
      'MOTOR',
      'STEAM',
      'DOORSMEER',
      'JET CLEANER',
    ],
  },
  {
    code: 'TKG',
    strongKeywords: [
      'MESIN POTONG PAPAN',
      'POTONG PAPAN',
      'MESIN GERINDA',
      'GERINDA KAYU',
      'GERINDA',
      'MESIN SERUT KAYU',
      'SERUT KAYU',
      'MESIN AMPLAS',
      'AMPLAS',
      'MESIN BOR',
      'BOR LISTRIK',
      'CIRCULAR SAW',
      'JIGSAW',
      'KETAM',
      'PERALATAN TUKANG',
    ],
    excludeIfContains: ['RUMPUT', 'CHAINSAW', 'SENSAW', 'SEMPROT'],
  },
  {
    code: 'ES',
    strongKeywords: [
      'ALAT CUP ES',
      'CUP ES',
      'CUP SEALER',
      'ALAT SERUT ES',
      'SERUT ES',
      'TERMOS ES',
      'COOLER BOX',
      'PERALATAN ES',
    ],
    excludeIfContains: ['LEMARI ES'],
  },
  {
    code: 'TBS',
    strongKeywords: [
      'MESIN POTONG RUMPUT',
      'POTONG RUMPUT',
      'BABAT RUMPUT',
      'MINI CHAINSAW',
      'CHAINSAW',
      'SENSAW',
      'ALAT SEMPROT',
      'SPRAYER',
      'PERALATAN TEBAS',
    ],
    excludeIfContains: ['PAPAN', 'GERINDA', 'SERUT', 'AMPLAS', 'BOR'],
  },
  {
    code: 'MSK',
    strongKeywords: [
      'KOMPOR 1000',
      'KOMPOR SERIBU',
      'MATA SERIBU',
      '1000 MATA',
      'PANCI 30',
      'PANCI 28',
      'PANCI 26',
      'PANCI 24',
      'PANCI',
      'TEKO SIUL',
      'SET PANCI',
      'DANDANG',
      'WAJAN',
      'KUALI',
      'TERMOS NASI',
      'PERALATAN MASAK',
    ],
    mediumKeywords: ['TEKO'],
    excludeIfContains: ['TERMOS ES', 'KOMPOR GAS'],
  },
  {
    code: 'TND',
    strongKeywords: ['TENDA LIPAT', 'TENDA PLASTIK', 'TENDA', 'KURSI PLASTIK', 'KURSI', 'TEROP'],
  },
  {
    code: 'LE',
    strongKeywords: ['LEMARI ES', 'KULKAS', 'FREEZER', 'SHOWCASE'],
  },
];

/**
 * Memetakan rincian daftar barang BAST pada satu slot penerima ke kode item standar MASDETA (Aturan 1).
 * Menggunakan sistem skoring seluruh sub-item BAST terhadap katalog item tahun terkait + aturan sinonim,
 * sehingga sub-item bersama (seperti BLENDER / TERMOS) tidak mengalahkan sub-item pembeda paket sebenarnya.
 */
export function mapBastBarangToItemCode(
  barangList: string[],
  catalog: ItemBantuan[] = [],
  tahun = ''
): string {
  const normalizedItems = barangList.map((b) => normalizeTextUpper(b)).filter(Boolean);
  if (normalizedItems.length === 0) return 'LAINNYA';

  const spaceJoined = normalizedItems.join(' ').replace(/[-_/]+/g, ' ').replace(/\s+/g, ' ').trim();
  const has = (kw: string): boolean => {
    const cleanKw = kw.replace(/[-_/]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!cleanKw) return false;
    return spaceJoined.includes(cleanKw);
  };
  // Peta pengecualian per kode item (berlaku baik untuk katalog dinamis maupun aturan sinonim)
  const excludeByCode = new Map<string, string[]>();
  for (const rule of BAST_SUBITEM_SCORING_RULES) {
    if (rule.excludeIfContains?.length) {
      excludeByCode.set(rule.code, rule.excludeIfContains);
    }
  }
  const isLineAllowedForCode = (line: string, code: string): boolean => {
    const cleanLine = line.replace(/[-_/]+/g, ' ').replace(/\s+/g, ' ').trim();
    const excludes = excludeByCode.get(code);
    if (excludes && excludes.some((ex) => cleanLine.includes(ex))) {
      return false;
    }
    return true;
  };
  const countMatchesForCode = (kw: string, code: string): number =>
    normalizedItems.filter((line) => {
      if (!isLineAllowedForCode(line, code)) return false;
      const cleanLine = line.replace(/[-_/]+/g, ' ').replace(/\s+/g, ' ').trim();
      return cleanLine.includes(kw);
    }).length;
  const hasExactLineForCode = (kw: string, code: string): boolean =>
    normalizedItems.some((line) => {
      if (!isLineAllowedForCode(line, code)) return false;
      return line.replace(/[-_/]+/g, ' ').replace(/\s+/g, ' ').trim() === kw;
    });

  const yearCatalog = tahun ? getItemsForYear(catalog, tahun) : getItemsForYear(catalog, 'all');
  const activeCatalog = yearCatalog.length > 0 ? yearCatalog : catalog;
  const catalogCodes = new Set(
    activeCatalog.map((it) => normalizeTextUpper(it.code)).filter(Boolean)
  );

  const scores = new Map<string, number>();
  const addScore = (code: string, delta: number) => {
    if (!code || delta <= 0) return;
    scores.set(code, (scores.get(code) ?? 0) + delta);
  };

  // 1) Skoring dinamis langsung dari sub-item katalog tahun terkait (Item & Sub-Item MASDETA)
  if (activeCatalog.length > 0) {
    const tokenItemFrequency = new Map<string, number>();
    const itemTokensMap = new Map<string, string[]>();
    for (const item of activeCatalog) {
      const code = normalizeTextUpper(item.code);
      if (!code) continue;
      const tokens = new Set<string>();
      if (Array.isArray(item.subItems)) {
        for (const sub of item.subItems) {
          for (const tok of expandSubItemMatchTokens(sub)) {
            tokens.add(tok);
          }
        }
      }
      const tokenList = Array.from(tokens);
      itemTokensMap.set(code, tokenList);
      for (const tok of tokenList) {
        tokenItemFrequency.set(tok, (tokenItemFrequency.get(tok) ?? 0) + 1);
      }
    }

    for (const item of activeCatalog) {
      const code = normalizeTextUpper(item.code);
      if (!code) continue;
      const itemName = normalizeTextUpper(item.name);
      if (itemName && itemName.length >= 4 && countMatchesForCode(itemName, code) > 0) {
        addScore(code, hasExactLineForCode(itemName, code) ? 14 : 8);
      }
      const tokens = itemTokensMap.get(code) || [];
      for (const tok of tokens) {
        const hits = countMatchesForCode(tok, code);
        if (hits > 0) {
          const freq = tokenItemFrequency.get(tok) ?? 1;
          const exactBonus = hasExactLineForCode(tok, code) ? 4 : 0;
          const weight = freq === 1 ? 10 : 1;
          addScore(code, (weight + exactBonus) * hits);
        }
      }
    }
  }

  // 2) Skoring aturan sinonim resmi Dinsos BAST (memetakan istilah BAST seperti KOMPOR 1000, PANCI 30 CM, MESIN CUCI KENDARAAN)
  for (const rule of BAST_SUBITEM_SCORING_RULES) {
    // Jika katalog tahun terkait tersedia dan LE tidak terdaftar di tahun tersebut (mis. tahun 2026), jangan masukkan LE
    if (catalogCodes.size > 0 && rule.code === 'LE' && !catalogCodes.has('LE')) {
      continue;
    }
    for (const kw of rule.strongKeywords) {
      const hits = countMatchesForCode(kw, rule.code);
      if (hits > 0) {
        const exactBonus = hasExactLineForCode(kw, rule.code) ? 4 : 0;
        addScore(rule.code, (10 + exactBonus) * hits);
      }
    }
    if (rule.mediumKeywords) {
      for (const kw of rule.mediumKeywords) {
        const hits = countMatchesForCode(kw, rule.code);
        if (hits > 0) {
          addScore(rule.code, 6 * hits);
        }
      }
    }
  }

  // 3) Sub-item bersama sebagai penentu lunak hanya bila tidak ada keyword spesifik
  if (has('TERMOS') && !has('TERMOS ES')) addScore('MSK', 2);
  if (has('KOMPOR') && !has('1000') && !has('SERIBU')) addScore('KPR', 2);
  if (has('BLENDER')) {
    for (const blenderOwner of ['OV', 'KPR', 'ES', 'MSK']) {
      if (catalogCodes.size === 0 || catalogCodes.has(blenderOwner)) {
        addScore(blenderOwner, 1);
      }
    }
  }

  if (scores.size === 0) {
    return 'LAINNYA';
  }

  // Pilih skor tertinggi; bila seri, utamakan kode yang ada di katalog tahun terkait lalu urutan hirarki item tahun terkait
  let bestCode = 'LAINNYA';
  let bestScore = -1;
  let bestInYear = false;
  let bestRank = 99999;

  for (const [code, score] of scores.entries()) {
    const inYear = catalogCodes.size === 0 || catalogCodes.has(code);
    const rank = getItemHierarchyRank(code, tahun, catalog);
    if (
      score > bestScore ||
      (score === bestScore && inYear && !bestInYear) ||
      (score === bestScore && inYear === bestInYear && rank < bestRank)
    ) {
      bestCode = code;
      bestScore = score;
      bestInYear = inYear;
      bestRank = rank;
    }
  }

  return bestCode;
}

function normalizeStrictName(name: string): string {
  return (name || '')
    .toUpperCase()
    .replace(/[.,'`’"()-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeAlphaName(name: string): string {
  return (name || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i += 1) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = Math.min(prev, dp[j], dp[j - 1]) + 1;
      }
      prev = temp;
    }
  }
  return dp[n];
}

function computeNameSimilarityScore(nameA: string, nameB: string): number {
  const aAlpha = normalizeAlphaName(nameA);
  const bAlpha = normalizeAlphaName(nameB);
  if (!aAlpha || !bAlpha) return 0;
  if (aAlpha === bAlpha) return 100;

  const maxLen = Math.max(aAlpha.length, bAlpha.length);
  const dist = levenshteinDistance(aAlpha, bAlpha);
  const levScore = Math.max(0, Math.round((1 - dist / maxLen) * 100));

  const tokensA = normalizeStrictName(nameA).split(' ').filter((t) => t.length >= 2);
  const tokensB = normalizeStrictName(nameB).split(' ').filter((t) => t.length >= 2);
  let tokenScore = 0;
  if (tokensA.length > 0 && tokensB.length > 0) {
    const shorter = tokensA.length <= tokensB.length ? tokensA : tokensB;
    const longer = tokensA.length <= tokensB.length ? tokensB : tokensA;
    let fuzzyMatched = 0;
    for (const tok of shorter) {
      const hasMatch = longer.some((cand) => {
        if (cand === tok) return true;
        if (Math.min(cand.length, tok.length) >= 4) {
          return levenshteinDistance(tok, cand) <= 1;
        }
        return false;
      });
      if (hasMatch) fuzzyMatched += 1;
    }
    const denom = shorter.length >= 2 ? shorter.length : Math.max(tokensA.length, tokensB.length);
    tokenScore = Math.round((fuzzyMatched / denom) * 90);
  }

  return Math.max(levScore, tokenScore);
}

function formatTitleCaseItem(raw: string): string {
  return (raw || '')
    .trim()
    .toLowerCase()
    .replace(/\b([a-z])/g, (ch) => ch.toUpperCase())
    .replace(/\bCm\b/g, 'cm');
}

export function formatProposalAddressFull(row: ProposalExtractedRow): string {
  const parts: string[] = [];
  const alamat = (row.alamat || '').trim();
  if (alamat) parts.push(alamat);

  const rtRwRaw = (row.rtRw || '').trim();
  if (rtRwRaw && !/\bRT\b/i.test(alamat)) {
    const cleaned = rtRwRaw.replace(/\s+/g, '');
    const segments = cleaned.split('/').map((s) => s.trim());
    if (segments.length === 2) {
      const rtPart = segments[0] && segments[0] !== '-' ? segments[0].padStart(3, '0') : '';
      const rwPart = segments[1] && segments[1] !== '-' ? segments[1].padStart(3, '0') : '';
      if (rtPart && rwPart) {
        parts.push(`RT ${rtPart} RW ${rwPart}`);
      } else if (rtPart) {
        parts.push(`RT ${rtPart}`);
      } else if (rwPart) {
        parts.push(`RW ${rwPart}`);
      }
    } else if (cleaned && cleaned !== '-' && cleaned !== '/') {
      parts.push(`RT/RW ${rtRwRaw}`);
    }
  }

  const kel = (row.kelurahan || '').trim();
  if (kel && !alamat.toUpperCase().includes(kel.toUpperCase())) {
    const hasPrefix = /^(kelurahan|kel\.?|desa)\b/i.test(kel);
    parts.push(hasPrefix ? kel : `Kelurahan ${kel}`);
  }

  return parts.join(', ').trim();
}

export type ReconciledRowStatus =
  | 'unchanged'
  | 'shifted'
  | 'new_in_proposal'
  | 'filled_from_bast'
  | 'empty_slot';
export type SlotPlacementStrategy = 'proposal_order' | 'preserve_bast_number';

export interface TroubleshootingManualOverrides {
  /** Map kodeItem -> daftar rowKey KPM yang dipilih manual untuk DIKELUARKAN */
  excludedRowKeysByItem?: Record<string, string[]>;
  /** Map kodeItem -> urutan kustom rowKey KPM yang MASUK dalam blok item tsb */
  orderedIncludedKeysByItem?: Record<string, string[]>;
  /** Map proposal rowKey -> bastNo untuk pencocokan manual beda ejaan / typo nama */
  manualBastLinkByRowKey?: Record<string, number>;
  /** Map noUrut slot baris kosong -> bastNo dari Nama BAST Tanpa Pasangan (input baru ke proposal) */
  filledEmptySlotByBastNo?: Record<number, number>;
  /** Map bastNo -> kodeItem override manual (untuk memperbaiki baris BAST yang terbaca LAINNYA / salah item) */
  bastItemCodeOverrideByNo?: Record<number, string>;
  /** Strategi penempatan slot dalam blok BAST */
  placementStrategy?: SlotPlacementStrategy;
}

export interface ReconciledMainRow {
  rowKey?: string;
  sourceKpmId?: string;
  noUrut: number;
  noUrutText: string;
  kodeItem: string;
  namaItem: string;
  nama: string;
  nik: string;
  isManuallyLinked?: boolean;
  isFilledFromBast?: boolean;
  filledFromBastNo?: number | null;
  alamat: string;
  pengelola: string;
  isEmpty: boolean;
  status: ReconciledRowStatus;
  bastOriginalNo: number | null;
  bastOriginalItemCode: string | null;
  proposalOriginalNo: string | null;
  keterangan: string;
  hasSequenceWarning?: boolean;
  sequenceWarningReason?: string | null;
  rawBastBarangText?: string;
  isBastItemOverridden?: boolean;
}

export interface ReconciledExcludedRow {
  rowKey?: string;
  sourceKpmId?: string;
  no: number;
  noText: string;
  noAsalProposal: string;
  kodeItem: string;
  namaItem: string;
  nama: string;
  alamat: string;
  pengelola: string;
  matchedBastNo?: number | null;
  matchedBastItemCode?: string | null;
  isManuallySelected?: boolean;
  keterangan: string;
}

export interface ReconciledItemComparison {
  kodeItem: string;
  namaItem: string;
  rincianBarangBast: string;
  kuotaProposal: number;
  kuotaBast: number;
  selisihKuotaProposalVsBast: number;
  usulanKpm: number;
  terisi: number;
  barisKosong: number;
  dikeluarkan: number;
  hasSequenceAnomaly?: boolean;
  blockRangesText?: string;
}

export interface ProposalQuotaDiscrepancyItem {
  kodeItem: string;
  namaItem: string;
  kuotaProposal: number;
  kuotaBast: number;
  diff: number;
}

export interface OverQuotaCandidate {
  rowKey: string;
  sourceKpmId?: string;
  noAsalProposal: string;
  kodeItem: string;
  nama: string;
  alamat: string;
  pengelola: string;
  matchedBastNo: number | null;
  matchedBastItemCode: string | null;
  isExcluded: boolean;
  isManuallySelected: boolean;
}

export interface OverQuotaItemGroup {
  kodeItem: string;
  namaItem: string;
  kuotaBast: number;
  usulanKpm: number;
  excessCount: number;
  candidates: OverQuotaCandidate[];
}

export interface UnmatchedBastRow {
  bastNo: number;
  bastNoText: string;
  kodeItem: string;
  namaItem: string;
  nama: string;
  nik: string;
  alamat: string;
  suggestedProposalRowKey: string | null;
  suggestedProposalName: string | null;
  suggestedProposalItem: string | null;
  suggestedSimilarityScore: number;
}

export interface PengelolaImpactRow {
  pengelola: string;
  usulan: number;
  masuk: number;
  dikeluarkan: number;
}

export type BastSequenceAnomalyType =
  | 'split_item_block'
  | 'missing_bast_no'
  | 'duplicate_bast_no';

export interface BastSequenceSegment {
  blockIndex: number;
  startNo: number;
  endNo: number;
  count: number;
  isPrimary: boolean;
  isSandwiched: boolean;
  prevItemCode: string | null;
  nextItemCode: string | null;
  sampleRows: { bastNo: number; nama: string }[];
}

export interface BastSequenceAnomaly {
  id: string;
  type: BastSequenceAnomalyType;
  severity: 'critical' | 'warning';
  kodeItem: string;
  namaItem: string;
  title: string;
  message: string;
  affectedBastNos: number[];
  surroundingItemCode?: string | null;
  segments?: BastSequenceSegment[];
}

export interface TroubleshootingMatchMetrics {
  totalProposalCount: number;
  totalBastCount: number;
  matchedBastCount: number;
  proposalMatchPercentage: number;
  bastMatchPercentage: number;
  effectiveMatchPercentage: number;
  isMismatch: boolean;
}

export interface TroubleshootingReconcileResult {
  proposalTitle: string;
  bastTitle: string;
  proposalSourceType: 'pdf' | 'database';
  generatedAt: string;
  placementStrategy: SlotPlacementStrategy;
  hasExplicitProposalQuotas: boolean;
  mainRows: ReconciledMainRow[];
  excludedRows: ReconciledExcludedRow[];
  itemComparisons: ReconciledItemComparison[];
  quotaDiscrepancies: ProposalQuotaDiscrepancyItem[];
  recommendedBastItemQuotas: Record<string, number>;
  overQuotaGroups: OverQuotaItemGroup[];
  unmatchedBastRows: UnmatchedBastRow[];
  pengelolaImpacts: PengelolaImpactRow[];
  sequenceAnomalies: BastSequenceAnomaly[];
  totals: {
    kuotaProposal: number;
    kuotaBast: number;
    usulanKpm: number;
    terisi: number;
    barisKosong: number;
    dikeluarkan: number;
    unchangedCount: number;
    shiftedCount: number;
    newInProposalCount: number;
    filledFromBastCount: number;
  };
  matchMetrics: TroubleshootingMatchMetrics;
  hasProposalPengelolaData: boolean;
}

interface IndexedBastSlot {
  bastNo: number;
  itemCode: string;
  nama: string;
  nik: string;
  alamat: string;
  barangList: string[];
  strictName: string;
  alphaName: string;
}

interface CleanProposalRow extends ProposalExtractedRow {
  rowKey: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function getProposalRowKey(row: ProposalExtractedRow, index: number): string {
  if (row.sourceKpmId) {
    return `id:${row.sourceKpmId}`;
  }
  const cleanNo = String(row.no || '').trim();
  const cleanItem = (row.item || '').trim().toUpperCase();
  const alpha = normalizeAlphaName(row.nama || '');
  return `pdf:${index}:${cleanNo}:${cleanItem}:${alpha}`;
}

function isAmbiguousSingleBastFragment(barangList: string[], detectedCode: string): boolean {
  if (detectedCode === 'LAINNYA' && barangList.length === 0) return true;
  if (barangList.length !== 1) return false;
  const single = normalizeTextUpper(barangList[0]).replace(/[-_/]+/g, ' ').trim();
  return single === 'BLENDER' || single === 'TERMOS' || single === 'KOMPOR';
}

function isCompatibleAmbiguousNeighbor(barangList: string[], neighborCode: string): boolean {
  if (barangList.length === 0) return true;
  const single = normalizeTextUpper(barangList[0]).replace(/[-_/]+/g, ' ').trim();
  if (single === 'BLENDER') {
    return neighborCode === 'OV' || neighborCode === 'KPR' || neighborCode === 'ES' || neighborCode === 'MSK';
  }
  if (single === 'TERMOS') {
    return neighborCode === 'ES' || neighborCode === 'MSK';
  }
  if (single === 'KOMPOR') {
    return neighborCode === 'KPR' || neighborCode === 'MSK';
  }
  return false;
}

type BastMatchPass = 'nik' | 'exact_same_item' | 'exact_any' | 'fuzzy';

function findMatchingBastSlot(
  propRow: CleanProposalRow,
  bastSlots: IndexedBastSlot[],
  preferredIndexMap: Map<IndexedBastSlot, boolean>,
  pass: BastMatchPass
): IndexedBastSlot | null {
  const unusedSlots = bastSlots.filter((s) => !preferredIndexMap.get(s));
  if (unusedSlots.length === 0) return null;

  const strictProp = normalizeStrictName(propRow.nama);
  const alphaProp = normalizeAlphaName(propRow.nama);
  if (!alphaProp) return null;

  const propItem = (propRow.item || '').trim().toUpperCase();
  const propNoNum = Number(String(propRow.no || '').replace(/\D/g, '')) || 0;
  const pickBest = (candidates: IndexedBastSlot[]): IndexedBastSlot | null => {
    if (candidates.length === 0) return null;
    if (candidates.length === 1) return candidates[0];
    return [...candidates].sort((a, b) => {
      const aItemRank = a.itemCode === propItem ? 0 : 1;
      const bItemRank = b.itemCode === propItem ? 0 : 1;
      if (aItemRank !== bItemRank) return aItemRank - bItemRank;
      return Math.abs(a.bastNo - propNoNum) - Math.abs(b.bastNo - propNoNum);
    })[0];
  };

  if (pass === 'nik') {
    const cleanPropNik = (propRow.nik || '').replace(/\D/g, '');
    if (cleanPropNik.length !== 16) return null;
    const nikMatches = unusedSlots.filter(
      (s) => s.nik.replace(/\D/g, '') === cleanPropNik
    );
    return pickBest(nikMatches);
  }

  if (pass === 'exact_same_item' || pass === 'exact_any') {
    const pool =
      pass === 'exact_same_item'
        ? unusedSlots.filter((s) => s.itemCode === propItem)
        : unusedSlots;
    const strictMatches = pool.filter((s) => s.strictName === strictProp);
    if (strictMatches.length > 0) return pickBest(strictMatches);
    const alphaMatches = pool.filter((s) => s.alphaName === alphaProp);
    if (alphaMatches.length > 0) return pickBest(alphaMatches);
    return null;
  }

  // Pass fuzzy: hanya untuk sisa KPM yang belum cocok persis
  if (alphaProp.length >= 6) {
    let bestCandidate: IndexedBastSlot | null = null;
    let bestDist = Infinity;
    let bestItemMismatchRank = 2;
    let tie = false;

    for (const s of unusedSlots) {
      if (Math.abs(s.alphaName.length - alphaProp.length) > 2) continue;
      const dist = levenshteinDistance(alphaProp, s.alphaName);
      const maxAllowed = alphaProp.length >= 10 ? 2 : 1;
      if (dist <= maxAllowed) {
        const itemRank = s.itemCode === propItem ? 0 : 1;
        if (dist < bestDist || (dist === bestDist && itemRank < bestItemMismatchRank)) {
          bestDist = dist;
          bestItemMismatchRank = itemRank;
          bestCandidate = s;
          tie = false;
        } else if (dist === bestDist && itemRank === bestItemMismatchRank) {
          tie = true;
        }
      }
    }

    if (bestCandidate && !tie) {
      return bestCandidate;
    }

    // Fallback kemiripan token tinggi (>= 88) bila tidak ada kemiripan ambigu
    const highSimCandidates = unusedSlots
      .map((s) => ({
        slot: s,
        score: computeNameSimilarityScore(propRow.nama, s.nama),
      }))
      .filter((x) => x.score >= 88)
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        const aItem = a.slot.itemCode === propItem ? 0 : 1;
        const bItem = b.slot.itemCode === propItem ? 0 : 1;
        return aItem - bItem;
      });
    if (
      highSimCandidates.length === 1 ||
      (highSimCandidates.length > 1 && highSimCandidates[0].score > highSimCandidates[1].score)
    ) {
      return highSimCandidates[0].slot;
    }
  }

  return null;
}

export function buildProposalRowsFromDatabase(params: {
  proposal: ProposalRecord;
  records: KpmRecord[];
  allProposals: ProposalRecord[];
  items: ItemBantuan[];
  wilayahList: WilayahKabKota[];
  proposalSlotMap: ProposalSlotMap;
}): ProposalExtractedRow[] {
  const { proposal, records, allProposals, items, wilayahList, proposalSlotMap } = params;

  const proposalRecords = records.filter(
    (r) =>
      r.validasi === 'accepted' &&
      (r.proposalId
        ? r.proposalId === proposal.id
        : r.proposal === proposal.namaProposal && r.tahun === proposal.tahun)
  );

  const { state: slotState } = resolveProposalSlotStateForGroup(
    proposalSlotMap,
    proposal.id,
    proposal.namaProposal,
    proposal.tahun,
    allProposals
  );

  const ordered = proposalRecords
    .map((rec) => {
      const slotNumber = getKpmSlotNumberInProposal(
        rec,
        records,
        allProposals,
        items,
        wilayahList,
        proposalSlotMap
      );
      const absen = getAbsenSeq(rec.registerCode);
      const rank =
        slotState?.pinnedOrder?.indexOf(rec.id) !== undefined &&
        slotState.pinnedOrder.indexOf(rec.id) >= 0
          ? slotState.pinnedOrder.indexOf(rec.id)
          : 999999;
      return {
        rec,
        slotNumber: slotNumber ?? (absen < 999999 ? absen : 999999),
        rank,
      };
    })
    .sort((a, b) => {
      if (a.slotNumber !== b.slotNumber) return a.slotNumber - b.slotNumber;
      if (a.rank !== b.rank) return a.rank - b.rank;
      return (a.rec.nama || '').localeCompare(b.rec.nama || '', 'id');
    });

  return ordered.map(({ rec, slotNumber }, idx) => {
    const displayNo = slotNumber < 999999 ? pad2(slotNumber) : pad2(idx + 1);
    const rtRaw = (rec.rt || '').trim();
    const rwRaw = (rec.rw || '').trim();
    const rtRw =
      rtRaw || rwRaw
        ? `${rtRaw ? rtRaw.padStart(3, '0') : '-'} / ${rwRaw ? rwRaw.padStart(3, '0') : '-'}`
        : '';
    return {
      sourceKpmId: rec.id,
      no: displayNo,
      item: (rec.item || '').trim().toUpperCase(),
      nama: (rec.nama || '').trim().toUpperCase(),
      alamat: formatAlamatLengkap(rec.alamat || ''),
      rtRw,
      kelurahan: (rec.kelurahan || '').trim(),
      pengelola: (rec.pengelola || '').trim(),
      nik: (rec.nikKtp || '').replace(/\D/g, ''),
    };
  });
}

export function computeEffectiveProposalItemQuotas(params: {
  proposal: ProposalRecord;
  records: KpmRecord[];
  allProposals: ProposalRecord[];
  items: ItemBantuan[];
  wilayahList: WilayahKabKota[];
  proposalSlotMap: ProposalSlotMap;
  reportMeta?: ProposalReportMetaEntry;
}): {
  quotas: Record<string, number>;
  hasExplicitQuotas: boolean;
} {
  const { proposal, records, allProposals, items, wilayahList, proposalSlotMap, reportMeta } =
    params;

  const rawExplicit = reportMeta?.itemQuotas;
  const explicitQuotas: Record<string, number> = {};
  if (rawExplicit && typeof rawExplicit === 'object') {
    for (const [rawCode, rawVal] of Object.entries(rawExplicit)) {
      const code = rawCode.trim().toUpperCase();
      const num = Number(rawVal);
      if (code && Number.isFinite(num) && num >= 0) {
        explicitQuotas[code] = Math.round(num);
      }
    }
  }
  if (Object.keys(explicitQuotas).length > 0) {
    return {
      quotas: explicitQuotas,
      hasExplicitQuotas: true,
    };
  }

  const proposalRecords = records.filter(
    (r) =>
      r.validasi === 'accepted' &&
      (r.proposalId
        ? r.proposalId === proposal.id
        : r.proposal === proposal.namaProposal && r.tahun === proposal.tahun)
  );

  const { state: slotState } = resolveProposalSlotStateForGroup(
    proposalSlotMap,
    proposal.id,
    proposal.namaProposal,
    proposal.tahun,
    allProposals
  );

  const mergedSlots = buildMergedProposalSlots({
    groupRecords: proposalRecords,
    slotState,
    proposals: allProposals,
    catalog: items,
    wilayahList,
  });

  const computedQuotas: Record<string, number> = {};
  for (const rec of proposalRecords) {
    const code = (rec.item || '').trim().toUpperCase();
    if (code) {
      computedQuotas[code] = (computedQuotas[code] ?? 0) + 1;
    }
  }
  for (const slot of mergedSlots) {
    if (slot.kind !== 'empty') continue;
    const code = (slot.emptySlot.item || '').trim().toUpperCase();
    if (code) {
      computedQuotas[code] = (computedQuotas[code] ?? 0) + 1;
    }
  }

  return {
    quotas: computedQuotas,
    hasExplicitQuotas: false,
  };
}

export function reconcileProposalWithBast(params: {
  proposalRows: ProposalExtractedRow[];
  bastRows: BastExtractedRow[];
  proposalTitle: string;
  bastTitle: string;
  proposalSourceType: 'pdf' | 'database';
  catalog?: ItemBantuan[];
  tahun?: string;
  overrides?: TroubleshootingManualOverrides;
  proposalItemQuotas?: Record<string, number>;
  hasExplicitProposalQuotas?: boolean;
}): TroubleshootingReconcileResult {
  const {
    proposalRows,
    bastRows,
    proposalTitle,
    bastTitle,
    proposalSourceType,
    catalog = [],
    tahun: explicitTahun,
    overrides,
    proposalItemQuotas,
    hasExplicitProposalQuotas = false,
  } = params;

  const normalizedProposalQuotas: Record<string, number> = {};
  let hasAnyPassedProposalQuotas = false;
  if (proposalItemQuotas && typeof proposalItemQuotas === 'object') {
    for (const [rawCode, rawVal] of Object.entries(proposalItemQuotas)) {
      const code = rawCode.trim().toUpperCase();
      const num = Number(rawVal);
      if (code && Number.isFinite(num) && num >= 0) {
        normalizedProposalQuotas[code] = Math.round(num);
        hasAnyPassedProposalQuotas = true;
      }
    }
  }

  const targetYear =
    (explicitTahun || '').trim() ||
    detectYearFromText(proposalTitle) ||
    detectYearFromText(bastTitle);

  const placementStrategy: SlotPlacementStrategy =
    overrides?.placementStrategy || 'proposal_order';

  const sortedBast = [...bastRows]
    .filter((r) => Number.isFinite(Number(r.no)) && Number(r.no) > 0)
    .sort((a, b) => Number(a.no) - Number(b.no));

  const bastItemOverrides = overrides?.bastItemCodeOverrideByNo || {};

  const indexedBastSlots: IndexedBastSlot[] = sortedBast.map((row) => {
    const bastNo = Number(row.no);
    const manualCode = (bastItemOverrides[bastNo] || '').trim().toUpperCase();
    const cleanedBarangList = (row.barangList || []).map((b) => b.trim()).filter(Boolean);
    const detectedCode = mapBastBarangToItemCode(cleanedBarangList, catalog, targetYear);
    return {
      bastNo,
      itemCode: manualCode || detectedCode,
      nama: (row.nama || '').trim().toUpperCase(),
      nik: (row.nik || '').replace(/\s+/g, '').trim(),
      alamat: (row.alamat || '').replace(/\s+/g, ' ').trim(),
      barangList: cleanedBarangList,
      strictName: normalizeStrictName(row.nama || ''),
      alphaName: normalizeAlphaName(row.nama || ''),
    };
  });

  // Jika ada slot BAST dengan barangList kosong ATAU fragmen tunggal ambigu (mis. hanya "BLENDER"/"TERMOS"/"KOMPOR")
  // yang diapit oleh dua baris beritem sama persis dan kompatibel (mis. MSK - BLENDER - MSK), warisi kode item tetangganya.
  for (let i = 0; i < indexedBastSlots.length; i += 1) {
    const slot = indexedBastSlots[i];
    if (
      !bastItemOverrides[slot.bastNo] &&
      isAmbiguousSingleBastFragment(slot.barangList, slot.itemCode)
    ) {
      const prevCode = i > 0 ? indexedBastSlots[i - 1].itemCode : null;
      const nextCode = i < indexedBastSlots.length - 1 ? indexedBastSlots[i + 1].itemCode : null;
      if (
        prevCode &&
        nextCode &&
        prevCode === nextCode &&
        prevCode !== 'LAINNYA' &&
        isCompatibleAmbiguousNeighbor(slot.barangList, prevCode)
      ) {
        slot.itemCode = prevCode;
      }
    }
  }

  const bastSlotByNo = new Map<number, IndexedBastSlot>();
  const bastQuotaByItem = new Map<string, number>();
  const bastBarangSetByItem = new Map<string, Set<string>>();
  const bastBlocks: { itemCode: string; slots: IndexedBastSlot[] }[] = [];

  for (const slot of indexedBastSlots) {
    if (!bastSlotByNo.has(slot.bastNo)) {
      bastSlotByNo.set(slot.bastNo, slot);
    }
    bastQuotaByItem.set(slot.itemCode, (bastQuotaByItem.get(slot.itemCode) ?? 0) + 1);
    const barangSet = bastBarangSetByItem.get(slot.itemCode) ?? new Set<string>();
    for (const b of slot.barangList) {
      barangSet.add(formatTitleCaseItem(b));
    }
    bastBarangSetByItem.set(slot.itemCode, barangSet);

    const lastBlock = bastBlocks[bastBlocks.length - 1];
    if (lastBlock && lastBlock.itemCode === slot.itemCode) {
      lastBlock.slots.push(slot);
    } else {
      bastBlocks.push({ itemCode: slot.itemCode, slots: [slot] });
    }
  }

  // Deteksi anomali nomor urut & blok item pada dokumen BAST Dinas
  const formatBastRangeText = (startNo: number, endNo: number): string =>
    startNo === endNo ? `No. ${pad2(startNo)}` : `No. ${pad2(startNo)}–${pad2(endNo)}`;

  const sequenceAnomalies: BastSequenceAnomaly[] = [];
  const straySlotWarningMap = new Map<IndexedBastSlot, string>();
  const blockRangesByItem = new Map<string, string>();
  const anomalyItemSet = new Set<string>();

  // 1) Nomor urut ganda di BAST
  const slotsByBastNo = new Map<number, IndexedBastSlot[]>();
  for (const slot of indexedBastSlots) {
    const arr = slotsByBastNo.get(slot.bastNo) || [];
    arr.push(slot);
    slotsByBastNo.set(slot.bastNo, arr);
  }
  for (const [bastNo, dupSlots] of slotsByBastNo.entries()) {
    if (dupSlots.length <= 1) continue;
    const itemCodes = Array.from(new Set(dupSlots.map((s) => s.itemCode)));
    const primaryCode = itemCodes[0] || 'LAINNYA';
    const primaryItemName = getTroubleshootingItemName(primaryCode, catalog);
    const namesPreview = dupSlots
      .map((s) => `${s.nama || '-'} (${s.itemCode})`)
      .join(' & ');
    const reasonText = `Nomor urut No. ${pad2(bastNo)} tercatat ganda (${dupSlots.length} kali) di BAST Dinas: ${namesPreview}.`;
    dupSlots.forEach((s) => {
      straySlotWarningMap.set(s, reasonText);
      anomalyItemSet.add(s.itemCode);
    });
    sequenceAnomalies.push({
      id: `dup-${bastNo}`,
      type: 'duplicate_bast_no',
      severity: 'critical',
      kodeItem: primaryCode,
      namaItem: primaryItemName,
      title: `Nomor urut BAST No. ${pad2(bastNo)} tercatat ganda (${dupSlots.length} baris)`,
      message: reasonText,
      affectedBastNos: [bastNo],
    });
  }

  // 2) Nomor urut melompat / hilang di BAST
  if (indexedBastSlots.length > 0) {
    const uniqueNos = Array.from(new Set(indexedBastSlots.map((s) => s.bastNo))).sort((a, b) => a - b);
    const missingRanges: string[] = [];
    const missingSampleNos: number[] = [];
    if (uniqueNos[0] > 1) {
      missingRanges.push(formatBastRangeText(1, uniqueNos[0] - 1));
      for (let n = 1; n < uniqueNos[0]; n += 1) {
        if (missingSampleNos.length < 15) missingSampleNos.push(n);
      }
    }
    for (let i = 1; i < uniqueNos.length; i += 1) {
      const prev = uniqueNos[i - 1];
      const curr = uniqueNos[i];
      if (curr - prev > 1) {
        missingRanges.push(formatBastRangeText(prev + 1, curr - 1));
        for (let n = prev + 1; n < curr; n += 1) {
          if (missingSampleNos.length < 15) missingSampleNos.push(n);
        }
      }
    }
    if (missingRanges.length > 0) {
      sequenceAnomalies.push({
        id: `missing-${missingSampleNos.join('-') || 'seq'}`,
        type: 'missing_bast_no',
        severity: 'warning',
        kodeItem: 'UMUM',
        namaItem: 'Penomoran BAST',
        title: `Nomor urut BAST tidak berurutan / ada nomor terlewat (${missingRanges.join(', ')})`,
        message: `Ditemukan celah penomoran pada dokumen BAST Dinas: ${missingRanges.join(
          ', '
        )} tidak ada di daftar BAST. Pastikan bukan baris KPM yang terhapus/terpotong.`,
        affectedBastNos: missingSampleNos,
      });
    }
  }

  // 3) Blok item terpisah / terselip di antara blok item lain (contoh: OV di tengah tumpukan KPR)
  interface RawBlockSegment extends BastSequenceSegment {
    slots: IndexedBastSlot[];
  }
  const rawSegmentsByItem = new Map<string, RawBlockSegment[]>();
  bastBlocks.forEach((block, blockIndex) => {
    const startNo = block.slots[0].bastNo;
    const endNo = block.slots[block.slots.length - 1].bastNo;
    const prevItemCode = blockIndex > 0 ? bastBlocks[blockIndex - 1].itemCode : null;
    const nextItemCode =
      blockIndex < bastBlocks.length - 1 ? bastBlocks[blockIndex + 1].itemCode : null;
    const isSandwiched = Boolean(prevItemCode && nextItemCode && prevItemCode === nextItemCode);
    const seg: RawBlockSegment = {
      blockIndex,
      startNo,
      endNo,
      count: block.slots.length,
      isPrimary: false,
      isSandwiched,
      prevItemCode,
      nextItemCode,
      sampleRows: block.slots.slice(0, 3).map((s) => ({ bastNo: s.bastNo, nama: s.nama || '-' })),
      slots: block.slots,
    };
    const list = rawSegmentsByItem.get(block.itemCode) || [];
    list.push(seg);
    rawSegmentsByItem.set(block.itemCode, list);
  });

  // Tentukan blok utama per item (ukuran terbesar; seri -> blok paling awal)
  for (const [, segs] of rawSegmentsByItem.entries()) {
    let primaryIdx = 0;
    for (let i = 1; i < segs.length; i += 1) {
      if (segs[i].count > segs[primaryIdx].count) {
        primaryIdx = i;
      }
    }
    segs[primaryIdx].isPrimary = true;
  }

  // Kumpulkan item yang terselip untuk menjelaskan penyebab blok yang terpecah
  const sandwichedBlockByGapKey = new Map<number, string>();
  bastBlocks.forEach((block, idx) => {
    if (idx > 0 && idx < bastBlocks.length - 1) {
      const prevCode = bastBlocks[idx - 1].itemCode;
      const nextCode = bastBlocks[idx + 1].itemCode;
      if (prevCode === nextCode) {
        const range = formatBastRangeText(
          block.slots[0].bastNo,
          block.slots[block.slots.length - 1].bastNo
        );
        sandwichedBlockByGapKey.set(idx - 1, `${block.itemCode} pada ${range}`);
      }
    }
  });

  for (const [code, segs] of rawSegmentsByItem.entries()) {
    const rangeListText = segs
      .map((s) => formatBastRangeText(s.startNo, s.endNo))
      .join(' & ');
    blockRangesByItem.set(code, rangeListText);

    if (segs.length <= 1) continue;

    anomalyItemSet.add(code);
    const itemName = getTroubleshootingItemName(code, catalog, targetYear);
    const primarySeg = segs.find((s) => s.isPrimary) || segs[0];
    const straySegs = segs.filter((s) => !s.isPrimary);

    // Cek apakah item ini terpecah murni karena ada item lain terselip di tengahnya
    const interruptingNotes: string[] = [];
    for (let i = 0; i < segs.length - 1; i += 1) {
      const note = sandwichedBlockByGapKey.get(segs[i].blockIndex);
      if (note) interruptingNotes.push(note);
    }
    const isBrokenBySandwichedOther =
      interruptingNotes.length > 0 && straySegs.every((s) => !s.isSandwiched);

    if (isBrokenBySandwichedOther) {
      const firstResumeNo = straySegs[0]?.startNo ?? primarySeg.endNo + 1;
      const segSummaries = segs
        .map((s) => `${formatBastRangeText(s.startNo, s.endNo)} (${s.count} unit)`)
        .join(' dan ');
      sequenceAnomalies.push({
        id: `split-broken-${code}`,
        type: 'split_item_block',
        severity: 'warning',
        kodeItem: code,
        namaItem: itemName,
        title: `Blok item ${code} (${itemName}) terpecah menjadi ${segs.length} bagian`,
        message: `Urutan item ${code} (${itemName}) terpotong menjadi ${segSummaries} karena di tengahnya terdapat ${interruptingNotes.join(
          ', '
        )}.`,
        affectedBastNos: [firstResumeNo],
        segments: segs.map(({ slots: _slots, ...rest }) => rest),
      });
    } else {
      const primaryRangeText = formatBastRangeText(primarySeg.startNo, primarySeg.endNo);
      const strayDescParts = straySegs.map((s) => {
        const rangeText = formatBastRangeText(s.startNo, s.endNo);
        const namesText = s.sampleRows
          .map((r) => r.nama)
          .filter(Boolean)
          .join(', ');
        const moreText = s.count > s.sampleRows.length ? ` +${s.count - s.sampleRows.length} lainnya` : '';
        return `${rangeText}${namesText ? ` (${namesText}${moreText})` : ''}`;
      });

      const sandwichedSeg = straySegs.find((s) => s.isSandwiched);
      const neighborCode = sandwichedSeg?.prevItemCode || null;
      const neighborBlocks = neighborCode ? rawSegmentsByItem.get(neighborCode) || [] : [];
      const neighborRangesText = neighborBlocks
        .map((nb) => formatBastRangeText(nb.startNo, nb.endNo))
        .join(' & ');

      const contextSuffix = neighborCode
        ? ` dan berada di tengah tumpukan item ${neighborCode} (${getTroubleshootingItemName(
            neighborCode,
            catalog
          )}${neighborRangesText ? `: ${neighborRangesText}` : ''})`
        : ' dan tidak menyatu dalam satu blok berurutan di dokumen BAST';

      const fullMessage = `Sepertinya ada kekeliruan nomor urut pada item ${code} (${itemName}): ${strayDescParts.join(
        ', '
      )} terpisah dari blok utama ${code} (${primaryRangeText})${contextSuffix}.`;

      const affectedNos: number[] = [];
      for (const stray of straySegs) {
        const singleRange = formatBastRangeText(stray.startNo, stray.endNo);
        const slotReason = neighborCode
          ? `Kekeliruan No. Urut BAST: ${singleRange} item ${code} (${itemName}) terselip di antara blok item ${neighborCode} (${neighborRangesText}), terpisah dari blok utama ${code} (${primaryRangeText}).`
          : `Kekeliruan No. Urut BAST: ${singleRange} item ${code} (${itemName}) terpisah dari blok utama ${code} (${primaryRangeText}).`;
        for (const sl of stray.slots) {
          affectedNos.push(sl.bastNo);
          if (!straySlotWarningMap.has(sl)) {
            straySlotWarningMap.set(sl, slotReason);
          }
        }
      }

      sequenceAnomalies.push({
        id: `split-stray-${code}`,
        type: 'split_item_block',
        severity: 'critical',
        kodeItem: code,
        namaItem: itemName,
        title: `Sepertinya ada kekeliruan nomor urut pada item ${code} (${itemName})`,
        message: fullMessage,
        affectedBastNos: affectedNos,
        surroundingItemCode: neighborCode,
        segments: segs.map(({ slots: _slots, ...rest }) => rest),
      });
    }
  }

  sequenceAnomalies.sort((a, b) => {
    const sevRank = (s: BastSequenceAnomaly['severity']) => (s === 'critical' ? 0 : 1);
    if (sevRank(a.severity) !== sevRank(b.severity)) {
      return sevRank(a.severity) - sevRank(b.severity);
    }
    const aNo = a.affectedBastNos[0] ?? 9999;
    const bNo = b.affectedBastNos[0] ?? 9999;
    return aNo - bNo;
  });

  // Kelompokkan KPM Proposal menurut kode item ASLI-nya (Aturan 2: DILARANG mengubah item usulan)
  const cleanProposalRows: CleanProposalRow[] = proposalRows
    .map((r, idx) => ({
      ...r,
      item: (r.item || '').trim().toUpperCase(),
      nama: (r.nama || '').trim().toUpperCase(),
      pengelola: (r.pengelola || '').trim(),
      kelurahan: (r.kelurahan || '').trim(),
      alamat: (r.alamat || '').trim(),
      rtRw: (r.rtRw || '').trim(),
      no: String(r.no || '').trim(),
      rowKey: getProposalRowKey(r, idx),
    }))
    .filter((r) => Boolean(r.nama && r.item));

  const proposalQueueByItem = new Map<string, CleanProposalRow[]>();
  const proposalTotalByItem = new Map<string, number>();
  const proposalItemOrder: string[] = [];

  for (const row of cleanProposalRows) {
    const code = row.item;
    if (!proposalQueueByItem.has(code)) {
      proposalQueueByItem.set(code, []);
      proposalItemOrder.push(code);
    }
    proposalQueueByItem.get(code)!.push(row);
    proposalTotalByItem.set(code, (proposalTotalByItem.get(code) ?? 0) + 1);
  }

  // Pre-match Proposal KPM ke slot BAST:
  // 1) Terapkan link manual terlebih dahulu (untuk kasus typo / beda ejaan nama)
  const matchedBastByPropRow = new Map<CleanProposalRow, IndexedBastSlot | null>();
  const manuallyLinkedRowKeys = new Set<string>();
  const usedBastSlotMap = new Map<IndexedBastSlot, boolean>();

  const manualLinks = overrides?.manualBastLinkByRowKey || {};
  for (const row of cleanProposalRows) {
    const targetBastNo = manualLinks[row.rowKey];
    if (typeof targetBastNo === 'number' && bastSlotByNo.has(targetBastNo)) {
      const slot = bastSlotByNo.get(targetBastNo)!;
      if (!usedBastSlotMap.get(slot)) {
        matchedBastByPropRow.set(row, slot);
        usedBastSlotMap.set(slot, true);
        manuallyLinkedRowKeys.add(row.rowKey);
      }
    }
  }

  // 2) Auto-match sisa KPM Proposal ke slot BAST secara bertahap agar pencocokan eksak 1-lawan-1 lebih prioritas
  const matchPasses: BastMatchPass[] = ['nik', 'exact_same_item', 'exact_any', 'fuzzy'];
  for (const pass of matchPasses) {
    for (const row of cleanProposalRows) {
      if (matchedBastByPropRow.has(row)) continue;
      const match = findMatchingBastSlot(row, indexedBastSlots, usedBastSlotMap, pass);
      if (match) {
        matchedBastByPropRow.set(row, match);
        usedBastSlotMap.set(match, true);
      }
    }
  }
  for (const row of cleanProposalRows) {
    if (!matchedBastByPropRow.has(row)) {
      matchedBastByPropRow.set(row, null);
    }
  }

  // Tentukan KPM yang MASUK vs DIKELUARKAN per kode item (mendukung pilihan manual admin!)
  // Urutkan kode item mengikuti hirarki resmi item pada tahun terkait (getItemHierarchyRank)
  const quotaOnlyCodes = Object.entries(normalizedProposalQuotas)
    .filter(([, val]) => val > 0)
    .map(([code]) => code);
  const orderedItemCodes = Array.from(
    new Set([...bastBlocks.map((b) => b.itemCode), ...proposalItemOrder, ...quotaOnlyCodes])
  ).sort((a, b) => {
    if (a === 'LAINNYA' && b !== 'LAINNYA') return 1;
    if (b === 'LAINNYA' && a !== 'LAINNYA') return -1;
    const rankA = getItemHierarchyRank(a, targetYear, catalog);
    const rankB = getItemHierarchyRank(b, targetYear, catalog);
    if (rankA !== rankB) return rankA - rankB;
    return a.localeCompare(b, 'id');
  });

  const includedQueueByItem = new Map<string, CleanProposalRow[]>();
  const excludedQueueByItem = new Map<string, CleanProposalRow[]>();
  const manualExcludedKeysSetByItem = new Map<string, Set<string>>();
  const overQuotaGroups: OverQuotaItemGroup[] = [];

  for (const code of orderedItemCodes) {
    const queue = proposalQueueByItem.get(code) || [];
    const kuotaBast = bastQuotaByItem.get(code) ?? 0;
    const excessCount = Math.max(0, queue.length - kuotaBast);

    if (excessCount === 0) {
      includedQueueByItem.set(code, [...queue]);
      excludedQueueByItem.set(code, []);
      continue;
    }

    const rawManualKeys = overrides?.excludedRowKeysByItem?.[code] || [];
    const validRowKeySet = new Set(queue.map((r) => r.rowKey));
    const chosenExcludedKeys: string[] = [];

    for (const k of rawManualKeys) {
      if (validRowKeySet.has(k) && !chosenExcludedKeys.includes(k) && chosenExcludedKeys.length < excessCount) {
        chosenExcludedKeys.push(k);
      }
    }

    const manualSet = new Set(chosenExcludedKeys);
    manualExcludedKeysSetByItem.set(code, manualSet);

    // Jika pilihan manual lebih sedikit dari kelebihan kuota, lengkapi otomatis dari urutan terbawah
    const finalExcludedSet = new Set(chosenExcludedKeys);
    if (finalExcludedSet.size < excessCount) {
      for (let i = queue.length - 1; i >= 0 && finalExcludedSet.size < excessCount; i -= 1) {
        finalExcludedSet.add(queue[i].rowKey);
      }
    }

    const included: CleanProposalRow[] = [];
    const excluded: CleanProposalRow[] = [];
    for (const row of queue) {
      if (finalExcludedSet.has(row.rowKey)) {
        excluded.push(row);
      } else {
        included.push(row);
      }
    }

    includedQueueByItem.set(code, included);
    excludedQueueByItem.set(code, excluded);

    overQuotaGroups.push({
      kodeItem: code,
      namaItem: getTroubleshootingItemName(code, catalog, targetYear),
      kuotaBast,
      usulanKpm: queue.length,
      excessCount,
      candidates: queue.map((row) => {
        const matchedBast = matchedBastByPropRow.get(row) || null;
        return {
          rowKey: row.rowKey,
          sourceKpmId: row.sourceKpmId,
          noAsalProposal: row.no || '-',
          kodeItem: code,
          nama: row.nama,
          alamat: formatProposalAddressFull(row) || '-',
          pengelola: row.pengelola || '-',
          matchedBastNo: matchedBast?.bastNo ?? null,
          matchedBastItemCode: matchedBast?.itemCode ?? null,
          isExcluded: finalExcludedSet.has(row.rowKey),
          isManuallySelected: manualSet.has(row.rowKey),
        };
      }),
    });
  }

  // Terapkan urutan kustom (hasil tombol ↑/↓ per item) jika ada
  for (const code of orderedItemCodes) {
    const customOrder = overrides?.orderedIncludedKeysByItem?.[code];
    const inc = includedQueueByItem.get(code);
    if (!customOrder || customOrder.length === 0 || !inc || inc.length <= 1) continue;
    const rankMap = new Map<string, number>();
    customOrder.forEach((k, idx) => rankMap.set(k, idx));
    const reordered = [...inc].sort((a, b) => {
      const ra = rankMap.has(a.rowKey) ? rankMap.get(a.rowKey)! : 999999;
      const rb = rankMap.has(b.rowKey) ? rankMap.get(b.rowKey)! : 999999;
      return ra - rb;
    });
    includedQueueByItem.set(code, reordered);
  }

  // Siapkan assignment per slot BAST berdasarkan strategi penempatan
  // Strategi 1 ('proposal_order'): isi berurutan dari atas blok, kosong di akhir blok
  // Strategi 2 ('preserve_bast_number'): KPM yg sudah punya No. BAST di item tsb tetap di nomornya, sisanya isi celah kosong
  const assignedPropByBastSlot = new Map<IndexedBastSlot, CleanProposalRow | null>();
  const consumedCountByItem = new Map<string, number>();

  // Kelompokkan seluruh slot BAST per itemCode
  const allSlotsByItem = new Map<string, IndexedBastSlot[]>();
  for (const slot of indexedBastSlots) {
    const list = allSlotsByItem.get(slot.itemCode) || [];
    list.push(slot);
    allSlotsByItem.set(slot.itemCode, list);
  }

  for (const [code, slots] of allSlotsByItem.entries()) {
    const inc = includedQueueByItem.get(code) || [];
    const hasCustomOrderForItem = Boolean(overrides?.orderedIncludedKeysByItem?.[code]?.length);

    if (placementStrategy === 'preserve_bast_number' && !hasCustomOrderForItem) {
      const slotByNoInItem = new Map<number, IndexedBastSlot>();
      for (const s of slots) {
        if (!slotByNoInItem.has(s.bastNo)) slotByNoInItem.set(s.bastNo, s);
      }
      const claimedSlots = new Set<IndexedBastSlot>();
      const unpinned: CleanProposalRow[] = [];

      // Pass 1: pin KPM ke nomor BAST aslinya jika slot tsb bagian dari blok item ini
      for (const row of inc) {
        const matched = matchedBastByPropRow.get(row) || null;
        const targetSlot = matched ? slotByNoInItem.get(matched.bastNo) : undefined;
        if (targetSlot && !claimedSlots.has(targetSlot)) {
          assignedPropByBastSlot.set(targetSlot, row);
          claimedSlots.add(targetSlot);
        } else {
          unpinned.push(row);
        }
      }

      // Pass 2: isi slot tersisa secara berurutan
      let cursor = 0;
      for (const slot of slots) {
        if (claimedSlots.has(slot)) continue;
        const nextRow = cursor < unpinned.length ? unpinned[cursor] : null;
        if (nextRow) {
          cursor += 1;
          assignedPropByBastSlot.set(slot, nextRow);
        } else {
          assignedPropByBastSlot.set(slot, null);
        }
      }
      consumedCountByItem.set(code, Math.min(inc.length, slots.length));
    } else {
      // Strategi 'proposal_order' (atau saat urutan kustom item diterapkan)
      let cursor = 0;
      for (const slot of slots) {
        const nextRow = cursor < inc.length ? inc[cursor] : null;
        if (nextRow) {
          cursor += 1;
          assignedPropByBastSlot.set(slot, nextRow);
        } else {
          assignedPropByBastSlot.set(slot, null);
        }
      }
      consumedCountByItem.set(code, cursor);
    }
  }

  // Susun Tabel Utama (Bagian 1) mengikuti urutan blok BAST
  // Detail KPM (nama, NIK, alamat, pengelola) SELALU diambil murni dari Proposal (tidak mengambil detail dari BAST).
  const mainRows: ReconciledMainRow[] = [];

  let unchangedCount = 0;
  let shiftedCount = 0;
  let newInProposalCount = 0;
  let filledFromBastCount = 0;
  let emptyCount = 0;
  const filledEmptySlotMap = overrides?.filledEmptySlotByBastNo || {};

  for (const block of bastBlocks) {
    const code = block.itemCode;
    const totalPropForItem = proposalTotalByItem.get(code) ?? 0;
    const totalBastForItem = bastQuotaByItem.get(code) ?? 0;
    const itemName = getTroubleshootingItemName(code, catalog, targetYear);

    for (const slot of block.slots) {
      const propKpm = assignedPropByBastSlot.get(slot) || null;
      const sequenceWarningReason = straySlotWarningMap.get(slot) || null;
      const hasSequenceWarning = Boolean(sequenceWarningReason);

      if (propKpm) {
        const matchedBast = matchedBastByPropRow.get(propKpm) || null;
        const resolvedNik = (propKpm.nik || '').replace(/\D/g, '') || '-';
        const resolvedAlamat = formatProposalAddressFull(propKpm) || '-';
        const resolvedPengelola = propKpm.pengelola || '-';
        const newNo = slot.bastNo;
        const isManuallyLinked = manuallyLinkedRowKeys.has(propKpm.rowKey);

        let status: ReconciledRowStatus;
        let keterangan: string;

        if (matchedBast) {
          const bastOrigName = getTroubleshootingItemName(matchedBast.itemCode, catalog);
          const linkSuffix = isManuallyLinked ? ' [Dicocokkan manual]' : '';
          if (newNo === matchedBast.bastNo && code === matchedBast.itemCode) {
            status = 'unchanged';
            unchangedCount += 1;
            keterangan = `Tetap pada No. Urut ${pad2(newNo)} dengan item ${code} (${itemName}) — sesuai BAST dan Proposal.${linkSuffix}`;
          } else {
            status = 'shifted';
            shiftedCount += 1;
            keterangan = `Di BAST awal tercatat pada No. Urut ${pad2(matchedBast.bastNo)} dengan item ${matchedBast.itemCode} (${bastOrigName}); bergeser menjadi No. Urut ${pad2(newNo)} dengan item ${code} (${itemName}) sesuai usulan Proposal.${linkSuffix}`;
          }
        } else {
          status = 'new_in_proposal';
          newInProposalCount += 1;
          keterangan = `Tidak tercatat di BAST awal (KPM usulan pada No. Asal Proposal ${propKpm.no || '-'}); ditempatkan pada No. Urut ${pad2(newNo)} dengan item ${code} (${itemName}) sesuai usulan Proposal.`;
        }

        if (sequenceWarningReason) {
          keterangan = `${keterangan} [${sequenceWarningReason}]`;
        }

        mainRows.push({
          rowKey: propKpm.rowKey,
          sourceKpmId: propKpm.sourceKpmId,
          noUrut: newNo,
          noUrutText: pad2(newNo),
          kodeItem: code,
          namaItem: itemName,
          nama: propKpm.nama,
          nik: resolvedNik,
          isManuallyLinked,
          alamat: resolvedAlamat,
          pengelola: resolvedPengelola,
          isEmpty: false,
          status,
          bastOriginalNo: matchedBast?.bastNo ?? null,
          bastOriginalItemCode: matchedBast?.itemCode ?? null,
          proposalOriginalNo: propKpm.no || null,
          keterangan,
          hasSequenceWarning,
          sequenceWarningReason,
          rawBastBarangText: slot.barangList.join(', '),
          isBastItemOverridden: Boolean(bastItemOverrides[slot.bastNo]),
        });
      } else {
        const chosenBastNo = filledEmptySlotMap[slot.bastNo];
        const chosenBastSlot =
          typeof chosenBastNo === 'number' ? bastSlotByNo.get(chosenBastNo) : undefined;

        if (chosenBastSlot && !usedBastSlotMap.get(chosenBastSlot)) {
          usedBastSlotMap.set(chosenBastSlot, true);
          filledFromBastCount += 1;
          consumedCountByItem.set(code, (consumedCountByItem.get(code) ?? 0) + 1);
          const bastOrigName = getTroubleshootingItemName(chosenBastSlot.itemCode, catalog);
          const baseFilledNote = `Input baru dari Nama BAST Tanpa Pasangan (BAST No. ${pad2(chosenBastSlot.bastNo)} · ${chosenBastSlot.itemCode} - ${bastOrigName}); mengisi Baris Kosong No. Urut ${pad2(slot.bastNo)} (${code} - ${itemName}).`;
          mainRows.push({
            rowKey: `bast-fill:${chosenBastSlot.bastNo}`,
            noUrut: slot.bastNo,
            noUrutText: pad2(slot.bastNo),
            kodeItem: code,
            namaItem: itemName,
            nama: chosenBastSlot.nama || '-',
            nik: (chosenBastSlot.nik || '').replace(/\D/g, '') || '-',
            alamat: chosenBastSlot.alamat || '-',
            pengelola: '-',
            isEmpty: false,
            isFilledFromBast: true,
            filledFromBastNo: chosenBastSlot.bastNo,
            status: 'filled_from_bast',
            bastOriginalNo: chosenBastSlot.bastNo,
            bastOriginalItemCode: chosenBastSlot.itemCode,
            proposalOriginalNo: null,
            keterangan: sequenceWarningReason
              ? `${baseFilledNote} [${sequenceWarningReason}]`
              : baseFilledNote,
            hasSequenceWarning,
            sequenceWarningReason,
            rawBastBarangText: slot.barangList.join(', '),
            isBastItemOverridden: Boolean(bastItemOverrides[slot.bastNo]),
          });
        } else {
          emptyCount += 1;
          const baseKeterangan = `BARIS KOSONG (Sisa kuota BAST item ${code} - ${itemName} belum terisi; usulan Proposal ${totalPropForItem} KPM dari kuota ${totalBastForItem} unit).`;
          mainRows.push({
            noUrut: slot.bastNo,
            noUrutText: pad2(slot.bastNo),
            kodeItem: code,
            namaItem: itemName,
            nama: '-',
            nik: '-',
            alamat: '-',
            pengelola: '-',
            isEmpty: true,
            status: 'empty_slot',
            bastOriginalNo: null,
            bastOriginalItemCode: null,
            proposalOriginalNo: null,
            keterangan: sequenceWarningReason
              ? `${baseKeterangan} [${sequenceWarningReason}]`
              : baseKeterangan,
            hasSequenceWarning,
            sequenceWarningReason,
            rawBastBarangText: slot.barangList.join(', '),
            isBastItemOverridden: Boolean(bastItemOverrides[slot.bastNo]),
          });
        }
      }
    }
  }

  // Susun Tabel Terpisah Bagian 2 (KPM Over Limit) sesuai pilihan manual / default
  const excludedRows: ReconciledExcludedRow[] = [];
  for (const code of orderedItemCodes) {
    const excludedForItem = excludedQueueByItem.get(code) || [];
    const manualSet = manualExcludedKeysSetByItem.get(code) || new Set<string>();
    const totalPropForItem = proposalTotalByItem.get(code) ?? 0;
    const totalBastForItem = bastQuotaByItem.get(code) ?? 0;
    const itemName = getTroubleshootingItemName(code, catalog, targetYear);

    for (const propKpm of excludedForItem) {
      const matchedBast = matchedBastByPropRow.get(propKpm) || null;
      const resolvedAlamat = formatProposalAddressFull(propKpm) || '-';
      const isManuallySelected = manualSet.has(propKpm.rowKey);
      const nextIdx = excludedRows.length + 1;
      excludedRows.push({
        rowKey: propKpm.rowKey,
        sourceKpmId: propKpm.sourceKpmId,
        no: nextIdx,
        noText: pad2(nextIdx),
        noAsalProposal: propKpm.no || '-',
        kodeItem: code,
        namaItem: itemName,
        nama: propKpm.nama,
        alamat: resolvedAlamat,
        pengelola: propKpm.pengelola || '-',
        matchedBastNo: matchedBast?.bastNo ?? null,
        matchedBastItemCode: matchedBast?.itemCode ?? null,
        isManuallySelected,
        keterangan: `${
          isManuallySelected ? 'Dipilih manual oleh admin untuk dikeluarkan' : 'Dikeluarkan dari daftar utama'
        } karena melebihi limit/kuota item ${code} (${itemName}) yang tersedia di BAST (Usulan Proposal: ${totalPropForItem} KPM, Kuota BAST: ${totalBastForItem} Unit).`,
      });
    }
  }

  // Audit Nama di BAST yang Tidak Terpasang di Proposal (potensi dihapus / typo ejaan)
  const unmatchedProposalRows = cleanProposalRows.filter((r) => !matchedBastByPropRow.get(r));
  const unmatchedBastRows: UnmatchedBastRow[] = indexedBastSlots
    .filter((slot) => !usedBastSlotMap.get(slot))
    .map((slot) => {
      let bestRow: CleanProposalRow | null = null;
      let bestScore = 0;

      for (const propRow of unmatchedProposalRows) {
        const score = computeNameSimilarityScore(slot.nama, propRow.nama);
        if (score > bestScore) {
          bestScore = score;
          bestRow = propRow;
        }
      }

      const hasSuggestion = Boolean(bestRow && bestScore >= 45);
      return {
        bastNo: slot.bastNo,
        bastNoText: pad2(slot.bastNo),
        kodeItem: slot.itemCode,
        namaItem: getTroubleshootingItemName(slot.itemCode, catalog),
        nama: slot.nama || '-',
        nik: slot.nik || '-',
        alamat: slot.alamat || '-',
        suggestedProposalRowKey: hasSuggestion ? bestRow!.rowKey : null,
        suggestedProposalName: hasSuggestion ? bestRow!.nama : null,
        suggestedProposalItem: hasSuggestion ? bestRow!.item : null,
        suggestedSimilarityScore: hasSuggestion ? bestScore : 0,
      };
    });

  // Rekap Dampak per Pengelola
  const pengelolaMap = new Map<string, PengelolaImpactRow>();
  const excludedKeySet = new Set(excludedRows.map((r) => r.rowKey).filter(Boolean) as string[]);

  for (const row of cleanProposalRows) {
    const label = row.pengelola && row.pengelola !== '-' ? row.pengelola : 'Tanpa Pengelola';
    const existing = pengelolaMap.get(label) || {
      pengelola: label,
      usulan: 0,
      masuk: 0,
      dikeluarkan: 0,
    };
    existing.usulan += 1;
    if (excludedKeySet.has(row.rowKey)) {
      existing.dikeluarkan += 1;
    } else {
      existing.masuk += 1;
    }
    pengelolaMap.set(label, existing);
  }

  const pengelolaImpacts = Array.from(pengelolaMap.values()).sort((a, b) => {
    if (b.dikeluarkan !== a.dikeluarkan) return b.dikeluarkan - a.dikeluarkan;
    if (b.usulan !== a.usulan) return b.usulan - a.usulan;
    return a.pengelola.localeCompare(b.pengelola, 'id');
  });

  // Bagian 3: Satu Tabel Rekapitulasi Perbandingan Kuota Item (BAST vs Proposal)
  const itemComparisons: ReconciledItemComparison[] = orderedItemCodes.map((code) => {
    const kuotaBast = bastQuotaByItem.get(code) ?? 0;
    const usulanKpm = proposalTotalByItem.get(code) ?? 0;
    const kuotaProposal =
      proposalSourceType === 'database' && (hasExplicitProposalQuotas || hasAnyPassedProposalQuotas)
        ? (normalizedProposalQuotas[code] ?? 0)
        : usulanKpm;
    const selisihKuotaProposalVsBast = kuotaProposal - kuotaBast;
    const terisi = consumedCountByItem.get(code) ?? 0;
    const barisKosong = Math.max(0, kuotaBast - terisi);
    const dikeluarkan = (excludedQueueByItem.get(code) || []).length;

    const detectedItems = Array.from(bastBarangSetByItem.get(code) || []);
    const rincianBarangBast =
      detectedItems.length > 0
        ? detectedItems.join(', ')
        : TROUBLESHOOTING_ITEM_META[code]?.defaultBastDescription ||
          getTroubleshootingItemName(code, catalog, targetYear);

    return {
      kodeItem: code,
      namaItem: getTroubleshootingItemName(code, catalog, targetYear),
      rincianBarangBast,
      kuotaProposal,
      kuotaBast,
      selisihKuotaProposalVsBast,
      usulanKpm,
      terisi,
      barisKosong,
      dikeluarkan,
      hasSequenceAnomaly: anomalyItemSet.has(code),
      blockRangesText: blockRangesByItem.get(code) || undefined,
    };
  });

  const quotaDiscrepancies: ProposalQuotaDiscrepancyItem[] =
    proposalSourceType === 'database'
      ? itemComparisons
          .filter((ic) => ic.kodeItem !== 'LAINNYA' && ic.kuotaProposal !== ic.kuotaBast)
          .map((ic) => ({
            kodeItem: ic.kodeItem,
            namaItem: ic.namaItem,
            kuotaProposal: ic.kuotaProposal,
            kuotaBast: ic.kuotaBast,
            diff: ic.selisihKuotaProposalVsBast,
          }))
      : [];

  const recommendedBastItemQuotas: Record<string, number> = {};
  for (const ic of itemComparisons) {
    const code = (ic.kodeItem || '').trim().toUpperCase();
    if (code && code !== 'LAINNYA' && ic.kuotaBast > 0) {
      recommendedBastItemQuotas[code] = ic.kuotaBast;
    }
  }

  const totals = {
    kuotaProposal: itemComparisons.reduce((s, r) => s + r.kuotaProposal, 0),
    kuotaBast: indexedBastSlots.length,
    usulanKpm: cleanProposalRows.length,
    terisi: itemComparisons.reduce((s, r) => s + r.terisi, 0),
    barisKosong: emptyCount,
    dikeluarkan: excludedRows.length,
    unchangedCount,
    shiftedCount,
    newInProposalCount,
    filledFromBastCount,
  };

  let matchedBastCount = 0;
  matchedBastByPropRow.forEach((slot) => {
    if (slot) matchedBastCount += 1;
  });
  const totalProposalCount = cleanProposalRows.length;
  const totalBastCount = indexedBastSlots.length;
  const proposalMatchPercentage =
    totalProposalCount > 0 ? Math.round((matchedBastCount / totalProposalCount) * 100) : 0;
  const bastMatchPercentage =
    totalBastCount > 0 ? Math.round((matchedBastCount / totalBastCount) * 100) : 0;
  const effectiveMatchPercentage =
    totalProposalCount > 0 && totalBastCount > 0
      ? Math.round((matchedBastCount / Math.max(totalProposalCount, totalBastCount)) * 100)
      : proposalMatchPercentage;
  const isMismatch =
    totalProposalCount === 0 ||
    totalBastCount === 0 ||
    proposalMatchPercentage < 50 ||
    (totalBastCount > totalProposalCount * 1.8 && bastMatchPercentage < 50);

  const matchMetrics: TroubleshootingMatchMetrics = {
    totalProposalCount,
    totalBastCount,
    matchedBastCount,
    proposalMatchPercentage,
    bastMatchPercentage,
    effectiveMatchPercentage,
    isMismatch,
  };

  const hasProposalPengelolaData = cleanProposalRows.some(
    (r) => Boolean(r.pengelola && r.pengelola !== '-')
  );

  return {
    proposalTitle: proposalTitle.trim() || 'Daftar KPM Proposal',
    bastTitle: bastTitle.trim() || 'Dokumen BAST Dinas',
    proposalSourceType,
    generatedAt: new Date().toISOString(),
    placementStrategy,
    hasExplicitProposalQuotas,
    mainRows,
    excludedRows,
    itemComparisons,
    quotaDiscrepancies,
    recommendedBastItemQuotas,
    overQuotaGroups,
    unmatchedBastRows,
    pengelolaImpacts,
    sequenceAnomalies,
    totals,
    matchMetrics,
    hasProposalPengelolaData,
  };
}

/**
 * Menyusun ringkasan teks siap kirim ke grup WhatsApp koordinasi tim / Pengelola.
 */
export function buildWhatsAppReconcileSummary(result: TroubleshootingReconcileResult): string {
  const lines: string[] = [];
  lines.push(`*LAPORAN REKONSILIASI PROPOSAL vs BAST DINAS*`);
  lines.push(`Proposal: ${result.proposalTitle}`);
  lines.push(`BAST Dinas: ${result.bastTitle}`);
  if (result.sequenceAnomalies.length > 0) {
    lines.push('');
    lines.push(`*PERINGATAN KEKELIRUAN NOMOR URUT BAST (${result.sequenceAnomalies.length}):*`);
    result.sequenceAnomalies.forEach((anom, idx) => {
      lines.push(`${idx + 1}. ${anom.message}`);
    });
  }
  lines.push('');
  lines.push(`*Ringkasan Kuota:*`);
  lines.push(`• Kuota BAST: ${result.totals.kuotaBast} unit`);
  lines.push(`• Usulan Proposal: ${result.totals.usulanKpm} KPM`);
  lines.push(
    `• Terisi (Masuk): ${result.totals.terisi} KPM (${result.totals.unchangedCount} tetap, ${result.totals.shiftedCount} bergeser, ${result.totals.newInProposalCount} usulan baru${
      result.totals.filledFromBastCount > 0
        ? `, ${result.totals.filledFromBastCount} input baru dari BAST`
        : ''
    })`
  );
  lines.push(`• Baris Kosong: ${result.totals.barisKosong} slot`);
  lines.push(`• Dikeluarkan (Over Kuota): ${result.totals.dikeluarkan} KPM`);

  const emptyRows = result.mainRows.filter((r) => r.isEmpty);
  if (emptyRows.length > 0) {
    lines.push('');
    lines.push(`*Slot Kosong Tersedia (${emptyRows.length}):*`);
    emptyRows.forEach((r) => {
      lines.push(`- No. ${r.noUrutText} · ${r.kodeItem} (${r.namaItem})`);
    });
  }

  if (result.excludedRows.length > 0) {
    lines.push('');
    lines.push(`*KPM Dikeluarkan / Over Kuota (${result.excludedRows.length}):*`);
    result.excludedRows.forEach((r, i) => {
      const peng = r.pengelola && r.pengelola !== '-' ? ` · Pengelola: ${r.pengelola}` : '';
      lines.push(`${i + 1}. ${r.nama} (${r.kodeItem}, No. Asal ${r.noAsalProposal})${peng}`);
    });
  }

  if (result.unmatchedBastRows.length > 0) {
    lines.push('');
    lines.push(`*Nama di BAST Belum Terpasang di Proposal (${result.unmatchedBastRows.length}):*`);
    result.unmatchedBastRows.slice(0, 12).forEach((u) => {
      lines.push(`- BAST No. ${u.bastNoText} (${u.kodeItem}): ${u.nama}`);
    });
    if (result.unmatchedBastRows.length > 12) {
      lines.push(`...dan ${result.unmatchedBastRows.length - 12} nama lainnya.`);
    }
  }

  return lines.join('\n');
}
