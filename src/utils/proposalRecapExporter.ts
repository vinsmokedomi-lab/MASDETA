import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { FileOpener } from '@capawesome-team/capacitor-file-opener';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type * as XLSXTypes from 'xlsx';
import { INITIAL_WILAYAH_LIST } from '../data/kpmOptions';
import {
  DEFAULT_KOP_LOGO_URL,
  KpmRecord,
  ProposalRecord,
  ProposalReportMetaMap,
  ReportTemplateConfig,
  ScheduleBook,
  ScheduleEventItem,
  WilayahKabKota,
} from '../types/kpm';
import {
  formatUploadDateTime,
  hasRenderableMedia,
  resolveProposalKecamatanCategory,
  sortKecamatanCategoryNames,
  sortProposalsWithinKecamatan,
} from './imageProcessor';
import {
  EffectiveProposalExecutionStatus,
  F4_PAPER_HEIGHT_MM,
  F4_PAPER_WIDTH_MM,
  resolveEffectiveProposalExecutionStatus,
  sanitizePdfFileName,
} from './pdfFormatHelpers';
import { getProposalChecklistSummary } from './proposalChecklist';

export type ProposalRecapStatusFilter =
  | 'all'
  | 'complete_dinas'
  | 'dinas_sent'
  | 'ready_dinas'
  | 'incomplete';

export interface ProposalRecapRow {
  proposal: ProposalRecord;
  proposalId: string;
  namaProposal: string;
  tipe: string;
  tahun: string;
  kecamatanCategory: string;
  kpmCount: number;
  targetQuota: number;
  kuotaDisplay: string;
  photoCount: number;
  photoDisplay: string;
  isPhotoComplete: boolean;
  executionStatus: EffectiveProposalExecutionStatus['status'];
  executionLabel: string;
  berkasDone: number;
  berkasTotal: number;
  isBerkasComplete: boolean;
  berkasDisplay: string;
  berkasMissing: string[];
  penyaluranDone: number;
  penyaluranTotal: number;
  isPenyaluranComplete: boolean;
  penyaluranDisplay: string;
  penyaluranMissing: string[];
  laporanFoto: boolean;
  bast: boolean;
  sptjm: boolean;
  absensiMakanMinum: boolean;
  absensiDinas: boolean;
  dinasSent: boolean;
  dinasAtFormatted: string;
  isFullyCompleteAndDinas: boolean;
  statusLabel: string;
}

export interface BuiltProposalRecapDataset {
  allRows: ProposalRecapRow[];
  filteredRows: ProposalRecapRow[];
  totalProposals: number;
  berkasCompleteCount: number;
  terlaksanaCount: number;
  penyaluranCompleteCount: number;
  dinasSentCount: number;
  readyForDinasCount: number;
  notDinasCount: number;
  fullyCompleteAndDinasCount: number;
}

type AutoTableDoc = jsPDF & {
  lastAutoTable?: {
    finalY: number;
  };
};

function sanitizeXlsxFileName(raw: string): string {
  const cleaned = (raw || 'Rekap_Kelengkapan_Proposal')
    .replace(/\.xlsx$/i, '')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${cleaned || 'Rekap_Kelengkapan_Proposal'}.xlsx`;
}

function sanitizeSpreadsheetText(raw: string): string {
  if (!raw) return '';
  if (raw !== '-' && /^[=+\-@\t\r]/.test(raw)) {
    return `'${raw}`;
  }
  return raw;
}

function applyWorksheetColumnWidths(
  ws: XLSXTypes.WorkSheet,
  rows: (string | number)[][],
  minWidths?: number[],
  maxWidth = 40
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

interface LoadedLogoImage {
  dataUrl: string;
  format: 'PNG' | 'JPEG';
  width: number;
  height: number;
}

async function loadKopLogoImage(src?: string): Promise<LoadedLogoImage | null> {
  const clean = (src || '').trim();
  if (!clean) return null;
  if (clean.startsWith('data:image/')) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        resolve({
          dataUrl: clean,
          format: clean.startsWith('data:image/png') ? 'PNG' : 'JPEG',
          width: img.naturalWidth || 100,
          height: img.naturalHeight || 100,
        });
      };
      img.onerror = () => resolve(null);
      img.src = clean;
    });
  }
  try {
    const response = await fetch(clean);
    if (!response.ok) return null;
    const blob = await response.blob();
    const dataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
    if (!dataUrl) return null;
    return await loadKopLogoImage(dataUrl);
  } catch {
    return null;
  }
}

export function buildProposalRecapDataset({
  proposals,
  allProposals,
  records,
  wilayahList = INITIAL_WILAYAH_LIST,
  schedules = [],
  scheduleBooks,
  scheduleBookMap = {},
  proposalReportMetaMap = {},
  statusFilter = 'all',
  formatTimestamps = true,
}: {
  proposals: ProposalRecord[];
  allProposals?: ProposalRecord[];
  records: KpmRecord[];
  wilayahList?: WilayahKabKota[];
  schedules?: ScheduleEventItem[];
  scheduleBooks?: ScheduleBook[];
  scheduleBookMap?: Record<string, string>;
  proposalReportMetaMap?: ProposalReportMetaMap;
  statusFilter?: ProposalRecapStatusFilter;
  formatTimestamps?: boolean;
}): BuiltProposalRecapDataset {
  const lookupProposals = allProposals && allProposals.length > 0 ? allProposals : proposals;

  // Hitung jumlah KPM & Foto Penerima dalam 1 pass O(N)
  const statsByPropId = new Map<string, { kpmCount: number; photoCount: number }>();
  const propIds = new Set<string>();
  const propIdByNameYear = new Map<string, string>();
  for (const prop of proposals) {
    statsByPropId.set(prop.id, { kpmCount: 0, photoCount: 0 });
    propIds.add(prop.id);
    propIdByNameYear.set(`${prop.tahun}::${prop.namaProposal.trim().toLowerCase()}`, prop.id);
  }

  for (let i = 0; i < records.length; i += 1) {
    const r = records[i];
    if (r.validasi !== 'accepted') continue;
    let targetPropId: string | undefined;
    if (r.proposalId) {
      if (propIds.has(r.proposalId)) targetPropId = r.proposalId;
    } else if (r.proposal) {
      targetPropId = propIdByNameYear.get(
        `${r.tahun}::${r.proposal.trim().toLowerCase()}`
      );
    }
    if (!targetPropId) continue;
    const bucket = statsByPropId.get(targetPropId);
    if (!bucket) continue;
    bucket.kpmCount += 1;
    if (r.documents.penerima && hasRenderableMedia(r.documents.penerima)) {
      bucket.photoCount += 1;
    }
  }

  const rawRows: ProposalRecapRow[] = proposals.map((prop) => {
    const st = statsByPropId.get(prop.id) ?? { kpmCount: 0, photoCount: 0 };
    const targetQuota = prop.jumlahKpm ?? 66;
    const summary = getProposalChecklistSummary(prop.checklist, prop.documents);
    const effectiveExec = resolveEffectiveProposalExecutionStatus({
      proposalName: prop.namaProposal,
      tahun: prop.tahun,
      reportMeta: proposalReportMetaMap[prop.id],
      schedules,
      scheduleBooks,
      scheduleBookMap,
    });
    const executionLabel =
      effectiveExec.status === 'terlaksana'
        ? 'Terlaksana'
        : effectiveExec.status === 'pending'
          ? 'Pending'
          : effectiveExec.status === 'batal'
            ? 'Batal'
            : 'Belum';

    const kecamatanCategory = resolveProposalKecamatanCategory(
      prop.namaProposal,
      lookupProposals,
      prop.tahun,
      wilayahList
    );

    const berkasMissing = summary.autoItems.filter((item) => !item.done).map((item) => item.shortLabel);
    const dinasSent = Boolean(summary.normalized.dinas);
    const isPenyaluranComplete = summary.canCheckDinas;
    const isFullyCompleteAndDinas =
      summary.isProposalBerkasComplete && isPenyaluranComplete && dinasSent;

    const statusLabel = dinasSent
      ? summary.isProposalBerkasComplete
        ? 'Lengkap & Dinas'
        : 'Sudah Dinas'
      : isPenyaluranComplete
        ? 'Siap Dinas'
        : 'Belum Lengkap';

    return {
      proposal: prop,
      proposalId: prop.id,
      namaProposal: prop.namaProposal,
      tipe: prop.tipe,
      tahun: prop.tahun,
      kecamatanCategory,
      kpmCount: st.kpmCount,
      targetQuota,
      kuotaDisplay: `${st.kpmCount}/${targetQuota}`,
      photoCount: st.photoCount,
      photoDisplay: `${st.photoCount}/${st.kpmCount}`,
      isPhotoComplete: st.kpmCount > 0 && st.photoCount >= st.kpmCount,
      executionStatus: effectiveExec.status,
      executionLabel,
      berkasDone: summary.autoDoneCount,
      berkasTotal: summary.autoTotalCount,
      isBerkasComplete: summary.isProposalBerkasComplete,
      berkasDisplay: `${summary.autoDoneCount}/${summary.autoTotalCount}`,
      berkasMissing,
      penyaluranDone: summary.dinasPrereqDoneCount,
      penyaluranTotal: summary.dinasPrereqTotalCount,
      isPenyaluranComplete,
      penyaluranDisplay: `${summary.dinasPrereqDoneCount}/${summary.dinasPrereqTotalCount}`,
      penyaluranMissing: summary.dinasMissingLabels,
      laporanFoto: Boolean(summary.normalized.laporanFoto),
      bast: Boolean(summary.normalized.bast),
      sptjm: Boolean(summary.normalized.sptjm),
      absensiMakanMinum: Boolean(summary.normalized.absensiMakanMinum),
      absensiDinas: Boolean(summary.normalized.absensiDinas),
      dinasSent,
      dinasAtFormatted:
        formatTimestamps && dinasSent && summary.normalized.dinasAt
          ? formatUploadDateTime(summary.normalized.dinasAt)
          : '-',
      isFullyCompleteAndDinas,
      statusLabel,
    };
  });

  // Sort deterministically: Tahun desc -> Kecamatan -> Urutan Proposal dalam Kecamatan
  const years = Array.from(new Set(rawRows.map((r) => r.tahun))).sort((a, b) => b.localeCompare(a));
  const allRows: ProposalRecapRow[] = [];
  for (const yr of years) {
    const inYear = rawRows.filter((r) => r.tahun === yr);
    const byKec = new Map<string, ProposalRecapRow[]>();
    for (const row of inYear) {
      const list = byKec.get(row.kecamatanCategory) ?? [];
      list.push(row);
      byKec.set(row.kecamatanCategory, list);
    }
    for (const kec of Array.from(byKec.keys()).sort(sortKecamatanCategoryNames)) {
      allRows.push(
        ...sortProposalsWithinKecamatan(byKec.get(kec) ?? [], (item) => item.namaProposal)
      );
    }
  }

  const filteredRows = allRows.filter((row) => {
    if (statusFilter === 'complete_dinas') return row.isFullyCompleteAndDinas;
    if (statusFilter === 'dinas_sent') return row.dinasSent;
    if (statusFilter === 'ready_dinas') return !row.dinasSent && row.isPenyaluranComplete;
    if (statusFilter === 'incomplete') return !row.dinasSent;
    return true;
  });

  let berkasCompleteCount = 0;
  let terlaksanaCount = 0;
  let penyaluranCompleteCount = 0;
  let dinasSentCount = 0;
  let readyForDinasCount = 0;
  let fullyCompleteAndDinasCount = 0;

  for (const row of allRows) {
    if (row.isBerkasComplete) berkasCompleteCount += 1;
    if (row.executionStatus === 'terlaksana') terlaksanaCount += 1;
    if (row.isPenyaluranComplete) penyaluranCompleteCount += 1;
    if (row.dinasSent) dinasSentCount += 1;
    if (!row.dinasSent && row.isPenyaluranComplete) readyForDinasCount += 1;
    if (row.isFullyCompleteAndDinas) fullyCompleteAndDinasCount += 1;
  }

  return {
    allRows,
    filteredRows,
    totalProposals: allRows.length,
    berkasCompleteCount,
    terlaksanaCount,
    penyaluranCompleteCount,
    dinasSentCount,
    readyForDinasCount,
    notDinasCount: allRows.length - dinasSentCount,
    fullyCompleteAndDinasCount,
  };
}

function getProposalRecapTitlePrefix(statusFilter: ProposalRecapStatusFilter): string {
  if (statusFilter === 'complete_dinas') {
    return 'REKAP PROPOSAL LENGKAP & SUDAH DISERAHKAN (DINAS)';
  }
  if (statusFilter === 'dinas_sent') {
    return 'REKAP PROPOSAL SUDAH DISERAHKAN KE DINAS';
  }
  if (statusFilter === 'ready_dinas') {
    return 'REKAP PROPOSAL SIAP DISERAHKAN KE DINAS';
  }
  if (statusFilter === 'incomplete') {
    return 'REKAP PROPOSAL BELUM DISERAHKAN KE DINAS';
  }
  return 'REKAP KELENGKAPAN & PENYERAHAN PROPOSAL';
}

export interface ExportProposalRecapOptions {
  proposals: ProposalRecord[];
  allProposals?: ProposalRecord[];
  records: KpmRecord[];
  wilayahList?: WilayahKabKota[];
  schedules?: ScheduleEventItem[];
  scheduleBooks?: ScheduleBook[];
  scheduleBookMap?: Record<string, string>;
  proposalReportMetaMap?: ProposalReportMetaMap;
  statusFilter: ProposalRecapStatusFilter;
  tahunLabel: string;
  subtitle?: string;
  fileName: string;
  reportTemplate?: ReportTemplateConfig;
}

export async function exportProposalRecapToPdf({
  proposals,
  allProposals,
  records,
  wilayahList = INITIAL_WILAYAH_LIST,
  schedules = [],
  scheduleBooks,
  scheduleBookMap = {},
  proposalReportMetaMap = {},
  statusFilter,
  tahunLabel,
  subtitle,
  fileName,
  reportTemplate,
}: ExportProposalRecapOptions): Promise<{
  savedFileName: string;
  openedNative: boolean;
  count: number;
  dinasSentCount: number;
}> {
  const dataset = buildProposalRecapDataset({
    proposals,
    allProposals,
    records,
    wilayahList,
    schedules,
    scheduleBooks,
    scheduleBookMap,
    proposalReportMetaMap,
    statusFilter,
    formatTimestamps: true,
  });

  if (dataset.filteredRows.length === 0) {
    throw new Error('Tidak ada proposal yang cocok dengan filter status saat ini.');
  }

  // F4 Landscape: 330 x 215 mm (cukup lega untuk seluruh kolom kelengkapan + 5 berkas penyaluran + Status Dinas)
  const pageWidth = F4_PAPER_HEIGHT_MM; // 330 mm
  const pageHeight = F4_PAPER_WIDTH_MM; // 215 mm
  const marginX = 12;
  const marginTop = 12;
  const printableW = pageWidth - marginX * 2; // 306 mm

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [pageWidth, pageHeight],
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
      const maxH = 14;
      const maxW = 14;
      const drawW = ratio >= 1 ? maxW : maxH * ratio;
      const drawH = ratio >= 1 ? maxW / ratio : maxH;
      doc.addImage(
        loadedLogo.dataUrl,
        loadedLogo.format,
        marginX,
        startTopY + (14 - drawH) / 2,
        drawW,
        drawH
      );
    }
    const textCenterX = marginX + logoSpaceW + (printableW - logoSpaceW) / 2;
    let y = startTopY + 3.5;
    if (reportTemplate.orgHeaderLine1?.trim()) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      doc.text(reportTemplate.orgHeaderLine1.trim().toUpperCase(), textCenterX, y, {
        align: 'center',
      });
      y += 4.3;
    }
    if (reportTemplate.orgHeaderLine2?.trim()) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 118, 110);
      doc.text(reportTemplate.orgHeaderLine2.trim(), textCenterX, y, { align: 'center' });
      y += 3.9;
    }
    if (reportTemplate.orgAddress?.trim()) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      doc.text(reportTemplate.orgAddress.trim(), textCenterX, y, { align: 'center' });
      y += 3.5;
    }
    const lineY = Math.max(startTopY + 15.5, y + 1);
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.5);
    doc.line(marginX, lineY, pageWidth - marginX, lineY);
    doc.setLineWidth(0.18);
    doc.line(marginX, lineY + 0.9, pageWidth - marginX, lineY + 0.9);
    return lineY + 5;
  };

  let cursorY = drawKop(marginTop);

  // Judul & Subjudul
  const titleText = `${getProposalRecapTitlePrefix(statusFilter)} — ${tahunLabel.toUpperCase()}`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text(titleText, pageWidth / 2, cursorY, { align: 'center' });
  cursorY += 4.6;

  const printedAt = formatUploadDateTime(new Date().toISOString());
  const subText = [subtitle || tahunLabel, `Dicetak: ${printedAt}`].filter(Boolean).join(' · ');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text(subText, pageWidth / 2, cursorY, { align: 'center' });
  cursorY += 4.2;

  // Kotak Ringkasan KPI 5 Kolom (konsisten dengan format Rekap Foto Penerima)
  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    tableWidth: printableW,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.2,
      cellPadding: { top: 2.2, bottom: 2.2, left: 3, right: 3 },
      halign: 'center',
      valign: 'middle',
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [51, 65, 85],
      fontStyle: 'bold',
    },
    bodyStyles: {
      fillColor: [255, 255, 255],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 9.2,
    },
    head: [
      [
        'Total Proposal',
        'Berkas Lengkap (6/6)',
        'Penyaluran Lengkap (5/5)',
        'Sudah Diserahkan (Dinas)',
        'Ditampilkan',
      ],
    ],
    body: [
      [
        `${dataset.totalProposals} Proposal`,
        `${dataset.berkasCompleteCount} Proposal`,
        `${dataset.penyaluranCompleteCount} Proposal`,
        `${dataset.dinasSentCount} Proposal`,
        `${dataset.filteredRows.length} Proposal`,
      ],
    ],
    didParseCell: (data) => {
      if (data.section === 'body') {
        if (data.column.index === 1 || data.column.index === 2) {
          data.cell.styles.textColor = [15, 118, 110];
        } else if (data.column.index === 3) {
          data.cell.styles.textColor = [4, 120, 87];
        }
      }
    },
  });
  cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 14) + 5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `DAFTAR PROPOSAL (${dataset.filteredRows.length} Proposal)`,
    marginX,
    cursorY
  );
  cursorY += 2.2;

  const bodyRows = dataset.filteredRows.map((row, idx) => [
    String(idx + 1),
    row.namaProposal,
    row.kecamatanCategory,
    row.tipe,
    row.kuotaDisplay,
    row.photoDisplay,
    row.isBerkasComplete ? `Lengkap (${row.berkasDisplay})` : row.berkasDisplay,
    row.executionLabel,
    row.laporanFoto ? 'Sudah' : '-',
    row.bast ? 'Sudah' : '-',
    row.sptjm ? 'Sudah' : '-',
    row.absensiMakanMinum ? 'Sudah' : '-',
    row.absensiDinas ? 'Sudah' : '-',
    row.dinasSent
      ? row.dinasAtFormatted !== '-'
        ? `Sudah\n${row.dinasAtFormatted}`
        : 'Sudah'
      : row.isPenyaluranComplete
        ? 'Siap Dinas'
        : `Belum (${row.penyaluranDisplay})`,
  ]);

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX, top: 12, bottom: 13 },
    tableWidth: printableW,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.4,
      cellPadding: { top: 1.8, bottom: 1.8, left: 1.8, right: 1.8 },
      valign: 'middle',
      lineColor: [203, 213, 225],
      lineWidth: 0.16,
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.4,
      halign: 'center',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 9, halign: 'center' },
      1: { cellWidth: 50, halign: 'left', fontStyle: 'bold' },
      2: { cellWidth: 34, halign: 'left' },
      3: { cellWidth: 16, halign: 'center' },
      4: { cellWidth: 17, halign: 'center', fontStyle: 'bold' },
      5: { cellWidth: 17, halign: 'center' },
      6: { cellWidth: 22, halign: 'center' },
      7: { cellWidth: 20, halign: 'center', fontStyle: 'bold' },
      8: { cellWidth: 16, halign: 'center' },
      9: { cellWidth: 14, halign: 'center' },
      10: { cellWidth: 14, halign: 'center' },
      11: { cellWidth: 16, halign: 'center' },
      12: { cellWidth: 17, halign: 'center' },
      13: { cellWidth: 44, halign: 'center', fontStyle: 'bold' },
    },
    head: [
      [
        'No',
        'Nama Proposal',
        'Wilayah / Kec.',
        'Tipe',
        'Kuota',
        'Foto KPM',
        'Berkas (6)',
        'Pelaksanaan',
        'Lap. Foto',
        'BAST',
        'SPTJM',
        'Mamin',
        'Abs. Dinas',
        'Status Dinas',
      ],
    ],
    body: bodyRows,
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      const row = dataset.filteredRows[data.row.index];
      if (!row) return;

      if (data.column.index === 5) {
        data.cell.styles.textColor = row.isPhotoComplete
          ? [4, 120, 87]
          : row.photoCount > 0
            ? [180, 83, 9]
            : [148, 163, 184];
      } else if (data.column.index === 6) {
        data.cell.styles.textColor = row.isBerkasComplete ? [4, 120, 87] : [100, 116, 139];
        if (row.isBerkasComplete) data.cell.styles.fontStyle = 'bold';
      } else if (data.column.index === 7) {
        if (row.executionStatus === 'terlaksana') {
          data.cell.styles.textColor = [4, 120, 87];
        } else if (row.executionStatus === 'pending') {
          data.cell.styles.textColor = [180, 83, 9];
        } else if (row.executionStatus === 'batal') {
          data.cell.styles.textColor = [220, 38, 38];
        } else {
          data.cell.styles.textColor = [148, 163, 184];
        }
      } else if (data.column.index >= 8 && data.column.index <= 12) {
        const val = String(data.cell.raw || '');
        if (val === 'Sudah') {
          data.cell.styles.textColor = [4, 120, 87];
          data.cell.styles.fontStyle = 'bold';
        } else {
          data.cell.styles.textColor = [148, 163, 184];
        }
      } else if (data.column.index === 13) {
        if (row.dinasSent) {
          data.cell.styles.textColor = [4, 120, 87];
        } else if (row.isPenyaluranComplete) {
          data.cell.styles.textColor = [3, 105, 161];
        } else {
          data.cell.styles.textColor = [180, 83, 9];
        }
      }
    },
  });

  // Footer nomor halaman
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Halaman ${p} dari ${pageCount}`,
      pageWidth - marginX,
      pageHeight - 6.5,
      { align: 'right' }
    );
  }

  const saved = await saveOrOpenPdfDocument(doc, fileName);
  return {
    ...saved,
    count: dataset.filteredRows.length,
    dinasSentCount: dataset.dinasSentCount,
  };
}

export async function exportProposalRecapToXlsx({
  proposals,
  allProposals,
  records,
  wilayahList = INITIAL_WILAYAH_LIST,
  schedules = [],
  scheduleBooks,
  scheduleBookMap = {},
  proposalReportMetaMap = {},
  statusFilter,
  tahunLabel,
  subtitle,
  fileName,
}: ExportProposalRecapOptions): Promise<{
  savedFileName: string;
  openedNative: boolean;
  count: number;
  dinasSentCount: number;
}> {
  const dataset = buildProposalRecapDataset({
    proposals,
    allProposals,
    records,
    wilayahList,
    schedules,
    scheduleBooks,
    scheduleBookMap,
    proposalReportMetaMap,
    statusFilter,
    formatTimestamps: true,
  });

  if (dataset.filteredRows.length === 0) {
    throw new Error('Tidak ada proposal yang cocok dengan filter status saat ini.');
  }

  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const printedAt = formatUploadDateTime(new Date().toISOString());

  // Sheet 1: Ringkasan
  const summaryRows: (string | number)[][] = [
    [`${getProposalRecapTitlePrefix(statusFilter)} — ${tahunLabel.toUpperCase()}`],
    [subtitle || tahunLabel, `Dicetak: ${printedAt}`],
    [],
    ['Metrik', 'Jumlah'],
    ['Total Proposal (Tahun/Tipe Terpilih)', dataset.totalProposals],
    ['Berkas Proposal Lengkap (6/6)', dataset.berkasCompleteCount],
    ['Status Pelaksanaan: Terlaksana', dataset.terlaksanaCount],
    ['Berkas Penyaluran Lengkap (5/5)', dataset.penyaluranCompleteCount],
    ['Sudah Diserahkan ke Dinas', dataset.dinasSentCount],
    ['Siap Diserahkan (5/5 Belum Dinas)', dataset.readyForDinasCount],
    ['Belum Diserahkan ke Dinas', dataset.notDinasCount],
    ['Lengkap 100% & Sudah Dinas', dataset.fullyCompleteAndDinasCount],
    ['Jumlah Baris Ditampilkan', dataset.filteredRows.length],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  applyWorksheetColumnWidths(wsSummary, summaryRows, [38, 18]);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan');

  // Sheet 2: Rekap Proposal
  const detailRows: (string | number)[][] = [
    [`${getProposalRecapTitlePrefix(statusFilter)} — ${tahunLabel.toUpperCase()}`],
    [subtitle || tahunLabel, `Dicetak: ${printedAt}`],
    [],
    [
      'No',
      'Nama Proposal',
      'Wilayah / Kecamatan',
      'Tipe',
      'Tahun',
      'KPM Terisi',
      'Target Kuota',
      'Kuota KPM',
      'Foto Penerima',
      'Berkas Proposal (6)',
      'Kekurangan Berkas Proposal',
      'Pelaksanaan',
      'Laporan Foto',
      'BAST',
      'SPTJM',
      'Absensi Makan Minum',
      'Absensi Dinas',
      'Berkas Penyaluran (5)',
      'Status Dinas',
      'Waktu Serah Terima Dinas',
    ],
    ...dataset.filteredRows.map((row, idx) => [
      idx + 1,
      sanitizeSpreadsheetText(row.namaProposal),
      sanitizeSpreadsheetText(row.kecamatanCategory),
      row.tipe,
      row.tahun,
      row.kpmCount,
      row.targetQuota,
      row.kuotaDisplay,
      row.photoDisplay,
      row.berkasDisplay,
      row.berkasMissing.length > 0 ? row.berkasMissing.join(', ') : 'Lengkap',
      row.executionLabel,
      row.laporanFoto ? 'Sudah' : 'Belum',
      row.bast ? 'Sudah' : 'Belum',
      row.sptjm ? 'Sudah' : 'Belum',
      row.absensiMakanMinum ? 'Sudah' : 'Belum',
      row.absensiDinas ? 'Sudah' : 'Belum',
      row.penyaluranDisplay,
      row.dinasSent ? 'Sudah Diserahkan' : row.isPenyaluranComplete ? 'Siap Diserahkan' : 'Belum',
      row.dinasAtFormatted,
    ]),
  ];
  const wsDetail = XLSX.utils.aoa_to_sheet(detailRows);
  applyWorksheetColumnWidths(
    wsDetail,
    detailRows,
    [6, 30, 24, 12, 8, 12, 12, 12, 14, 18, 26, 14, 14, 10, 10, 18, 14, 18, 18, 20]
  );
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Rekap Proposal');

  const saved = await saveOrOpenXlsxWorkbook(XLSX, wb, fileName);
  return {
    ...saved,
    count: dataset.filteredRows.length,
    dinasSentCount: dataset.dinasSentCount,
  };
}
