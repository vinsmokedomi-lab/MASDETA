import { BastExtractedRow, ProposalExtractedRow } from './troubleshootingReconciler';
import { loadPdfDocument, PdfjsModule } from './pdfJsLoader';

export interface LocalProposalPdfParseResult {
  documentTitle: string;
  rows: ProposalExtractedRow[];
  summaryPengelola: { name: string; count: number }[];
  totalTextItems: number;
  detectedWrongDocHint?: string;
}

export interface LocalBastPdfParseResult {
  documentTitle: string;
  rows: BastExtractedRow[];
  totalTextItems: number;
  detectedWrongDocHint?: string;
}

interface PdfTextItem {
  s: string;
  x: number;
  y: number;
  w: number;
  page: number;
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

async function extractPageGeometry(
  page: { getOperatorList: () => Promise<{ fnArray: number[]; argsArray: unknown[] }> },
  vpHeight: number,
  minHWidth: number,
  OPS: PdfjsModule['OPS']
): Promise<{ hLines: number[]; hBandsMeta: HBandsMeta[]; vLines: number[] }> {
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
      const nextFn = i + 1 < ops.fnArray.length ? ops.fnArray[i + 1] : -1;
      // Abaikan path clipping / endPath (mis. bounding box per-teks dari LibreOffice/Writer) agar tidak dianggap garis tabel
      if (
        paintOp === OPS.endPath ||
        paintOp === OPS.clip ||
        paintOp === OPS.eoClip ||
        nextFn === OPS.clip ||
        nextFn === OPS.eoClip
      ) {
        continue;
      }
      const subPaths: ArrayLike<number>[] = [];
      if (Array.isArray(args[1])) {
        for (const entry of args[1]) {
          if (entry && typeof (entry as ArrayLike<number>).length === 'number') {
            subPaths.push(entry as ArrayLike<number>);
          }
        }
      } else if (args[1] && typeof (args[1] as ArrayLike<number>).length === 'number') {
        subPaths.push(args[1] as ArrayLike<number>);
      }
      if (subPaths.length === 0) continue;

      for (const pathArr of subPaths) {
        let k = 0;
        let cx = 0;
        let cy = 0;
        let sx = 0;
        let sy = 0;

        while (k < pathArr.length) {
          const op = pathArr[k++];
          if (op === 0) {
            // moveTo
            if (k + 1 >= pathArr.length) break;
            const [px, py] = apply(pathArr[k++], pathArr[k++]);
            cx = px;
            cy = py;
            sx = px;
            sy = py;
          } else if (op === 1) {
            // lineTo
            if (k + 1 >= pathArr.length) break;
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
            // curveTo
            k += 6;
          } else if (op === 3) {
            // quadraticCurveTo
            k += 4;
          } else if (op === 4) {
            // closePath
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
          } else if (op === 5) {
            // rectangle
            if (k + 3 >= pathArr.length) break;
            const x = pathArr[k++];
            const y = pathArr[k++];
            const w = pathArr[k++];
            const h = pathArr[k++];
            const [px1, py1] = apply(x, y);
            const [px2, py2] = apply(x + w, y + h);
            const yTop = Math.min(vpHeight - py1, vpHeight - py2);
            const yBot = Math.max(vpHeight - py1, vpHeight - py2);
            const xL = Math.min(px1, px2);
            const xR = Math.max(px1, px2);

            if (xR - xL > 12 && yBot - yTop > 8) {
              rawVLines.push(xL, xR);
              rawHSegments.push({ y: yTop, xL, xR }, { y: yBot, xL, xR });
            } else if (xR - xL > 12 && yBot - yTop <= 3) {
              rawHSegments.push({ y: (yTop + yBot) / 2, xL, xR });
            } else if (yBot - yTop > 8 && xR - xL <= 3) {
              rawVLines.push((xL + xR) / 2);
            }
          } else {
            break;
          }
        }
      }
    }
  }

  const hBandsMeta = clusterHSegments(rawHSegments, minHWidth, 2.5);
  return {
    hLines: hBandsMeta.map((m) => m.y),
    hBandsMeta,
    vLines: clusterValues(rawVLines, 2.5),
  };
}

interface ParsedPageSnapshot {
  pageNum: number;
  vpWidth: number;
  vpHeight: number;
  textItems: PdfTextItem[];
  hLines: number[];
  hBandsMeta: HBandsMeta[];
  vLines: number[];
}

interface BastColBounds {
  noMaxX: number;
  namaMaxX: number;
  nikMaxX: number | null;
  alamatMaxX: number;
  barangMaxX: number;
}

type BastHeaderRole = 'no' | 'nama' | 'nik' | 'alamat' | 'barang' | 'vol';

interface HeaderCellCluster {
  text: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  role: BastHeaderRole | null;
}

function classifyBastHeaderCell(rawText: string): BastHeaderRole | null {
  const up = rawText.replace(/\s+/g, ' ').trim().toUpperCase();
  if (!up) return null;
  if (/^(NO\.?|NOMOR|NO\.?\s*URUT|URUT)$/.test(up)) return 'no';
  if (
    /^(NAMA(\s+(PENERIMA|LENGKAP|KPM|CALON\s+PENERIMA|PEMOHON|PENERIMA\s+BANTUAN))?|PENERIMA(\s+BANTUAN)?)$/.test(
      up
    )
  ) {
    return 'nama';
  }
  if (/^(NIK(\s*\/?\s*(KTP|NO\.?\s*KTP))?|N\.?I\.?K\.?|NO\.?\s*KTP)$/.test(up)) {
    return 'nik';
  }
  if (/^ALAMAT(\s+(LENGKAP|PENERIMA|KPM|DOMISILI|TINGGAL|RUMAH))?$/.test(up)) {
    return 'alamat';
  }
  if (
    /^((NAMA|JENIS|URAIAN|RINCIAN|DAFTAR|BENTUK|BIDANG)\s+)*(BARANG|BANTUAN|PAKET|USAHA|ALAT|KEGIATAN)(\s+(BANTUAN|USAHA|YANG\s+DITERIMA|DISERAHKAN))?$/.test(
      up
    )
  ) {
    return 'barang';
  }
  if (/^(VOL\.?|VOLUME|JML|JUMLAH|QTY|KUANTITAS|BANYAKNYA|SATUAN|HARGA)$/.test(up)) {
    return 'vol';
  }
  return null;
}

function isDividerCrossingText(x: number, textItems: PdfTextItem[]): boolean {
  for (const t of textItems) {
    if (t.w < 4) continue;
    if (t.x < x - 1.5 && t.x + t.w > x + 1.5) {
      return true;
    }
  }
  return false;
}

function findVerticalDividerBetween(
  vLines: number[],
  leftEdge: number,
  rightEdge: number,
  fallback: number,
  prefer: 'leftmost' | 'rightmost',
  textItems: PdfTextItem[] = []
): number {
  const candidates = vLines.filter((x) => x >= leftEdge - 2 && x <= rightEdge + 2);
  if (candidates.length === 0) return fallback;
  const nonCrossing =
    textItems.length > 0 ? candidates.filter((x) => !isDividerCrossingText(x, textItems)) : candidates;
  const pool = nonCrossing.length > 0 ? nonCrossing : candidates;
  return prefer === 'leftmost' ? pool[0] : pool[pool.length - 1];
}

function clusterItemsIntoHeaderCells(
  bandItems: PdfTextItem[],
  vLines: number[]
): HeaderCellCluster[] {
  if (bandItems.length === 0) return [];
  const sorted = [...bandItems].sort((a, b) => a.x - b.x || a.y - b.y);

  const buildCell = (items: PdfTextItem[]): HeaderCellCluster => {
    const byLine = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
    const text = byLine.map((t) => t.s).join(' ').replace(/\s+/g, ' ').trim();
    const minX = Math.min(...items.map((t) => t.x));
    const maxX = Math.max(...items.map((t) => t.x + Math.max(t.w, 6)));
    const minY = Math.min(...items.map((t) => t.y));
    const maxY = Math.max(...items.map((t) => t.y));
    return {
      text,
      minX,
      maxX,
      minY,
      maxY,
      role: classifyBastHeaderCell(text),
    };
  };

  if (vLines.length >= 4) {
    const groups = new Map<number, PdfTextItem[]>();
    for (const item of sorted) {
      const cx = item.x + item.w / 2;
      let colIdx = -1;
      for (let i = 0; i < vLines.length - 1; i += 1) {
        if (cx >= vLines[i] - 2 && cx <= vLines[i + 1] + 2) {
          colIdx = i;
          break;
        }
      }
      if (colIdx >= 0) {
        const list = groups.get(colIdx) || [];
        list.push(item);
        groups.set(colIdx, list);
      }
    }
    if (groups.size >= 3) {
      return Array.from(groups.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([, items]) => buildCell(items));
    }
  }

  // Fallback clustering berdasarkan tumpang-tindih horizontal / kedekatan vertikal dalam kolom yang sama
  const clusters: PdfTextItem[][] = [];
  for (const item of sorted) {
    const itemRight = item.x + Math.max(item.w, 6);
    const matchCluster = clusters.find((grp) => {
      const gMinX = Math.min(...grp.map((g) => g.x));
      const gMaxX = Math.max(...grp.map((g) => g.x + Math.max(g.w, 6)));
      const overlap = Math.min(itemRight, gMaxX) - Math.max(item.x, gMinX);
      if (overlap >= -4) return true;
      const sameLineClose = grp.some(
        (g) => Math.abs(g.y - item.y) <= 4 && Math.abs(item.x - (g.x + g.w)) <= 8
      );
      return sameLineClose;
    });
    if (matchCluster) {
      matchCluster.push(item);
    } else {
      clusters.push([item]);
    }
  }

  return clusters
    .map(buildCell)
    .sort((a, b) => a.minX - b.minX);
}

function extractBastHeaderCandidate(
  bandItems: PdfTextItem[],
  vLines: number[],
  textItems: PdfTextItem[],
  vpWidth: number
): { headerMinY: number; headerMaxY: number; colBounds: BastColBounds } | null {
  if (bandItems.length < 3 || bandItems.length > 40) return null;

  const cells = clusterItemsIntoHeaderCells(bandItems, vLines);
  const noCell = cells.find((c) => c.role === 'no');
  const namaCell = cells.find((c) => c.role === 'nama');
  const nikCell = cells.find((c) => c.role === 'nik');
  const alamatCell = cells.find((c) => c.role === 'alamat');
  const barangCell = cells.find((c) => c.role === 'barang');
  let volCell = cells.find((c) => c.role === 'vol');

  if (!volCell && barangCell) {
    const volToken = bandItems.find(
      (t) => t.x > barangCell.maxX - 2 && classifyBastHeaderCell(t.s) === 'vol'
    );
    if (volToken) {
      volCell = {
        text: volToken.s,
        minX: volToken.x,
        maxX: volToken.x + Math.max(volToken.w, 12),
        minY: volToken.y,
        maxY: volToken.y,
        role: 'vol',
      };
    }
  }

  if (!noCell || !namaCell || !barangCell) return null;
  if (!(noCell.minX < namaCell.minX && namaCell.minX < barangCell.minX)) return null;
  if (alamatCell && !(namaCell.minX < alamatCell.minX && alamatCell.minX < barangCell.minX)) {
    return null;
  }
  if (nikCell && !(namaCell.minX < nikCell.minX && nikCell.minX < barangCell.minX)) {
    return null;
  }

  const nextAfterNamaCell = nikCell || alamatCell || barangCell;
  const fallbackNoMaxX = (noCell.maxX + namaCell.minX) / 2 - 4;
  const fallbackNamaMaxX = (namaCell.maxX + nextAfterNamaCell.minX) / 2 - 5;
  const fallbackNikMaxX =
    nikCell && alamatCell ? (nikCell.maxX + alamatCell.minX) / 2 - 4 : null;
  const prevBeforeBarangCell = alamatCell || nikCell || namaCell;
  const fallbackAlamatMaxX = (prevBeforeBarangCell.maxX + barangCell.minX) / 2 - 4;
  const fallbackBarangMaxX = volCell
    ? (barangCell.maxX + volCell.minX) / 2 - 2
    : vpWidth;

  const noMaxX = findVerticalDividerBetween(
    vLines,
    noCell.maxX,
    namaCell.minX,
    fallbackNoMaxX,
    'leftmost',
    textItems
  );
  const namaMaxX = findVerticalDividerBetween(
    vLines,
    namaCell.maxX,
    nextAfterNamaCell.minX,
    fallbackNamaMaxX,
    'leftmost',
    textItems
  );
  const nikMaxX =
    nikCell && alamatCell
      ? findVerticalDividerBetween(
          vLines,
          nikCell.maxX,
          alamatCell.minX,
          fallbackNikMaxX!,
          'leftmost',
          textItems
        )
      : null;
  const alamatMaxX = findVerticalDividerBetween(
    vLines,
    prevBeforeBarangCell.maxX,
    barangCell.minX,
    fallbackAlamatMaxX,
    'rightmost',
    textItems
  );
  const barangMaxX = volCell
    ? findVerticalDividerBetween(
        vLines,
        barangCell.maxX,
        volCell.minX,
        fallbackBarangMaxX,
        'rightmost',
        textItems
      )
    : vpWidth;

  const matchedCells = [noCell, namaCell, nikCell, alamatCell, barangCell, volCell].filter(
    (c): c is HeaderCellCluster => Boolean(c)
  );
  return {
    headerMinY: Math.min(...matchedCells.map((c) => c.minY)),
    headerMaxY: Math.max(...matchedCells.map((c) => c.maxY)),
    colBounds: {
      noMaxX,
      namaMaxX,
      nikMaxX,
      alamatMaxX,
      barangMaxX,
    },
  };
}

function detectBastHeaderOnPage(
  page: ParsedPageSnapshot
): { headerMinY: number; headerMaxY: number; colBounds: BastColBounds } | null {
  const { textItems, vLines, vpWidth } = page;
  if (textItems.length === 0) return null;

  const uniqueYLevels = clusterValues(
    textItems.map((t) => t.y),
    6
  );

  for (const yBase of uniqueYLevels) {
    // 1. Coba header 1-baris rapat lebih dulu (mencegah baris data pertama pada tabel rapat ikut tergabung)
    const tightBand = textItems.filter((t) => t.y >= yBase - 4 && t.y <= yBase + 9);
    const tightHit = extractBastHeaderCandidate(tightBand, vLines, textItems, vpWidth);
    if (tightHit) return tightHit;

    // 2. Fallback untuk header multi-baris: saring baris data (NIK / barang BAST / satuan)
    const multiBand = textItems.filter((t) => {
      if (t.y < yBase - 4 || t.y > yBase + 22) return false;
      const compact = t.s.replace(/[\s-]+/g, '');
      if (/^\d{14,18}$/.test(compact)) return false;
      if (t.y > yBase + 6 && /^\d+\s*(UNIT|SET|PAKET|BUAH|PCS|BH)$/i.test(t.s)) return false;
      if (t.y > yBase + 6 && BAST_BARANG_KEYWORD_REGEX.test(t.s)) return false;
      return true;
    });
    const multiHit = extractBastHeaderCandidate(multiBand, vLines, textItems, vpWidth);
    if (multiHit) return multiHit;
  }

  return null;
}

const BAST_BARANG_KEYWORD_REGEX =
  /\b(KOMPOR|PANCI|OVEN|MIXER|MIKSER|TEFLON|SELANG|REGULATOR|DISPENSER|RICE\s+COOKER|MAGIC\s*COM|MESIN\s+JAHIT|MESIN\s+CUCI|KERANJANG|GERINDA|POTONG\s+PAPAN|SERUT|AMPLAS|MESIN\s+BOR|CUP\s+ES|TERMOS|TEKO\s+SIUL|BLENDER|POTONG\s+RUMPUT|CHAINSAW|SEMPROT|TENDA|KURSI|LEMARI\s+ES|KULKAS)\b/i;

function medianNumber(nums: number[]): number {
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function inferBastColBoundsFromData(pages: ParsedPageSnapshot[]): BastColBounds | null {
  const nikItems: PdfTextItem[] = [];
  const barangItems: PdfTextItem[] = [];
  let bestVLines: number[] = [];
  let maxVpWidth = 595;

  for (const page of pages) {
    if (page.vpWidth > maxVpWidth) maxVpWidth = page.vpWidth;
    if (page.vLines.length > bestVLines.length) bestVLines = page.vLines;
    for (const t of page.textItems) {
      const compactDigits = t.s.replace(/[\s-]+/g, '');
      if (/^\d{14,18}$/.test(compactDigits)) {
        nikItems.push(t);
      } else if (BAST_BARANG_KEYWORD_REGEX.test(t.s)) {
        barangItems.push(t);
      }
    }
  }

  if (barangItems.length < 2) return null;

  const barangMedianX = barangItems.length > 0 ? medianNumber(barangItems.map((t) => t.x)) : maxVpWidth * 0.65;
  const barangMaxEnd =
    barangItems.length > 0
      ? Math.max(...barangItems.map((t) => t.x + Math.max(t.w, 20)))
      : maxVpWidth * 0.85;

  const nikMedianX = nikItems.length > 0 ? medianNumber(nikItems.map((t) => t.x)) : null;
  const nikMedianEnd =
    nikItems.length > 0 ? medianNumber(nikItems.map((t) => t.x + Math.max(t.w, 60))) : null;

  // Cari anchor angka nomor urut kecil di sebelah kiri
  const leftEdgeLimit = nikMedianX ? nikMedianX * 0.6 : barangMedianX * 0.25;
  const noCandidates: PdfTextItem[] = [];
  for (const page of pages) {
    for (const t of page.textItems) {
      if (t.x <= leftEdgeLimit && /^\d{1,3}$/.test(t.s)) {
        const val = Number(t.s);
        if (val >= 1 && val <= 400) noCandidates.push(t);
      }
    }
  }
  const noMedianEnd =
    noCandidates.length > 0
      ? medianNumber(noCandidates.map((t) => t.x + Math.max(t.w, 12)))
      : 65;

  const namaStartApprox = noMedianEnd + 6;
  const fallbackNoMaxX = noMedianEnd + 10;
  const fallbackNamaMaxX = nikMedianX
    ? (namaStartApprox + nikMedianX) / 2 + 15
    : barangMedianX * 0.45;
  const fallbackNikMaxX = nikMedianEnd ? nikMedianEnd + 8 : null;
  const fallbackAlamatMaxX = barangMedianX - 8;

  // Cari kolom VOL di kanan BARANG (mendukung format "1" maupun "1 UNIT" / "6 UNIT")
  const volCandidates: PdfTextItem[] = [];
  for (const page of pages) {
    for (const t of page.textItems) {
      if (
        t.x > barangMedianX + 35 &&
        /^\d{1,3}(?:\s*(?:UNIT|SET|PAKET|BUAH|PCS|BH|LSN|KOTAK|DUS))?$/i.test(t.s)
      ) {
        volCandidates.push(t);
      }
    }
  }
  const volMedianX =
    volCandidates.length >= 2 ? medianNumber(volCandidates.map((t) => t.x)) : null;

  const allDataTextItems = pages.flatMap((p) => p.textItems);
  const barangMinX =
    barangItems.length > 0 ? Math.min(...barangItems.map((t) => t.x)) : barangMedianX;
  const safeAlamatUpperBound = Math.min(barangMedianX, barangMinX + 4);
  const adjustedFallbackAlamatMaxX = Math.min(fallbackAlamatMaxX, barangMinX - 4);

  const noMaxX = findVerticalDividerBetween(
    bestVLines,
    noMedianEnd - 4,
    nikMedianX ? nikMedianX - 30 : barangMedianX * 0.35,
    fallbackNoMaxX,
    'leftmost',
    allDataTextItems
  );
  const namaMaxX = nikMedianX
    ? findVerticalDividerBetween(
        bestVLines,
        noMaxX + 20,
        nikMedianX,
        fallbackNamaMaxX,
        'rightmost',
        allDataTextItems
      )
    : findVerticalDividerBetween(
        bestVLines,
        noMaxX + 20,
        barangMedianX * 0.55,
        fallbackNamaMaxX,
        'leftmost',
        allDataTextItems
      );
  const nikMaxX =
    nikMedianEnd !== null
      ? findVerticalDividerBetween(
          bestVLines,
          nikMedianEnd - 4,
          barangMedianX - 30,
          fallbackNikMaxX!,
          'leftmost',
          allDataTextItems
        )
      : null;
  const alamatMaxX = findVerticalDividerBetween(
    bestVLines,
    (nikMaxX || namaMaxX) + 20,
    safeAlamatUpperBound,
    adjustedFallbackAlamatMaxX,
    'rightmost',
    allDataTextItems
  );
  const barangMaxX = volMedianX
    ? findVerticalDividerBetween(
        bestVLines,
        barangMedianX + 20,
        volMedianX,
        Math.min(maxVpWidth, (barangMaxEnd + volMedianX) / 2),
        'rightmost',
        allDataTextItems
      )
    : maxVpWidth;

  return {
    noMaxX,
    namaMaxX,
    nikMaxX,
    alamatMaxX,
    barangMaxX,
  };
}

function isBastHeaderBand(band: PdfTextItem[]): boolean {
  if (band.length === 0) return false;
  const roles = new Set<BastHeaderRole>();
  for (const t of band) {
    const r = classifyBastHeaderCell(t.s);
    if (r) roles.add(r);
  }
  if (roles.has('no') && (roles.has('nama') || roles.has('nik') || roles.has('barang'))) {
    return true;
  }

  // Juga cek gabungan sel per Y-line/X-proximity untuk header 2-baris
  const hasNoText = band.some((t) => /^(NO\.?|NOMOR|NO\.?\s*URUT)$/i.test(t.s));
  const hasBarangOrNama =
    band.some((t) => /^(NAMA|PENERIMA|BARANG|BANTUAN)$/i.test(t.s)) &&
    band.some((t) => /^(ALAMAT|NIK|BARANG|VOL\.?|VOLUME|JUMLAH|SATUAN)$/i.test(t.s));
  if (hasNoText && hasBarangOrNama && !band.some((t) => /^\d{14,18}$/.test(t.s.replace(/\s+/g, '')))) {
    return true;
  }

  // Sub-header nomor kolom seperti: 1 | 2 | 3 | 4 | 5 | 6 atau (1) | (2) | (3)
  if (band.length >= 4 && band.length <= 10) {
    const colNums = band
      .map((t) => t.s.replace(/[().]/g, '').trim())
      .map((s) => (/^\d{1,2}$/.test(s) ? Number(s) : NaN));
    if (colNums.every((n) => Number.isFinite(n) && n >= 1 && n <= 12)) {
      const sorted = [...colNums].sort((a, b) => a - b);
      const isSequential = sorted.every((n, i) => n === i + 1);
      if (isSequential) return true;
    }
  }
  return false;
}

function isBastFooterOrTitleBand(band: PdfTextItem[]): boolean {
  const joined = band
    .map((t) => t.s)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
  if (!joined) return true;

  // Jangan pernah membuang band yang jelas berisi NIK 14-18 digit atau nama barang BAST
  const hasNik = band.some((t) => /^\d{14,18}$/.test(t.s.replace(/[\s-]+/g, '')));
  if (hasNik) return false;
  if (BAST_BARANG_KEYWORD_REGEX.test(joined)) return false;

  if (
    /^(HALAMAN|PAGE)\s+\d+/i.test(joined) ||
    /^(MENGETAHUI|KEPALA\s+DINAS|PEJABAT|PIHAK\s+(KESATU|KEDUA|PERTAMA)|LAMPIRAN|BERITA\s+ACARA|PEMERINTAH\s+KOTA|PEMERINTAH\s+PROVINSI|DINAS\s+SOSIAL)/i.test(
      joined
    ) ||
    /\b(KEPALA\s+DINAS|PEJABAT\s+PEMBUAT|MENGETAHUI|YANG\s+MENERIMA|YANG\s+MENYERAHKAN)\b/i.test(
      joined
    ) ||
    /\bNIP\.?\s*\d{8,}/i.test(joined) ||
    /^(JUMLAH|TOTAL)(\s+KESELURUHAN)?\b/i.test(joined)
  ) {
    return true;
  }
  // Nomor halaman tunggal di bawah halaman
  if (band.length === 1 && /^\d{1,3}$/.test(joined)) {
    return true;
  }
  return false;
}

function extractBastBandNo(band: PdfTextItem[], noMaxX: number): number | null {
  for (const t of band) {
    if (t.x > noMaxX + 5) continue;
    const merged = t.s.match(/^(\d{1,4})\s+(.+)$/);
    if (merged) {
      const n = Number(merged[1]);
      if (Number.isFinite(n) && n > 0) return n;
    }
    if (/^\d{1,4}$/.test(t.s)) {
      const n = Number(t.s);
      if (Number.isFinite(n) && n > 0) return n;
    }
  }
  return null;
}

function bandHasBastIdentity(band: PdfTextItem[], colBounds: BastColBounds): boolean {
  for (const t of band) {
    const compactDigits = t.s.replace(/[\s-]+/g, '');
    if (
      /^\d{14,18}$/.test(compactDigits) &&
      t.x >= colBounds.noMaxX - 4 &&
      t.x < colBounds.alamatMaxX + 5
    ) {
      return true;
    }
    if (
      t.x >= colBounds.noMaxX - 2 &&
      t.x < colBounds.namaMaxX &&
      /[A-Z]{2,}/i.test(t.s)
    ) {
      return true;
    }
  }
  return false;
}

function appendDeduplicatedText(existing: string, addition: string): string {
  const prevClean = existing.replace(/\s+/g, ' ').trim();
  const nextClean = addition.replace(/\s+/g, ' ').trim();
  if (!nextClean) return prevClean;
  if (!prevClean) return nextClean;

  const prevUp = prevClean.toUpperCase();
  const nextUp = nextClean.toUpperCase();

  if (prevUp === nextUp || prevUp.endsWith(nextUp)) {
    return prevClean;
  }

  // Hilangkan overlap >= 2 kata di perbatasan pindah halaman (mis. baris terpotong yang diulang di halaman berikutnya)
  const prevWords = prevClean.split(' ');
  const nextWords = nextClean.split(' ');
  const prevWordsUp = prevUp.split(' ');
  const nextWordsUp = nextUp.split(' ');
  const maxOverlap = Math.min(prevWords.length, nextWords.length);
  for (let len = maxOverlap; len >= 2; len -= 1) {
    let matched = true;
    for (let k = 0; k < len; k += 1) {
      if (prevWordsUp[prevWordsUp.length - len + k] !== nextWordsUp[k]) {
        matched = false;
        break;
      }
    }
    if (matched) {
      const rem = nextWords.slice(len).join(' ').trim();
      return rem ? `${prevClean} ${rem}` : prevClean;
    }
  }

  return `${prevClean} ${nextClean}`;
}

function joinColumnItemsWithPageDedup(items: PdfTextItem[]): string {
  if (items.length === 0) return '';
  let acc = '';
  let lastPage = items[0].page;

  // Gabungkan per baris visual terlebih dahulu agar potongan X pada Y yang sama tidak terpecah
  const lineGroups: { page: number; y: number; text: string }[] = [];
  for (const it of items) {
    const prevGrp = lineGroups[lineGroups.length - 1];
    if (prevGrp && prevGrp.page === it.page && Math.abs(prevGrp.y - it.y) <= 2.5) {
      prevGrp.text = `${prevGrp.text} ${it.s}`.replace(/\s+/g, ' ').trim();
    } else {
      lineGroups.push({ page: it.page, y: it.y, text: it.s.replace(/\s+/g, ' ').trim() });
    }
  }

  for (const grp of lineGroups) {
    if (!grp.text) continue;
    if (grp.page > lastPage) {
      acc = appendDeduplicatedText(acc, grp.text);
      lastPage = grp.page;
    } else {
      const accUp = acc.toUpperCase();
      const grpUp = grp.text.toUpperCase();
      if (accUp && accUp.endsWith(grpUp) && grpUp.split(' ').length >= 2) {
        continue;
      }
      acc = acc ? `${acc} ${grp.text}` : grp.text;
    }
  }
  return acc.replace(/\s+/g, ' ').trim();
}

export async function parseBastPdfLocally(
  bytes: Uint8Array,
  fileName: string
): Promise<LocalBastPdfParseResult> {
  const { pdfjs, doc, destroy } = await loadPdfDocument(bytes);

  const parsedPages: ParsedPageSnapshot[] = [];
  let totalTextItems = 0;

  try {
    for (let p = 1; p <= doc.numPages; p += 1) {
      const page = await doc.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();

      const textItems: PdfTextItem[] = [];
      for (const rawItem of tc.items) {
        if (!('str' in rawItem) || typeof rawItem.str !== 'string') continue;
        const clean = rawItem.str.replace(/\s+/g, ' ').trim();
        if (!clean) continue;
        textItems.push({
          s: clean,
          x: rawItem.transform[4],
          y: vp.height - rawItem.transform[5],
          w: rawItem.width,
          page: p,
        });
      }

      totalTextItems += textItems.length;
      if (textItems.length === 0) continue;

      const { hLines, hBandsMeta, vLines } = await extractPageGeometry(
        page,
        vp.height,
        160,
        pdfjs.OPS
      );

      parsedPages.push({
        pageNum: p,
        vpWidth: vp.width,
        vpHeight: vp.height,
        textItems,
        hLines,
        hBandsMeta,
        vLines,
      });
    }
  } finally {
    await destroy();
  }

  let documentTitle = '';
  let colBounds: BastColBounds | null = null;
  let firstTablePageIdx = -1;
  const headerByPage = new Map<
    number,
    { headerMinY: number; headerMaxY: number; colBounds: BastColBounds }
  >();

  for (let idx = 0; idx < parsedPages.length; idx += 1) {
    const pg = parsedPages[idx];
    const detected = detectBastHeaderOnPage(pg);
    if (detected) {
      headerByPage.set(pg.pageNum, {
        headerMinY: detected.headerMinY,
        headerMaxY: detected.headerMaxY,
        colBounds: detected.colBounds,
      });
      if (!colBounds) {
        colBounds = detected.colBounds;
        firstTablePageIdx = idx;
        const titleLines = pg.textItems
          .filter((t) => t.y < detected.headerMinY - 12)
          .sort((a, b) => a.y - b.y || a.x - b.x)
          .map((t) => t.s);
        if (titleLines.length > 0) {
          documentTitle = titleLines.slice(0, 2).join(' — ');
        }
      }
    }
  }

  if (headerByPage.size === 0) {
    const allUpperText = parsedPages
      .flatMap((pg) => pg.textItems.map((t) => t.s.toUpperCase()))
      .join(' ');
    const looksLikeExclude =
      /\bKETERANGAN\s+BANSOS\b|\bDESIL\b|\bJUDI\s*ONLINE\b|\bPBI\s*AKTIF\b/.test(allUpperText) &&
      !/\b(?:NAMA\s+BARANG|JENIS\s+BARANG|BARANG\s+YANG\s+DISERAHKAN)\b/.test(allUpperText) &&
      !BAST_BARANG_KEYWORD_REGEX.test(allUpperText);
    if (looksLikeExclude) {
      return {
        documentTitle: documentTitle || fileName.replace(/\.pdf$/i, ''),
        rows: [],
        totalTextItems,
        detectedWrongDocHint: `File "${fileName}" terlihat seperti berkas Exclude/DTSEN Dinas (memuat kolom Desil/Keterangan Bansos), bukan file PDF BAST Dinas.`,
      };
    }
  }

  // Fallback jika dokumen BAST tidak memiliki teks header standar (mis. PDF hasil crop atau header vektor)
  if (!colBounds) {
    colBounds = inferBastColBoundsFromData(parsedPages);
    firstTablePageIdx = 0;
  }

  if (!colBounds) {
    return {
      documentTitle: documentTitle || fileName.replace(/\.pdf$/i, ''),
      rows: [],
      totalTextItems,
    };
  }

  if (!documentTitle && parsedPages.length > 0) {
    const firstLines = [...parsedPages[0].textItems]
      .sort((a, b) => a.y - b.y || a.x - b.x)
      .map((t) => t.s);
    if (firstLines.length > 0) {
      documentTitle = firstLines.slice(0, 2).join(' — ');
    }
  }

  const allBands: {
    items: PdfTextItem[];
    isOpenTop: boolean;
    isOpenBottom: boolean;
    separatedFromPrevBand: boolean;
    pageBounds: BastColBounds;
  }[] = [];
  const startIdx = firstTablePageIdx >= 0 ? firstTablePageIdx : 0;

  for (let idx = startIdx; idx < parsedPages.length; idx += 1) {
    const pg = parsedPages[idx];
    const p = pg.pageNum;
    const isFirstTablePage = idx === startIdx;
    const headerInfo = headerByPage.get(p) || null;
    const pageHasHeader = Boolean(headerInfo);
    const pageBounds = headerInfo?.colBounds || colBounds;

    const pageBands: {
      items: PdfTextItem[];
      isOpenTop: boolean;
      isOpenBottom: boolean;
      separatedFromPrevBand: boolean;
      pageBounds: BastColBounds;
    }[] = [];

    // Pilih hanya garis horizontal selebar tabel (mencakup kolom NO di kiri hingga minimal awal BARANG),
    // agar garis sub-baris internal di kolom BARANG tidak memotong 1 KPM menjadi 2 baris!
    const tableMaxSpan = pg.hBandsMeta.reduce((acc, m) => Math.max(acc, m.span), 0);
    const minRowLineSpan = Math.max(180, tableMaxSpan * 0.5);
    const fullRowHLines = pg.hBandsMeta
      .filter(
        (m) =>
          m.span >= minRowLineSpan &&
          m.minX <= pageBounds.noMaxX + 12 &&
          m.maxX >= pageBounds.alamatMaxX - 10
      )
      .map((m) => m.y);
    const effectiveHLines = fullRowHLines.length > 0 ? fullRowHLines : pg.hLines;

    if (
      effectiveHLines.length >= 2 ||
      (effectiveHLines.length === 1 && (!isFirstTablePage || !pageHasHeader))
    ) {
      if (!pageHasHeader) {
        const leadingItems = pg.textItems.filter((t) => t.y < effectiveHLines[0] - 0.5);
        const hasLeadingRowData =
          !isFirstTablePage ||
          extractBastBandNo(leadingItems, pageBounds.noMaxX) !== null ||
          bandHasBastIdentity(leadingItems, pageBounds);
        if (
          leadingItems.length > 0 &&
          hasLeadingRowData &&
          !isBastHeaderBand(leadingItems) &&
          !isBastFooterOrTitleBand(leadingItems)
        ) {
          pageBands.push({
            items: leadingItems,
            isOpenTop: true,
            isOpenBottom: false,
            separatedFromPrevBand: false,
            pageBounds,
          });
        }
      }

      for (let b = 0; b < effectiveHLines.length - 1; b += 1) {
        const y0 = effectiveHLines[b];
        const y1 = effectiveHLines[b + 1];
        if (headerInfo && y1 < headerInfo.headerMinY - 4) continue;
        const band = pg.textItems.filter((t) => t.y >= y0 - 0.5 && t.y < y1 - 0.5);
        if (
          band.length > 0 &&
          !isBastHeaderBand(band) &&
          !isBastFooterOrTitleBand(band)
        ) {
          pageBands.push({
            items: band,
            isOpenTop: false,
            isOpenBottom: false,
            separatedFromPrevBand: pageBands.length > 0,
            pageBounds,
          });
        }
      }

      const trailingItems = pg.textItems.filter(
        (t) => t.y >= effectiveHLines[effectiveHLines.length - 1] - 0.5
      );
      if (
        trailingItems.length > 0 &&
        !isBastHeaderBand(trailingItems) &&
        !isBastFooterOrTitleBand(trailingItems)
      ) {
        pageBands.push({
          items: trailingItems,
          isOpenTop: false,
          isOpenBottom: true,
          separatedFromPrevBand: pageBands.length > 0,
          pageBounds,
        });
      }
    } else {
      const sortedItems = [...pg.textItems]
        .filter((t) => !headerInfo || t.y > headerInfo.headerMaxY + 2)
        .sort((a, b) => a.y - b.y || a.x - b.x);
      const noAnchors = sortedItems.filter(
        (t) =>
          t.x <= pageBounds.noMaxX + 6 &&
          (/^\d{1,4}$/.test(t.s) || /^\d{1,4}\s+[A-Z]/i.test(t.s))
      );
      if (noAnchors.length > 0) {
        const preAnchor = sortedItems.filter((t) => t.y < noAnchors[0].y - 8);
        if (
          preAnchor.length > 0 &&
          !isBastHeaderBand(preAnchor) &&
          !isBastFooterOrTitleBand(preAnchor)
        ) {
          pageBands.push({
            items: preAnchor,
            isOpenTop: !isFirstTablePage,
            isOpenBottom: false,
            separatedFromPrevBand: false,
            pageBounds,
          });
        }
        for (let i = 0; i < noAnchors.length; i += 1) {
          const prevY =
            i === 0 ? noAnchors[0].y - 8 : (noAnchors[i - 1].y + noAnchors[i].y) / 2;
          const nextY =
            i === noAnchors.length - 1 ? Infinity : (noAnchors[i].y + noAnchors[i + 1].y) / 2;
          const band = sortedItems.filter((t) => t.y >= prevY && t.y < nextY);
          if (
            band.length > 0 &&
            !isBastHeaderBand(band) &&
            !isBastFooterOrTitleBand(band)
          ) {
            pageBands.push({
              items: band,
              isOpenTop: false,
              isOpenBottom: i === noAnchors.length - 1,
              separatedFromPrevBand: pageBands.length > 0,
              pageBounds,
            });
          }
        }
      } else if (!isFirstTablePage && !isBastFooterOrTitleBand(sortedItems)) {
        pageBands.push({
          items: sortedItems,
          isOpenTop: true,
          isOpenBottom: true,
          separatedFromPrevBand: false,
          pageBounds,
        });
      }
    }

    if (!isFirstTablePage && allBands.length > 0 && pageBands.length > 0) {
      const prevBand = allBands[allBands.length - 1];
      const firstBand = pageBands[0];
      const prevNo = extractBastBandNo(prevBand.items, prevBand.pageBounds.noMaxX);
      const firstNo = extractBastBandNo(firstBand.items, firstBand.pageBounds.noMaxX);
      const prevHasIdentity = bandHasBastIdentity(prevBand.items, prevBand.pageBounds);
      const firstHasIdentity = bandHasBastIdentity(firstBand.items, firstBand.pageBounds);

      const caseAForwardOrphan =
        prevNo === null &&
        prevBand.separatedFromPrevBand &&
        firstNo !== null &&
        (!prevHasIdentity || !firstHasIdentity);
      const caseBBackwardContinuation =
        firstNo === null &&
        !firstHasIdentity &&
        (prevNo !== null || prevBand.isOpenBottom || firstBand.isOpenTop);
      const caseCOpenOrSameNo =
        (prevNo !== null && firstNo !== null && prevNo === firstNo) ||
        ((prevNo === null || firstNo === null) &&
          prevBand.isOpenBottom &&
          firstBand.isOpenTop);

      if (caseAForwardOrphan || caseBBackwardContinuation || caseCOpenOrSameNo) {
        pageBands.shift();
        allBands[allBands.length - 1] = {
          items: [...prevBand.items, ...firstBand.items],
          isOpenTop: prevBand.isOpenTop,
          isOpenBottom: firstBand.isOpenBottom,
          separatedFromPrevBand: prevBand.separatedFromPrevBand,
          pageBounds: firstNo !== null ? firstBand.pageBounds : prevBand.pageBounds,
        };
      }
    }

    for (const band of pageBands) {
      allBands.push(band);
    }
  }

  const rows: BastExtractedRow[] = [];

  for (const bandObj of allBands) {
    const band = bandObj.items;
    const bBounds = bandObj.pageBounds;
    if (band.length === 0 || isBastHeaderBand(band) || isBastFooterOrTitleBand(band)) continue;

    let noVal: number | null = null;
    const namaItems: PdfTextItem[] = [];
    const nikSpanTokens: string[] = [];
    let nikVal = '';
    const alamatItems: PdfTextItem[] = [];
    const barangLineGroups = new Map<string, PdfTextItem[]>();

    const sorted = [...band].sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x);

    for (const t of sorted) {
      const compactDigits = t.s.replace(/[\s-]+/g, '');

      if (
        /^\d{14,18}$/.test(compactDigits) &&
        t.x >= bBounds.noMaxX - 4 &&
        t.x < bBounds.alamatMaxX + 5
      ) {
        if (!nikVal) nikVal = compactDigits;
        continue;
      }

      if (
        bBounds.nikMaxX !== null &&
        t.x >= bBounds.namaMaxX - 2 &&
        t.x < bBounds.nikMaxX + 2 &&
        /^[\d\s-]+$/.test(t.s)
      ) {
        nikSpanTokens.push(compactDigits);
        continue;
      }

      if (t.x < bBounds.namaMaxX) {
        const mergedMatch = t.s.match(/^(\d{1,4})\s+(.+)$/);
        if (mergedMatch && t.x <= bBounds.noMaxX + 5) {
          if (noVal === null) noVal = Number(mergedMatch[1]);
          const nm = mergedMatch[2].trim();
          if (nm) namaItems.push({ ...t, s: nm });
        } else if (/^\d{1,4}$/.test(t.s) && t.x <= bBounds.noMaxX + 5) {
          if (noVal === null) noVal = Number(t.s);
        } else {
          namaItems.push(t);
        }
      } else if (t.x < bBounds.alamatMaxX) {
        alamatItems.push(t);
      } else if (t.x < bBounds.barangMaxX) {
        const yBucket = `${t.page}:${Math.round(t.y / 3)}`;
        const lineArr = barangLineGroups.get(yBucket) || [];
        lineArr.push(t);
        barangLineGroups.set(yBucket, lineArr);
      }
    }

    if (!nikVal && nikSpanTokens.length > 0) {
      const joinedNik = nikSpanTokens.join('');
      if (/^\d{14,18}$/.test(joinedNik)) {
        nikVal = joinedNik;
      }
    }

    const namaStr = joinColumnItemsWithPageDedup(namaItems).toUpperCase();
    const alamatStr = joinColumnItemsWithPageDedup(alamatItems);

    // Gabungkan kata barang pada baris visual Y yang sama (mis. "KOMPOR" + "1000" -> "KOMPOR 1000"),
    // lalu buang angka/satuan VOLUME eksplisit (mis. "1 UNIT", "6 UNIT", "UNIT") tanpa menghapus "KOMPOR 1000" atau "PANCI 30 CM".
    const barangParts: string[] = [];
    for (const lineArr of barangLineGroups.values()) {
      lineArr.sort((a, b) => a.x - b.x);
      let lineText = lineArr
        .map((item) => item.s)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!lineText) continue;
      lineText = lineText
        .replace(/\s+\d+(?:[.,]\d+)?\s*(?:UNIT|SET|PAKET|BUAH|PCS|BH|LSN|KOTAK|DUS)$/i, '')
        .trim();
      if (
        !lineText ||
        /^\d+([.,]\d+)*$/.test(lineText) ||
        /^(UNIT|SET|PAKET|BUAH|PCS|BH|LSN|KOTAK|DUS)$/i.test(lineText)
      ) {
        continue;
      }
      if (!barangParts.includes(lineText)) {
        barangParts.push(lineText);
      }
    }

    if (noVal !== null && Number.isFinite(noVal) && noVal > 0) {
      const prevRow = rows[rows.length - 1];
      if (prevRow && prevRow.no === noVal && !namaStr) {
        if (!prevRow.nik && nikVal) prevRow.nik = nikVal;
        if (alamatStr) {
          prevRow.alamat = appendDeduplicatedText(prevRow.alamat, alamatStr);
        }
        for (const b of barangParts) {
          if (!prevRow.barangList.includes(b)) prevRow.barangList.push(b);
        }
      } else if (namaStr || nikVal || barangParts.length > 0) {
        rows.push({
          no: noVal,
          nama: namaStr,
          nik: nikVal,
          alamat: alamatStr,
          barangList: barangParts,
        });
      }
    } else if (rows.length > 0) {
      const prevRow = rows[rows.length - 1];
      if (!prevRow.nik && nikVal) {
        prevRow.nik = nikVal;
      }
      if (namaStr) {
        if (!prevRow.nama) {
          prevRow.nama = namaStr;
        } else if (!prevRow.nama.includes(namaStr) && prevRow.barangList.length === 0) {
          prevRow.nama = appendDeduplicatedText(prevRow.nama, namaStr).toUpperCase();
        }
      }
      if (alamatStr) {
        prevRow.alamat = appendDeduplicatedText(prevRow.alamat, alamatStr);
      }
      for (const b of barangParts) {
        if (!prevRow.barangList.includes(b)) {
          prevRow.barangList.push(b);
        }
      }
    }
  }

  // Gabungkan hanya jika nomor urut sama dan berasal dari KPM yang sama (akibat split halaman tak standar).
  // Jika nama & NIK berbeda, pertahankan kedua baris agar anomali nomor urut ganda BAST terdeteksi!
  const normalizeCmp = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const mergedByKey = new Map<string, BastExtractedRow>();
  let dupCounter = 0;
  for (const row of rows) {
    if (!row.nama) continue;
    const baseKey = `no:${row.no}`;
    const existing = mergedByKey.get(baseKey);
    if (!existing) {
      mergedByKey.set(baseKey, row);
      continue;
    }

    const existingNameNorm = normalizeCmp(existing.nama);
    const rowNameNorm = normalizeCmp(row.nama);
    const sameNik = Boolean(existing.nik && row.nik && existing.nik === row.nik);
    const sameName =
      !rowNameNorm ||
      !existingNameNorm ||
      existingNameNorm === rowNameNorm ||
      existingNameNorm.includes(rowNameNorm) ||
      rowNameNorm.includes(existingNameNorm);

    if (sameNik || (sameName && (!existing.nik || !row.nik || existing.nik === row.nik))) {
      if (!existing.nik && row.nik) existing.nik = row.nik;
      if (row.alamat) {
        existing.alamat = appendDeduplicatedText(existing.alamat, row.alamat);
      }
      for (const b of row.barangList) {
        if (!existing.barangList.includes(b)) {
          existing.barangList.push(b);
        }
      }
    } else {
      dupCounter += 1;
      mergedByKey.set(`no:${row.no}:dup:${dupCounter}`, row);
    }
  }

  const finalRows = Array.from(mergedByKey.values()).sort((a, b) => a.no - b.no);

  return {
    documentTitle: documentTitle || fileName.replace(/\.pdf$/i, ''),
    rows: finalRows,
    totalTextItems,
  };
}

interface ProposalColBound {
  key: 'no' | 'item' | 'desil' | 'nama' | 'alamat' | 'rtRw' | 'kontak' | 'pengelola' | 'kelurahan' | 'other';
  minX: number;
  maxX: number;
}

function classifyProposalHeader(hdrText: string): ProposalColBound['key'] {
  const up = hdrText.replace(/\s+/g, ' ').trim().toUpperCase();
  if (/^(NO\.?|NOMOR|NO\.?\s*URUT)$/.test(up)) return 'no';
  if (/ITEM/.test(up)) return 'item';
  if (/DESIL/.test(up)) return 'desil';
  if (/NAMA/.test(up)) return 'nama';
  if (/ALAMAT/.test(up)) return 'alamat';
  if (/RT/.test(up)) return 'rtRw';
  if (/KONTAK|HP|TELP|WA/.test(up)) return 'kontak';
  if (/PENGELOLA/.test(up)) return 'pengelola';
  if (/KELURAHAN|DESA/.test(up)) return 'kelurahan';
  return 'other';
}

export async function parseProposalPdfLocally(
  bytes: Uint8Array,
  fileName: string
): Promise<LocalProposalPdfParseResult> {
  const { pdfjs, doc, destroy } = await loadPdfDocument(bytes);

  let documentTitle = '';
  let totalTextItems = 0;
  let colBounds: ProposalColBound[] | null = null;
  const rows: ProposalExtractedRow[] = [];
  const summaryPengelola: { name: string; count: number }[] = [];

  try {
    for (let p = 1; p <= doc.numPages; p += 1) {
      const page = await doc.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();

      const textItems: PdfTextItem[] = [];
      for (const rawItem of tc.items) {
        if (!('str' in rawItem) || typeof rawItem.str !== 'string') continue;
        const clean = rawItem.str.replace(/\s+/g, ' ').trim();
        if (!clean) continue;
        textItems.push({
          s: clean,
          x: rawItem.transform[4],
          y: vp.height - rawItem.transform[5],
          w: rawItem.width,
          page: p,
        });
      }
      textItems.sort((a, b) => a.y - b.y || a.x - b.x);
      totalTextItems += textItems.length;
      if (textItems.length === 0) continue;

      const { hLines, vLines } = await extractPageGeometry(page, vp.height, 20, pdfjs.OPS);
      const noHdr = textItems.find((t) => /^(NO\.?|NOMOR|NO\.?\s*URUT)$/i.test(t.s));

      if (p === 1 && !documentTitle) {
        const headerY = noHdr ? noHdr.y : 85;
        const titleLines = textItems
          .filter((t) => t.y < headerY - 18)
          .sort((a, b) => a.y - b.y || a.x - b.x)
          .map((t) => t.s);
        if (titleLines.length > 0) {
          documentTitle = titleLines[0];
        }
      }

      if (!colBounds && noHdr) {
        const headerY = noHdr.y;
        const headerBand = textItems.filter((t) => Math.abs(t.y - headerY) < 16);

        if (vLines.length >= 4) {
          const cols: ProposalColBound[] = [];
          for (let i = 0; i < vLines.length - 1; i += 1) {
            const minX = vLines[i];
            const maxX = vLines[i + 1];
            const hdrTexts = headerBand
              .filter((t) => {
                const cx = t.x + t.w / 2;
                return cx >= minX - 2 && cx <= maxX + 2;
              })
              .map((t) => t.s)
              .join(' ');
            cols.push({
              key: classifyProposalHeader(hdrTexts),
              minX,
              maxX,
            });
          }
          if (cols.some((c) => c.key === 'no') && cols.some((c) => c.key === 'nama')) {
            colBounds = cols;
          }
        }

        // Fallback tanpa vertical lines: hitung batas kolom dari posisi teks header
        if (!colBounds) {
          const sortedHeaders = [...headerBand]
            .map((t) => ({ key: classifyProposalHeader(t.s), t }))
            .filter((h) => h.key !== 'other')
            .sort((a, b) => a.t.x - b.t.x);

          if (
            sortedHeaders.some((h) => h.key === 'no') &&
            sortedHeaders.some((h) => h.key === 'nama')
          ) {
            colBounds = sortedHeaders.map((h, idx) => {
              const prevCenter =
                idx === 0
                  ? 0
                  : (sortedHeaders[idx - 1].t.x +
                      sortedHeaders[idx - 1].t.w / 2 +
                      h.t.x +
                      h.t.w / 2) /
                    2;
              const nextCenter =
                idx === sortedHeaders.length - 1
                  ? vp.width
                  : (h.t.x +
                      h.t.w / 2 +
                      sortedHeaders[idx + 1].t.x +
                      sortedHeaders[idx + 1].t.w / 2) /
                    2;
              return { key: h.key, minX: prevCenter, maxX: nextCenter };
            });
          }
        }
      }

      if (!colBounds) continue;

      const summaryHdr = textItems.find(
        (t) => /^DAFTAR\s+ITEM\s*:/i.test(t.s) || /^PENGELOLA\s*:/i.test(t.s)
      );
      const summaryStartY = summaryHdr ? summaryHdr.y - 5 : vp.height;
      const validHLines = hLines.filter((y) => y <= summaryStartY + 5);

      const rowBands: PdfTextItem[][] = [];

      if (validHLines.length >= 2) {
        if (p > 1 && !noHdr) {
          const leading = textItems.filter((t) => t.y < validHLines[0] - 1);
          if (leading.length > 0) rowBands.push(leading);
        }
        for (let b = 0; b < validHLines.length - 1; b += 1) {
          const y0 = validHLines[b];
          const y1 = validHLines[b + 1];
          const band = textItems.filter((t) => t.y >= y0 - 1 && t.y < y1 - 1);
          if (band.length > 0) rowBands.push(band);
        }
        const trailing = textItems.filter(
          (t) => t.y >= validHLines[validHLines.length - 1] - 1 && t.y < summaryStartY
        );
        if (trailing.length > 0) rowBands.push(trailing);
      } else {
        // Fallback tanpa horizontal lines: kelompokkan berdasarkan anchor nomor urut
        const noCol = colBounds.find((c) => c.key === 'no')!;
        const headerY = noHdr ? noHdr.y : 0;
        const tableItems = textItems.filter((t) => t.y > headerY + 6 && t.y < summaryStartY);
        const anchors = tableItems
          .filter(
            (t) =>
              t.x + t.w / 2 >= noCol.minX - 2 &&
              t.x + t.w / 2 <= noCol.maxX + 2 &&
              /^\d{1,4}$/.test(t.s)
          )
          .sort((a, b) => a.y - b.y);

        for (let i = 0; i < anchors.length; i += 1) {
          const a = anchors[i];
          const prevY = i === 0 ? headerY + 6 : (anchors[i - 1].y + a.y) / 2;
          const nextY =
            i === anchors.length - 1
              ? Math.min(summaryStartY, a.y + 18)
              : (a.y + anchors[i + 1].y) / 2;
          const band = tableItems.filter((t) => t.y >= prevY && t.y < nextY);
          if (band.length > 0) rowBands.push(band);
        }
      }

      for (const band of rowBands) {
        const isHeader =
          band.some((t) => classifyProposalHeader(t.s) === 'no') &&
          band.some((t) => classifyProposalHeader(t.s) === 'nama');
        if (isHeader) continue;

        const cells: Partial<Record<ProposalColBound['key'], string>> = {};
        for (const t of band) {
          const cx = t.x + t.w / 2;
          const col = colBounds.find((c) => cx >= c.minX - 1 && cx <= c.maxX + 1);
          if (col && col.key !== 'other') {
            cells[col.key] = cells[col.key] ? `${cells[col.key]} ${t.s}` : t.s;
          }
        }

        const no = (cells.no || '').trim();
        const item = (cells.item || '').trim().toUpperCase();
        const nama = (cells.nama || '').trim().toUpperCase();

        // Jika band lanjutan terpotong tanpa NO & ITEM (sambungan alamat/nama/kolom lain di awal halaman)
        if (!no && !item && rows.length > 0) {
          const last = rows[rows.length - 1];
          const extraNama = nama.replace(/\s+/g, ' ').trim();
          const extraAlamat = (cells.alamat || '').trim();
          const extraRtRw = (cells.rtRw || '').trim();
          const extraKel = (cells.kelurahan || '').trim();
          const extraPeng = (cells.pengelola || '').trim();
          if (extraNama && !/^(HALAMAN|PAGE)\s+\d+/i.test(extraNama)) {
            last.nama = appendDeduplicatedText(last.nama, extraNama).toUpperCase();
          }
          if (extraAlamat) {
            last.alamat = appendDeduplicatedText(last.alamat, extraAlamat);
          }
          if (extraRtRw && !last.rtRw.includes(extraRtRw)) {
            last.rtRw = appendDeduplicatedText(last.rtRw, extraRtRw);
          }
          if (extraKel && !last.kelurahan.includes(extraKel)) {
            last.kelurahan = appendDeduplicatedText(last.kelurahan, extraKel);
          }
          if (extraPeng && !last.pengelola.includes(extraPeng)) {
            last.pengelola = appendDeduplicatedText(last.pengelola, extraPeng);
          }
          continue;
        }

        // Abaikan baris kosong (nomor urut ada tetapi ITEM atau NAMA kosong)
        if (!no || !item || !nama) continue;

        rows.push({
          no,
          item,
          nama,
          alamat: (cells.alamat || '').trim(),
          rtRw: (cells.rtRw || '').trim(),
          kelurahan: (cells.kelurahan || '').trim(),
          pengelola: (cells.pengelola || '').trim(),
        });
      }

      if (summaryHdr) {
        const pengelolaHdrItem = textItems.find((t) => /^PENGELOLA\s*:/i.test(t.s));
        if (pengelolaHdrItem) {
          const pxMin = pengelolaHdrItem.x - 10;
          const summaryLines = textItems.filter(
            (t) => t.y > pengelolaHdrItem.y && t.x >= pxMin
          );
          for (const sl of summaryLines) {
            const m = sl.s.match(/^-\s*(.+?)\s*:\s*(\d+)$/);
            if (m) {
              summaryPengelola.push({ name: m[1].trim(), count: Number(m[2]) });
            }
          }
        }
      }
    }
  } finally {
    await destroy();
  }

  return {
    documentTitle: documentTitle || fileName.replace(/\.pdf$/i, ''),
    rows,
    summaryPengelola,
    totalTextItems,
  };
}
