import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { FileOpener } from '@capawesome-team/capacitor-file-opener';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  ItemBantuan,
  KpmRecord,
  ProposalRecord,
  ProposalSlotMap,
  WilayahKabKota,
} from '../types/kpm';
import { extractProposalPdfData } from '../services/troubleshootingPdfExtractor';
import {
  buildMergedProposalSlots,
  resolveProposalSlotStateForGroup,
} from './imageProcessor';
import {
  ExcludeParseResult,
  VerifiedBansosRow,
  normalizeDesilValue,
  normalizeName,
  normalizeNik,
  replaceCyrillicHomoglyphs,
} from './excludeDetector';

export type CrossCheckStatus =
  | 'JUDOL_TERSELIP'
  | 'EXCLUDE_TERSELIP'
  | 'SUSPECT_TERSELIP'
  | 'AMAN_TERVERIFIKASI'
  | 'BELUM_ADA_DI_FILE_VERIFIKASI';

export type MatchTier = 'EXACT_NIK' | 'SUSPECT_NAME_TYPO_NIK' | 'NONE';

export interface ProposalAuditCandidate {
  rowKey: string;
  sourceType: 'database' | 'file';
  kpmId?: string;
  proposalId?: string;
  proposalName: string;
  tahun: string;
  validasi?: 'pending' | 'accepted' | 'rejected';
  noUrutProposal: number | null;
  noUrutText: string;
  nama: string;
  namaNormalized: string;
  nik: string;
  item: string;
  alamat: string;
  kelurahan: string;
  kecamatan: string;
  desil: string;
  pengelola: string;
  catatan: string;
}

export interface CrossCheckAuditRow {
  rowKey: string;
  proposalKpm: ProposalAuditCandidate;
  status: CrossCheckStatus;
  matchTier: MatchTier;
  matchedVerifiedRow: VerifiedBansosRow | null;
  nikEditDistance: number | null;
  nameSimilarityScore: number | null;
  reasonDetail: string;
}

export interface CrossCheckAuditSummary {
  totalProposalKpms: number;
  judolTerselip: number;
  excludeTerselip: number;
  suspectTerselip: number;
  amanTerverifikasi: number;
  belumAdaDiFileVerifikasi: number;
  excludeNotInProposalCount: number;
  judolNotInProposalCount: number;
}

export interface CrossCheckAuditResult {
  proposalTitle: string;
  proposalSourceType: 'database' | 'file';
  targetProposalId: string | 'ALL_ACTIVE';
  verificationResult: ExcludeParseResult;
  auditRows: CrossCheckAuditRow[];
  excludeNotInProposal: VerifiedBansosRow[];
  summary: CrossCheckAuditSummary;
}

export const CROSS_CHECK_STATUS_META: Record<
  CrossCheckStatus,
  { label: string; shortLabel: string; priority: number }
> = {
  JUDOL_TERSELIP: {
    label: 'JUDOL TERSELIP',
    shortLabel: 'Judol Terselip',
    priority: 1,
  },
  EXCLUDE_TERSELIP: {
    label: 'EXCLUDE TERSELIP',
    shortLabel: 'Exclude Terselip',
    priority: 2,
  },
  SUSPECT_TERSELIP: {
    label: 'SUSPECT (CEK TYPO NIK)',
    shortLabel: 'Suspect Typo NIK',
    priority: 3,
  },
  AMAN_TERVERIFIKASI: {
    label: 'AMAN TERVERIFIKASI',
    shortLabel: 'Aman Bersih',
    priority: 4,
  },
  BELUM_ADA_DI_FILE_VERIFIKASI: {
    label: 'BELUM ADA DI BERKAS DINAS',
    shortLabel: 'Belum Dicek Dinas',
    priority: 5,
  },
};

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);

  for (let j = 0; j <= b.length; j += 1) prev[j] = j;

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    const chA = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j += 1) {
      const cost = chA === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j];
  }
  return prev[b.length];
}

export function computeNameSimilarity(nameA: string, nameB: string): number {
  const normA = normalizeName(nameA);
  const normB = normalizeName(nameB);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;

  // Bandingkan juga tanpa spasi untuk menangani kasus seperti NURKARTINAWATI vs NUR KARTINAWATI
  const compactA = normA.replace(/\s+/g, '');
  const compactB = normB.replace(/\s+/g, '');
  if (compactA === compactB) return 0.98;

  const maxLen = Math.max(normA.length, normB.length);
  const levSim = 1 - levenshteinDistance(normA, normB) / maxLen;
  const compactLevSim =
    1 - levenshteinDistance(compactA, compactB) / Math.max(compactA.length, compactB.length);

  const tokensA = new Set(normA.split(' ').filter(Boolean));
  const tokensB = new Set(normB.split(' ').filter(Boolean));
  let inter = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) inter += 1;
  }
  const union = new Set([...tokensA, ...tokensB]).size;
  const jaccard = union > 0 ? inter / union : 0;

  return Math.max(levSim, compactLevSim, jaccard * 0.95);
}

function hasAddressOrKelurahanOverlap(
  cand: ProposalAuditCandidate,
  ver: VerifiedBansosRow
): boolean {
  const stopWords = new Set(['JALAN', 'GG', 'GANG', 'JL', 'NO', 'RT', 'RW', 'KEL', 'KELURAHAN', 'KEC', 'KECAMATAN', 'PONTIANAK', 'BARAT', 'KOTA']);
  const tokensA = replaceCyrillicHomoglyphs(`${cand.alamat} ${cand.kelurahan}`)
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 4 && !stopWords.has(t));
  const textB = replaceCyrillicHomoglyphs(ver.alamat)
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ');

  if (tokensA.length === 0 || !textB) return false;
  let hits = 0;
  for (const t of new Set(tokensA)) {
    if (new RegExp(`\\b${t}\\b`).test(textB)) {
      hits += 1;
    }
  }
  return hits >= 1;
}

export function buildProposalCandidatesFromMasdeta(params: {
  records: KpmRecord[];
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  wilayahList: WilayahKabKota[];
  proposalSlotMap?: ProposalSlotMap;
  targetProposalId: string | 'ALL_ACTIVE';
  onlyAccepted?: boolean;
}): {
  proposalTitle: string;
  candidates: ProposalAuditCandidate[];
} {
  const {
    records,
    proposals,
    items,
    wilayahList,
    proposalSlotMap = {},
    targetProposalId,
    onlyAccepted = true,
  } = params;

  const targetProposals =
    targetProposalId === 'ALL_ACTIVE'
      ? [...proposals].sort(
          (a, b) =>
            b.tahun.localeCompare(a.tahun, 'id') ||
            a.namaProposal.localeCompare(b.namaProposal, 'id')
        )
      : proposals.filter((p) => p.id === targetProposalId);

  const candidates: ProposalAuditCandidate[] = [];

  for (const prop of targetProposals) {
    const propRecords = records.filter((r) => {
      if (onlyAccepted && r.validasi !== 'accepted') return false;
      if (r.proposalId) return r.proposalId === prop.id;
      return (
        r.proposal.trim().toLowerCase() === prop.namaProposal.trim().toLowerCase() &&
        r.tahun === prop.tahun
      );
    });

    if (propRecords.length === 0) continue;

    // Hitung slot number untuk KPM accepted
    const acceptedRecs = propRecords.filter((r) => r.validasi === 'accepted');
    const slotById = new Map<string, number>();
    if (acceptedRecs.length > 0) {
      const { state: slotState } = resolveProposalSlotStateForGroup(
        proposalSlotMap,
        prop.id,
        prop.namaProposal,
        prop.tahun,
        proposals
      );
      const merged = buildMergedProposalSlots({
        groupRecords: acceptedRecs,
        slotState,
        proposals,
        catalog: items,
        wilayahList,
      });
      for (const entry of merged) {
        if (entry.kind === 'kpm') {
          slotById.set(entry.record.id, entry.slotNumber);
        }
      }
    }

    const sortedRecs = [...propRecords].sort((a, b) => {
      const sA = slotById.get(a.id) ?? 999999;
      const sB = slotById.get(b.id) ?? 999999;
      if (sA !== sB) return sA - sB;
      return a.nama.localeCompare(b.nama, 'id');
    });

    for (const rec of sortedRecs) {
      const slotNo = slotById.get(rec.id) ?? null;
      const nik = normalizeNik(rec.nikKtp);
      candidates.push({
        rowKey: `db:${rec.id}`,
        sourceType: 'database',
        kpmId: rec.id,
        proposalId: prop.id,
        proposalName: prop.namaProposal,
        tahun: prop.tahun || rec.tahun || '',
        validasi: rec.validasi,
        noUrutProposal: slotNo,
        noUrutText: slotNo ? String(slotNo).padStart(2, '0') : '-',
        nama: (rec.nama || '').trim().toUpperCase(),
        namaNormalized: normalizeName(rec.nama),
        nik,
        item: (rec.item || '').trim().toUpperCase(),
        alamat: (rec.alamat || '').trim().toUpperCase(),
        kelurahan: (rec.kelurahan || '').trim(),
        kecamatan: (rec.kecamatan || prop.kecamatan || '').trim(),
        desil: normalizeDesilValue(rec.dtsen),
        pengelola: (rec.pengelola || '').trim(),
        catatan: (rec.catatan || '').trim(),
      });
    }
  }

  const proposalTitle =
    targetProposalId === 'ALL_ACTIVE'
      ? `Semua Proposal Aktif (${targetProposals.length} Proposal)`
      : targetProposals[0]
        ? `${targetProposals[0].namaProposal} (${targetProposals[0].tahun})`
        : 'Proposal MASDETA';

  return { proposalTitle, candidates };
}

function readCellText(sheet: XLSX.WorkSheet, r: number, c: number): string {
  const addr = XLSX.utils.encode_cell({ r, c });
  const cell = sheet[addr];
  if (!cell) return '';
  if (cell.t === 'n' && typeof cell.v === 'number') {
    if (Math.abs(cell.v) >= 1e11) return Math.round(cell.v).toString();
    return String(cell.v);
  }
  if (typeof cell.w === 'string' && cell.w.trim() && !/[eE][+-]\d+$/.test(cell.w.trim())) {
    return cell.w.trim();
  }
  return String(cell.v ?? '').trim();
}

export async function parseProposalUploadFile(file: File): Promise<{
  proposalTitle: string;
  candidates: ProposalAuditCandidate[];
}> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
    const parsed = await extractProposalPdfData(file);
    const candidates: ProposalAuditCandidate[] = parsed.rows.map((r, idx) => {
      const noDigits = String(r.no || '').replace(/\D+/g, '');
      const noNum = noDigits ? Number(noDigits) : idx + 1;
      return {
        rowKey: `file-pdf:${idx}-${noNum}`,
        sourceType: 'file',
        proposalName: parsed.documentTitle || file.name.replace(/\.pdf$/i, ''),
        tahun: '',
        noUrutProposal: noNum,
        noUrutText: String(noNum).padStart(2, '0'),
        nama: (r.nama || '').trim().toUpperCase(),
        namaNormalized: normalizeName(r.nama),
        nik: normalizeNik(r.nik || ''),
        item: (r.item || '').trim().toUpperCase(),
        alamat: (r.alamat || '').trim().toUpperCase(),
        kelurahan: (r.kelurahan || '').trim(),
        kecamatan: '',
        desil: '',
        pengelola: (r.pengelola || '').trim(),
        catatan: '',
      };
    });
    return {
      proposalTitle: parsed.documentTitle || file.name.replace(/\.pdf$/i, ''),
      candidates,
    };
  }

  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const wb = XLSX.read(bytes, { type: 'array', raw: false });
    const firstSheet = wb.SheetNames[0];
    if (!firstSheet) throw new Error(`File "${file.name}" tidak memiliki sheet.`);
    const sheet = wb.Sheets[firstSheet];
    const ref = sheet['!ref'];
    if (!ref) throw new Error(`Sheet pada "${file.name}" kosong.`);
    const dec = XLSX.utils.decode_range(ref);

    let headerRow = -1;
    let colNo = -1;
    let colNama = -1;
    let colNik = -1;
    let colItem = -1;
    let colAlamat = -1;
    let colKel = -1;
    let colDesil = -1;
    let colPengelola = -1;
    const titleParts: string[] = [];

    for (let r = dec.s.r; r <= Math.min(dec.e.r, dec.s.r + 20); r += 1) {
      const cells: string[] = [];
      for (let c = dec.s.c; c <= dec.e.c; c += 1) {
        cells.push(readCellText(sheet, r, c));
      }
      const upper = cells.map((s) =>
        replaceCyrillicHomoglyphs(s).toUpperCase().replace(/\s+/g, ' ').trim()
      );
      const idxNama = upper.findIndex((s) => s === 'NAMA' || s.startsWith('NAMA '));
      const idxNik = upper.findIndex((s) => s === 'NIK' || s.includes('NIK'));
      if (idxNama >= 0) {
        headerRow = r;
        const idxNo = upper.findIndex((s) => s === 'NO' || s === 'NO.' || s === 'NOMOR');
        colNo = idxNo >= 0 ? dec.s.c + idxNo : -1;
        colNama = dec.s.c + idxNama;
        colNik = idxNik >= 0 ? dec.s.c + idxNik : -1;
        const idxItem = upper.findIndex((s) => s === 'ITEM' || s.includes('KODE ITEM') || s === 'BANTUAN');
        colItem = idxItem >= 0 ? dec.s.c + idxItem : -1;
        const idxAlamat = upper.findIndex((s) => s.includes('ALAMAT'));
        colAlamat = idxAlamat >= 0 ? dec.s.c + idxAlamat : -1;
        const idxKel = upper.findIndex((s) => s.includes('KELURAHAN') || s.includes('DESA'));
        colKel = idxKel >= 0 ? dec.s.c + idxKel : -1;
        const idxDesil = upper.findIndex((s) => s.includes('DESIL'));
        colDesil = idxDesil >= 0 ? dec.s.c + idxDesil : -1;
        const idxPeng = upper.findIndex((s) => s.includes('PENGELOLA'));
        colPengelola = idxPeng >= 0 ? dec.s.c + idxPeng : -1;
        break;
      } else {
        const nonEmpty = cells.filter(Boolean).join(' ').trim();
        if (nonEmpty) titleParts.push(nonEmpty);
      }
    }

    if (headerRow < 0 || colNama < 0) {
      throw new Error(`Kolom NAMA tidak ditemukan pada file Proposal "${file.name}".`);
    }

    const propTitle = titleParts[0] || file.name.replace(/\.(xlsx|xls|csv)$/i, '');
    const candidates: ProposalAuditCandidate[] = [];
    for (let r = headerRow + 1; r <= dec.e.r; r += 1) {
      const nama = readCellText(sheet, r, colNama).trim().toUpperCase();
      const nik = colNik >= 0 ? normalizeNik(readCellText(sheet, r, colNik)) : '';
      if (!nama && !nik) continue;
      if (/^(TOTAL|JUMLAH)\b/i.test(nama) && !nik) continue;

      const rawNo = colNo >= 0 ? readCellText(sheet, r, colNo).replace(/\D+/g, '') : '';
      const noNum = rawNo ? Number(rawNo) : candidates.length + 1;

      candidates.push({
        rowKey: `file-xls:${r}`,
        sourceType: 'file',
        proposalName: propTitle,
        tahun: '',
        noUrutProposal: noNum,
        noUrutText: String(noNum).padStart(2, '0'),
        nama,
        namaNormalized: normalizeName(nama),
        nik,
        item: colItem >= 0 ? readCellText(sheet, r, colItem).trim().toUpperCase() : '',
        alamat: colAlamat >= 0 ? readCellText(sheet, r, colAlamat).trim().toUpperCase() : '',
        kelurahan: colKel >= 0 ? readCellText(sheet, r, colKel).trim() : '',
        kecamatan: '',
        desil: colDesil >= 0 ? normalizeDesilValue(readCellText(sheet, r, colDesil)) : '',
        pengelola: colPengelola >= 0 ? readCellText(sheet, r, colPengelola).trim() : '',
        catatan: '',
      });
    }

    if (candidates.length === 0) {
      throw new Error(`Tidak ditemukan data KPM pada file Proposal "${file.name}".`);
    }

    return { proposalTitle: propTitle, candidates };
  }

  throw new Error(`Format file Proposal "${file.name}" harus PDF atau Excel (.xlsx/.xls/.csv).`);
}

function getCategorySeverityRank(cat: VerifiedBansosRow['category']): number {
  switch (cat) {
    case 'EXCLUDE_JUDOL':
      return 1;
    case 'EXCLUDE_LAINNYA':
      return 2;
    case 'ANOMALI_DATA':
      return 3;
    case 'AKTIF_BANSOS':
      return 4;
    case 'KOSONG':
      return 5;
  }
}

export function crossCheckProposalAgainstExclude(params: {
  proposalTitle: string;
  proposalSourceType: 'database' | 'file';
  targetProposalId: string | 'ALL_ACTIVE';
  candidates: ProposalAuditCandidate[];
  verificationResult: ExcludeParseResult;
}): CrossCheckAuditResult {
  const {
    proposalTitle,
    proposalSourceType,
    targetProposalId,
    candidates,
    verificationResult,
  } = params;

  const verifiedRows = verificationResult.rows;

  // Indeks NIK 16-digit dari Berkas Dinas (prioritaskan kategori paling berat bila NIK ganda)
  const verifiedByNik = new Map<string, VerifiedBansosRow>();
  for (const v of verifiedRows) {
    if (v.nik.length === 16) {
      const prev = verifiedByNik.get(v.nik);
      if (!prev || getCategorySeverityRank(v.category) < getCategorySeverityRank(prev.category)) {
        verifiedByNik.set(v.nik, v);
      }
    }
  }

  const matchedVerifiedRowIndices = new Set<number>();

  // Kandidat suspect: baris EXCLUDE_JUDOL, EXCLUDE_LAINNYA, dan ANOMALI_DATA yang punya nama valid
  const suspectPool = verifiedRows.filter(
    (v) =>
      v.category === 'EXCLUDE_JUDOL' ||
      v.category === 'EXCLUDE_LAINNYA' ||
      v.category === 'ANOMALI_DATA'
  );

  const auditRows: CrossCheckAuditRow[] = candidates.map((cand) => {
    // TIER 1: EXACT 16-DIGIT NIK
    if (cand.nik.length === 16) {
      const exactMatch = verifiedByNik.get(cand.nik);
      if (exactMatch) {
        matchedVerifiedRowIndices.add(exactMatch.rowIndex);
        // Catat semua baris file verifikasi dengan NIK sama agar excludedNotInProposal bersih
        for (const v of verifiedRows) {
          if (v.nik === cand.nik) matchedVerifiedRowIndices.add(v.rowIndex);
        }

        if (exactMatch.category === 'EXCLUDE_JUDOL') {
          return {
            rowKey: cand.rowKey,
            proposalKpm: cand,
            status: 'JUDOL_TERSELIP',
            matchTier: 'EXACT_NIK',
            matchedVerifiedRow: exactMatch,
            nikEditDistance: 0,
            nameSimilarityScore: computeNameSimilarity(cand.nama, exactMatch.nama),
            reasonDetail: `NIK cocok persis — ${exactMatch.rawKeterangan || exactMatch.excludeReason}`,
          };
        }

        if (exactMatch.category === 'EXCLUDE_LAINNYA') {
          return {
            rowKey: cand.rowKey,
            proposalKpm: cand,
            status: 'EXCLUDE_TERSELIP',
            matchTier: 'EXACT_NIK',
            matchedVerifiedRow: exactMatch,
            nikEditDistance: 0,
            nameSimilarityScore: computeNameSimilarity(cand.nama, exactMatch.nama),
            reasonDetail: `NIK cocok persis — ${exactMatch.excludeReason}${exactMatch.rawKeterangan ? ` (${exactMatch.rawKeterangan})` : ''}`,
          };
        }

        return {
          rowKey: cand.rowKey,
          proposalKpm: cand,
          status: 'AMAN_TERVERIFIKASI',
          matchTier: 'EXACT_NIK',
          matchedVerifiedRow: exactMatch,
          nikEditDistance: 0,
          nameSimilarityScore: computeNameSimilarity(cand.nama, exactMatch.nama),
          reasonDetail:
            exactMatch.category === 'ANOMALI_DATA'
              ? `NIK cocok (${exactMatch.anomalyNotes.join(', ')})`
              : exactMatch.rawKeterangan || 'Terverifikasi aman di berkas Dinas',
        };
      }
    }

    // TIER 2: SUSPECT_NAME_TYPO_NIK (hanya terhadap EXCLUDE_JUDOL / EXCLUDE_LAINNYA / ANOMALI_DATA)
    let bestSuspect: {
      row: VerifiedBansosRow;
      sim: number;
      nikDist: number | null;
      addrOverlap: boolean;
    } | null = null;

    for (const v of suspectPool) {
      const sim = computeNameSimilarity(cand.nama, v.nama);
      if (sim < 0.88) continue;

      const nikDist =
        cand.nik.length >= 14 && v.nik.length >= 14
          ? levenshteinDistance(cand.nik, v.nik)
          : null;
      const addrOverlap = hasAddressOrKelurahanOverlap(cand, v);

      const passesEvidence =
        (nikDist !== null && nikDist <= 2) ||
        ((cand.nik.length < 14 || v.nik.length < 14) && addrOverlap) ||
        (cand.namaNormalized === v.namaNormalized && addrOverlap);

      if (!passesEvidence) continue;

      if (
        !bestSuspect ||
        getCategorySeverityRank(v.category) < getCategorySeverityRank(bestSuspect.row.category) ||
        sim > bestSuspect.sim
      ) {
        bestSuspect = { row: v, sim, nikDist, addrOverlap };
      }
    }

    if (bestSuspect) {
      matchedVerifiedRowIndices.add(bestSuspect.row.rowIndex);
      const isJudol = bestSuspect.row.category === 'EXCLUDE_JUDOL';
      const distLabel =
        bestSuspect.nikDist !== null
          ? `beda ${bestSuspect.nikDist} digit NIK (${cand.nik} vs ${bestSuspect.row.nik})`
          : 'alamat/kelurahan cocok';
      return {
        rowKey: cand.rowKey,
        proposalKpm: cand,
        status: 'SUSPECT_TERSELIP',
        matchTier: 'SUSPECT_NAME_TYPO_NIK',
        matchedVerifiedRow: bestSuspect.row,
        nikEditDistance: bestSuspect.nikDist,
        nameSimilarityScore: Math.round(bestSuspect.sim * 100),
        reasonDetail: `Mirip ${Math.round(bestSuspect.sim * 100)}% & ${distLabel} — ${
          isJudol ? 'INDIKASI JUDOL' : bestSuspect.row.excludeReason
        }${bestSuspect.row.rawKeterangan ? ` (${bestSuspect.row.rawKeterangan})` : ''}`,
      };
    }

    return {
      rowKey: cand.rowKey,
      proposalKpm: cand,
      status: 'BELUM_ADA_DI_FILE_VERIFIKASI',
      matchTier: 'NONE',
      matchedVerifiedRow: null,
      nikEditDistance: null,
      nameSimilarityScore: null,
      reasonDetail: 'NIK dan nama tidak tercantum di berkas verifikasi Dinas yang diunggah',
    };
  });

  // Pin JUDOL_TERSELIP di paling atas, diikuti EXCLUDE_TERSELIP, SUSPECT_TERSELIP, AMAN, BELUM_ADA
  auditRows.sort((a, b) => {
    const pa = CROSS_CHECK_STATUS_META[a.status].priority;
    const pb = CROSS_CHECK_STATUS_META[b.status].priority;
    if (pa !== pb) return pa - pb;
    const propCmp = a.proposalKpm.proposalName.localeCompare(b.proposalKpm.proposalName, 'id');
    if (propCmp !== 0) return propCmp;
    const noA = a.proposalKpm.noUrutProposal ?? 999999;
    const noB = b.proposalKpm.noUrutProposal ?? 999999;
    return noA - noB;
  });

  const excludeNotInProposal = verifiedRows
    .filter(
      (v) =>
        (v.category === 'EXCLUDE_JUDOL' || v.category === 'EXCLUDE_LAINNYA') &&
        !matchedVerifiedRowIndices.has(v.rowIndex)
    )
    .sort((a, b) => getCategorySeverityRank(a.category) - getCategorySeverityRank(b.category) || a.rowIndex - b.rowIndex);

  let judolTerselip = 0;
  let excludeTerselip = 0;
  let suspectTerselip = 0;
  let amanTerverifikasi = 0;
  let belumAdaDiFileVerifikasi = 0;

  for (const r of auditRows) {
    switch (r.status) {
      case 'JUDOL_TERSELIP':
        judolTerselip += 1;
        break;
      case 'EXCLUDE_TERSELIP':
        excludeTerselip += 1;
        break;
      case 'SUSPECT_TERSELIP':
        suspectTerselip += 1;
        break;
      case 'AMAN_TERVERIFIKASI':
        amanTerverifikasi += 1;
        break;
      case 'BELUM_ADA_DI_FILE_VERIFIKASI':
        belumAdaDiFileVerifikasi += 1;
        break;
    }
  }

  return {
    proposalTitle,
    proposalSourceType,
    targetProposalId,
    verificationResult,
    auditRows,
    excludeNotInProposal,
    summary: {
      totalProposalKpms: auditRows.length,
      judolTerselip,
      excludeTerselip,
      suspectTerselip,
      amanTerverifikasi,
      belumAdaDiFileVerifikasi,
      excludeNotInProposalCount: excludeNotInProposal.length,
      judolNotInProposalCount: excludeNotInProposal.filter((r) => r.category === 'EXCLUDE_JUDOL').length,
    },
  };
}

// ======================== WHATSAPP SUMMARY, EXCEL (.xlsx) & PDF F4 PORTRAIT ========================

export function buildExcludeAuditWhatsAppSummary(params: {
  verificationResult: ExcludeParseResult;
  crossCheckResult: CrossCheckAuditResult | null;
}): string {
  const { verificationResult, crossCheckResult } = params;

  if (crossCheckResult) {
    const { summary, proposalTitle, auditRows } = crossCheckResult;
    const judolList = auditRows.filter((r) => r.status === 'JUDOL_TERSELIP');
    const excludeList = auditRows.filter((r) => r.status === 'EXCLUDE_TERSELIP');
    const suspectList = auditRows.filter((r) => r.status === 'SUSPECT_TERSELIP');

    const lines = [
      `*AUDIT SILANG EXCLUDE & JUDOL — MASDETA*`,
      `Target Proposal: ${proposalTitle}`,
      `Berkas Dinas: ${verificationResult.sourceFiles.join(', ')}`,
      `Total KPM Proposal: ${summary.totalProposalKpms}`,
      `• Judol Terselip: *${summary.judolTerselip} KPM*`,
      `• Exclude Lain Terselip: *${summary.excludeTerselip} KPM*`,
      `• Suspect Typo NIK: *${summary.suspectTerselip} KPM*`,
      `• Aman Terverifikasi: ${summary.amanTerverifikasi} KPM`,
      `• Exclude Aman Dicegah (tidak di proposal): ${summary.excludeNotInProposalCount} KPM`,
    ];

    if (judolList.length > 0) {
      lines.push('', `*DAFTAR JUDOL TERSELIP (${judolList.length} KPM):*`);
      judolList.forEach((r, idx) => {
        lines.push(
          `${idx + 1}. ${r.proposalKpm.nama} (${r.proposalKpm.nik || '-'}) · ${r.proposalKpm.proposalName} · No. ${r.proposalKpm.noUrutText} (${r.proposalKpm.item || '-'})`
        );
      });
    }
    if (excludeList.length > 0) {
      lines.push('', `*EXCLUDE LAIN TERSELIP (${excludeList.length} KPM):*`);
      excludeList.forEach((r, idx) => {
        lines.push(
          `${idx + 1}. ${r.proposalKpm.nama} (${r.proposalKpm.nik || '-'}) · ${r.proposalKpm.proposalName} · ${r.matchedVerifiedRow?.excludeReason || '-'}`
        );
      });
    }
    if (suspectList.length > 0) {
      lines.push('', `*PERLU CEK TYPO NIK (${suspectList.length} KPM):*`);
      suspectList.forEach((r, idx) => {
        lines.push(
          `${idx + 1}. ${r.proposalKpm.nama} (${r.proposalKpm.nik} vs ${r.matchedVerifiedRow?.nik || '-'}) · ${r.reasonDetail}`
        );
      });
    }
    return lines.join('\n');
  }

  const { summary, sourceFiles, rows } = verificationResult;
  const judolRows = rows.filter((r) => r.category === 'EXCLUDE_JUDOL');
  const otherRows = rows.filter((r) => r.category === 'EXCLUDE_LAINNYA');

  const lines = [
    `*VERIFIKASI BERKAS EXCLUDE DINAS — MASDETA*`,
    `File: ${sourceFiles.join(', ')}`,
    `Total Data: ${summary.total} KPM`,
    `• Judi Online: *${summary.judol} KPM*`,
    `• Exclude Lainnya: *${summary.excludeLainnya} KPM*`,
    `• Anomali Data: ${summary.anomaliData} KPM`,
    `• Aktif Bansos / Aman: ${summary.aktifBansos} KPM`,
  ];

  if (judolRows.length > 0) {
    lines.push('', `*TERDETEKSI JUDI ONLINE (${judolRows.length}):*`);
    judolRows.forEach((r) => {
      lines.push(`No.${r.noFile} ${r.nama} (${r.nik || '-'}) · Desil ${r.desil || '-'} — ${r.rawKeterangan}`);
    });
  }
  if (otherRows.length > 0) {
    lines.push('', `*EXCLUDE LAINNYA (${otherRows.length}):*`);
    otherRows.forEach((r) => {
      lines.push(`No.${r.noFile} ${r.nama} (${r.nik || '-'}) · ${r.excludeReason} — ${r.rawKeterangan}`);
    });
  }
  return lines.join('\n');
}

function sanitizeFileSlug(raw: string): string {
  return (raw || 'Audit_Exclude')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 48);
}

function forceNikTextColumns(ws: XLSX.WorkSheet, rowCount: number, colIndices: number[]): void {
  for (let r = 1; r <= rowCount; r += 1) {
    for (const c of colIndices) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr];
      if (!cell) continue;
      cell.t = 's';
      cell.v = String(cell.v ?? '');
      cell.z = '@';
    }
  }
}

async function saveOrOpenWorkbook(wb: XLSX.WorkBook, fileName: string): Promise<{ savedFileName: string; openedNative: boolean }> {
  const mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (!Capacitor.isNativePlatform()) {
    const ab = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
    const blob = new Blob([ab], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 15_000);
    return { savedFileName: fileName, openedNative: false };
  }

  const base64Data = XLSX.write(wb, { bookType: 'xlsx', type: 'base64' }) as string;
  const targets = [
    { directory: Directory.Documents, path: `MASDETA/${fileName}` },
    { directory: Directory.Cache, path: fileName },
  ];
  let writtenUri: string | null = null;
  for (const t of targets) {
    try {
      await Filesystem.writeFile({ path: t.path, data: base64Data, directory: t.directory, recursive: true });
      const uriRes = await Filesystem.getUri({ path: t.path, directory: t.directory });
      writtenUri = uriRes.uri;
      break;
    } catch {
      // try next
    }
  }
  if (!writtenUri) throw new Error('Gagal menyimpan file Excel (.xlsx).');
  await FileOpener.openFile({ path: writtenUri, mimeType });
  return { savedFileName: fileName, openedNative: true };
}

export async function exportExcludeAuditToXlsx(params: {
  verificationResult: ExcludeParseResult;
  crossCheckResult: CrossCheckAuditResult | null;
}): Promise<{ savedFileName: string; openedNative: boolean }> {
  const { verificationResult, crossCheckResult } = params;
  const wb = XLSX.utils.book_new();

  if (crossCheckResult) {
    const mapAuditRow = (r: CrossCheckAuditRow) => ({
      STATUS_AUDIT: CROSS_CHECK_STATUS_META[r.status].label,
      PROPOSAL: r.proposalKpm.proposalName,
      NO_URUT: r.proposalKpm.noUrutText,
      ITEM: r.proposalKpm.item || '-',
      NAMA_PROPOSAL: r.proposalKpm.nama,
      NIK_PROPOSAL: r.proposalKpm.nik || '-',
      DESIL_PROPOSAL: r.proposalKpm.desil || '-',
      PENGELOLA: r.proposalKpm.pengelola || '-',
      NAMA_FILE_DINAS: r.matchedVerifiedRow?.nama || '-',
      NIK_FILE_DINAS: r.matchedVerifiedRow?.nik || '-',
      DESIL_DINAS: r.matchedVerifiedRow?.desil || '-',
      KETERANGAN_ASLI_DINAS: r.matchedVerifiedRow?.rawKeterangan || '-',
      RINCIAN_TEMUAN: r.reasonDetail,
    });

    const leaks = crossCheckResult.auditRows.filter(
      (r) =>
        r.status === 'JUDOL_TERSELIP' ||
        r.status === 'EXCLUDE_TERSELIP' ||
        r.status === 'SUSPECT_TERSELIP'
    );

    const ws1 = XLSX.utils.json_to_sheet(
      leaks.length > 0 ? leaks.map(mapAuditRow) : [{ INFO: 'Tidak ditemukan kebocoran Judol atau Exclude di Proposal.' }]
    );
    if (leaks.length > 0) {
      forceNikTextColumns(ws1, leaks.length, [2, 5, 9]);
      ws1['!cols'] = [
        { wch: 24 },
        { wch: 28 },
        { wch: 9 },
        { wch: 10 },
        { wch: 26 },
        { wch: 20 },
        { wch: 12 },
        { wch: 18 },
        { wch: 26 },
        { wch: 20 },
        { wch: 12 },
        { wch: 38 },
        { wch: 44 },
      ];
    }
    XLSX.utils.book_append_sheet(wb, ws1, 'TEMUAN KEBOCORAN');

    const ws2 = XLSX.utils.json_to_sheet(crossCheckResult.auditRows.map(mapAuditRow));
    forceNikTextColumns(ws2, crossCheckResult.auditRows.length, [2, 5, 9]);
    ws2['!cols'] = [
      { wch: 26 },
      { wch: 28 },
      { wch: 9 },
      { wch: 10 },
      { wch: 26 },
      { wch: 20 },
      { wch: 12 },
      { wch: 18 },
      { wch: 26 },
      { wch: 20 },
      { wch: 12 },
      { wch: 38 },
      { wch: 44 },
    ];
    XLSX.utils.book_append_sheet(wb, ws2, 'REKAP LENGKAP AUDIT');

    const safeSlug = sanitizeFileSlug(crossCheckResult.proposalTitle);
    return saveOrOpenWorkbook(wb, `Audit_Exclude_${safeSlug}.xlsx`);
  }

  const mapStandaloneRow = (r: VerifiedBansosRow) => ({
    NO: r.noFile,
    NAMA: r.nama,
    NIK: r.nik || '-',
    ALAMAT: r.alamat || '-',
    DESIL: r.desil || '-',
    KATEGORI: r.category,
    ALASAN_STATUS: r.excludeReason,
    KETERANGAN_ASLI_DINAS: r.rawKeterangan || '-',
    CATATAN_ANOMALI: r.anomalyNotes.join('; ') || '-',
    FILE_SUMBER: r.sourceFile,
  });

  const riskRows = verificationResult.rows.filter(
    (r) => r.category === 'EXCLUDE_JUDOL' || r.category === 'EXCLUDE_LAINNYA'
  );
  const wsRisk = XLSX.utils.json_to_sheet(
    riskRows.length > 0 ? riskRows.map(mapStandaloneRow) : [{ INFO: 'Tidak ditemukan Judi Online atau Exclude.' }]
  );
  if (riskRows.length > 0) {
    forceNikTextColumns(wsRisk, riskRows.length, [0, 2]);
  }
  XLSX.utils.book_append_sheet(wb, wsRisk, 'TEMUAN EXCLUDE');

  const wsAll = XLSX.utils.json_to_sheet(verificationResult.rows.map(mapStandaloneRow));
  forceNikTextColumns(wsAll, verificationResult.rows.length, [0, 2]);
  XLSX.utils.book_append_sheet(wb, wsAll, 'SEMUA DATA');

  const safeSlug = sanitizeFileSlug(verificationResult.documentTitle);
  return saveOrOpenWorkbook(wb, `Verifikasi_Exclude_${safeSlug}.xlsx`);
}

async function saveOrOpenPdfDoc(doc: jsPDF, baseName: string): Promise<{ savedFileName: string; openedNative: boolean }> {
  const fileName = `${sanitizeFileSlug(baseName)}.pdf`;
  if (!Capacitor.isNativePlatform()) {
    doc.save(fileName);
    return { savedFileName: fileName, openedNative: false };
  }
  const dataUri = doc.output('datauristring');
  const base64Data = dataUri.split(',')[1] || '';
  const targets = [
    { directory: Directory.Documents, path: `MASDETA/${fileName}` },
    { directory: Directory.Cache, path: fileName },
  ];
  let writtenUri: string | null = null;
  for (const t of targets) {
    try {
      await Filesystem.writeFile({ path: t.path, data: base64Data, directory: t.directory, recursive: true });
      const uriRes = await Filesystem.getUri({ path: t.path, directory: t.directory });
      writtenUri = uriRes.uri;
      break;
    } catch {
      // next
    }
  }
  if (!writtenUri) throw new Error('Gagal menyimpan file PDF.');
  await FileOpener.openFile({ path: writtenUri, mimeType: 'application/pdf' });
  return { savedFileName: fileName, openedNative: true };
}

export async function exportExcludeAuditToPdf(params: {
  verificationResult: ExcludeParseResult;
  crossCheckResult: CrossCheckAuditResult | null;
  mode: 'findings_only' | 'full';
}): Promise<{ savedFileName: string; openedNative: boolean; count: number }> {
  const { verificationResult, crossCheckResult, mode } = params;

  // F4 Portrait (216mm x 330mm), latar putih bersih #FFFFFF
  const pageW = 216;
  const pageH = 330;
  const marginX = 12;
  const marginTop = 12;
  const marginBottom = 12;
  const usableW = pageW - marginX * 2; // 192 mm

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [pageW, pageH],
    compress: true,
  });

  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageW, pageH, 'F');

  if (crossCheckResult) {
    const rows =
      mode === 'findings_only'
        ? crossCheckResult.auditRows.filter(
            (r) =>
              r.status === 'JUDOL_TERSELIP' ||
              r.status === 'EXCLUDE_TERSELIP' ||
              r.status === 'SUSPECT_TERSELIP'
          )
        : crossCheckResult.auditRows;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      mode === 'findings_only'
        ? 'LAPORAN TEMUAN EXCLUDE & JUDI ONLINE TERSELIP'
        : 'LAPORAN LENGKAP AUDIT SILANG PROPOSAL',
      marginX,
      marginTop + 4
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    const { summary } = crossCheckResult;
    doc.text(
      `Proposal: ${crossCheckResult.proposalTitle}  |  Total: ${summary.totalProposalKpms} KPM  |  Judol Terselip: ${summary.judolTerselip}  |  Exclude: ${summary.excludeTerselip}  |  Suspect: ${summary.suspectTerselip}`,
      marginX,
      marginTop + 9.5,
      { maxWidth: usableW }
    );

    const body = rows.map((r, idx) => [
      String(idx + 1),
      r.proposalKpm.nama,
      r.proposalKpm.nik || '-',
      `${r.proposalKpm.proposalName}\nNo. ${r.proposalKpm.noUrutText} · ${r.proposalKpm.item || '-'}`,
      CROSS_CHECK_STATUS_META[r.status].shortLabel,
      r.matchedVerifiedRow?.rawKeterangan || r.reasonDetail || '-',
    ]);

    autoTable(doc, {
      startY: marginTop + 15,
      margin: { top: marginTop, right: marginX, bottom: marginBottom, left: marginX },
      tableWidth: usableW,
      head: [['NO', 'NAMA KPM', 'NIK', 'PROPOSAL / SLOT', 'STATUS AUDIT', 'KETERANGAN DINAS']],
      body: body.length > 0 ? body : [['-', 'Tidak ditemukan temuan kebocoran', '-', '-', 'AMAN', '-']],
      theme: 'grid',
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      styles: {
        font: 'helvetica',
        fontSize: 7.4,
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
        cellPadding: 1.8,
        valign: 'middle',
        fillColor: [255, 255, 255],
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        halign: 'center',
        fontSize: 7.5,
      },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 36, fontStyle: 'bold' },
        2: { cellWidth: 31, halign: 'center' },
        3: { cellWidth: 37 },
        4: { cellWidth: 28, halign: 'center', fontStyle: 'bold' },
        5: { cellWidth: usableW - (10 + 36 + 31 + 37 + 28) },
      },
      didParseCell: (hookData) => {
        if (hookData.section !== 'body') return;
        const row = rows[hookData.row.index];
        if (!row) return;
        if (row.status === 'JUDOL_TERSELIP') {
          hookData.cell.styles.fillColor = [254, 242, 242];
          if (hookData.column.index === 4) hookData.cell.styles.textColor = [185, 28, 28];
        } else if (row.status === 'EXCLUDE_TERSELIP') {
          hookData.cell.styles.fillColor = [255, 247, 237];
          if (hookData.column.index === 4) hookData.cell.styles.textColor = [194, 65, 12];
        } else if (row.status === 'SUSPECT_TERSELIP') {
          hookData.cell.styles.fillColor = [254, 252, 232];
          if (hookData.column.index === 4) hookData.cell.styles.textColor = [161, 98, 7];
        }
      },
    });

    const saved = await saveOrOpenPdfDoc(
      doc,
      `Audit_Exclude_${crossCheckResult.proposalTitle}_${mode === 'findings_only' ? 'Temuan' : 'Lengkap'}`
    );
    return { ...saved, count: rows.length };
  }

  const rows =
    mode === 'findings_only'
      ? verificationResult.rows.filter(
          (r) => r.category === 'EXCLUDE_JUDOL' || r.category === 'EXCLUDE_LAINNYA'
        )
      : verificationResult.rows;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    mode === 'findings_only'
      ? 'DAFTAR TEMUAN JUDI ONLINE & EXCLUDE DINAS'
      : 'REKAP LENGKAP VERIFIKASI BERKAS EXCLUDE DINAS',
    marginX,
    marginTop + 4
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  const { summary } = verificationResult;
  doc.text(
    `Sumber: ${verificationResult.sourceFiles.join(', ')}  |  Total: ${summary.total}  |  Judol: ${summary.judol}  |  Exclude Lain: ${summary.excludeLainnya}  |  Anomali: ${summary.anomaliData}`,
    marginX,
    marginTop + 9.5,
    { maxWidth: usableW }
  );

  const body = rows.map((r) => [
    r.noFile,
    r.nama,
    r.nik || '-',
    r.desil || '-',
    r.category === 'EXCLUDE_JUDOL'
      ? 'JUDOL'
      : r.category === 'EXCLUDE_LAINNYA'
        ? 'EXCLUDE'
        : r.category === 'ANOMALI_DATA'
          ? 'ANOMALI'
          : r.category === 'KOSONG'
            ? 'KOSONG'
            : 'AKTIF',
    r.rawKeterangan || r.anomalyNotes.join(', ') || '-',
  ]);

  autoTable(doc, {
    startY: marginTop + 15,
    margin: { top: marginTop, right: marginX, bottom: marginBottom, left: marginX },
    tableWidth: usableW,
    head: [['NO', 'NAMA', 'NIK', 'DESIL', 'STATUS', 'KETERANGAN DINAS']],
    body: body.length > 0 ? body : [['-', 'Tidak ditemukan temuan Judol/Exclude', '-', '-', 'AMAN', '-']],
    theme: 'grid',
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    styles: {
      font: 'helvetica',
      fontSize: 7.4,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      cellPadding: 1.8,
      valign: 'middle',
      fillColor: [255, 255, 255],
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
      fontSize: 7.5,
    },
    columnStyles: {
      0: { cellWidth: 11, halign: 'center' },
      1: { cellWidth: 42, fontStyle: 'bold' },
      2: { cellWidth: 32, halign: 'center' },
      3: { cellWidth: 13, halign: 'center' },
      4: { cellWidth: 23, halign: 'center', fontStyle: 'bold' },
      5: { cellWidth: usableW - (11 + 42 + 32 + 13 + 23) },
    },
    didParseCell: (hookData) => {
      if (hookData.section !== 'body') return;
      const row = rows[hookData.row.index];
      if (!row) return;
      if (row.category === 'EXCLUDE_JUDOL') {
        hookData.cell.styles.fillColor = [254, 242, 242];
        if (hookData.column.index === 4) hookData.cell.styles.textColor = [185, 28, 28];
      } else if (row.category === 'EXCLUDE_LAINNYA') {
        hookData.cell.styles.fillColor = [255, 247, 237];
        if (hookData.column.index === 4) hookData.cell.styles.textColor = [194, 65, 12];
      }
    },
  });

  const saved = await saveOrOpenPdfDoc(
    doc,
    `Verifikasi_Exclude_${verificationResult.documentTitle}_${mode === 'findings_only' ? 'Temuan' : 'Lengkap'}`
  );
  return { ...saved, count: rows.length };
}
