import * as XLSX from 'xlsx';
import {
  ItemBantuan,
  KpmRecord,
  ProposalRecord,
  ProposalSlotMap,
  WilayahKabKota,
} from '../types/kpm';
import {
  buildMergedProposalSlots,
  hasRenderableMedia,
  resolveProposalSlotStateForGroup,
} from './imageProcessor';

export type ExcludeCategory =
  | 'exclude_judol'
  | 'exclude_peruntukan'
  | 'exclude_listrik'
  | 'exclude_burekol'
  | 'exclude_lainnya'
  | 'aman';

export interface ExcludeParsedRow {
  no: number;
  noText: string;
  nama: string;
  nik: string;
  alamat: string;
  desil: string;
  keteranganBansos: string;
  isExclude: boolean;
  category: ExcludeCategory;
  categoryLabel: string;
  pageNumber?: number;
}

export interface ExcludeParseResult {
  documentTitle: string;
  sourceFormat: 'pdf' | 'excel';
  parseMethod: 'pdf_grid' | 'pdf_anchor' | 'spreadsheet';
  totalPages: number;
  rows: ExcludeParsedRow[];
  warnings: string[];
}

export interface ExcludeMatchedRecordInfo {
  record: KpmRecord;
  matchBy: 'nik' | 'nama';
  inTargetProposal: boolean;
  proposalId: string;
  proposalName: string;
  proposalTahun: string;
  slotNumber: number | null;
  hasReceivedGoods: boolean;
  hasPenerimaPhoto: boolean;
  isHadir: boolean;
}

export interface ExcludeReconciledRow extends ExcludeParsedRow {
  rowKey: string;
  matched: ExcludeMatchedRecordInfo | null;
  /** Bahaya tinggi: terdeteksi EXCLUDE / JUDOL tapi masih aktif di proposal atau sudah terima barang */
  isDangerActiveOrReceived: boolean;
  /** Peringatan: status sebenarnya AMAN/BERSIH tapi di MASDETA berstatus ditolak/keluar dari proposal target */
  isCleanButMissingOrRejected: boolean;
}

export interface ExcludeReconcileSummary {
  totalRows: number;
  totalExclude: number;
  totalAman: number;
  byCategory: Record<ExcludeCategory, number>;
  matchedInMasdeta: number;
  unmatchedInMasdeta: number;
  excludeStillInProposal: number;
  excludeAlreadyReceived: number;
  cleanButRejectedOrOutside: number;
  desilCounts: Record<string, number>;
}

export interface ExcludeReconcileResult {
  source: ExcludeParseResult;
  targetProposalId: string | null;
  targetProposalName: string | null;
  rows: ExcludeReconciledRow[];
  summary: ExcludeReconcileSummary;
}

export const EXCLUDE_CATEGORY_META: Record<
  ExcludeCategory,
  { label: string; shortLabel: string; isExclude: boolean }
> = {
  exclude_judol: {
    label: 'EXCLUDE — Judi Online',
    shortLabel: 'Judi Online',
    isExclude: true,
  },
  exclude_peruntukan: {
    label: 'EXCLUDE — Tidak Sesuai Peruntukan',
    shortLabel: 'Tidak Sesuai Peruntukan',
    isExclude: true,
  },
  exclude_listrik: {
    label: 'EXCLUDE — Daya Listrik > 2200',
    shortLabel: 'Daya Listrik > 2200',
    isExclude: true,
  },
  exclude_burekol: {
    label: 'EXCLUDE — Gagal Burekol',
    shortLabel: 'Gagal Burekol',
    isExclude: true,
  },
  exclude_lainnya: {
    label: 'EXCLUDE — Alasan Lainnya',
    shortLabel: 'Exclude Lainnya',
    isExclude: true,
  },
  aman: {
    label: 'AMAN (Tidak Exclude)',
    shortLabel: 'Aman / Bersih',
    isExclude: false,
  },
};

export function classifyExcludeStatus(rawKet: string): {
  isExclude: boolean;
  category: ExcludeCategory;
  categoryLabel: string;
} {
  const clean = (rawKet || '').replace(/\s+/g, ' ').trim();
  const upper = clean.toUpperCase();

  if (!upper || upper === '-' || upper === '—' || upper === '–') {
    return {
      isExclude: false,
      category: 'aman',
      categoryLabel: EXCLUDE_CATEGORY_META.aman.label,
    };
  }

  if (/JUDI\s*ONLINE|JUDOL/.test(upper)) {
    return {
      isExclude: true,
      category: 'exclude_judol',
      categoryLabel: EXCLUDE_CATEGORY_META.exclude_judol.label,
    };
  }

  if (/PERUNTUKAN|TIDAK\s+DIPERGUNAKAN/.test(upper)) {
    return {
      isExclude: true,
      category: 'exclude_peruntukan',
      categoryLabel: EXCLUDE_CATEGORY_META.exclude_peruntukan.label,
    };
  }

  if (/LISTRIK|2200|DAYA\s+LISTRIK/.test(upper)) {
    return {
      isExclude: true,
      category: 'exclude_listrik',
      categoryLabel: EXCLUDE_CATEGORY_META.exclude_listrik.label,
    };
  }

  if (/GAGAL\s*BUREKOL|EXCLUDE[^A-Z]*BUREKOL|BUREKOL[^A-Z]*EXCLUDE/.test(upper)) {
    return {
      isExclude: true,
      category: 'exclude_burekol',
      categoryLabel: EXCLUDE_CATEGORY_META.exclude_burekol.label,
    };
  }

  if (
    /\bEXCLUDE\b|\bEXCLUDED\b|TERINDIKASI|BLACKLIST|TIDAK\s+LAYAK|\bASN\b|\bPNS\b|\bTNI\b|\bPOLRI\b|MENINGGAL|GANDA|DOBEL/.test(
      upper
    )
  ) {
    return {
      isExclude: true,
      category: 'exclude_lainnya',
      categoryLabel: EXCLUDE_CATEGORY_META.exclude_lainnya.label,
    };
  }

  return {
    isExclude: false,
    category: 'aman',
    categoryLabel: EXCLUDE_CATEGORY_META.aman.label,
  };
}

function normalizeWhitespace(text: string): string {
  return (text || '')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .trim();
}

function normalizeNikDigits(raw: string): string {
  return (raw || '').replace(/\D+/g, '').trim();
}

function normalizeNameKey(raw: string): string {
  return (raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeDesilValue(raw: string): string {
  const clean = (raw || '').replace(/\s+/g, ' ').trim().toUpperCase();
  if (!clean || clean === '-' || clean === '—') return '-';
  const numMatch = clean.match(/\b(10|[1-9])\b/);
  if (numMatch) return numMatch[1];
  return clean;
}

// ======================== DETERMINISTIC PDF PARSER ========================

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

interface HBandsMeta {
  y: number;
  minX: number;
  maxX: number;
  span: number;
}

type PdfjsModule = typeof import('pdfjs-dist/legacy/build/pdf.mjs');

let excludePdfjsPromise: Promise<PdfjsModule> | null = null;

async function getExcludePdfjs(): Promise<PdfjsModule> {
  if (!excludePdfjsPromise) {
    excludePdfjsPromise = (async () => {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      if (typeof window !== 'undefined' && pdfjs.GlobalWorkerOptions) {
        try {
          const workerMod = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
          if (workerMod && typeof workerMod.default === 'string' && workerMod.default) {
            pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;
          }
        } catch {
          // Fallback to main-thread worker if URL cannot be resolved
        }
      }
      return pdfjs;
    })();
  }
  return excludePdfjsPromise;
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

function clusterHSegments(segments: HSegment[], minSpan: number, tol = 2.5): HBandsMeta[] {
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
    .map((c) => ({
      y: c.ySum / c.count,
      minX: c.minX,
      maxX: c.maxX,
      span: c.maxX - c.minX,
    }))
    .filter((c) => c.span >= minSpan);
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
      // Abaikan path yang hanya dipakai sebagai clipping mask (eoClip / clip / endPath)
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
            rawHSegments.push({ y: yTop, xL, xR });
            rawHSegments.push({ y: yBot, xL, xR });
            rawVLines.push(xL);
            rawVLines.push(xR);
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
        rawHSegments.push({ y: yTop, xL, xR });
        rawHSegments.push({ y: yBot, xL, xR });
        rawVLines.push(xL);
        rawVLines.push(xR);
      }
    }
  }

  const hBandsMeta = clusterHSegments(rawHSegments, minHWidth, 2.2);
  const hLines = hBandsMeta.map((b) => b.y);
  const vLines = clusterValues(rawVLines, 3.0);
  return { hLines, vLines };
}

interface ExcludeColBounds {
  nikLeft: number;
  nikRight: number;
  alamatLeft: number;
  alamatRight: number;
  desilLeft: number;
  desilRight: number;
  ketLeft: number;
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
): { bounds: ExcludeColBounds; headerY: number } | null {
  // Cari baris yang memuat header tabel ("NAMA" + "NIK" atau "KETERANGAN"/"BANSOS"/"DESIL")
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
    const joined = grp.items
      .map((i) => i.s.toUpperCase())
      .join(' ')
      .replace(/\s+/g, ' ');
    if (
      joined.includes('NAMA') &&
      joined.includes('NIK') &&
      (joined.includes('KETERANGAN') ||
        joined.includes('BANSOS') ||
        joined.includes('KET') ||
        joined.includes('DESIL') ||
        joined.includes('STATUS'))
    ) {
      const findToken = (re: RegExp) =>
        grp.items.find((it) => re.test(it.s.trim().toUpperCase()));

      const namaTok = findToken(/^NAMA$/);
      const nikTok = findToken(/^NIK$/);
      const alamatTok = findToken(/^ALAMAT$/);
      const desilTok = findToken(/^DESI|^DESIL$/);
      const ketTok = findToken(/KETERANGAN|KET\s*BANSOS|BANSOS|STATUS|EXCLUDE/);

      if (!nikTok) continue;

      const namaRight = namaTok ? namaTok.x + namaTok.w : nikTok.x - 45;
      const nikCenter = nikTok.x + nikTok.w / 2;
      const alamatCenter = alamatTok ? alamatTok.x + alamatTok.w / 2 : nikCenter + 120;

      // Cari sampel angka NIK 16-digit di halaman untuk kalibrasi batas X kolom NIK secara presisi
      const nikSamples = items.filter(
        (it) =>
          it.y > grp.y + 4 &&
          /^\d{16}$/.test(it.s.replace(/\s+/g, '')) &&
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

      // Kalibrasi batas kolom DESIL berdasarkan posisi angka 1-10 di bawah header DESIL bila tersedia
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
            ) ??
            Math.min(desilTok.x - 4, sampleDesilLeft ?? desilTok.x - 4)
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
        bounds: {
          nikLeft,
          nikRight,
          alamatLeft,
          alamatRight: desilLeft,
          desilLeft,
          desilRight: desilTok ? desilRight : desilLeft,
          ketLeft,
        },
      };
    }
  }
  return null;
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
  pageNumber: number
): ExcludeParsedRow | null {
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
  const nikMatch = rawNikText.match(/\d{16}/);
  const nikDigits = nikMatch ? nikMatch[0] : normalizeNikDigits(rawNikText);

  const leftText = joinCellItems(leftItems);
  // Abaikan baris header atau pemisah section (mis. "DESIL 1", "DAFTAR NAMA PENERIMA BARANG")
  const upperAll = `${leftText} ${rawNikText}`.toUpperCase();
  if (
    /^NO\b/.test(upperAll) &&
    upperAll.includes('NAMA') &&
    upperAll.includes('NIK')
  ) {
    return null;
  }
  if (/^DESIL\s*\d+$/i.test(leftText.trim()) && !nikDigits) {
    return null;
  }

  // Wajib punya NIK 16 digit ATAU (nomor + nama) yang valid
  let no = 0;
  let nama = leftText;
  const noNamaMatch = leftText.match(/^(\d{1,4})\s+(.+)$/);
  if (noNamaMatch) {
    no = Number(noNamaMatch[1]);
    nama = noNamaMatch[2].trim();
  } else if (/^\d{1,4}$/.test(leftText)) {
    no = Number(leftText);
    nama = '';
  }

  if (!nikDigits && (!no || !nama)) return null;
  if (!nama && nikDigits.length !== 16) return null;
  // Tolak baris footer seperti "Page 1 of 2" atau judul dokumen
  if (/^(DAFTAR\s+NAMA|KECAMATAN|KELURAHAN|PAGE\s+\d+)/i.test(nama) && !nikDigits) {
    return null;
  }

  const alamat = joinCellItems(alamatItems);
  const desil = normalizeDesilValue(joinCellItems(desilItems));
  const rawKet = joinCellItems(ketItems);
  const keteranganBansos = rawKet || '-';
  const classification = classifyExcludeStatus(keteranganBansos);

  return {
    no,
    noText: no > 0 ? String(no) : '-',
    nama: nama.toUpperCase(),
    nik: nikDigits,
    alamat: alamat.toUpperCase(),
    desil,
    keteranganBansos,
    isExclude: classification.isExclude,
    category: classification.category,
    categoryLabel: classification.categoryLabel,
    pageNumber,
  };
}

export async function parseExcludePdfLocally(
  bytes: Uint8Array,
  fileName: string
): Promise<ExcludeParseResult> {
  const pdfjs = await getExcludePdfjs();
  const dataCopy = new Uint8Array(bytes);
  const loadingTask = pdfjs.getDocument({
    data: dataCopy,
    useWorkerFetch: false,
    disableFontFace: true,
    verbosity: 0,
  });

  try {
    const doc = await loadingTask.promise;
    const totalPages = doc.numPages;
    const rows: ExcludeParsedRow[] = [];
    const warnings: string[] = [];
    let documentTitle = '';
    let sharedBounds: ExcludeColBounds | null = null;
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
      let headerY = -1;
      if (detected) {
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

      // Jika header belum terdeteksi dari teks, infer kolom dari posisi item NIK 16-digit
      if (!sharedBounds) {
        const nikSample = items.find((it) => /^\d{16}$/.test(it.s.replace(/\s+/g, '')));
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
          };
        }
      }

      if (!sharedBounds) continue;

      // Filter item yang berada di atas header (judul) pada halaman yang memiliki header
      const dataItems = headerY >= 0 ? items.filter((it) => it.y > headerY + 4) : items;

      // Deteksi jangkar NIK 16-digit pada halaman ini (invariant anti-geser & anti-gabung baris)
      const nikAnchors = dataItems
        .filter(
          (it) =>
            it.x >= sharedBounds!.nikLeft - 12 &&
            it.x <= sharedBounds!.nikRight + 12 &&
            /\d{16}/.test(it.s.replace(/\s+/g, ''))
        )
        .sort((a, b) => a.y - b.y);

      // Strategi 1 (UTAMA — 100% Anti-Geser): Segmen baris ketat berdasarkan garis horizontal tabel (hLines),
      // HANYA dipakai bila setiap band memuat maksimal 1 NIK dan mencakup seluruh NIK di halaman ini.
      const usableHLines =
        headerY >= 0 ? geom.hLines.filter((hy) => hy >= headerY - 6) : geom.hLines;

      let pageRows: ExcludeParsedRow[] = [];
      if (usableHLines.length >= 2) {
        const bands: PdfTextItem[][] = Array.from({ length: usableHLines.length - 1 }, () => []);
        for (const it of dataItems) {
          let assigned = -1;
          for (let b = 0; b < usableHLines.length - 1; b += 1) {
            const top = usableHLines[b];
            const bot = usableHLines[b + 1];
            if (it.y >= top - 1.2 && it.y <= bot + 1.2) {
              assigned = b;
              break;
            }
          }
          if (assigned >= 0) {
            bands[assigned].push(it);
          }
        }

        // Validasi ketat: apakah garis horizontal benar-benar memisahkan 1 baris = 1 NIK?
        let gridValid = true;
        let nikCoveredCount = 0;
        for (const band of bands) {
          const nikCountInBand = band.filter(
            (it) =>
              it.x >= sharedBounds!.nikLeft - 12 &&
              it.x <= sharedBounds!.nikRight + 12 &&
              /\d{16}/.test(it.s.replace(/\s+/g, ''))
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
            const parsed = extractRowFromBand(band, sharedBounds, p);
            if (parsed) pageRows.push(parsed);
          }
          if (pageRows.length > 0) {
            usedGrid = true;
          }
        }
      }

      // Strategi 2 (Deterministik Presisi untuk PDF ekspor Excel tanpa garis penuh / hanya highlight):
      // Jangkar 16-digit NIK -> hitung batas titik tengah (midpoint) antar baris NIK.
      if (pageRows.length === 0 && nikAnchors.length > 0) {
        usedAnchor = true;
        const bands: PdfTextItem[][] = Array.from({ length: nikAnchors.length }, () => []);
        for (const it of dataItems) {
          let bestIdx = -1;
          let bestDist = Infinity;
          for (let idx = 0; idx < nikAnchors.length; idx += 1) {
            const prevGap =
              idx === 0
                ? Math.min(18, idx + 1 < nikAnchors.length ? (nikAnchors[1].y - nikAnchors[0].y) * 0.65 : 14)
                : (nikAnchors[idx].y - nikAnchors[idx - 1].y) / 2;
            const nextGap =
              idx === nikAnchors.length - 1
                ? Math.min(18, idx > 0 ? (nikAnchors[idx].y - nikAnchors[idx - 1].y) * 0.65 : 14)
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
          }
        }

        for (const band of bands) {
          const parsed = extractRowFromBand(band, sharedBounds, p);
          if (parsed) pageRows.push(parsed);
        }
      }

      rows.push(...pageRows);
    }

    if (totalTextItems === 0) {
      throw new Error(
        `File PDF "${fileName}" tidak memiliki lapisan teks (hasil scan gambar). Demi akurasi 100% tanpa tebakan AI, unggah file PDF digital asli atau file Excel (.xlsx / .xls) dari Dinas.`
      );
    }

    if (rows.length === 0) {
      throw new Error(
        `Tidak ditemukan tabel daftar KPM / Keterangan Bansos pada "${fileName}". Pastikan file memiliki kolom NAMA, NIK, dan KETERANGAN BANSOS.`
      );
    }

    // Beri nomor urut cadangan bila file tidak punya kolom NO
    rows.forEach((row, idx) => {
      if (!row.no || row.no <= 0) {
        row.no = idx + 1;
        row.noText = String(idx + 1);
      }
    });

    // Cek apakah ada nomor urut yang terlewat (indikasi baris terpotong/aneh)
    const numericNos = rows.map((r) => r.no).filter((n) => n > 0);
    const maxNo = numericNos.length > 0 ? Math.max(...numericNos) : 0;
    if (maxNo > rows.length && maxNo <= rows.length + 10) {
      const noSet = new Set(numericNos);
      const missing: number[] = [];
      for (let n = 1; n <= maxNo; n += 1) {
        if (!noSet.has(n)) missing.push(n);
      }
      if (missing.length > 0) {
        warnings.push(`Nomor urut ${missing.join(', ')} tidak ditemukan di file sumber.`);
      }
    }

    return {
      documentTitle: documentTitle || fileName.replace(/\.pdf$/i, ''),
      sourceFormat: 'pdf',
      parseMethod: usedGrid ? 'pdf_grid' : usedAnchor ? 'pdf_anchor' : 'pdf_grid',
      totalPages,
      rows,
      warnings,
    };
  } finally {
    try {
      await loadingTask.destroy();
    } catch {
      // ignore cleanup error
    }
  }
}

// ======================== DETERMINISTIC EXCEL / CSV PARSER ========================

function readSpreadsheetCellText(sheet: XLSX.WorkSheet, rowIdx: number, colIdx: number): string {
  const addr = XLSX.utils.encode_cell({ r: rowIdx, c: colIdx });
  const cell = sheet[addr];
  if (!cell) return '';
  if (cell.t === 'n' && typeof cell.v === 'number') {
    // Pastikan NIK 16 digit tidak berubah ke notasi ilmiah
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

export async function parseExcludeSpreadsheetLocally(
  bytes: Uint8Array,
  fileName: string
): Promise<ExcludeParseResult> {
  const wb = XLSX.read(bytes, { type: 'array', raw: false });
  const firstSheetName = wb.SheetNames[0];
  if (!firstSheetName) {
    throw new Error(`File "${fileName}" tidak memiliki lembar kerja (sheet).`);
  }
  const sheet = wb.Sheets[firstSheetName];
  const ref = sheet['!ref'];
  if (!ref) {
    throw new Error(`Sheet "${firstSheetName}" pada "${fileName}" kosong.`);
  }
  const range = XLSX.utils.decode_range(ref);

  let headerRow = -1;
  let colNo = -1;
  let colNama = -1;
  let colNik = -1;
  let colAlamat = -1;
  let colDesil = -1;
  let colKet = -1;
  const titleParts: string[] = [];

  const maxScanRow = Math.min(range.e.r, range.s.r + 20);
  for (let r = range.s.r; r <= maxScanRow; r += 1) {
    const rowCells: string[] = [];
    for (let c = range.s.c; c <= range.e.c; c += 1) {
      rowCells.push(readSpreadsheetCellText(sheet, r, c));
    }
    const upperCells = rowCells.map((s) => s.toUpperCase().replace(/\s+/g, ' ').trim());
    const idxNama = upperCells.findIndex((s) => s === 'NAMA' || s.startsWith('NAMA '));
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
      headerRow = r;
      colNo = range.s.c + upperCells.findIndex((s) => s === 'NO' || s === 'NO.' || s === 'NOMOR');
      if (colNo < range.s.c) colNo = -1;
      colNama = range.s.c + idxNama;
      colNik = idxNik >= 0 ? range.s.c + idxNik : -1;
      const idxAlamat = upperCells.findIndex((s) => s.includes('ALAMAT'));
      colAlamat = idxAlamat >= 0 ? range.s.c + idxAlamat : -1;
      const idxDesil = upperCells.findIndex((s) => s.includes('DESIL'));
      colDesil = idxDesil >= 0 ? range.s.c + idxDesil : -1;
      colKet = idxKet >= 0 ? range.s.c + idxKet : -1;
      break;
    } else {
      const nonEmpty = rowCells.filter(Boolean).join(' ').trim();
      if (nonEmpty) titleParts.push(nonEmpty);
    }
  }

  if (headerRow < 0 || colNama < 0) {
    throw new Error(
      `Header kolom (NAMA, NIK, KETERANGAN BANSOS) tidak ditemukan pada "${fileName}". Pastikan baris judul kolom tersedia di bagian atas tabel.`
    );
  }

  const rows: ExcludeParsedRow[] = [];
  for (let r = headerRow + 1; r <= range.e.r; r += 1) {
    const rawNo = colNo >= 0 ? readSpreadsheetCellText(sheet, r, colNo) : '';
    const rawNama = normalizeWhitespace(readSpreadsheetCellText(sheet, r, colNama));
    const rawNik = colNik >= 0 ? readSpreadsheetCellText(sheet, r, colNik) : '';
    const rawAlamat = colAlamat >= 0 ? normalizeWhitespace(readSpreadsheetCellText(sheet, r, colAlamat)) : '';
    const rawDesil = colDesil >= 0 ? readSpreadsheetCellText(sheet, r, colDesil) : '';
    const rawKet = colKet >= 0 ? normalizeWhitespace(readSpreadsheetCellText(sheet, r, colKet)) : '';

    if (!rawNama && !rawNik) continue;
    if (/^DESIL\s*\d+$/i.test(rawNama) && !rawNik) continue;

    const nikDigits = normalizeNikDigits(rawNik);
    const noNum = Number(rawNo.replace(/\D+/g, '')) || rows.length + 1;
    const keteranganBansos = rawKet || '-';
    const classification = classifyExcludeStatus(keteranganBansos);

    rows.push({
      no: noNum,
      noText: String(noNum),
      nama: rawNama.toUpperCase(),
      nik: nikDigits,
      alamat: rawAlamat.toUpperCase(),
      desil: normalizeDesilValue(rawDesil),
      keteranganBansos,
      isExclude: classification.isExclude,
      category: classification.category,
      categoryLabel: classification.categoryLabel,
    });
  }

  if (rows.length === 0) {
    throw new Error(`Tidak ditemukan baris data KPM pada "${fileName}".`);
  }

  return {
    documentTitle:
      normalizeWhitespace(titleParts.slice(0, 2).join(' — ')) ||
      fileName.replace(/\.(xlsx|xls|csv)$/i, ''),
    sourceFormat: 'excel',
    parseMethod: 'spreadsheet',
    totalPages: 1,
    rows,
    warnings: [],
  };
}

export async function parseExcludeFileLocally(file: File): Promise<ExcludeParseResult> {
  const lower = file.name.toLowerCase();
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
    return parseExcludeSpreadsheetLocally(bytes, file.name);
  }
  if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
    return parseExcludePdfLocally(bytes, file.name);
  }
  throw new Error(
    `Format file "${file.name}" tidak didukung. Unggah file PDF digital (.pdf) atau Excel (.xlsx / .xls / .csv) dari Dinas.`
  );
}

// ======================== CROSS-CHECK DENGAN DATA MASDETA ========================

export function reconcileExcludeWithRecords(params: {
  source: ExcludeParseResult;
  records: KpmRecord[];
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  wilayahList: WilayahKabKota[];
  proposalSlotMap?: ProposalSlotMap;
  targetProposalId?: string | null;
}): ExcludeReconcileResult {
  const {
    source,
    records,
    proposals,
    items,
    wilayahList,
    proposalSlotMap = {},
    targetProposalId = null,
  } = params;

  const targetProposal = targetProposalId
    ? proposals.find((p) => p.id === targetProposalId) || null
    : null;

  // Bangun peta slot number per record.id untuk setiap proposal agar nomor urut 100% akurat
  const slotByRecordId = new Map<string, number>();
  const proposalById = new Map<string, ProposalRecord>();
  proposals.forEach((p) => proposalById.set(p.id, p));

  const proposalsToIndex = targetProposal ? [targetProposal] : proposals;
  for (const prop of proposalsToIndex) {
    const propRecords = records.filter(
      (r) =>
        r.validasi === 'accepted' &&
        (r.proposalId
          ? r.proposalId === prop.id
          : r.proposal.trim().toLowerCase() === prop.namaProposal.trim().toLowerCase() &&
            r.tahun === prop.tahun)
    );
    if (propRecords.length === 0) continue;
    const { state: slotState } = resolveProposalSlotStateForGroup(
      proposalSlotMap,
      prop.id,
      prop.namaProposal,
      prop.tahun,
      proposals
    );
    const merged = buildMergedProposalSlots({
      groupRecords: propRecords,
      slotState,
      proposals,
      catalog: items,
      wilayahList,
    });
    for (const entry of merged) {
      if (entry.kind === 'kpm') {
        slotByRecordId.set(entry.record.id, entry.slotNumber);
      }
    }
  }

  // Indeks record MASDETA berdasarkan NIK (prioritas 1) dan Nama (prioritas 2)
  const recordsByNik = new Map<string, KpmRecord[]>();
  const recordsByName = new Map<string, KpmRecord[]>();
  for (const rec of records) {
    const nik = normalizeNikDigits(rec.nikKtp);
    if (nik.length >= 12) {
      const list = recordsByNik.get(nik) || [];
      list.push(rec);
      recordsByNik.set(nik, list);
    }
    const nm = normalizeNameKey(rec.nama);
    if (nm) {
      const list = recordsByName.get(nm) || [];
      list.push(rec);
      recordsByName.set(nm, list);
    }
  }

  const doesBelongToTarget = (rec: KpmRecord): boolean => {
    if (!targetProposal) return rec.validasi === 'accepted';
    if (rec.validasi !== 'accepted') return false;
    if (rec.proposalId) return rec.proposalId === targetProposal.id;
    return (
      rec.proposal.trim().toLowerCase() === targetProposal.namaProposal.trim().toLowerCase() &&
      rec.tahun === targetProposal.tahun
    );
  };

  const pickBestRecord = (candidates: KpmRecord[]): KpmRecord | null => {
    if (candidates.length === 0) return null;
    if (candidates.length === 1) return candidates[0];
    // Prioritas: 1) Aktif di targetProposal, 2) validasi === 'accepted', 3) terbaru
    const sorted = [...candidates].sort((a, b) => {
      const aT = doesBelongToTarget(a) ? 0 : a.validasi === 'accepted' ? 1 : a.validasi === 'pending' ? 2 : 3;
      const bT = doesBelongToTarget(b) ? 0 : b.validasi === 'accepted' ? 1 : b.validasi === 'pending' ? 2 : 3;
      if (aT !== bT) return aT - bT;
      return (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '');
    });
    return sorted[0];
  };

  const byCategory: Record<ExcludeCategory, number> = {
    exclude_judol: 0,
    exclude_peruntukan: 0,
    exclude_listrik: 0,
    exclude_burekol: 0,
    exclude_lainnya: 0,
    aman: 0,
  };
  const desilCounts: Record<string, number> = {};
  let totalExclude = 0;
  let totalAman = 0;
  let matchedInMasdeta = 0;
  let unmatchedInMasdeta = 0;
  let excludeStillInProposal = 0;
  let excludeAlreadyReceived = 0;
  let cleanButRejectedOrOutside = 0;

  const reconciledRows: ExcludeReconciledRow[] = source.rows.map((row, idx) => {
    byCategory[row.category] += 1;
    if (row.isExclude) totalExclude += 1;
    else totalAman += 1;

    const dKey = row.desil || '-';
    desilCounts[dKey] = (desilCounts[dKey] || 0) + 1;

    const nikKey = normalizeNikDigits(row.nik);
    let matchBy: 'nik' | 'nama' = 'nik';
    let matchedRec = nikKey ? pickBestRecord(recordsByNik.get(nikKey) || []) : null;
    if (!matchedRec) {
      const nameKey = normalizeNameKey(row.nama);
      matchedRec = nameKey ? pickBestRecord(recordsByName.get(nameKey) || []) : null;
      matchBy = 'nama';
    }

    let matched: ExcludeMatchedRecordInfo | null = null;
    if (matchedRec) {
      matchedInMasdeta += 1;
      const propObj = matchedRec.proposalId ? proposalById.get(matchedRec.proposalId) : undefined;
      const inTargetProposal = doesBelongToTarget(matchedRec);
      const hasPenerimaPhoto = Boolean(
        matchedRec.documents?.penerima && hasRenderableMedia(matchedRec.documents.penerima)
      );
      const isHadir = Boolean(matchedRec.attendance?.present);
      const hasSignedBast = Boolean(matchedRec.bast?.signedAt);
      const hasReceivedGoods = isHadir || hasPenerimaPhoto || hasSignedBast;

      matched = {
        record: matchedRec,
        matchBy,
        inTargetProposal,
        proposalId: matchedRec.proposalId || propObj?.id || '',
        proposalName: propObj?.namaProposal || matchedRec.proposal || '-',
        proposalTahun: propObj?.tahun || matchedRec.tahun || '-',
        slotNumber: slotByRecordId.get(matchedRec.id) ?? null,
        hasReceivedGoods,
        hasPenerimaPhoto,
        isHadir,
      };
    } else {
      unmatchedInMasdeta += 1;
    }

    const isDangerActiveOrReceived = Boolean(
      row.isExclude &&
        matched &&
        (matched.hasReceivedGoods ||
          (targetProposal ? matched.inTargetProposal : matched.record.validasi === 'accepted'))
    );

    if (row.isExclude && matched) {
      if (targetProposal ? matched.inTargetProposal : matched.record.validasi === 'accepted') {
        excludeStillInProposal += 1;
      }
      if (matched.hasReceivedGoods) {
        excludeAlreadyReceived += 1;
      }
    }

    const isCleanButMissingOrRejected = Boolean(
      !row.isExclude &&
        matched &&
        (matched.record.validasi === 'rejected' ||
          (targetProposal && !matched.inTargetProposal))
    );
    if (isCleanButMissingOrRejected) {
      cleanButRejectedOrOutside += 1;
    }

    return {
      ...row,
      rowKey: `${row.no}-${row.nik || idx}`,
      matched,
      isDangerActiveOrReceived,
      isCleanButMissingOrRejected,
    };
  });

  return {
    source,
    targetProposalId: targetProposal?.id || null,
    targetProposalName: targetProposal?.namaProposal || null,
    rows: reconciledRows,
    summary: {
      totalRows: reconciledRows.length,
      totalExclude,
      totalAman,
      byCategory,
      matchedInMasdeta,
      unmatchedInMasdeta,
      excludeStillInProposal,
      excludeAlreadyReceived,
      cleanButRejectedOrOutside,
      desilCounts,
    },
  };
}

// ======================== EXPORT RINGKASAN WHATSAPP & EXCEL ========================

export function buildExcludeWhatsAppSummary(result: ExcludeReconcileResult): string {
  const { summary, source, targetProposalName, rows } = result;
  const excludeRows = rows.filter((r) => r.isExclude);
  const judolRows = rows.filter((r) => r.category === 'exclude_judol');
  const otherExcludeRows = rows.filter(
    (r) => r.isExclude && r.category !== 'exclude_judol'
  );

  const lines: string[] = [
    `*VERIFIKASI AKURAT EXCLUDE / JUDOL (100% DATA ASLI DINAS)*`,
    `Sumber File: ${source.documentTitle}`,
    ...(targetProposalName ? [`Proposal MASDETA: ${targetProposalName}`] : []),
    `Total Data: ${summary.totalRows} KPM`,
    `• Total EXCLUDE: *${summary.totalExclude} KPM* (Judi Online: ${summary.byCategory.exclude_judol} | Peruntukan: ${summary.byCategory.exclude_peruntukan} | Daya Listrik: ${summary.byCategory.exclude_listrik} | Gagal Burekol: ${summary.byCategory.exclude_burekol}${summary.byCategory.exclude_lainnya > 0 ? ` | Lainnya: ${summary.byCategory.exclude_lainnya}` : ''})`,
    `• AMAN / BERSIH: *${summary.totalAman} KPM*`,
  ];

  if (summary.excludeAlreadyReceived > 0 || summary.excludeStillInProposal > 0) {
    lines.push(
      `⚠️ Perhatian di MASDETA: ${summary.excludeStillInProposal} KPM Exclude masih aktif di proposal (${summary.excludeAlreadyReceived} sudah hadir/foto terima barang).`
    );
  }
  if (summary.cleanButRejectedOrOutside > 0) {
    lines.push(
      `ℹ️ ${summary.cleanButRejectedOrOutside} KPM yang sebenarnya AMAN/BERSIH tercatat keluar/ditolak di MASDETA — mohon cek ulang.`
    );
  }

  if (judolRows.length > 0) {
    lines.push('', `*A. TERDETEKSI JUDI ONLINE (${judolRows.length} KPM):*`);
    judolRows.forEach((r) => {
      const slotInfo = r.matched?.slotNumber ? ` [Slot ${String(r.matched.slotNumber).padStart(2, '0')}]` : '';
      const recvInfo = r.matched?.hasReceivedGoods ? ' — ⚠️ SUDAH TERIMA/HADIR' : '';
      lines.push(
        `No.${r.no} ${r.nama} (${r.nik || '-'}) · Desil ${r.desil}${slotInfo}${recvInfo}\n   Ket: ${r.keteranganBansos}`
      );
    });
  }

  if (otherExcludeRows.length > 0) {
    lines.push('', `*B. EXCLUDE LAINNYA (${otherExcludeRows.length} KPM):*`);
    otherExcludeRows.forEach((r) => {
      const slotInfo = r.matched?.slotNumber ? ` [Slot ${String(r.matched.slotNumber).padStart(2, '0')}]` : '';
      const recvInfo = r.matched?.hasReceivedGoods ? ' — ⚠️ SUDAH TERIMA/HADIR' : '';
      lines.push(
        `No.${r.no} ${r.nama} (${r.nik || '-'}) · Desil ${r.desil}${slotInfo}${recvInfo}\n   Ket: ${r.keteranganBansos}`
      );
    });
  }

  if (excludeRows.length === 0) {
    lines.push('', 'Tidak ditemukan data EXCLUDE pada file ini. Seluruh KPM berstatus AMAN.');
  }

  return lines.join('\n');
}

export function exportExcludeResultToXlsx(result: ExcludeReconcileResult): string {
  const wb = XLSX.utils.book_new();

  const toSheetRow = (r: ExcludeReconciledRow) => ({
    'NO (FILE)': r.no,
    NAMA: r.nama,
    NIK: r.nik || '-',
    ALAMAT: r.alamat || '-',
    DESIL: r.desil || '-',
    'STATUS VERIFIKASI': r.isExclude ? 'EXCLUDE' : 'AMAN',
    'KATEGORI EXCLUDE': r.categoryLabel,
    'KETERANGAN BANSOS (ASLI DINAS)': r.keteranganBansos,
    'STATUS DI MASDETA': r.matched
      ? r.matched.record.validasi === 'accepted'
        ? `Aktif di Proposal (${r.matched.proposalName})`
        : r.matched.record.validasi === 'rejected'
          ? 'Arsip Ditolak'
          : 'Database'
      : 'Belum Ditemukan di MASDETA',
    'NO. SLOT PROPOSAL': r.matched?.slotNumber ?? '-',
    'ITEM BANTUAN': r.matched?.record.item || '-',
    PENGELOLA: r.matched?.record.pengelola || '-',
    'STATUS TERIMA BARANG': r.matched
      ? r.matched.hasReceivedGoods
        ? r.matched.hasPenerimaPhoto
          ? 'Sudah Hadir & Ada Foto Penerima'
          : 'Sudah Ditandai Hadir'
        : 'Belum Terima'
      : '-',
    'PERINGATAN AUDIT': r.isDangerActiveOrReceived
      ? r.matched?.hasReceivedGoods
        ? 'BAHAYA: EXCLUDE SUDAH TERIMA BARANG'
        : 'PERHATIAN: EXCLUDE MASIH AKTIF DI PROPOSAL'
      : r.isCleanButMissingOrRejected
        ? 'CEK ULANG: STATUS AMAN TAPI KELUAR/DITOLAK'
        : 'OK',
  });

  const buildSheet = (rows: ExcludeReconciledRow[]) => {
    const data = rows.map(toSheetRow);
    const ws = XLSX.utils.json_to_sheet(data);
    // Pastikan kolom NIK (kolom C / index 2) bertipe teks agar tidak berubah menjadi 6.17E+15
    for (let i = 0; i < rows.length; i += 1) {
      const addr = XLSX.utils.encode_cell({ r: i + 1, c: 2 });
      if (ws[addr]) {
        ws[addr].t = 's';
        ws[addr].v = rows[i].nik || '-';
      }
    }
    ws['!cols'] = [
      { wch: 10 },
      { wch: 26 },
      { wch: 20 },
      { wch: 46 },
      { wch: 8 },
      { wch: 14 },
      { wch: 30 },
      { wch: 44 },
      { wch: 30 },
      { wch: 12 },
      { wch: 16 },
      { wch: 18 },
      { wch: 26 },
      { wch: 36 },
    ];
    return ws;
  };

  XLSX.utils.book_append_sheet(wb, buildSheet(result.rows), 'Semua Data');
  XLSX.utils.book_append_sheet(
    wb,
    buildSheet(result.rows.filter((r) => r.isExclude)),
    'Hanya Exclude & Judol'
  );
  XLSX.utils.book_append_sheet(
    wb,
    buildSheet(result.rows.filter((r) => !r.isExclude)),
    'Hanya Aman'
  );

  const safeSlug = (result.targetProposalName || result.source.documentTitle || 'Exclude')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 48);
  const fileName = `Verifikasi_Exclude_${safeSlug}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}
