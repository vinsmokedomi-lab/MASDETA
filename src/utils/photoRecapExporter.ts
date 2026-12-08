import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { FileOpener } from '@capawesome-team/capacitor-file-opener';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type * as XLSXTypes from 'xlsx';
import { INITIAL_WILAYAH_LIST } from '../data/kpmOptions';
import {
  DEFAULT_KOP_LOGO_URL,
  ItemBantuan,
  KpmRecord,
  ProposalRecord,
  ProposalSlotMap,
  ReportTemplateConfig,
  WilayahKabKota,
} from '../types/kpm';
import {
  buildMergedProposalSlots,
  formatUploadDateTime,
  getAbsenSeq,
  getItemHierarchyRank,
  hasRenderableMedia,
  resolveKpmDomicile,
  resolvePackageForKpm,
  resolveProposalKecamatanCategory,
  resolveProposalSlotStateForGroup,
  sortKecamatanCategoryNames,
  sortProposalsWithinKecamatan,
} from './imageProcessor';
import {
  F4_PAPER_HEIGHT_MM,
  F4_PAPER_WIDTH_MM,
  F4_PDF_MARGINS,
  PRINTABLE_WIDTH_MM,
  formatPhoneForPdf,
  sanitizePdfFileName,
} from './pdfFormatHelpers';

export type PhotoRecapStatusFilter = 'missing' | 'all' | 'complete';

export interface PhotoRecapKpmRow {
  record: KpmRecord;
  proposalId?: string;
  proposalName: string;
  proposalTipe: string;
  tahun: string;
  kecamatanCategory: string;
  kecamatan: string;
  kelurahan: string;
  slotNo: number | null;
  noDisplay: string;
  itemCode: string;
  itemName: string;
  hasPhoto: boolean;
  photoUploadedAt: string;
}

export interface PhotoRecapProposalSummary {
  key: string;
  proposalId?: string;
  proposalName: string;
  proposalTipe: string;
  tahun: string;
  kecamatanCategory: string;
  totalKpm: number;
  withPhoto: number;
  missingPhoto: number;
  pctComplete: number;
}

export interface BuiltPhotoRecapDataset {
  allRows: PhotoRecapKpmRow[];
  filteredRows: PhotoRecapKpmRow[];
  proposalSummaries: PhotoRecapProposalSummary[];
  totalKpm: number;
  totalWithPhoto: number;
  totalMissingPhoto: number;
  pctComplete: number;
}

type AutoTableDoc = jsPDF & {
  lastAutoTable?: {
    finalY: number;
  };
};

function sanitizeXlsxFileName(raw: string): string {
  const cleaned = (raw || 'Rekap_Foto_Penerima')
    .replace(/\.xlsx$/i, '')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${cleaned || 'Rekap_Foto_Penerima'}.xlsx`;
}

function sanitizeExcelSheetName(raw: string, usedNames: Set<string>): string {
  const base =
    (raw || 'Sheet')
      .replace(/[:\\/?*[\]]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 31) || 'Sheet';
  let candidate = base;
  let counter = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const suffix = ` (${counter})`;
    candidate = `${base.slice(0, Math.max(1, 31 - suffix.length))}${suffix}`;
    counter += 1;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

function sanitizeSpreadsheetText(raw: string): string {
  if (!raw) return '';
  if (raw !== '-' && /^[=+\-@\t\r]/.test(raw)) {
    return `'${raw}`;
  }
  return raw;
}

function cleanDigitsOnly(raw?: string): string {
  return (raw || '').replace(/\D+/g, '');
}

function applyWorksheetColumnWidths(
  ws: XLSXTypes.WorkSheet,
  rows: (string | number)[][],
  minWidths?: number[],
  maxWidth = 42
): void {
  if (rows.length === 0) return;
  const colCount = rows.reduce((max, r) => Math.max(max, r.length), 0);
  const cols: XLSXTypes.ColInfo[] = [];
  for (let c = 0; c < colCount; c += 1) {
    let best = minWidths?.[c] ?? 8;
    for (let r = 0; r < rows.length; r += 1) {
      if (r < 2 && c < 3) continue;
      const val = rows[r]?.[c];
      if (val === undefined || val === null) continue;
      const len = String(val).length;
      if (len + 3 > best) best = len + 3;
    }
    cols.push({ wch: Math.min(maxWidth, best) });
  }
  ws['!cols'] = cols;
}

function forceTextColumns(
  XLSX: typeof XLSXTypes,
  ws: XLSXTypes.WorkSheet,
  headerRowIdx: number,
  rowCount: number,
  colIndices: number[]
): void {
  for (let r = headerRowIdx + 1; r < rowCount; r += 1) {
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

async function saveOrOpenPdfDocument(
  doc: jsPDF,
  rawFileName: string
): Promise<{ savedFileName: string; openedNative: boolean }> {
  const fileName = sanitizePdfFileName(rawFileName);
  if (!Capacitor.isNativePlatform()) {
    doc.save(fileName);
    return { savedFileName: fileName, openedNative: false };
  }

  const dataUri = doc.output('datauristring');
  const commaIdx = dataUri.indexOf(',');
  const base64Data = commaIdx >= 0 ? dataUri.slice(commaIdx + 1) : dataUri;
  const writeTargets: { directory: Directory; path: string }[] = [
    { directory: Directory.Documents, path: `MASDETA/${fileName}` },
    { directory: Directory.Cache, path: fileName },
  ];

  let writtenUri: string | null = null;
  for (const target of writeTargets) {
    try {
      await Filesystem.writeFile({
        path: target.path,
        data: base64Data,
        directory: target.directory,
        recursive: true,
      });
      const uriRes = await Filesystem.getUri({
        path: target.path,
        directory: target.directory,
      });
      writtenUri = uriRes.uri;
      break;
    } catch {
      // try next target
    }
  }

  if (!writtenUri) {
    throw new Error('Gagal menyimpan file PDF ke penyimpanan perangkat.');
  }

  await FileOpener.openFile({
    path: writtenUri,
    mimeType: 'application/pdf',
  });
  return { savedFileName: fileName, openedNative: true };
}

async function saveOrOpenXlsxWorkbook(
  XLSX: typeof XLSXTypes,
  wb: XLSXTypes.WorkBook,
  rawFileName: string
): Promise<{ savedFileName: string; openedNative: boolean }> {
  const fileName = sanitizeXlsxFileName(rawFileName);
  if (!Capacitor.isNativePlatform()) {
    XLSX.writeFile(wb, fileName);
    return { savedFileName: fileName, openedNative: false };
  }

  const base64Data = XLSX.write(wb, { bookType: 'xlsx', type: 'base64' });
  const writeTargets: { directory: Directory; path: string }[] = [
    { directory: Directory.Documents, path: `MASDETA/${fileName}` },
    { directory: Directory.Cache, path: fileName },
  ];

  let writtenUri: string | null = null;
  for (const target of writeTargets) {
    try {
      await Filesystem.writeFile({
        path: target.path,
        data: base64Data,
        directory: target.directory,
        recursive: true,
      });
      const uriRes = await Filesystem.getUri({
        path: target.path,
        directory: target.directory,
      });
      writtenUri = uriRes.uri;
      break;
    } catch {
      // try next target
    }
  }

  if (!writtenUri) {
    throw new Error('Gagal menyimpan file Excel (.xlsx) ke penyimpanan perangkat.');
  }

  await FileOpener.openFile({
    path: writtenUri,
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  return { savedFileName: fileName, openedNative: true };
}

async function loadKopLogoImage(
  url: string
): Promise<{ dataUrl: string; format: 'PNG' | 'JPEG'; width: number; height: number } | null> {
  const cleanUrl = (url || '').trim();
  if (!cleanUrl) return null;
  try {
    return await new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const timer = window.setTimeout(() => resolve(null), 5000);
      img.onload = () => {
        window.clearTimeout(timer);
        try {
          const w = img.naturalWidth || 120;
          const h = img.naturalHeight || 120;
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/png');
          resolve({ dataUrl, format: 'PNG', width: w, height: h });
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        resolve(null);
      };
      img.src = cleanUrl;
    });
  } catch {
    return null;
  }
}

export function buildPhotoRecapDataset({
  records,
  allRecords,
  proposals,
  items,
  wilayahList = INITIAL_WILAYAH_LIST,
  proposalSlotMap = {},
  statusFilter = 'missing',
  formatTimestamps = false,
}: {
  records: KpmRecord[];
  allRecords?: KpmRecord[];
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  wilayahList?: WilayahKabKota[];
  proposalSlotMap?: ProposalSlotMap;
  statusFilter?: PhotoRecapStatusFilter;
  formatTimestamps?: boolean;
}): BuiltPhotoRecapDataset {
  const sourcePool = allRecords && allRecords.length > 0 ? allRecords : records;

  const byId = new Map<string, ProposalRecord>();
  const byNameYear = new Map<string, ProposalRecord>();
  const byName = new Map<string, ProposalRecord>();
  for (const p of proposals) {
    if (p.id) byId.set(p.id, p);
    const name = (p.namaProposal || '').trim();
    const yr = (p.tahun || '').trim();
    if (name) {
      if (yr && !byNameYear.has(`${name}__${yr}`)) byNameYear.set(`${name}__${yr}`, p);
      if (!byName.has(name)) byName.set(name, p);
    }
  }

  const resolveMatchedProposal = (rec: KpmRecord): ProposalRecord | undefined => {
    const rawPropName = (rec.proposal || '').trim();
    const yr = (rec.tahun || '').trim();
    return (
      (rec.proposalId ? byId.get(rec.proposalId) : undefined) ??
      (rawPropName && yr ? byNameYear.get(`${rawPropName}__${yr}`) : undefined) ??
      (rawPropName ? byName.get(rawPropName) : undefined)
    );
  };

  const getGroupBucketKey = (rec: KpmRecord, matchedProp?: ProposalRecord): string => {
    const tahun = matchedProp?.tahun || (rec.tahun || '').trim() || '-';
    const propKey = matchedProp?.id || (rec.proposal || '').trim().toLowerCase() || 'tanpa';
    return `${tahun}__${propKey}`;
  };

  // Pre-compute exact slot numbers in O(N) single pass — at most 1 buildMergedProposalSlots per proposal
  const neededGroups = new Map<
    string,
    { proposalId?: string; proposalName: string; tahun: string }
  >();
  for (const rec of records) {
    const matchedProp = resolveMatchedProposal(rec);
    const key = getGroupBucketKey(rec, matchedProp);
    if (!neededGroups.has(key)) {
      neededGroups.set(key, {
        proposalId: matchedProp?.id || rec.proposalId || undefined,
        proposalName: matchedProp?.namaProposal || (rec.proposal || '').trim() || 'Tanpa Proposal',
        tahun: matchedProp?.tahun || (rec.tahun || '').trim() || '-',
      });
    }
  }

  const slotByRecordId = new Map<string, number>();
  const hasAnySlotOverrides = proposalSlotMap && Object.keys(proposalSlotMap).length > 0;
  if (hasAnySlotOverrides && neededGroups.size > 0) {
    const poolBuckets = new Map<string, KpmRecord[]>();
    for (const rec of sourcePool) {
      if (rec.validasi !== 'accepted' || !rec.proposal?.trim()) continue;
      const matchedProp = resolveMatchedProposal(rec);
      const key = getGroupBucketKey(rec, matchedProp);
      if (!neededGroups.has(key)) continue;
      const arr = poolBuckets.get(key);
      if (arr) arr.push(rec);
      else poolBuckets.set(key, [rec]);
    }

    for (const [key, meta] of neededGroups.entries()) {
      const { state: slotState } = resolveProposalSlotStateForGroup(
        proposalSlotMap,
        meta.proposalId,
        meta.proposalName,
        meta.tahun,
        proposals
      );
      if (
        !slotState ||
        ((slotState.pinnedOrder?.length ?? 0) === 0 && (slotState.emptySlots?.length ?? 0) === 0)
      ) {
        continue;
      }
      const groupRecords = poolBuckets.get(key);
      if (!groupRecords || groupRecords.length === 0) continue;
      const merged = buildMergedProposalSlots({
        groupRecords,
        slotState,
        proposals,
        catalog: items,
        wilayahList,
      });
      for (const m of merged) {
        if (m.kind === 'kpm') {
          slotByRecordId.set(m.record.id, m.slotNumber);
        }
      }
    }
  }

  // O(1) caches so helpers are invoked per-proposal / per-item instead of per-KPM
  const kecCatCache = new Map<string, string>();
  const pkgCache = new Map<string, { code: string; name: string }>();
  const rankCache = new Map<string, number>();

  const getCachedKecCategory = (proposalName: string, tahun: string): string => {
    const cacheKey = `${tahun}__${proposalName}`;
    let cat = kecCatCache.get(cacheKey);
    if (cat === undefined) {
      cat = resolveProposalKecamatanCategory(proposalName, proposals, tahun, wilayahList);
      kecCatCache.set(cacheKey, cat);
    }
    return cat;
  };

  const getCachedPackage = (tahun: string, itemCode: string) => {
    const cacheKey = `${tahun}__${itemCode}`;
    let pkg = pkgCache.get(cacheKey);
    if (!pkg) {
      const resolved = resolvePackageForKpm(items, tahun, itemCode);
      pkg = { code: resolved.code, name: resolved.name };
      pkgCache.set(cacheKey, pkg);
    }
    return pkg;
  };

  const getCachedRank = (itemCode: string, tahun: string): number => {
    const cacheKey = `${tahun}__${itemCode}`;
    let rank = rankCache.get(cacheKey);
    if (rank === undefined) {
      rank = getItemHierarchyRank(itemCode, tahun, items);
      rankCache.set(cacheKey, rank);
    }
    return rank;
  };

  const allRows: PhotoRecapKpmRow[] = records.map((rec) => {
    const rawPropName = (rec.proposal || '').trim();
    const yr = (rec.tahun || '').trim();
    const matchedProp = resolveMatchedProposal(rec);

    const proposalName = matchedProp?.namaProposal || rawPropName || 'Tanpa Proposal';
    const proposalTipe = matchedProp?.tipe || 'Murni';
    const tahun = matchedProp?.tahun || yr || '-';
    const kecamatanCategory = getCachedKecCategory(proposalName, tahun);

    let kecamatan = (rec.kecamatan || matchedProp?.kecamatan || '').trim();
    let kelurahan = (rec.kelurahan || matchedProp?.kelurahan || '').trim();
    if (!kecamatan || !kelurahan) {
      const dom = resolveKpmDomicile(rec, proposals, wilayahList);
      if (!kecamatan) kecamatan = dom.kecamatan || '-';
      if (!kelurahan) kelurahan = dom.kelurahan || '-';
    }

    const slotNo = slotByRecordId.get(rec.id) ?? null;
    const seq = getAbsenSeq(rec.registerCode);
    const resolvedNo = slotNo ?? (seq < 999999 ? seq : null);
    const itemCode = (rec.item || '-').trim() || '-';
    const pkg = getCachedPackage(rec.tahun, itemCode);
    const penerimaDoc = rec.documents?.penerima;
    const hasPhoto = hasRenderableMedia(penerimaDoc);

    return {
      record: rec,
      proposalId: matchedProp?.id || rec.proposalId || undefined,
      proposalName,
      proposalTipe,
      tahun,
      kecamatanCategory,
      kecamatan: kecamatan || '-',
      kelurahan: kelurahan || '-',
      slotNo: resolvedNo,
      noDisplay: resolvedNo !== null ? String(resolvedNo).padStart(2, '0') : '-',
      itemCode,
      itemName: pkg.name && pkg.name !== pkg.code ? pkg.name : itemCode,
      hasPhoto,
      photoUploadedAt:
        formatTimestamps && hasPhoto && penerimaDoc?.uploadedAt
          ? formatUploadDateTime(penerimaDoc.uploadedAt)
          : '-',
    };
  });

  // Sort deterministically: Tahun desc -> Kecamatan -> Proposal -> Slot/Absen -> Item hierarchy -> Nama
  const groupBucketMap = new Map<string, PhotoRecapKpmRow[]>();
  for (const row of allRows) {
    const key = `${row.tahun}__${row.proposalId || row.proposalName.toLowerCase()}`;
    const list = groupBucketMap.get(key) ?? [];
    list.push(row);
    groupBucketMap.set(key, list);
  }

  const summaryDrafts: Array<PhotoRecapProposalSummary & { rows: PhotoRecapKpmRow[] }> = [];
  for (const [key, list] of groupBucketMap.entries()) {
    list.sort((a, b) => {
      if (a.slotNo !== null && b.slotNo !== null && a.slotNo !== b.slotNo) {
        return a.slotNo - b.slotNo;
      }
      if (a.slotNo !== null && b.slotNo === null) return -1;
      if (a.slotNo === null && b.slotNo !== null) return 1;
      const rankCmp =
        getCachedRank(a.itemCode, a.tahun) - getCachedRank(b.itemCode, b.tahun);
      if (rankCmp !== 0) return rankCmp;
      return (a.record.nama || '').localeCompare(b.record.nama || '', 'id');
    });

    const first = list[0];
    const withPhoto = list.filter((r) => r.hasPhoto).length;
    const missingPhoto = list.length - withPhoto;
    summaryDrafts.push({
      key,
      proposalId: first.proposalId,
      proposalName: first.proposalName,
      proposalTipe: first.proposalTipe,
      tahun: first.tahun,
      kecamatanCategory: first.kecamatanCategory,
      totalKpm: list.length,
      withPhoto,
      missingPhoto,
      pctComplete: list.length > 0 ? Math.round((withPhoto / list.length) * 100) : 0,
      rows: list,
    });
  }

  // Order groups by Tahun desc -> Kecamatan category -> Proposal order
  const years = Array.from(new Set(summaryDrafts.map((g) => g.tahun))).sort((a, b) =>
    b.localeCompare(a)
  );
  const orderedDrafts: typeof summaryDrafts = [];
  for (const yr of years) {
    const inYear = summaryDrafts.filter((g) => g.tahun === yr);
    const byKec = new Map<string, typeof summaryDrafts>();
    for (const g of inYear) {
      const list = byKec.get(g.kecamatanCategory) ?? [];
      list.push(g);
      byKec.set(g.kecamatanCategory, list);
    }
    for (const kec of Array.from(byKec.keys()).sort(sortKecamatanCategoryNames)) {
      orderedDrafts.push(
        ...sortProposalsWithinKecamatan(byKec.get(kec) ?? [], (item) => item.proposalName)
      );
    }
  }

  const orderedAllRows = orderedDrafts.flatMap((d) => d.rows);
  const filteredRows = orderedAllRows.filter((row) => {
    if (statusFilter === 'missing') return !row.hasPhoto;
    if (statusFilter === 'complete') return row.hasPhoto;
    return true;
  });

  const proposalSummaries: PhotoRecapProposalSummary[] = orderedDrafts.map(
    ({ rows: _rows, ...summary }) => summary
  );

  const totalKpm = orderedAllRows.length;
  const totalWithPhoto = orderedAllRows.filter((r) => r.hasPhoto).length;
  const totalMissingPhoto = totalKpm - totalWithPhoto;
  const pctComplete = totalKpm > 0 ? Math.round((totalWithPhoto / totalKpm) * 100) : 0;

  return {
    allRows: orderedAllRows,
    filteredRows,
    proposalSummaries,
    totalKpm,
    totalWithPhoto,
    totalMissingPhoto,
    pctComplete,
  };
}

export interface ExportPhotoRecapOptions {
  records: KpmRecord[];
  allRecords?: KpmRecord[];
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  wilayahList?: WilayahKabKota[];
  proposalSlotMap?: ProposalSlotMap;
  statusFilter: PhotoRecapStatusFilter;
  tahunLabel: string;
  subtitle?: string;
  fileName: string;
  includeProposalSummary?: boolean;
  splitByProposal?: boolean;
  reportTemplate?: ReportTemplateConfig;
}

function getStatusTitlePrefix(statusFilter: PhotoRecapStatusFilter): string {
  if (statusFilter === 'missing') return 'REKAP KPM BELUM ADA FOTO PENERIMA';
  if (statusFilter === 'complete') return 'REKAP KPM SUDAH ADA FOTO PENERIMA';
  return 'REKAP KELENGKAPAN FOTO PENERIMA KPM';
}

export async function exportPhotoRecapToPdf({
  records,
  allRecords,
  proposals,
  items,
  wilayahList = INITIAL_WILAYAH_LIST,
  proposalSlotMap = {},
  statusFilter,
  tahunLabel,
  subtitle,
  fileName,
  includeProposalSummary = true,
  splitByProposal = true,
  reportTemplate,
}: ExportPhotoRecapOptions): Promise<{
  savedFileName: string;
  openedNative: boolean;
  count: number;
  missingCount: number;
}> {
  const dataset = buildPhotoRecapDataset({
    records,
    allRecords,
    proposals,
    items,
    wilayahList,
    proposalSlotMap,
    statusFilter,
  });

  if (dataset.filteredRows.length === 0) {
    throw new Error('Tidak ada data KPM yang cocok dengan filter status foto saat ini.');
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [F4_PAPER_WIDTH_MM, F4_PAPER_HEIGHT_MM],
    compress: true,
  }) as AutoTableDoc;

  const loadedLogo = reportTemplate?.enabled
    ? await loadKopLogoImage((reportTemplate.kopLogoDataUrl || '').trim() || DEFAULT_KOP_LOGO_URL)
    : null;

  const drawKop = (startTopY: number): number => {
    if (!reportTemplate?.enabled) return startTopY;
    const logoSpaceW = loadedLogo ? 16 : 0;
    if (loadedLogo) {
      const ratio = loadedLogo.width / Math.max(loadedLogo.height, 1);
      let drawW = 14;
      let drawH = 17.5;
      if (ratio > drawW / drawH) {
        drawH = drawW / ratio;
      } else {
        drawW = drawH * ratio;
      }
      doc.addImage(
        loadedLogo.dataUrl,
        loadedLogo.format,
        F4_PDF_MARGINS.left + (logoSpaceW - drawW) / 2,
        startTopY + Math.max(0, (17.5 - drawH) / 2),
        drawW,
        drawH
      );
    }

    const centerX = F4_PDF_MARGINS.left + logoSpaceW + (PRINTABLE_WIDTH_MM - logoSpaceW) / 2;
    let textY = startTopY;
    if (reportTemplate.orgHeaderLine1?.trim()) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text(reportTemplate.orgHeaderLine1.trim().toUpperCase(), centerX, textY + 4.5, {
        align: 'center',
      });
      textY += 5.5;
    }
    if (reportTemplate.orgHeaderLine2?.trim()) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 118, 110);
      doc.text(reportTemplate.orgHeaderLine2.trim(), centerX, textY + 4, { align: 'center' });
      textY += 5;
    }
    if (reportTemplate.orgAddress?.trim()) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      doc.text(reportTemplate.orgAddress.trim(), centerX, textY + 3.5, { align: 'center' });
      textY += 5;
    }

    const headerEnd = Math.max(textY, loadedLogo ? startTopY + 18 : textY);
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.5);
    doc.line(
      F4_PDF_MARGINS.left,
      headerEnd + 1,
      F4_PAPER_WIDTH_MM - F4_PDF_MARGINS.right,
      headerEnd + 1
    );
    doc.setLineWidth(0.2);
    doc.line(
      F4_PDF_MARGINS.left,
      headerEnd + 2.1,
      F4_PAPER_WIDTH_MM - F4_PDF_MARGINS.right,
      headerEnd + 2.1
    );
    return headerEnd + 6;
  };

  let cursorY = drawKop(F4_PDF_MARGINS.top);
  const centerX = F4_PAPER_WIDTH_MM / 2;
  const exportedAt = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date());

  // Main document title
  const mainTitle = `${getStatusTitlePrefix(statusFilter)}${
    tahunLabel && tahunLabel !== 'Semua Tahun' ? ` — TAHUN ${tahunLabel}` : ''
  }`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text(mainTitle, centerX, cursorY, { align: 'center' });
  cursorY += 4.8;

  const metaLine = [
    subtitle || '',
    `Dicetak: ${exportedAt}`,
  ]
    .filter(Boolean)
    .join('  ·  ');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(metaLine, centerX, cursorY, { align: 'center' });
  cursorY += 5;

  // Compact KPI summary table
  autoTable(doc, {
    startY: cursorY,
    margin: { left: F4_PDF_MARGINS.left, right: F4_PDF_MARGINS.right },
    theme: 'grid',
    head: [['Total KPM', 'Sudah Ada Foto', 'Belum Ada Foto', 'Kelengkapan Foto', 'Ditampilkan']],
    body: [
      [
        `${dataset.totalKpm} KPM`,
        `${dataset.totalWithPhoto} KPM`,
        `${dataset.totalMissingPhoto} KPM`,
        `${dataset.pctComplete}%`,
        `${dataset.filteredRows.length} KPM`,
      ],
    ],
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      halign: 'center',
      valign: 'middle',
      cellPadding: { top: 2.2, right: 2, bottom: 2.2, left: 2 },
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [51, 65, 85],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    bodyStyles: {
      textColor: [15, 23, 42],
      fontStyle: 'bold',
    },
    didParseCell: (data) => {
      if (data.section === 'body') {
        if (data.column.index === 1) data.cell.styles.textColor = [15, 118, 110];
        if (data.column.index === 2 && dataset.totalMissingPhoto > 0) {
          data.cell.styles.textColor = [190, 18, 60];
        }
      }
    },
  });

  cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 14) + 5;

  // Optional Per-Proposal Summary Table (only when >1 proposal)
  const relevantSummaries =
    statusFilter === 'missing'
      ? dataset.proposalSummaries.filter((s) => s.missingPhoto > 0)
      : statusFilter === 'complete'
        ? dataset.proposalSummaries.filter((s) => s.withPhoto > 0)
        : dataset.proposalSummaries;

  if (includeProposalSummary && dataset.proposalSummaries.length > 1) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `RINGKASAN PER PROPOSAL (${relevantSummaries.length} Proposal)`,
      F4_PDF_MARGINS.left,
      cursorY
    );
    cursorY += 2.5;

    const summaryBody = relevantSummaries.map((s, idx) => [
      String(idx + 1),
      s.proposalName,
      s.proposalTipe,
      String(s.totalKpm),
      String(s.withPhoto),
      String(s.missingPhoto),
      `${s.pctComplete}%`,
    ]);

    const sumTotal = relevantSummaries.reduce((acc, s) => acc + s.totalKpm, 0);
    const sumWith = relevantSummaries.reduce((acc, s) => acc + s.withPhoto, 0);
    const sumMissing = relevantSummaries.reduce((acc, s) => acc + s.missingPhoto, 0);
    const sumPct = sumTotal > 0 ? Math.round((sumWith / sumTotal) * 100) : 0;

    summaryBody.push([
      '',
      'TOTAL',
      '',
      String(sumTotal),
      String(sumWith),
      String(sumMissing),
      `${sumPct}%`,
    ]);

    autoTable(doc, {
      startY: cursorY,
      margin: { left: F4_PDF_MARGINS.left, right: F4_PDF_MARGINS.right },
      theme: 'grid',
      head: [['No', 'Nama Proposal', 'Tipe', 'Total', 'Ada Foto', 'Belum Foto', 'Lengkap']],
      body: summaryBody,
      styles: {
        font: 'helvetica',
        fontSize: 7.8,
        cellPadding: { top: 1.8, right: 2, bottom: 1.8, left: 2 },
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
        textColor: [15, 23, 42],
      },
      headStyles: {
        fillColor: [15, 118, 110],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        halign: 'center',
      },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 'auto', halign: 'left' },
        2: { cellWidth: 20, halign: 'center' },
        3: { cellWidth: 16, halign: 'right' },
        4: { cellWidth: 18, halign: 'right' },
        5: { cellWidth: 20, halign: 'right' },
        6: { cellWidth: 18, halign: 'right' },
      },
      didParseCell: (data) => {
        if (data.section === 'body') {
          const isTotalRow = data.row.index === summaryBody.length - 1;
          if (isTotalRow) {
            data.cell.styles.fillColor = [241, 245, 249];
            data.cell.styles.fontStyle = 'bold';
          }
          if (data.column.index === 5) {
            const val = Number(data.cell.raw || 0);
            if (val > 0) {
              data.cell.styles.textColor = [190, 18, 60];
              data.cell.styles.fontStyle = 'bold';
            }
          }
          if (data.column.index === 4 && !isTotalRow) {
            data.cell.styles.textColor = [15, 118, 110];
          }
        }
      },
    });

    cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 18) + 6;
  }

  // Detailed KPM Table (either grouped per proposal or single continuous table)
  const shouldGroupByProposal = splitByProposal && relevantSummaries.length > 1;

  if (shouldGroupByProposal) {
    const rowsByKey = new Map<string, PhotoRecapKpmRow[]>();
    for (const row of dataset.filteredRows) {
      const key = `${row.tahun}__${row.proposalId || row.proposalName.toLowerCase()}`;
      const list = rowsByKey.get(key) ?? [];
      list.push(row);
      rowsByKey.set(key, list);
    }

    let isFirstGroup = true;
    for (const summary of relevantSummaries) {
      const groupRows = rowsByKey.get(summary.key) ?? [];
      if (groupRows.length === 0) continue;

      if (!isFirstGroup && cursorY > F4_PAPER_HEIGHT_MM - 50) {
        doc.addPage([F4_PAPER_WIDTH_MM, F4_PAPER_HEIGHT_MM], 'portrait');
        cursorY = F4_PDF_MARGINS.top + 2;
      } else if (isFirstGroup && cursorY > F4_PAPER_HEIGHT_MM - 55) {
        doc.addPage([F4_PAPER_WIDTH_MM, F4_PAPER_HEIGHT_MM], 'portrait');
        cursorY = F4_PDF_MARGINS.top + 2;
      }
      isFirstGroup = false;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(15, 23, 42);
      doc.text(
        `${summary.proposalName} (${summary.proposalTipe} ${summary.tahun})`,
        F4_PDF_MARGINS.left,
        cursorY
      );

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      doc.setTextColor(71, 85, 105);
      doc.text(
        `Ada Foto: ${summary.withPhoto}/${summary.totalKpm} · Belum Foto: ${summary.missingPhoto}`,
        F4_PAPER_WIDTH_MM - F4_PDF_MARGINS.right,
        cursorY,
        { align: 'right' }
      );
      cursorY += 2.2;

      autoTable(doc, {
        startY: cursorY,
        margin: { left: F4_PDF_MARGINS.left, right: F4_PDF_MARGINS.right },
        theme: 'grid',
        head: [['No', 'Urut', 'Nama Penerima', 'Item', 'Kelurahan', 'Pengelola', 'Kontak', 'Status Foto']],
        body: groupRows.map((row, idx) => [
          String(idx + 1),
          row.noDisplay,
          (row.record.nama || '-').toUpperCase(),
          row.itemCode,
          row.kelurahan || '-',
          row.record.pengelola || '-',
          formatPhoneForPdf(row.record.kontak),
          row.hasPhoto ? 'Ada Foto' : 'Belum Ada',
        ]),
        styles: {
          font: 'helvetica',
          fontSize: 7.4,
          cellPadding: { top: 1.6, right: 1.8, bottom: 1.6, left: 1.8 },
          lineColor: [203, 213, 225],
          lineWidth: 0.2,
          textColor: [15, 23, 42],
          overflow: 'linebreak',
        },
        headStyles: {
          fillColor: [30, 41, 59],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          halign: 'center',
          fontSize: 7.3,
        },
        columnStyles: {
          0: { cellWidth: 9, halign: 'center' },
          1: { cellWidth: 11, halign: 'center' },
          2: { cellWidth: 45, halign: 'left', fontStyle: 'bold' },
          3: { cellWidth: 16, halign: 'center' },
          4: { cellWidth: 30, halign: 'left' },
          5: { cellWidth: 32, halign: 'left' },
          6: { cellWidth: 26, halign: 'left' },
          7: { cellWidth: 20, halign: 'center' },
        },
        didParseCell: (data) => {
          if (data.section === 'body' && data.column.index === 7) {
            const txt = String(data.cell.raw || '');
            if (txt === 'Belum Ada') {
              data.cell.styles.textColor = [190, 18, 60];
              data.cell.styles.fontStyle = 'bold';
            } else {
              data.cell.styles.textColor = [15, 118, 110];
              data.cell.styles.fontStyle = 'bold';
            }
          }
        },
      });

      cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 15) + 5.5;
    }
  } else {
    if (cursorY > F4_PAPER_HEIGHT_MM - 50) {
      doc.addPage([F4_PAPER_WIDTH_MM, F4_PAPER_HEIGHT_MM], 'portrait');
      cursorY = F4_PDF_MARGINS.top + 2;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `DAFTAR KPM (${dataset.filteredRows.length} Penerima)`,
      F4_PDF_MARGINS.left,
      cursorY
    );
    cursorY += 2.5;

    const showProposalCol = relevantSummaries.length > 1;
    const headCols = showProposalCol
      ? ['No', 'Urut', 'Proposal', 'Nama Penerima', 'Item', 'Pengelola', 'Kontak', 'Status Foto']
      : ['No', 'Urut', 'Nama Penerima', 'Item', 'Kelurahan', 'Pengelola', 'Kontak', 'Status Foto'];

    autoTable(doc, {
      startY: cursorY,
      margin: { left: F4_PDF_MARGINS.left, right: F4_PDF_MARGINS.right },
      theme: 'grid',
      head: [headCols],
      body: dataset.filteredRows.map((row, idx) =>
        showProposalCol
          ? [
              String(idx + 1),
              row.noDisplay,
              row.proposalName,
              (row.record.nama || '-').toUpperCase(),
              row.itemCode,
              row.record.pengelola || '-',
              formatPhoneForPdf(row.record.kontak),
              row.hasPhoto ? 'Ada Foto' : 'Belum Ada',
            ]
          : [
              String(idx + 1),
              row.noDisplay,
              (row.record.nama || '-').toUpperCase(),
              row.itemCode,
              row.kelurahan || '-',
              row.record.pengelola || '-',
              formatPhoneForPdf(row.record.kontak),
              row.hasPhoto ? 'Ada Foto' : 'Belum Ada',
            ]
      ),
      styles: {
        font: 'helvetica',
        fontSize: 7.4,
        cellPadding: { top: 1.6, right: 1.8, bottom: 1.6, left: 1.8 },
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
        textColor: [15, 23, 42],
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        halign: 'center',
        fontSize: 7.3,
      },
      columnStyles: showProposalCol
        ? {
            0: { cellWidth: 9, halign: 'center' },
            1: { cellWidth: 10, halign: 'center' },
            2: { cellWidth: 36, halign: 'left' },
            3: { cellWidth: 42, halign: 'left', fontStyle: 'bold' },
            4: { cellWidth: 15, halign: 'center' },
            5: { cellWidth: 31, halign: 'left' },
            6: { cellWidth: 26, halign: 'left' },
            7: { cellWidth: 20, halign: 'center' },
          }
        : {
            0: { cellWidth: 9, halign: 'center' },
            1: { cellWidth: 11, halign: 'center' },
            2: { cellWidth: 45, halign: 'left', fontStyle: 'bold' },
            3: { cellWidth: 16, halign: 'center' },
            4: { cellWidth: 30, halign: 'left' },
            5: { cellWidth: 32, halign: 'left' },
            6: { cellWidth: 26, halign: 'left' },
            7: { cellWidth: 20, halign: 'center' },
          },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 7) {
          const txt = String(data.cell.raw || '');
          if (txt === 'Belum Ada') {
            data.cell.styles.textColor = [190, 18, 60];
            data.cell.styles.fontStyle = 'bold';
          } else {
            data.cell.styles.textColor = [15, 118, 110];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
    });

    cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 15) + 6;
  }

  // Optional Signatory block
  if (
    reportTemplate?.enabled &&
    (reportTemplate.signatoryName?.trim() || reportTemplate.signatoryTitle?.trim())
  ) {
    let sigY = cursorY + 6;
    if (sigY + 34 > F4_PAPER_HEIGHT_MM - F4_PDF_MARGINS.bottom - 6) {
      doc.addPage([F4_PAPER_WIDTH_MM, F4_PAPER_HEIGHT_MM], 'portrait');
      sigY = F4_PDF_MARGINS.top + 8;
    }
    const sigX = F4_PAPER_WIDTH_MM - F4_PDF_MARGINS.right - 34;
    const dateStr = new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date());
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(15, 23, 42);
    doc.text(`${reportTemplate.city?.trim() || 'Pontianak'}, ${dateStr}`, sigX, sigY, {
      align: 'center',
    });
    if (reportTemplate.signatoryTitle?.trim()) {
      doc.text(reportTemplate.signatoryTitle.trim(), sigX, sigY + 5, { align: 'center' });
    }
    if (reportTemplate.signatoryName?.trim()) {
      doc.setFont('helvetica', 'bold');
      doc.text(reportTemplate.signatoryName.trim(), sigX, sigY + 25, { align: 'center' });
    }
    if (reportTemplate.signatoryNip?.trim()) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.text(`NIP. ${reportTemplate.signatoryNip.trim()}`, sigX, sigY + 29.5, {
        align: 'center',
      });
    }
  }

  // Page numbers footer
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Rekap Foto Penerima · Tahun ${tahunLabel}`,
      F4_PDF_MARGINS.left,
      F4_PAPER_HEIGHT_MM - 8
    );
    doc.text(
      `Halaman ${p} / ${totalPages}`,
      F4_PAPER_WIDTH_MM - F4_PDF_MARGINS.right,
      F4_PAPER_HEIGHT_MM - 8,
      { align: 'right' }
    );
  }

  const saved = await saveOrOpenPdfDocument(doc, fileName);
  return {
    ...saved,
    count: dataset.filteredRows.length,
    missingCount: dataset.totalMissingPhoto,
  };
}

export async function exportPhotoRecapToXlsx({
  records,
  allRecords,
  proposals,
  items,
  wilayahList = INITIAL_WILAYAH_LIST,
  proposalSlotMap = {},
  statusFilter,
  tahunLabel,
  subtitle,
  fileName,
  includeProposalSummary = true,
  splitByProposal = true,
}: ExportPhotoRecapOptions): Promise<{
  savedFileName: string;
  openedNative: boolean;
  count: number;
  missingCount: number;
}> {
  const dataset = buildPhotoRecapDataset({
    records,
    allRecords,
    proposals,
    items,
    wilayahList,
    proposalSlotMap,
    statusFilter,
    formatTimestamps: true,
  });

  if (dataset.filteredRows.length === 0) {
    throw new Error('Tidak ada data KPM yang cocok dengan filter status foto saat ini.');
  }

  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const usedSheetNames = new Set<string>();
  const exportedAt = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date());

  const titleLine = `${getStatusTitlePrefix(statusFilter)}${
    tahunLabel && tahunLabel !== 'Semua Tahun' ? ` — TAHUN ${tahunLabel}` : ''
  }`;
  const subLine = [
    subtitle || '',
    `Total: ${dataset.totalKpm} KPM · Sudah Foto: ${dataset.totalWithPhoto} · Belum Foto: ${dataset.totalMissingPhoto} (${dataset.pctComplete}%)`,
    `Diekspor: ${exportedAt}`,
  ]
    .filter(Boolean)
    .join('  ·  ');

  const relevantSummaries =
    statusFilter === 'missing'
      ? dataset.proposalSummaries.filter((s) => s.missingPhoto > 0)
      : statusFilter === 'complete'
        ? dataset.proposalSummaries.filter((s) => s.withPhoto > 0)
        : dataset.proposalSummaries;

  // Sheet 1: Ringkasan per Proposal
  if (includeProposalSummary && dataset.proposalSummaries.length > 0) {
    const summaryRows: (string | number)[][] = [
      [titleLine],
      [subLine],
      [],
      ['NO', 'PROPOSAL', 'TAHUN', 'TIPE', 'TOTAL KPM', 'SUDAH ADA FOTO', 'BELUM ADA FOTO', 'KELENGKAPAN (%)'],
    ];

    relevantSummaries.forEach((s, idx) => {
      summaryRows.push([
        idx + 1,
        sanitizeSpreadsheetText(s.proposalName),
        s.tahun,
        s.proposalTipe,
        s.totalKpm,
        s.withPhoto,
        s.missingPhoto,
        `${s.pctComplete}%`,
      ]);
    });

    const sumTotal = relevantSummaries.reduce((acc, s) => acc + s.totalKpm, 0);
    const sumWith = relevantSummaries.reduce((acc, s) => acc + s.withPhoto, 0);
    const sumMissing = relevantSummaries.reduce((acc, s) => acc + s.missingPhoto, 0);
    const sumPct = sumTotal > 0 ? Math.round((sumWith / sumTotal) * 100) : 0;

    summaryRows.push(['', 'TOTAL', '', '', sumTotal, sumWith, sumMissing, `${sumPct}%`]);

    const summaryWs = XLSX.utils.aoa_to_sheet(summaryRows);
    applyWorksheetColumnWidths(summaryWs, summaryRows, [6, 34, 9, 12, 12, 16, 16, 16]);
    XLSX.utils.book_append_sheet(
      wb,
      summaryWs,
      sanitizeExcelSheetName('Ringkasan Proposal', usedSheetNames)
    );
  }

  // Helper to build a KPM list sheet
  const buildKpmListSheet = (sheetTitle: string, rows: PhotoRecapKpmRow[], includePropCol: boolean) => {
    const headers = includePropCol
      ? [
          'NO',
          'NO URUT',
          'KODE REGISTER',
          'TAHUN',
          'PROPOSAL',
          'KECAMATAN',
          'KELURAHAN',
          'NAMA LENGKAP',
          'NIK KTP',
          'ITEM',
          'PENGELOLA',
          'KONTAK',
          'STATUS FOTO PENERIMA',
          'WAKTU UPLOAD FOTO',
        ]
      : [
          'NO',
          'NO URUT',
          'KODE REGISTER',
          'KECAMATAN',
          'KELURAHAN',
          'NAMA LENGKAP',
          'NIK KTP',
          'ITEM',
          'PENGELOLA',
          'KONTAK',
          'STATUS FOTO PENERIMA',
          'WAKTU UPLOAD FOTO',
        ];

    const aoa: (string | number)[][] = [[sheetTitle], [subLine], [], headers];
    rows.forEach((row, idx) => {
      const nikClean = cleanDigitsOnly(row.record.nikKtp) || row.record.nikKtp || '-';
      const kontakClean = formatPhoneForPdf(row.record.kontak);
      if (includePropCol) {
        aoa.push([
          idx + 1,
          row.noDisplay,
          sanitizeSpreadsheetText(row.record.registerCode || '-'),
          row.tahun,
          sanitizeSpreadsheetText(row.proposalName),
          sanitizeSpreadsheetText(row.kecamatan),
          sanitizeSpreadsheetText(row.kelurahan),
          sanitizeSpreadsheetText((row.record.nama || '-').toUpperCase()),
          nikClean,
          sanitizeSpreadsheetText(row.itemCode),
          sanitizeSpreadsheetText(row.record.pengelola || '-'),
          sanitizeSpreadsheetText(kontakClean),
          row.hasPhoto ? 'Sudah Ada' : 'Belum Ada',
          row.photoUploadedAt,
        ]);
      } else {
        aoa.push([
          idx + 1,
          row.noDisplay,
          sanitizeSpreadsheetText(row.record.registerCode || '-'),
          sanitizeSpreadsheetText(row.kecamatan),
          sanitizeSpreadsheetText(row.kelurahan),
          sanitizeSpreadsheetText((row.record.nama || '-').toUpperCase()),
          nikClean,
          sanitizeSpreadsheetText(row.itemCode),
          sanitizeSpreadsheetText(row.record.pengelola || '-'),
          sanitizeSpreadsheetText(kontakClean),
          row.hasPhoto ? 'Sudah Ada' : 'Belum Ada',
          row.photoUploadedAt,
        ]);
      }
    });

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const textCols = includePropCol ? [1, 2, 3, 8, 11] : [1, 2, 6, 9];
    forceTextColumns(XLSX, ws, 3, aoa.length, textCols);
    applyWorksheetColumnWidths(
      ws,
      aoa,
      includePropCol
        ? [6, 9, 16, 8, 28, 20, 20, 26, 19, 10, 22, 16, 20, 18]
        : [6, 9, 16, 20, 20, 26, 19, 10, 22, 16, 20, 18]
    );
    return ws;
  };

  const mainSheetName =
    statusFilter === 'missing'
      ? 'Belum Ada Foto'
      : statusFilter === 'complete'
        ? 'Sudah Ada Foto'
        : 'Semua KPM';

  const mainWs = buildKpmListSheet(titleLine, dataset.filteredRows, true);
  XLSX.utils.book_append_sheet(wb, mainWs, sanitizeExcelSheetName(mainSheetName, usedSheetNames));

  // Optional per-proposal sheets when splitByProposal is checked and <= 35 proposals
  if (splitByProposal && relevantSummaries.length > 1 && relevantSummaries.length <= 35) {
    const rowsByKey = new Map<string, PhotoRecapKpmRow[]>();
    for (const row of dataset.filteredRows) {
      const key = `${row.tahun}__${row.proposalId || row.proposalName.toLowerCase()}`;
      const list = rowsByKey.get(key) ?? [];
      list.push(row);
      rowsByKey.set(key, list);
    }

    for (const summary of relevantSummaries) {
      const groupRows = rowsByKey.get(summary.key) ?? [];
      if (groupRows.length === 0) continue;
      const ws = buildKpmListSheet(
        `${summary.proposalName} (${summary.proposalTipe} ${summary.tahun})`,
        groupRows,
        false
      );
      const shortTab = summary.proposalName
        .replace(/^Kelurahan\s+/i, 'Kel. ')
        .replace(/^Kecamatan\s+/i, 'Kec. ');
      XLSX.utils.book_append_sheet(wb, ws, sanitizeExcelSheetName(shortTab, usedSheetNames));
    }
  }

  const saved = await saveOrOpenXlsxWorkbook(XLSX, wb, fileName);
  return {
    ...saved,
    count: dataset.filteredRows.length,
    missingCount: dataset.totalMissingPhoto,
  };
}
