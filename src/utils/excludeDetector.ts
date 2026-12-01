import * as XLSX from 'xlsx';
import { loadPdfDocument, PdfjsModule } from './pdfJsLoader';

export type ExcludeStatusCategory =
  | 'EXCLUDE_JUDOL'
  | 'EXCLUDE_LAINNYA'
  | 'ANOMALI_DATA'
  | 'AKTIF_BANSOS'
  | 'KOSONG';

export interface VerifiedBansosRow {
  rowIndex: number;
  noFile: string;
  nama: string;
  namaNormalized: string;
  nik: string;
  nikRaw: string;
  alamat: string;
  desil: string;
  rawKeterangan: string;
  normalizedKeterangan: string;
  category: ExcludeStatusCategory;
  excludeReason: string;
  hasPbiAktif: boolean;
  hasPbiNonAktif: boolean;
  anomalyNotes: string[];
  sourceFile: string;
  pageNumber?: number;
}

export interface ExcludeParseSummary {
  total: number;
  judol: number;
  excludeLainnya: number;
  anomaliData: number;
  aktifBansos: number;
  kosong: number;
  duplicateNikCount: number;
}

export interface ExcludeParseResult {
  documentTitle: string;
  sourceFormat: 'excel' | 'pdf' | 'mixed';
  parseMethod: 'spreadsheet' | 'pdf_grid' | 'pdf_anchor' | 'mixed';
  sourceFiles: string[];
  totalPages: number;
  rows: VerifiedBansosRow[];
  summary: ExcludeParseSummary;
  warnings: string[];
}

export const EXCLUDE_STATUS_META: Record<
  ExcludeStatusCategory,
  { label: string; shortLabel: string; isRisk: boolean }
> = {
  EXCLUDE_JUDOL: {
    label: 'Judi Online',
    shortLabel: 'Judol',
    isRisk: true,
  },
  EXCLUDE_LAINNYA: {
    label: 'Exclude Lainnya',
    shortLabel: 'Exclude Lain',
    isRisk: true,
  },
  ANOMALI_DATA: {
    label: 'Anomali Data',
    shortLabel: 'Anomali',
    isRisk: false,
  },
  AKTIF_BANSOS: {
    label: 'Aktif Bansos / Aman',
    shortLabel: 'Aktif',
    isRisk: false,
  },
  KOSONG: {
    label: 'Keterangan Kosong',
    shortLabel: 'Kosong',
    isRisk: false,
  },
};

const CYRILLIC_HOMOGLYPH_MAP: Record<string, string> = {
  '\u0410': 'A', // А
  '\u0412': 'B', // В
  '\u0415': 'E', // Е
  '\u041A': 'K', // К
  '\u041C': 'M', // М
  '\u041D': 'H', // Н
  '\u041E': 'O', // О
  '\u0420': 'P', // Р
  '\u0421': 'C', // С
  '\u0422': 'T', // Т
  '\u0425': 'X', // Х
  '\u0405': 'S', // Ѕ
  '\u0406': 'I', // І
  '\u0408': 'J', // Ј
  '\u0430': 'a', // а
  '\u0435': 'e', // е
  '\u043E': 'o', // о
  '\u0440': 'p', // р
  '\u0441': 'c', // с
  '\u0445': 'x', // х
  '\u0456': 'i', // і
  '\u0458': 'j', // ј
};

export function replaceCyrillicHomoglyphs(raw: string): string {
  if (!raw) return '';
  return raw.replace(/[\u0405\u0406\u0408\u0410\u0412\u0415\u041A\u041C\u041D\u041E\u0420\u0421\u0422\u0425\u0430\u0435\u043E\u0440\u0441\u0445\u0456\u0458]/g, (ch) => {
    return CYRILLIC_HOMOGLYPH_MAP[ch] ?? ch;
  });
}

function normalizeWhitespace(text: string): string {
  return replaceCyrillicHomoglyphs(text || '')
    .replace(/[\u00A0\u200B-\u200D\uFEFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .trim();
}

export function normalizeBansosText(raw: string): string {
  const upper = normalizeWhitespace(raw).toUpperCase();
  if (!upper || upper === '-' || upper === '—' || upper === '–' || upper === 'N/A' || upper === 'NA' || upper === 'NULL') {
    return '';
  }
  return upper;
}

export function normalizeNik(raw: string): string {
  return (raw || '').replace(/\D+/g, '').trim();
}

export function normalizeName(raw: string): string {
  let cleaned = replaceCyrillicHomoglyphs(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';

  // Hapus gelar akademik/kehormatan umum tanpa merusak nama inti
  cleaned = cleaned
    .replace(/\bS\s+PD(?:\s+I)?\b/g, ' ')
    .replace(/\bS\s+SOS\b/g, ' ')
    .replace(/\bS\s+AG\b/g, ' ')
    .replace(/\bS\s+KOM\b/g, ' ')
    .replace(/\bS\s+KEP\b/g, ' ')
    .replace(/\bS\s+E\b/g, ' ')
    .replace(/\bS\s+H\b/g, ' ')
    .replace(/\bS\s+T\b/g, ' ')
    .replace(/\bA\s+MD\b/g, ' ')
    .replace(/\bM\s+PD\b/g, ' ')
    .replace(/\bM\s+SI\b/g, ' ')
    .replace(/\bM\s+KES\b/g, ' ')
    .replace(/\b(HJ|SPD|DRS|DRA|IR|DR|AMD|SPDI|SKM|SSI)\b/g, ' ')
    .replace(/^H\s+/g, ' ')
    .replace(/\s+H$/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned;
}

export function normalizeDesilValue(raw: string): string {
  const clean = normalizeBansosText(raw);
  if (!clean) return '';
  const numMatch = clean.match(/\b(10|[1-9])\b/);
  if (numMatch) return numMatch[1];
  return clean;
}

export interface ClassifyExcludeRowResult {
  category: ExcludeStatusCategory;
  excludeReason: string;
  hasPbiAktif: boolean;
  hasPbiNonAktif: boolean;
  normalizedKeterangan: string;
  anomalyNotes: string[];
}

export function classifyExcludeRow(
  rawKeterangan: string,
  normalizedNik: string,
  isDuplicateNik = false
): ClassifyExcludeRowResult {
  const norm = normalizeBansosText(rawKeterangan);
  const hasPbiAktif = /\bPBI\s*AKTIF\b/i.test(norm);
  const hasPbiNonAktif = /\bPBI\s*NON\s*-?\s*AKTIF\b/i.test(norm);

  const anomalyNotes: string[] = [];
  const hasDataNotFound = /\bDATA\s+TIDAK\s+DITEMUKAN\b|\bTIDAK\s+DITEMUKAN\b/i.test(norm);
  if (hasDataNotFound) {
    anomalyNotes.push('DATA TIDAK DITEMUKAN');
  }
  if (!normalizedNik) {
    anomalyNotes.push('NIK kosong');
  } else if (normalizedNik.length !== 16) {
    anomalyNotes.push(`NIK tidak 16 digit (${normalizedNik.length} digit)`);
  }
  if (isDuplicateNik) {
    anomalyNotes.push('NIK duplikat di file verifikasi');
  }

  // PRIORITAS 1: EXCLUDE_JUDOL (mengalahkan semua status aktif termasuk PBI AKTIF, serta berlaku walau tanpa kata EXCLUDE)
  if (/\b(JUDI\s*ONLINE|JUDOL|TRANSAKSI\s*JUDI)\b/i.test(norm) || /(JUDI\s*ONLINE|JUDOL)/i.test(norm)) {
    return {
      category: 'EXCLUDE_JUDOL',
      excludeReason: hasPbiAktif ? 'Judi Online (PBI Aktif)' : 'Judi Online',
      hasPbiAktif,
      hasPbiNonAktif,
      normalizedKeterangan: norm,
      anomalyNotes,
    };
  }

  // PRIORITAS 2: EXCLUDE_LAINNYA
  if (
    /\b(TIDAK\s+SESUAI\s+PER+UNTUK\w*|PER+UNTUK(?:AN|ANYA|ANNYA|NYA)?|TIDAK\s+DIPERGUNAKAN)\b/i.test(
      norm
    )
  ) {
    return {
      category: 'EXCLUDE_LAINNYA',
      excludeReason: 'Tidak Sesuai Peruntukan',
      hasPbiAktif,
      hasPbiNonAktif,
      normalizedKeterangan: norm,
      anomalyNotes,
    };
  }

  if (
    /\b(GAGAL\s+BUREKOL|KKS\s+TIDAK\s+(?:TER)?DISTRIBUSI|TIDAK\s+(?:TER)?DISTRIBUSI)\b/i.test(
      norm
    ) ||
    /EXCLUDE[^A-Z0-9]*BUREKOL|BUREKOL[^A-Z0-9]*EXCLUDE/i.test(norm)
  ) {
    return {
      category: 'EXCLUDE_LAINNYA',
      excludeReason: 'Gagal Burekol / KKS Tidak Terdistribusi',
      hasPbiAktif,
      hasPbiNonAktif,
      normalizedKeterangan: norm,
      anomalyNotes,
    };
  }

  if (/DAYA\s+LISTRIK|LISTRIK\s*>\s*2200|>\s*2200\s*VA|\b2200\s*VA\b/i.test(norm)) {
    return {
      category: 'EXCLUDE_LAINNYA',
      excludeReason: 'Daya Listrik > 2200 VA',
      hasPbiAktif,
      hasPbiNonAktif,
      normalizedKeterangan: norm,
      anomalyNotes,
    };
  }

  if (
    /(?:PENINGKATAN\s+KESEJAHTERAAN|PEMB?AH?ARUAN\s+PERINGKAT\s+KESEJAHTERAAN|PERINGKAT\s+KESEJAHTERAAN)/i.test(
      norm
    )
  ) {
    return {
      category: 'EXCLUDE_LAINNYA',
      excludeReason: 'Peningkatan / Pembaruan Peringkat Kesejahteraan',
      hasPbiAktif,
      hasPbiNonAktif,
      normalizedKeterangan: norm,
      anomalyNotes,
    };
  }

  if (
    /\b(ASN|PNS|TNI|POLRI)\b|GAJI\s*>\s*UMP|PENGHASILAN\s*>\s*UMP|RODA\s*4|GURU\s+(?:PENERIMA\s+)?TUNJANGAN|TUNJANGAN\s+SERTIFIKASI|SERTIFIKASI\s+GURU/i.test(
      norm
    )
  ) {
    return {
      category: 'EXCLUDE_LAINNYA',
      excludeReason: 'ASN / TNI / POLRI / Tunjangan Sertifikasi / > UMP',
      hasPbiAktif,
      hasPbiNonAktif,
      normalizedKeterangan: norm,
      anomalyNotes,
    };
  }

  if (/\b(GRADUASI|TIDAK\s+LAYAK|MENINGGAL|DUPLIKASI\s+KK|TERINDIKASI|BLACKLIST)\b/i.test(norm)) {
    return {
      category: 'EXCLUDE_LAINNYA',
      excludeReason: 'Graduasi / Tidak Layak / Meninggal / Duplikasi',
      hasPbiAktif,
      hasPbiNonAktif,
      normalizedKeterangan: norm,
      anomalyNotes,
    };
  }

  if (/\bEXCLUDE(?:D)?\b/i.test(norm) || /EXCLUDE\s*\(/i.test(norm)) {
    return {
      category: 'EXCLUDE_LAINNYA',
      excludeReason: 'Exclude Lainnya',
      hasPbiAktif,
      hasPbiNonAktif,
      normalizedKeterangan: norm,
      anomalyNotes,
    };
  }

  // PRIORITAS 3: ANOMALI_DATA
  if (anomalyNotes.length > 0) {
    return {
      category: 'ANOMALI_DATA',
      excludeReason: anomalyNotes.join(' · '),
      hasPbiAktif,
      hasPbiNonAktif,
      normalizedKeterangan: norm,
      anomalyNotes,
    };
  }

  // PRIORITAS 4: AKTIF_BANSOS
  if (
    /\b(PKH|SEMBAKO|SEMBALO|BPNT|PBI|YAPI|PROSES\s+BUREKOL|PRAOSES\s+BUREKOL|CEK\s+REKENING|AKTIF)\b/i.test(
      norm
    )
  ) {
    return {
      category: 'AKTIF_BANSOS',
      excludeReason: hasPbiNonAktif ? 'Aktif Bansos (PBI Non Aktif)' : 'Aktif Bansos',
      hasPbiAktif,
      hasPbiNonAktif,
      normalizedKeterangan: norm,
      anomalyNotes,
    };
  }

  // PRIORITAS 5: KOSONG
  if (!norm) {
    return {
      category: 'KOSONG',
      excludeReason: 'Keterangan Kosong',
      hasPbiAktif: false,
      hasPbiNonAktif: false,
      normalizedKeterangan: '',
      anomalyNotes,
    };
  }

  // Teks lain yang tidak cocok kategori exclude maupun keyword aktif umum
  return {
    category: 'AKTIF_BANSOS',
    excludeReason: 'Terverifikasi (Non-Exclude)',
    hasPbiAktif,
    hasPbiNonAktif,
    normalizedKeterangan: norm,
    anomalyNotes,
  };
}

export function buildExcludeSummary(rows: VerifiedBansosRow[]): ExcludeParseSummary {
  const nikCounts = new Map<string, number>();
  for (const r of rows) {
    if (r.nik.length === 16) {
      nikCounts.set(r.nik, (nikCounts.get(r.nik) ?? 0) + 1);
    }
  }
  let duplicateNikCount = 0;
  for (const count of nikCounts.values()) {
    if (count > 1) duplicateNikCount += 1;
  }

  let judol = 0;
  let excludeLainnya = 0;
  let anomaliData = 0;
  let aktifBansos = 0;
  let kosong = 0;

  for (const r of rows) {
    switch (r.category) {
      case 'EXCLUDE_JUDOL':
        judol += 1;
        break;
      case 'EXCLUDE_LAINNYA':
        excludeLainnya += 1;
        break;
      case 'ANOMALI_DATA':
        anomaliData += 1;
        break;
      case 'AKTIF_BANSOS':
        aktifBansos += 1;
        break;
      case 'KOSONG':
        kosong += 1;
        break;
    }
  }

  return {
    total: rows.length,
    judol,
    excludeLainnya,
    anomaliData,
    aktifBansos,
    kosong,
    duplicateNikCount,
  };
}

function finalizeVerifiedRows(rawRows: Omit<VerifiedBansosRow, 'rowIndex'>[]): VerifiedBansosRow[] {
  const nikFreq = new Map<string, number>();
  for (const r of rawRows) {
    if (r.nik.length === 16) {
      nikFreq.set(r.nik, (nikFreq.get(r.nik) ?? 0) + 1);
    }
  }

  return rawRows.map((r, idx) => {
    const isDuplicateNik = r.nik.length === 16 && (nikFreq.get(r.nik) ?? 0) > 1;
    const classified = classifyExcludeRow(r.rawKeterangan, r.nik, isDuplicateNik);
    return {
      ...r,
      rowIndex: idx + 1,
      normalizedKeterangan: classified.normalizedKeterangan,
      category: classified.category,
      excludeReason: classified.excludeReason,
      hasPbiAktif: classified.hasPbiAktif,
      hasPbiNonAktif: classified.hasPbiNonAktif,
      anomalyNotes: classified.anomalyNotes,
    };
  });
}

// ======================== DETERMINISTIC SPREADSHEET PARSER ========================

function readSpreadsheetCellText(sheet: XLSX.WorkSheet, rowIdx: number, colIdx: number): string {
  const addr = XLSX.utils.encode_cell({ r: rowIdx, c: colIdx });
  const cell = sheet[addr];
  if (!cell) return '';
  if (cell.t === 'n' && typeof cell.v === 'number') {
    if (Math.abs(cell.v) >= 1e11) {
      return Math.round(cell.v).toString();
    }
    return String(cell.v);
  }
  if (typeof cell.w === 'string' && cell.w.trim() && !/[eE][+-]\d+$/.test(cell.w.trim())) {
    return cell.w.trim();
  }
  return String(cell.v ?? '').trim();
}

export async function parseExcludeSpreadsheet(
  bytes: Uint8Array,
  fileName: string
): Promise<ExcludeParseResult> {
  const wb = XLSX.read(bytes, { type: 'array', raw: false });
  if (wb.SheetNames.length === 0) {
    throw new Error(`File "${fileName}" tidak memiliki lembar kerja (sheet).`);
  }

  let selectedSheetName = '';
  let selectedSheet: XLSX.WorkSheet | null = null;
  let range: XLSX.Range | null = null;
  let headerRow = -1;
  let colNo = -1;
  let colNama = -1;
  let colNik = -1;
  let colAlamat = -1;
  let colDesil = -1;
  let colKet = -1;
  let titleParts: string[] = [];

  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    const ref = sheet?.['!ref'];
    if (!sheet || !ref) continue;
    const dec = XLSX.utils.decode_range(ref);
    const localTitles: string[] = [];
    const maxScanRow = Math.min(dec.e.r, dec.s.r + 25);

    for (let r = dec.s.r; r <= maxScanRow; r += 1) {
      const rowCells: string[] = [];
      for (let c = dec.s.c; c <= dec.e.c; c += 1) {
        rowCells.push(readSpreadsheetCellText(sheet, r, c));
      }
      const upperCells = rowCells.map((s) =>
        replaceCyrillicHomoglyphs(s).toUpperCase().replace(/\s+/g, ' ').trim()
      );
      const idxNama = upperCells.findIndex(
        (s) => s === 'NAMA' || s.startsWith('NAMA ') || s.includes('NAMA PENERIMA')
      );
      const idxNik = upperCells.findIndex((s) => s === 'NIK' || s.includes('NIK'));
      const idxKet = upperCells.findIndex(
        (s) =>
          s.includes('KETERANGAN') ||
          s.includes('BANSOS') ||
          s.includes('EXCLUDE') ||
          s === 'STATUS' ||
          s.startsWith('KET')
      );

      if (idxNama >= 0 && (idxNik >= 0 || idxKet >= 0)) {
        selectedSheetName = sheetName;
        selectedSheet = sheet;
        range = dec;
        headerRow = r;
        const idxNo = upperCells.findIndex((s) => s === 'NO' || s === 'NO.' || s === 'NOMOR');
        colNo = idxNo >= 0 ? dec.s.c + idxNo : -1;
        colNama = dec.s.c + idxNama;
        colNik = idxNik >= 0 ? dec.s.c + idxNik : -1;
        const idxAlamat = upperCells.findIndex((s) => s.includes('ALAMAT'));
        colAlamat = idxAlamat >= 0 ? dec.s.c + idxAlamat : -1;
        const idxDesil = upperCells.findIndex((s) => s.includes('DESIL'));
        colDesil = idxDesil >= 0 ? dec.s.c + idxDesil : -1;
        colKet = idxKet >= 0 ? dec.s.c + idxKet : -1;
        titleParts = localTitles;
        break;
      } else {
        const nonEmpty = rowCells.filter(Boolean).join(' ').trim();
        if (nonEmpty) localTitles.push(nonEmpty);
      }
    }

    if (selectedSheet && headerRow >= 0) break;
  }

  if (!selectedSheet || !range || headerRow < 0 || colNama < 0) {
    throw new Error(
      `Header kolom (NAMA, NIK, KETERANGAN BANSOS) tidak ditemukan pada "${fileName}".`
    );
  }

  const rawRows: Omit<VerifiedBansosRow, 'rowIndex'>[] = [];
  for (let r = headerRow + 1; r <= range.e.r; r += 1) {
    const rawNo = colNo >= 0 ? readSpreadsheetCellText(selectedSheet, r, colNo) : '';
    const rawNama = normalizeWhitespace(readSpreadsheetCellText(selectedSheet, r, colNama));
    const rawNik = colNik >= 0 ? readSpreadsheetCellText(selectedSheet, r, colNik) : '';
    const rawAlamat =
      colAlamat >= 0 ? normalizeWhitespace(readSpreadsheetCellText(selectedSheet, r, colAlamat)) : '';
    const rawDesil = colDesil >= 0 ? readSpreadsheetCellText(selectedSheet, r, colDesil) : '';
    const rawKet =
      colKet >= 0 ? normalizeWhitespace(readSpreadsheetCellText(selectedSheet, r, colKet)) : '';

    if (!rawNama && !rawNik) continue;
    if (/^DESIL\s*\d+$/i.test(rawNama) && !rawNik) continue;
    if (/^(JUMLAH|TOTAL)\b/i.test(rawNama) && !rawNik) continue;

    const nikDigits = normalizeNik(rawNik);
    const noDigits = rawNo.replace(/\D+/g, '');
    const noFile = noDigits || String(rawRows.length + 1);
    const namaUpper = rawNama.toUpperCase();
    const classified = classifyExcludeRow(rawKet, nikDigits, false);

    rawRows.push({
      noFile,
      nama: namaUpper,
      namaNormalized: normalizeName(namaUpper),
      nik: nikDigits,
      nikRaw: rawNik,
      alamat: rawAlamat.toUpperCase(),
      desil: normalizeDesilValue(rawDesil),
      rawKeterangan: rawKet,
      normalizedKeterangan: classified.normalizedKeterangan,
      category: classified.category,
      excludeReason: classified.excludeReason,
      hasPbiAktif: classified.hasPbiAktif,
      hasPbiNonAktif: classified.hasPbiNonAktif,
      anomalyNotes: classified.anomalyNotes,
      sourceFile: fileName,
    });
  }

  if (rawRows.length === 0) {
    throw new Error(
      `Tidak ditemukan baris data KPM pada sheet "${selectedSheetName}" di "${fileName}".`
    );
  }

  const rows = finalizeVerifiedRows(rawRows);
  return {
    documentTitle:
      normalizeWhitespace(titleParts.slice(0, 2).join(' — ')) ||
      fileName.replace(/\.(xlsx|xls|csv)$/i, ''),
    sourceFormat: 'excel',
    parseMethod: 'spreadsheet',
    sourceFiles: [fileName],
    totalPages: 1,
    rows,
    summary: buildExcludeSummary(rows),
    warnings: [],
  };
}

// ======================== DETERMINISTIC PDF PARSER + SPLIT-COLUMN GUARDRAIL ========================

interface PdfTextItem {
  s: string;
  x: number;
  y: number;
  w: number;
  page: number;
}

interface HSegment {
  y: number;
  xL: number;
  xR: number;
}

function multiplyMatrix(a: number[], b: number[]): number[] {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

function clusterValues(vals: number[], tol = 2.5): number[] {
  const sorted = [...vals].sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of sorted) {
    if (!out.length || v - out[out.length - 1] > tol) {
      out.push(v);
    }
  }
  return out;
}

function clusterHSegments(segments: HSegment[], minSpan: number, tol = 2.5): number[] {
  if (segments.length === 0) return [];
  const sorted = [...segments].sort((a, b) => a.y - b.y);
  const clusters: { ySum: number; count: number; minX: number; maxX: number; lastY: number }[] = [];

  for (const seg of sorted) {
    const prev = clusters[clusters.length - 1];
    if (prev && seg.y - prev.lastY <= tol) {
      prev.ySum += seg.y;
      prev.count += 1;
      prev.lastY = seg.y;
      if (seg.xL < prev.minX) prev.minX = seg.xL;
      if (seg.xR > prev.maxX) prev.maxX = seg.xR;
    } else {
      clusters.push({
        ySum: seg.y,
        count: 1,
        minX: seg.xL,
        maxX: seg.xR,
        lastY: seg.y,
      });
    }
  }

  return clusters
    .filter((c) => c.maxX - c.minX >= minSpan)
    .map((c) => c.ySum / c.count);
}

async function extractExcludePageGeometry(
  page: { getOperatorList: () => Promise<{ fnArray: number[]; argsArray: unknown[] }> },
  vpHeight: number,
  minHWidth: number,
  OPS: PdfjsModule['OPS']
): Promise<{ hLines: number[]; vLines: number[] }> {
  const ops = await page.getOperatorList();
  let ctm = [1, 0, 0, 1, 0, 0];
  const stack: number[][] = [];
  const apply = (x: number, y: number): [number, number] => [
    ctm[0] * x + ctm[2] * y + ctm[4],
    ctm[1] * x + ctm[3] * y + ctm[5],
  ];

  const rawHSegments: HSegment[] = [];
  const rawVLines: number[] = [];

  for (let i = 0; i < ops.fnArray.length; i += 1) {
    const fn = ops.fnArray[i];
    const args = ops.argsArray[i] as unknown[];

    if (fn === OPS.save) {
      stack.push(ctm.slice());
    } else if (fn === OPS.restore) {
      ctm = stack.pop() || [1, 0, 0, 1, 0, 0];
    } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
      ctm = multiplyMatrix(ctm, args as number[]);
    } else if (fn === OPS.constructPath && Array.isArray(args)) {
      const paintOp = typeof args[0] === 'number' ? args[0] : -1;
      if (paintOp === OPS.clip || paintOp === OPS.eoClip || paintOp === OPS.endPath) {
        continue;
      }
      const pathArr =
        Array.isArray(args[1]) &&
        args[1][0] &&
        typeof (args[1][0] as ArrayLike<number>).length === 'number'
          ? (args[1][0] as ArrayLike<number>)
          : null;
      if (!pathArr) continue;

      let k = 0;
      let cx = 0;
      let cy = 0;
      let sx = 0;
      let sy = 0;

      while (k < pathArr.length) {
        const op = pathArr[k++];
        if (op === 0) {
          const [px, py] = apply(pathArr[k++], pathArr[k++]);
          cx = px;
          cy = py;
          sx = px;
          sy = py;
        } else if (op === 1) {
          const [nx, ny] = apply(pathArr[k++], pathArr[k++]);
          if (Math.abs(ny - cy) < 1 && Math.abs(nx - cx) > 12) {
            rawHSegments.push({
              y: vpHeight - (ny + cy) / 2,
              xL: Math.min(cx, nx),
              xR: Math.max(cx, nx),
            });
          }
          if (Math.abs(nx - cx) < 1 && Math.abs(ny - cy) > 8) {
            rawVLines.push((cx + nx) / 2);
          }
          cx = nx;
          cy = ny;
        } else if (op === 2) {
          k += 6;
        } else if (op === 3) {
          k += 4;
        } else if (op === 4) {
          const rx = pathArr[k++];
          const ry = pathArr[k++];
          const rw = pathArr[k++];
          const rh = pathArr[k++];
          const [x1, y1] = apply(rx, ry);
          const [x2, y2] = apply(rx + rw, ry + rh);
          const xL = Math.min(x1, x2);
          const xR = Math.max(x1, x2);
          const yBot = vpHeight - Math.min(y1, y2);
          const yTop = vpHeight - Math.max(y1, y2);
          const wAbs = xR - xL;
          const hAbs = yBot - yTop;
          if (wAbs > 12 && hAbs < 2.5) {
            rawHSegments.push({ y: (yTop + yBot) / 2, xL, xR });
          } else if (hAbs > 8 && wAbs < 2.5) {
            rawVLines.push((xL + xR) / 2);
          } else if (wAbs > 12 && hAbs > 6) {
            rawHSegments.push({ y: yTop, xL, xR }, { y: yBot, xL, xR });
            rawVLines.push(xL, xR);
          }
        } else if (op === 5) {
          if (Math.abs(sy - cy) < 1 && Math.abs(sx - cx) > 12) {
            rawHSegments.push({
              y: vpHeight - (sy + cy) / 2,
              xL: Math.min(cx, sx),
              xR: Math.max(cx, sx),
            });
          }
          if (Math.abs(sx - cx) < 1 && Math.abs(sy - cy) > 8) {
            rawVLines.push((cx + sx) / 2);
          }
          cx = sx;
          cy = sy;
        } else {
          break;
        }
      }
    } else if (fn === OPS.rectangle && Array.isArray(args) && args.length >= 4) {
      const [rx, ry, rw, rh] = args as number[];
      const [x1, y1] = apply(rx, ry);
      const [x2, y2] = apply(rx + rw, ry + rh);
      const xL = Math.min(x1, x2);
      const xR = Math.max(x1, x2);
      const yBot = vpHeight - Math.min(y1, y2);
      const yTop = vpHeight - Math.max(y1, y2);
      const wAbs = xR - xL;
      const hAbs = yBot - yTop;
      if (wAbs > 12 && hAbs < 2.5) {
        rawHSegments.push({ y: (yTop + yBot) / 2, xL, xR });
      } else if (hAbs > 8 && wAbs < 2.5) {
        rawVLines.push((xL + xR) / 2);
      } else if (wAbs > 12 && hAbs > 6) {
        rawHSegments.push({ y: yTop, xL, xR }, { y: yBot, xL, xR });
        rawVLines.push(xL, xR);
      }
    }
  }

  return {
    hLines: clusterHSegments(rawHSegments, minHWidth, 2.2),
    vLines: clusterValues(rawVLines, 3.0),
  };
}

interface ExcludeColBounds {
  nikLeft: number;
  nikRight: number;
  alamatLeft: number;
  alamatRight: number;
  desilLeft: number;
  desilRight: number;
  ketLeft: number;
  hasKetHeader: boolean;
}

function findClosestDivider(vLines: number[], leftX: number, rightX: number): number | null {
  const inside = vLines.filter((v) => v > leftX + 2 && v < rightX - 2);
  if (inside.length === 0) return null;
  const mid = (leftX + rightX) / 2;
  let best = inside[0];
  let bestDist = Math.abs(best - mid);
  for (const v of inside) {
    const d = Math.abs(v - mid);
    if (d < bestDist) {
      best = v;
      bestDist = d;
    }
  }
  return best;
}

function detectExcludeColBoundsFromHeader(
  items: PdfTextItem[],
  vLines: number[],
  pageWidth: number
): {
  bounds: ExcludeColBounds | null;
  headerY: number;
  hasNamaNikHeader: boolean;
  hasKetHeaderOnly: boolean;
} {
  const yGroups: { y: number; items: PdfTextItem[] }[] = [];
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  for (const it of sorted) {
    const grp = yGroups[yGroups.length - 1];
    if (grp && Math.abs(it.y - grp.y) <= 8) {
      grp.items.push(it);
    } else {
      yGroups.push({ y: it.y, items: [it] });
    }
  }

  for (const grp of yGroups) {
    const joined = replaceCyrillicHomoglyphs(grp.items.map((i) => i.s).join(' '))
      .toUpperCase()
      .replace(/\s+/g, ' ');

    const hasNama = /\bNAMA\b/.test(joined);
    const hasNik = /\bNIK\b/.test(joined);
    const hasKet =
      joined.includes('KETERANGAN') ||
      joined.includes('BANSOS') ||
      joined.includes('EXCLUDE') ||
      /\bKET\b/.test(joined) ||
      /\bSTATUS\b/.test(joined);
    const hasDesil = joined.includes('DESIL');

    if ((hasKet || hasDesil) && !hasNama && !hasNik) {
      return {
        bounds: null,
        headerY: grp.y,
        hasNamaNikHeader: false,
        hasKetHeaderOnly: hasKet,
      };
    }

    if (hasNama && hasNik) {
      const findToken = (re: RegExp) =>
        grp.items.find((it) => re.test(replaceCyrillicHomoglyphs(it.s).trim().toUpperCase()));

      const namaTok = findToken(/^NAMA$/);
      const nikTok = findToken(/^NIK$/);
      const alamatTok = findToken(/^ALAMAT$/);
      const desilTok = findToken(/^DESI|^DESIL$/);
      const ketTok = findToken(/KETERANGAN|KET\s*BANSOS|BANSOS|STATUS|EXCLUDE/);

      if (!nikTok) continue;

      const namaRight = namaTok ? namaTok.x + namaTok.w : nikTok.x - 45;
      const nikCenter = nikTok.x + nikTok.w / 2;
      const alamatCenter = alamatTok ? alamatTok.x + alamatTok.w / 2 : nikCenter + 120;

      const nikSamples = items.filter(
        (it) =>
          it.y > grp.y + 4 &&
          /^\d{14,16}$/.test(it.s.replace(/[\s-]+/g, '')) &&
          Math.abs(it.x + it.w / 2 - nikCenter) < 60
      );
      const sampleNikLeft =
        nikSamples.length > 0 ? Math.min(...nikSamples.map((s) => s.x)) - 4 : null;
      const sampleNikRight =
        nikSamples.length > 0 ? Math.max(...nikSamples.map((s) => s.x + s.w)) + 4 : null;

      const nikLeft =
        findClosestDivider(vLines, namaRight, sampleNikLeft ?? nikTok.x) ??
        sampleNikLeft ??
        Math.max(40, nikTok.x - 24);
      const nikRight =
        findClosestDivider(
          vLines,
          sampleNikRight ?? nikTok.x + nikTok.w,
          alamatTok ? alamatTok.x : nikTok.x + 80
        ) ??
        sampleNikRight ??
        Math.min(alamatCenter - 30, nikTok.x + Math.max(nikTok.w, 44) + 12);

      const alamatLeft = nikRight;
      const desilCenter = desilTok ? desilTok.x + desilTok.w / 2 : pageWidth * 0.76;
      const desilSamples = desilTok
        ? items.filter(
            (it) =>
              it.y > grp.y + 4 &&
              /^(10|[1-9]|-)$/.test(it.s.trim()) &&
              Math.abs(it.x + it.w / 2 - desilCenter) < 18
          )
        : [];
      const sampleDesilLeft =
        desilSamples.length > 0 ? Math.min(...desilSamples.map((s) => s.x)) - 6 : null;
      const sampleDesilRight =
        desilSamples.length > 0 ? Math.max(...desilSamples.map((s) => s.x + s.w)) + 6 : null;

      const desilLeft =
        desilTok
          ? findClosestDivider(
              vLines,
              alamatTok ? alamatTok.x + alamatTok.w : nikRight + 60,
              sampleDesilLeft ?? desilTok.x
            ) ?? Math.min(desilTok.x - 4, sampleDesilLeft ?? desilTok.x - 4)
          : ketTok
            ? findClosestDivider(vLines, alamatCenter, ketTok.x) ?? ketTok.x - 20
            : pageWidth * 0.72;

      const desilRight =
        desilTok && ketTok
          ? findClosestDivider(vLines, sampleDesilRight ?? desilTok.x + desilTok.w, ketTok.x) ??
            Math.max(desilTok.x + desilTok.w + 4, sampleDesilRight ?? desilTok.x + desilTok.w + 4)
          : desilLeft + 24;

      const ketLeft = desilTok ? desilRight : desilLeft;

      return {
        headerY: grp.y,
        hasNamaNikHeader: true,
        hasKetHeaderOnly: false,
        bounds: {
          nikLeft,
          nikRight,
          alamatLeft,
          alamatRight: desilLeft,
          desilLeft,
          desilRight: desilTok ? desilRight : desilLeft,
          ketLeft,
          hasKetHeader: hasKet,
        },
      };
    }
  }

  return {
    bounds: null,
    headerY: -1,
    hasNamaNikHeader: false,
    hasKetHeaderOnly: false,
  };
}

function joinCellItems(items: PdfTextItem[]): string {
  if (items.length === 0) return '';
  const sorted = [...items].sort((a, b) => {
    if (Math.abs(a.y - b.y) > 3.2) return a.y - b.y;
    return a.x - b.x;
  });
  return normalizeWhitespace(sorted.map((it) => it.s).join(' '));
}

function extractRowFromBand(
  bandItems: PdfTextItem[],
  bounds: ExcludeColBounds,
  fileName: string,
  pageNumber: number
): Omit<VerifiedBansosRow, 'rowIndex'> | null {
  if (bandItems.length === 0) return null;

  const leftItems: PdfTextItem[] = [];
  const nikItems: PdfTextItem[] = [];
  const alamatItems: PdfTextItem[] = [];
  const desilItems: PdfTextItem[] = [];
  const ketItems: PdfTextItem[] = [];

  for (const it of bandItems) {
    const cx = it.x + it.w / 2;
    if (it.x < bounds.nikLeft - 1 && cx < bounds.nikLeft + 4) {
      leftItems.push(it);
    } else if (cx >= bounds.nikLeft - 2 && cx < bounds.nikRight + 2) {
      nikItems.push(it);
    } else if (cx >= bounds.alamatLeft - 2 && cx < bounds.alamatRight + 2) {
      alamatItems.push(it);
    } else if (
      bounds.desilRight > bounds.desilLeft + 2 &&
      cx >= bounds.desilLeft - 2 &&
      cx < bounds.desilRight + 2
    ) {
      desilItems.push(it);
    } else if (cx >= bounds.ketLeft - 2) {
      ketItems.push(it);
    } else {
      alamatItems.push(it);
    }
  }

  const rawNikText = joinCellItems(nikItems);
  const nikMatch = rawNikText.replace(/[\s-]+/g, '').match(/\d{14,16}/);
  const nikDigits = nikMatch ? nikMatch[0] : normalizeNik(rawNikText);

  const leftText = joinCellItems(leftItems);
  const upperAll = `${leftText} ${rawNikText}`.toUpperCase();
  if (/^NO\b/.test(upperAll) && upperAll.includes('NAMA') && upperAll.includes('NIK')) {
    return null;
  }
  if (/^DESIL\s*\d+$/i.test(leftText.trim()) && !nikDigits) {
    return null;
  }

  let noStr = '';
  let nama = leftText;
  const noNamaMatch = leftText.match(/^(\d{1,4})\s+(.+)$/);
  if (noNamaMatch) {
    noStr = noNamaMatch[1];
    nama = noNamaMatch[2].trim();
  } else if (/^\d{1,4}$/.test(leftText)) {
    noStr = leftText;
    nama = '';
  }

  if (!nikDigits && (!noStr || !nama)) return null;
  if (/^(DAFTAR\s+NAMA|KECAMATAN|KELURAHAN|PAGE\s+\d+)/i.test(nama) && !nikDigits) {
    return null;
  }

  const alamat = joinCellItems(alamatItems);
  const desil = normalizeDesilValue(joinCellItems(desilItems));
  const rawKet = joinCellItems(ketItems);
  const namaUpper = nama.toUpperCase();
  const classified = classifyExcludeRow(rawKet, nikDigits, false);

  return {
    noFile: noStr || '-',
    nama: namaUpper,
    namaNormalized: normalizeName(namaUpper),
    nik: nikDigits,
    nikRaw: rawNikText,
    alamat: alamat.toUpperCase(),
    desil,
    rawKeterangan: rawKet,
    normalizedKeterangan: classified.normalizedKeterangan,
    category: classified.category,
    excludeReason: classified.excludeReason,
    hasPbiAktif: classified.hasPbiAktif,
    hasPbiNonAktif: classified.hasPbiNonAktif,
    anomalyNotes: classified.anomalyNotes,
    sourceFile: fileName,
    pageNumber,
  };
}

export function detectSplitColumnPageRisk(params: {
  pageNumber: number;
  items: PdfTextItem[];
  hasNamaNikHeader: boolean;
  hasKetHeaderOnly: boolean;
  firstPageMissingKetHeader: boolean;
}): boolean {
  const { pageNumber, items, hasNamaNikHeader, hasKetHeaderOnly, firstPageMissingKetHeader } = params;
  const bansosKeywordRe =
    /\b(PKH|SEMBAKO|SEMBALO|BPNT|PBI\s*(?:NON\s*)?AKTIF|JUDI\s*ONLINE|JUDOL|EXCLUDE|PROSES\s+BUREKOL|PRAOSES\s+BUREKOL|DATA\s+TIDAK\s+DITEMUKAN|PENINGKATAN\s+KESEJAHTERAAN|TIDAK\s+(?:TER)?DISTRIBUSI|PER+UNTUK\w*|TUNJANGAN\s+SERTIFIKASI)\b/i;

  const bansosHitCount = items.filter((it) =>
    bansosKeywordRe.test(replaceCyrillicHomoglyphs(it.s))
  ).length;
  const nik16HitCount = items.filter((it) => /\d{14,16}/.test(it.s.replace(/[\s-]+/g, ''))).length;

  // Kondisi 1: Halaman berisi header/data Keterangan Bansos tanpa kolom NAMA/NIK sama sekali
  if (hasKetHeaderOnly && nik16HitCount === 0 && bansosHitCount >= 1) {
    return true;
  }

  // Kondisi 2: Halaman ke-2+ memuat banyak teks Keterangan Bansos namun tidak ada NIK 14-16 digit & bukan halaman tabel normal
  if (pageNumber > 1 && !hasNamaNikHeader && nik16HitCount === 0 && bansosHitCount >= 2) {
    return true;
  }

  // Kondisi 3: Halaman 1 punya NAMA+NIK tapi tidak punya header KETERANGAN, dan halaman lain punya bansos tanpa NIK
  if (firstPageMissingKetHeader && pageNumber > 1 && nik16HitCount === 0 && bansosHitCount >= 1) {
    return true;
  }

  return false;
}

function isExcludeNoiseItem(text: string): boolean {
  const up = replaceCyrillicHomoglyphs(text || '').replace(/\s+/g, ' ').trim().toUpperCase();
  if (!up) return true;
  if (/^(HALAMAN|PAGE)\s+\d+(\s+(DARI|OF)\s+\d+)?$/i.test(up)) return true;
  if (/^(JUMLAH|TOTAL)(\s+KESELURUHAN)?\b/i.test(up)) return true;
  return false;
}

function computeMedianGap(anchors: { y: number }[]): number {
  if (anchors.length < 2) return 18;
  const diffs: number[] = [];
  for (let i = 1; i < anchors.length; i += 1) {
    const d = anchors[i].y - anchors[i - 1].y;
    if (d > 4 && d < 60) diffs.push(d);
  }
  if (diffs.length === 0) return 18;
  diffs.sort((a, b) => a - b);
  return diffs[Math.floor(diffs.length / 2)];
}

export async function parseExcludePdf(
  bytes: Uint8Array,
  fileName: string
): Promise<ExcludeParseResult> {
  const { pdfjs, doc, destroy } = await loadPdfDocument(bytes);

  try {
    const totalPages = doc.numPages;
    const rawRows: Omit<VerifiedBansosRow, 'rowIndex'>[] = [];
    const warnings: string[] = [];
    let documentTitle = '';
    let sharedBounds: ExcludeColBounds | null = null;
    let firstPageMissingKetHeader = false;
    let totalTextItems = 0;
    let usedGrid = false;
    let usedAnchor = false;

    for (let p = 1; p <= totalPages; p += 1) {
      const page = await doc.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();

      const items: PdfTextItem[] = [];
      for (const raw of tc.items) {
        if (!('str' in raw)) continue;
        const s = String(raw.str || '').trim();
        if (!s) continue;
        items.push({
          s,
          x: raw.transform[4],
          y: vp.height - raw.transform[5],
          w: Math.max(0, Number(raw.width) || 0),
          page: p,
        });
      }
      totalTextItems += items.length;
      if (items.length === 0) continue;

      const geom = await extractExcludePageGeometry(page, vp.height, vp.width * 0.45, pdfjs.OPS);
      const detected = detectExcludeColBoundsFromHeader(items, geom.vLines, vp.width);

      if (p === 1 && detected.bounds && !detected.bounds.hasKetHeader) {
        firstPageMissingKetHeader = true;
      }

      if (
        detectSplitColumnPageRisk({
          pageNumber: p,
          items,
          hasNamaNikHeader: detected.hasNamaNikHeader,
          hasKetHeaderOnly: detected.hasKetHeaderOnly,
          firstPageMissingKetHeader,
        })
      ) {
        throw new Error(
          `FILE DITOLAK — PDF "${fileName}" terdeteksi terpotong per kolom (halaman ${p} berisi Keterangan Bansos tanpa pasangan NO/NIK pada baris yang sama). Menggabungkan PDF terpotong berisiko tinggi menggeser status antar penerima. Mohon unggah file Excel (.xlsx/.csv) asli atau ekspor ulang PDF dalam mode Fit All Columns on One Page.`
        );
      }

      let headerY = -1;
      if (detected.bounds) {
        sharedBounds = detected.bounds;
        headerY = detected.headerY;
        if (p === 1 && !documentTitle) {
          const titleLines = items
            .filter((it) => it.y < headerY - 6)
            .sort((a, b) => a.y - b.y || a.x - b.x)
            .map((it) => it.s);
          if (titleLines.length > 0) {
            documentTitle = normalizeWhitespace(titleLines.join(' '));
          }
        }
      }

      if (!sharedBounds) {
        const nikSample = items.find((it) => /^\d{14,16}$/.test(it.s.replace(/[\s-]+/g, '')));
        if (nikSample) {
          const nikLeft =
            findClosestDivider(geom.vLines, 20, nikSample.x) ?? Math.max(40, nikSample.x - 10);
          const nikRight =
            findClosestDivider(geom.vLines, nikSample.x + nikSample.w, nikSample.x + 80) ??
            nikSample.x + nikSample.w + 10;
          sharedBounds = {
            nikLeft,
            nikRight,
            alamatLeft: nikRight,
            alamatRight: vp.width * 0.74,
            desilLeft: vp.width * 0.74,
            desilRight: vp.width * 0.8,
            ketLeft: vp.width * 0.8,
            hasKetHeader: true,
          };
        }
      }

      if (!sharedBounds) continue;

      const dataItems = headerY >= 0 ? items.filter((it) => it.y > headerY + 4) : items;
      const nikAnchors = dataItems
        .filter(
          (it) =>
            it.x >= sharedBounds!.nikLeft - 12 &&
            it.x <= sharedBounds!.nikRight + 12 &&
            /\d{14,16}/.test(it.s.replace(/[\s-]+/g, ''))
        )
        .sort((a, b) => a.y - b.y);

      const usableHLines =
        headerY >= 0 ? geom.hLines.filter((hy) => hy >= headerY - 6) : geom.hLines;

      let pageRows: Omit<VerifiedBansosRow, 'rowIndex'>[] = [];
      if (usableHLines.length >= 2) {
        const bands: PdfTextItem[][] = Array.from({ length: usableHLines.length - 1 }, () => []);
        for (const it of dataItems) {
          let assigned = -1;
          for (let b = 0; b < usableHLines.length - 1; b += 1) {
            if (it.y >= usableHLines[b] - 1.2 && it.y <= usableHLines[b + 1] + 1.2) {
              assigned = b;
              break;
            }
          }
          if (assigned >= 0) {
            bands[assigned].push(it);
          }
        }

        let gridValid = true;
        let nikCoveredCount = 0;
        for (const band of bands) {
          const nikCountInBand = band.filter(
            (it) =>
              it.x >= sharedBounds!.nikLeft - 12 &&
              it.x <= sharedBounds!.nikRight + 12 &&
              /\d{14,16}/.test(it.s.replace(/[\s-]+/g, ''))
          ).length;
          if (nikCountInBand > 1) {
            gridValid = false;
            break;
          }
          nikCoveredCount += nikCountInBand;
        }
        if (nikAnchors.length > 0 && nikCoveredCount < nikAnchors.length) {
          gridValid = false;
        }

        if (gridValid) {
          for (const band of bands) {
            const parsed = extractRowFromBand(band, sharedBounds, fileName, p);
            if (parsed) pageRows.push(parsed);
          }
          if (pageRows.length > 0) {
            usedGrid = true;
          }
        }
      }

      if (pageRows.length === 0 && nikAnchors.length > 0) {
        usedAnchor = true;
        const medianGap = computeMedianGap(nikAnchors);
        const edgeWindow = Math.min(36, Math.max(18, medianGap * 0.85));
        const bands: PdfTextItem[][] = Array.from({ length: nikAnchors.length }, () => []);
        const preAnchorItems: PdfTextItem[] = [];

        for (const it of dataItems) {
          if (it.y > nikAnchors[nikAnchors.length - 1].y + 8 && isExcludeNoiseItem(it.s)) {
            continue;
          }
          let bestIdx = -1;
          let bestDist = Infinity;
          for (let idx = 0; idx < nikAnchors.length; idx += 1) {
            const prevGap =
              idx === 0
                ? Math.min(edgeWindow, idx + 1 < nikAnchors.length ? (nikAnchors[1].y - nikAnchors[0].y) * 0.75 : edgeWindow)
                : (nikAnchors[idx].y - nikAnchors[idx - 1].y) / 2;
            const nextGap =
              idx === nikAnchors.length - 1
                ? Math.min(edgeWindow, idx > 0 ? (nikAnchors[idx].y - nikAnchors[idx - 1].y) * 0.85 : edgeWindow)
                : (nikAnchors[idx + 1].y - nikAnchors[idx].y) / 2;

            const prevMid = nikAnchors[idx].y - prevGap;
            const nextMid = nikAnchors[idx].y + nextGap;

            if (it.y >= prevMid && it.y < nextMid) {
              const d = Math.abs(it.y - nikAnchors[idx].y);
              if (d < bestDist) {
                bestDist = d;
                bestIdx = idx;
              }
            }
          }
          if (bestIdx >= 0) {
            bands[bestIdx].push(it);
          } else if (
            p > 1 &&
            it.y < nikAnchors[0].y &&
            !isExcludeNoiseItem(it.s) &&
            rawRows.length > 0
          ) {
            preAnchorItems.push(it);
          }
        }

        // Tangani lanjutan baris terpotong vertikal di atas halaman lanjutan (tanpa NIK baru)
        if (preAnchorItems.length > 0 && rawRows.length > 0) {
          const contRow = extractRowFromBand(preAnchorItems, sharedBounds, fileName, p);
          const prevRow = rawRows[rawRows.length - 1];
          if (contRow && !contRow.nik && (contRow.noFile === '-' || contRow.noFile === prevRow.noFile)) {
            if (contRow.alamat && !prevRow.alamat.includes(contRow.alamat)) {
              prevRow.alamat = `${prevRow.alamat} ${contRow.alamat}`.trim();
            }
            if (
              contRow.rawKeterangan &&
              !prevRow.rawKeterangan.toUpperCase().includes(contRow.rawKeterangan.toUpperCase())
            ) {
              prevRow.rawKeterangan = normalizeWhitespace(
                `${prevRow.rawKeterangan} ${contRow.rawKeterangan}`
              );
            }
          }
        }

        for (const band of bands) {
          const parsed = extractRowFromBand(band, sharedBounds, fileName, p);
          if (parsed) pageRows.push(parsed);
        }
      }

      rawRows.push(...pageRows);
    }

    if (totalTextItems === 0) {
      throw new Error(
        `File PDF "${fileName}" tidak memiliki lapisan teks (hasil scan gambar). Unggah file Excel (.xlsx/.csv) atau PDF digital asli dari Dinas.`
      );
    }

    if (rawRows.length === 0) {
      throw new Error(
        `Tidak ditemukan tabel daftar KPM / Keterangan Bansos pada "${fileName}". Pastikan file memiliki kolom NAMA, NIK, dan KETERANGAN BANSOS.`
      );
    }

    if (firstPageMissingKetHeader && rawRows.every((r) => !r.rawKeterangan)) {
      throw new Error(
        `FILE DITOLAK — PDF "${fileName}" tidak memuat kolom Keterangan Bansos (terpotong saat ekspor PDF). Mohon unggah file Excel (.xlsx/.csv) asli atau ekspor ulang PDF dalam mode Fit All Columns on One Page.`
      );
    }

    const rows = finalizeVerifiedRows(rawRows);
    rows.forEach((row, idx) => {
      if (!row.noFile || row.noFile === '-') {
        row.noFile = String(idx + 1);
      }
    });

    const numericNos = rows.map((r) => Number(r.noFile)).filter((n) => Number.isFinite(n) && n > 0);
    const maxNo = numericNos.length > 0 ? Math.max(...numericNos) : 0;
    if (maxNo > rows.length && maxNo <= rows.length + 10) {
      const noSet = new Set(numericNos);
      const missing: number[] = [];
      for (let n = 1; n <= maxNo; n += 1) {
        if (!noSet.has(n)) missing.push(n);
      }
      if (missing.length > 0) {
        warnings.push(`Nomor urut ${missing.join(', ')} tidak ditemukan di file "${fileName}".`);
      }
    }

    return {
      documentTitle: documentTitle || fileName.replace(/\.pdf$/i, ''),
      sourceFormat: 'pdf',
      parseMethod: usedGrid ? 'pdf_grid' : usedAnchor ? 'pdf_anchor' : 'pdf_grid',
      sourceFiles: [fileName],
      totalPages,
      rows,
      summary: buildExcludeSummary(rows),
      warnings,
    };
  } finally {
    await destroy();
  }
}

export async function parseExcludeFile(file: File): Promise<ExcludeParseResult> {
  const lower = file.name.toLowerCase();
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
    return parseExcludeSpreadsheet(bytes, file.name);
  }
  if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
    return parseExcludePdf(bytes, file.name);
  }
  throw new Error(
    `Format file "${file.name}" tidak didukung. Unggah file Excel (.xlsx / .xls / .csv) atau PDF digital utuh.`
  );
}

export async function parseExcludeFiles(files: File[]): Promise<ExcludeParseResult> {
  if (files.length === 0) {
    throw new Error('Pilih minimal satu berkas Exclude Dinas (.xlsx / .xls / .csv / .pdf).');
  }
  if (files.length === 1) {
    return parseExcludeFile(files[0]);
  }

  const parsedList: ExcludeParseResult[] = [];
  for (const f of files) {
    parsedList.push(await parseExcludeFile(f));
  }

  const combinedRaw: Omit<VerifiedBansosRow, 'rowIndex'>[] = [];
  const allWarnings: string[] = [];
  let totalPages = 0;
  const formats = new Set<'excel' | 'pdf'>();
  const methods = new Set<'spreadsheet' | 'pdf_grid' | 'pdf_anchor'>();

  for (const res of parsedList) {
    if (res.sourceFormat === 'excel' || res.sourceFormat === 'pdf') formats.add(res.sourceFormat);
    if (res.parseMethod !== 'mixed') methods.add(res.parseMethod);
    totalPages += res.totalPages;
    allWarnings.push(...res.warnings);
    for (const r of res.rows) {
      const { rowIndex: _drop, ...rest } = r;
      combinedRaw.push(rest);
    }
  }

  const rows = finalizeVerifiedRows(combinedRaw);
  const summary = buildExcludeSummary(rows);
  if (summary.duplicateNikCount > 0) {
    allWarnings.push(
      `Terdapat ${summary.duplicateNikCount} NIK yang muncul lebih dari sekali di gabungan berkas verifikasi.`
    );
  }

  return {
    documentTitle: parsedList.map((p) => p.documentTitle).join(' + '),
    sourceFormat: formats.size > 1 ? 'mixed' : formats.has('pdf') ? 'pdf' : 'excel',
    parseMethod:
      methods.size > 1
        ? 'mixed'
        : methods.has('pdf_grid')
          ? 'pdf_grid'
          : methods.has('pdf_anchor')
            ? 'pdf_anchor'
            : 'spreadsheet',
    sourceFiles: files.map((f) => f.name),
    totalPages,
    rows,
    summary,
    warnings: allWarnings,
  };
}
