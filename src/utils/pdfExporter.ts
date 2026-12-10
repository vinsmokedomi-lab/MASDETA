import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { FileOpener } from '@capawesome-team/capacitor-file-opener';
import { jsPDF } from 'jspdf';
import autoTable, { Styles } from 'jspdf-autotable';
import { DTSEN_OPTION_ITEMS, INITIAL_WILAYAH_LIST } from '../data/kpmOptions';
import {
  BastTemplateConfig,
  CouponPrintConfig,
  DEFAULT_BAST_TEMPLATE,
  DEFAULT_COUPON_CONFIG,
  DEFAULT_DPRD_LOGO_URL,
  DEFAULT_KOP_LOGO_URL,
  DEFAULT_SCHEDULE_BOOKS,
  DEFAULT_SPTJM_TEMPLATE,
  ItemBantuan,
  KpmDocumentFile,
  KpmRecord,
  PhotoSmartCropBox,
  ProposalBastMap,
  ProposalChangeLogEntry,
  ProposalRecord,
  ProposalReportAlbum,
  ProposalReportAlbumPhoto,
  ProposalSlotMap,
  ProposalTipe,
  ReportTemplateConfig,
  SCHEDULE_CATEGORY_LABELS,
  ScheduleBook,
  ScheduleEventItem,
  SingleDocumentKey,
  SptjmTemplateConfig,
  WilayahKabKota,
  resolveScheduleBookId,
} from '../types/kpm';
import {
  buildMergedProposalSlots,
  computeSubItemRecap,
  formatRupiah,
  formatUploadDateTime,
  getAbsenSeq,
  getDocumentDirectUrl,
  getDocumentThumbnailUrl,
  getItemHierarchyRank,
  getKpmSlotNumberInProposal,
  getKpmSubItemStatusList,
  getPrimaryKpmPhotoWithMeta,
  hasRenderableMedia,
  isKecamatanProposal,
  MergedProposalSlot,
  normalizeSubItemKey,
  resolveKpmDomicile,
  resolvePackageForKpm,
  resolveProposalDomicile,
  resolveProposalKecamatanCategory,
  resolveProposalSlotStateForGroup,
  sortKecamatanCategoryNames,
  sortProposalsWithinKecamatan,
} from './imageProcessor';
import {
  getPendingPhotoDataUrlByDoc,
  isLocalPendingDocument,
} from './photoUploadManager';
import { extractDriveFileId } from '../services/driveManager';
import type { TroubleshootingReconcileResult } from './troubleshootingReconciler';
import type {
  ExcludeReconciledRow,
  ExcludeReconcileResult,
} from './troubleshootingExcludeParser';
import {
  RabCalculatedSummary,
  formatRupiahCurrency,
  formatRupiahPlain,
} from './rabCalculator';

import {
  F4_PAPER_WIDTH_MM,
  F4_PAPER_HEIGHT_MM,
  F4_PDF_MARGINS,
  PRINTABLE_WIDTH_MM,
  PdfColumnKey,
  PdfColumnDefinition,
  MAX_PDF_TOTAL_COLUMNS,
  MANDATORY_PDF_COLUMN_KEYS,
  PDF_COLUMN_DEFINITIONS,
  ADDON_PDF_COLUMN_DEFINITIONS,
  DEFAULT_PDF_COLUMN_KEYS,
  DEFAULT_ADDON_PDF_COLUMN_KEYS,
  sanitizePdfFileName,
  formatDesilValue,
  formatPhoneForPdf,
  formatNikForPdf,
  INDONESIAN_WEEKDAYS,
  INDONESIAN_MONTHS,
  numberToIndonesianWords,
  getTodayLocalIsoDate,
  normalizeIsoDateInput,
  formatIndonesianDateWords,
  formatIndonesianShortDate,
  SPTJM_DAY_OPTIONS,
  getSptjmAutoDayFromIso,
  formatIndonesianDDMonthYYYY,
  formatSptjmFullDate,
  formatIndonesianDayShortDate,
  formatScheduleIndonesianDate,
  formatBastProposalLocation,
  formatNomorDinsosLocationLines,
  isKecamatanScopedProposalForCoupon,
  shouldAutoIncludeKelurahanColumn,
  doesKpmRecordMatchCheckedColumns,
  formatScheduleDateTimeForCoupon,
  resolveScheduleForProposal,
  resolveScheduleForProposalInBook,
  resolveBastScheduleForProposal,
  applyBastScheduleDateToBastConfig,
  resolveEffectiveSptjmConfigForRecord,
  AbsensiScheduleFields,
  formatAbsensiScheduleFields,
  resolveCouponScheduleForRecord,
  normalizePejabatNipNumber,
  formatOfficialNipLine,
  resolveEffectiveBastConfig,
  computeScaledColumnWidths,
  KpmSubItemStatusFilter,
  CatNomorOrientation,
  CatNomorPaperSize,
  CatNomorItemColumn,
  CatNomorProposalRow,
  CatNomorMatrixData,
  buildCatNomorBarangMatrix,
  AbsensiManualOverride,
  AbsenDinasVariant,
  AbsenArsipManualOverride,
  formatAbsenDinasLocationText,
} from './pdfFormatHelpers';

export {
  F4_PAPER_WIDTH_MM,
  F4_PAPER_HEIGHT_MM,
  F4_PDF_MARGINS,
  MAX_PDF_TOTAL_COLUMNS,
  MANDATORY_PDF_COLUMN_KEYS,
  PDF_COLUMN_DEFINITIONS,
  ADDON_PDF_COLUMN_DEFINITIONS,
  DEFAULT_PDF_COLUMN_KEYS,
  DEFAULT_ADDON_PDF_COLUMN_KEYS,
  getTodayLocalIsoDate,
  normalizeIsoDateInput,
  formatIndonesianDateWords,
  formatIndonesianShortDate,
  SPTJM_DAY_OPTIONS,
  getSptjmAutoDayFromIso,
  formatIndonesianDDMonthYYYY,
  formatSptjmFullDate,
  formatIndonesianDayShortDate,
  formatScheduleIndonesianDate,
  formatBastProposalLocation,
  formatNomorDinsosLocationLines,
  isKecamatanScopedProposalForCoupon,
  shouldAutoIncludeKelurahanColumn,
  doesKpmRecordMatchCheckedColumns,
  formatScheduleDateTimeForCoupon,
  resolveScheduleForProposal,
  resolveScheduleForProposalInBook,
  resolveBastScheduleForProposal,
  applyBastScheduleDateToBastConfig,
  resolveEffectiveSptjmConfigForRecord,
  formatAbsensiScheduleFields,
  resolveCouponScheduleForRecord,
  normalizePejabatNipNumber,
  formatOfficialNipLine,
  resolveEffectiveBastConfig,
  buildCatNomorBarangMatrix,
  formatAbsenDinasLocationText,
};

export type {
  PdfColumnKey,
  PdfColumnDefinition,
  AbsensiScheduleFields,
  KpmSubItemStatusFilter,
  CatNomorOrientation,
  CatNomorPaperSize,
  CatNomorItemColumn,
  CatNomorProposalRow,
  CatNomorMatrixData,
  AbsensiManualOverride,
  AbsenDinasVariant,
  AbsenArsipManualOverride,
};

type AutoTableDoc = jsPDF & {
  lastAutoTable?: {
    finalY: number;
  };
};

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
      // Coba target penyimpanan berikutnya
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

export interface ExportKpmTablePdfOptions {
  records: KpmRecord[];
  allRecords?: KpmRecord[];
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  wilayahList?: WilayahKabKota[];
  selectedColumns: PdfColumnKey[];
  title: string;
  subtitle?: string;
  fileName: string;
  includeSummary?: boolean;
  reportTemplate?: ReportTemplateConfig;
  splitByProposal?: boolean;
  splitByPengelola?: boolean;
  autoExcludeKelurahanWhenInProposalTitle?: boolean;
  selectedPengelolaLabel?: string;
  proposalSlotMap?: ProposalSlotMap;
  includeEmptySlots?: boolean;
  proposalMeta?: { id?: string; namaProposal: string; tahun: string };
}

export async function exportKpmTableToPdf({
  records,
  allRecords,
  proposals,
  items,
  wilayahList = INITIAL_WILAYAH_LIST,
  selectedColumns,
  title,
  subtitle,
  fileName,
  includeSummary = true,
  reportTemplate,
  splitByProposal = false,
  splitByPengelola = false,
  autoExcludeKelurahanWhenInProposalTitle = false,
  selectedPengelolaLabel,
  proposalSlotMap = {},
  includeEmptySlots = true,
  proposalMeta,
}: ExportKpmTablePdfOptions): Promise<{ savedFileName: string; openedNative: boolean; count: number }> {
  const sourcePool = allRecords && allRecords.length > 0 ? allRecords : records;
  const resolveRecordSlotOrder = (rec: KpmRecord): number => {
    const slotNo = getKpmSlotNumberInProposal(
      rec,
      sourcePool,
      proposals,
      items,
      wilayahList,
      proposalSlotMap
    );
    if (slotNo && slotNo > 0) return slotNo;
    return getAbsenSeq(rec.registerCode);
  };

  // Urutkan data KPM berdasarkan tahun, proposal, nomor slot proposal / absen, & hierarki item
  const sortedRecords = [...records].sort((a, b) => {
    const yearCmp = (a.tahun || '').localeCompare(b.tahun || '');
    if (yearCmp !== 0) return yearCmp;
    const propCmp = (a.proposal || '').localeCompare(b.proposal || '', 'id');
    if (propCmp !== 0) return propCmp;
    const seqCmp = resolveRecordSlotOrder(a) - resolveRecordSlotOrder(b);
    if (seqCmp !== 0) return seqCmp;
    const rankCmp =
      getItemHierarchyRank(a.item, a.tahun, items) - getItemHierarchyRank(b.item, b.tahun, items);
    if (rankCmp !== 0) return rankCmp;
    return a.createdAt.localeCompare(b.createdAt);
  });

  // Selalu posisi Portrait F4 (216mm x 310mm)
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [F4_PAPER_WIDTH_MM, F4_PAPER_HEIGHT_MM],
    compress: true,
  }) as AutoTableDoc;

  const loadedReportLogo = reportTemplate?.enabled
    ? await loadSingleImageForPdf((reportTemplate.kopLogoDataUrl || '').trim() || DEFAULT_KOP_LOGO_URL)
    : null;

  const renderSection = (sectionOpts: {
    sectionRecords: KpmRecord[];
    sectionTitle: string;
    sectionSubtitle?: string;
    proposalTitleForAutoKel?: string;
    proposalInfo?: { id?: string; namaProposal: string; tahun: string };
    grandTotalMoney?: { totalNominal: number; paidCount: number; totalCount: number };
    customEmptySlots?: Array<{ slotNumber: number; item: string; proposalName?: string }>;
    useSequentialRowNumber?: boolean;
  }) => {
    const {
      sectionRecords,
      sectionTitle,
      sectionSubtitle,
      proposalTitleForAutoKel,
      proposalInfo,
      grandTotalMoney,
      customEmptySlots,
      useSequentialRowNumber = false,
    } = sectionOpts;

    const shouldOmitKelurahan =
      autoExcludeKelurahanWhenInProposalTitle &&
      proposalTitleForAutoKel !== undefined &&
      !shouldAutoIncludeKelurahanColumn(proposalTitleForAutoKel);

    const filteredColumnInput = shouldOmitKelurahan
      ? selectedColumns.filter((k) => k !== 'kelurahan')
      : selectedColumns;

    // Selalu sertakan 4 kolom wajib + add-on terpilih hingga maksimal 10 kolom total
    const mergedKeys = Array.from(new Set([...MANDATORY_PDF_COLUMN_KEYS, ...filteredColumnInput]));
    const activeCols = PDF_COLUMN_DEFINITIONS.filter((c) => mergedKeys.includes(c.key)).slice(
      0,
      MAX_PDF_TOTAL_COLUMNS
    );

    let headerTopY: number = F4_PDF_MARGINS.top;
    if (reportTemplate?.enabled) {
      const logoSpaceW = loadedReportLogo ? 16 : 0;
      if (loadedReportLogo) {
        const ratio = loadedReportLogo.width / Math.max(loadedReportLogo.height, 1);
        let drawW = 14;
        let drawH = 17.5;
        if (ratio > drawW / drawH) {
          drawH = drawW / ratio;
        } else {
          drawW = drawH * ratio;
        }
        doc.addImage(
          loadedReportLogo.dataUrl,
          loadedReportLogo.format,
          F4_PDF_MARGINS.left + (logoSpaceW - drawW) / 2,
          headerTopY + Math.max(0, (17.5 - drawH) / 2),
          drawW,
          drawH
        );
      }

      const centerX =
        F4_PDF_MARGINS.left + logoSpaceW + (PRINTABLE_WIDTH_MM - logoSpaceW) / 2;
      let textBottomY = headerTopY;
      if (reportTemplate.orgHeaderLine1?.trim()) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(15, 23, 42);
        doc.text(reportTemplate.orgHeaderLine1.trim().toUpperCase(), centerX, textBottomY + 4.5, {
          align: 'center',
        });
        textBottomY += 5.5;
      }
      if (reportTemplate.orgHeaderLine2?.trim()) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(15, 118, 110);
        doc.text(reportTemplate.orgHeaderLine2.trim(), centerX, textBottomY + 4, {
          align: 'center',
        });
        textBottomY += 5;
      }
      if (reportTemplate.orgAddress?.trim()) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(71, 85, 105);
        doc.text(reportTemplate.orgAddress.trim(), centerX, textBottomY + 3.5, {
          align: 'center',
        });
        textBottomY += 5;
      }
      headerTopY = Math.max(textBottomY, loadedReportLogo ? headerTopY + 18 : textBottomY);
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.5);
      doc.line(
        F4_PDF_MARGINS.left,
        headerTopY + 1,
        F4_PAPER_WIDTH_MM - F4_PDF_MARGINS.right,
        headerTopY + 1
      );
      doc.setLineWidth(0.2);
      doc.line(
        F4_PDF_MARGINS.left,
        headerTopY + 2.1,
        F4_PAPER_WIDTH_MM - F4_PDF_MARGINS.right,
        headerTopY + 2.1
      );
      headerTopY += 5;
    }

    // Header Dokumen
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text(sectionTitle.trim() || 'Daftar KPM', F4_PDF_MARGINS.left, headerTopY + 6);

    let tableStartY = headerTopY + 11;
    if (sectionSubtitle && sectionSubtitle.trim()) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(sectionSubtitle.trim(), F4_PDF_MARGINS.left, headerTopY + 11);
      tableStartY = headerTopY + 15;
    }

    const colWidths = computeScaledColumnWidths(activeCols);
    const colCount = activeCols.length;
    // Skala ukuran huruf, tinggi baris minimum, dan padding secara adaptif agar tabel selalu proporsional & tidak dempetan
    const bodyFontSize =
      colCount <= 6 ? 9.2 : colCount <= 8 ? 8.6 : colCount === 9 ? 7.8 : colCount === 10 ? 7.2 : 6.4;
    const headFontSize =
      colCount <= 6 ? 9.0 : colCount <= 8 ? 8.4 : colCount === 9 ? 7.6 : colCount === 10 ? 7.0 : 6.1;
    const bodyMinCellHeight =
      colCount <= 6 ? 10.5 : colCount <= 8 ? 9.2 : colCount === 9 ? 8.4 : colCount === 10 ? 7.8 : 7.0;
    const headMinCellHeight = colCount <= 8 ? 9.5 : colCount <= 10 ? 8.5 : 7.8;
    const padY = colCount <= 6 ? 3.0 : colCount <= 8 ? 2.5 : colCount <= 10 ? 2.0 : 1.7;
    const padX = colCount <= 8 ? 1.8 : colCount <= 10 ? 1.3 : 0.85;

    const columnStyles: Record<number, Partial<Styles>> = {};
    activeCols.forEach((col, idx) => {
      columnStyles[idx] = {
        cellWidth: colWidths[idx],
        halign: col.halign,
      };
    });

    let slotEntries:
      | Array<
          | { kind: 'kpm'; slotNumber: number; record: KpmRecord }
          | { kind: 'empty'; slotNumber: number; item: string; proposalName?: string }
        >
      | null = null;

    const resolveRowNumber = (rec: KpmRecord, rowIdx: number): number => {
      if (useSequentialRowNumber) return rowIdx + 1;
      const slotNo = getKpmSlotNumberInProposal(
        rec,
        sourcePool,
        proposals,
        items,
        wilayahList,
        proposalSlotMap
      );
      if (slotNo && slotNo > 0) return slotNo;
      const seq = getAbsenSeq(rec.registerCode);
      return seq < 999999 ? seq : rowIdx + 1;
    };

    if (customEmptySlots && customEmptySlots.length > 0) {
      slotEntries = [
        ...sectionRecords.map((rec, rowIdx) => ({
          kind: 'kpm' as const,
          slotNumber: resolveRowNumber(rec, rowIdx),
          record: rec,
        })),
        ...customEmptySlots.map((es) => ({
          kind: 'empty' as const,
          slotNumber: es.slotNumber,
          item: (es.item || '').trim().toUpperCase(),
          proposalName: es.proposalName,
        })),
      ].sort((a, b) => a.slotNumber - b.slotNumber);
    } else if (includeEmptySlots && proposalInfo && proposalInfo.namaProposal?.trim()) {
      const propObj =
        (proposalInfo.id ? proposals.find((p) => p.id === proposalInfo.id) : undefined) ??
        proposals.find(
          (p) =>
            p.namaProposal === proposalInfo.namaProposal &&
            (!proposalInfo.tahun || p.tahun === proposalInfo.tahun)
        ) ??
        proposals.find((p) => p.namaProposal === proposalInfo.namaProposal);

      const { state: slotState } = resolveProposalSlotStateForGroup(
        proposalSlotMap,
        propObj?.id ?? proposalInfo.id,
        proposalInfo.namaProposal,
        proposalInfo.tahun,
        proposals
      );

      if (slotState && slotState.emptySlots.length > 0) {
        const merged = buildMergedProposalSlots({
          groupRecords: sectionRecords,
          slotState,
          proposals,
          catalog: items,
          wilayahList,
        });
        slotEntries = merged.map((item) =>
          item.kind === 'empty'
            ? {
                kind: 'empty' as const,
                slotNumber: item.slotNumber,
                item: (item.emptySlot.item || '').trim().toUpperCase(),
                proposalName: proposalInfo.namaProposal,
              }
            : { kind: 'kpm' as const, slotNumber: item.slotNumber, record: item.record }
        );
      }
    }

    const renderRows = slotEntries
      ? slotEntries
      : sectionRecords.map((rec, rowIdx) => ({
          kind: 'kpm' as const,
          slotNumber: resolveRowNumber(rec, rowIdx),
          record: rec,
        }));

    const headRow = activeCols.map((c) => c.pdfHeader);
    const bodyRows = renderRows.map((entry) => {
      const absenText = String(entry.slotNumber).padStart(2, '0');
      if (entry.kind === 'empty') {
        return activeCols.map((col) => {
          if (col.key === 'no') return absenText;
          if (col.key === 'item') return entry.item || '';
          if (col.key === 'proposal' && entry.proposalName) return entry.proposalName;
          return '';
        });
      }

      const rec = entry.record;
      const domicile = resolveKpmDomicile(rec, proposals, wilayahList);
      const resolvedKel = (domicile.kelurahan || '-').trim();
      const resolvedKec = (
        domicile.kecamatan ||
        (rec.proposal
          ? resolveProposalKecamatanCategory(rec.proposal, proposals, rec.tahun, wilayahList)
          : '')
      ).replace(/^Kecamatan\s+/i, '');

      return activeCols.map((col) => {
        switch (col.key) {
          case 'no':
            return absenText;
          case 'nikKtp':
            return formatNikForPdf(rec.nikKtp);
          case 'nikKk':
            return formatNikForPdf(rec.nikKk);
          case 'item':
            return rec.item || '-';
          case 'desil':
            return formatDesilValue(rec.dtsen);
          case 'nama':
            return (rec.nama || '-').toUpperCase();
          case 'alamat':
            return rec.alamat || '-';
          case 'rtRw': {
            const rt = (rec.rt || '').trim();
            const rw = (rec.rw || '').trim();
            if (!rt && !rw) return '-';
            return `${rt ? rt.padStart(3, '0') : '-'} / ${rw ? rw.padStart(3, '0') : '-'}`;
          }
          case 'administrasi': {
            const paid = Number(rec.payment || 0);
            return paid > 0 ? formatRupiah(paid).replace(/\u00A0/g, ' ') : '-';
          }
          case 'proposal': {
            return (
              (rec.proposal || '').trim() ||
              (rec.validasi === 'rejected' ? 'Arsip Berkas Ditolak' : 'Database KPM')
            );
          }
          case 'kelurahan':
            return resolvedKel || '-';
          case 'kecamatan':
            return resolvedKec || '-';
          case 'kontak':
            return formatPhoneForPdf(rec.kontak) || '';
          case 'pengelola':
            return rec.pengelola || '-';
          case 'catatan':
            return (rec.catatan || '').trim() || '-';
          default:
            return '-';
        }
      });
    });

    autoTable(doc, {
      startY: tableStartY,
      margin: {
        top: F4_PDF_MARGINS.top,
        right: F4_PDF_MARGINS.right,
        bottom: F4_PDF_MARGINS.bottom,
        left: F4_PDF_MARGINS.left,
      },
      tableWidth: PRINTABLE_WIDTH_MM,
      head: [headRow],
      body: bodyRows,
      theme: 'grid',
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      styles: {
        font: 'helvetica',
        fontSize: bodyFontSize,
        minCellHeight: bodyMinCellHeight,
        textColor: [15, 23, 42],
        lineColor: [30, 41, 59],
        lineWidth: 0.22,
        valign: 'middle',
        cellPadding: { top: padY, right: padX, bottom: padY, left: padX },
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [252, 211, 77], // Warna kuning keemasan sesuai referensi PDF
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        fontSize: headFontSize,
        minCellHeight: headMinCellHeight,
        halign: 'center',
        valign: 'middle',
        lineColor: [30, 41, 59],
        lineWidth: 0.25,
        cellPadding: {
          top: padY + 0.3,
          right: colCount <= 10 ? 1.2 : 0.75,
          bottom: padY + 0.3,
          left: colCount <= 10 ? 1.2 : 0.75,
        },
      },
      columnStyles,
    });

    // Ringkasan DAFTAR ITEM & PENGELOLA di bawah tabel (sesuai halaman akhir referensi PDF)
    const hasEmptySummaryRows = Boolean(slotEntries && slotEntries.some((e) => e.kind === 'empty'));
    if (includeSummary && (sectionRecords.length > 0 || hasEmptySummaryRows)) {
      const itemMap = new Map<string, { count: number; emptyCount: number; rank: number }>();
      const pengelolaMap = new Map<string, number>();

      for (const rec of sectionRecords) {
        const code = rec.item || '-';
        const existingItem = itemMap.get(code);
        const rank = getItemHierarchyRank(code, rec.tahun, items);
        if (existingItem) {
          existingItem.count += 1;
          existingItem.rank = Math.min(existingItem.rank, rank);
        } else {
          itemMap.set(code, { count: 1, emptyCount: 0, rank });
        }

        const peng = (rec.pengelola || 'Tanpa Pengelola').trim();
        pengelolaMap.set(peng, (pengelolaMap.get(peng) || 0) + 1);
      }

      if (slotEntries) {
        const refYear = proposalInfo?.tahun || sectionRecords[0]?.tahun || '';
        for (const entry of slotEntries) {
          if (entry.kind !== 'empty' || !entry.item) continue;
          const code = entry.item;
          const existingItem = itemMap.get(code);
          const rank = getItemHierarchyRank(code, refYear, items);
          if (existingItem) {
            existingItem.emptyCount += 1;
            existingItem.rank = Math.min(existingItem.rank, rank);
          } else {
            itemMap.set(code, { count: 0, emptyCount: 1, rank });
          }
        }
      }

      const itemEntries = Array.from(itemMap.entries()).sort((a, b) => {
        if (a[1].rank !== b[1].rank) return a[1].rank - b[1].rank;
        return a[0].localeCompare(b[0], 'id');
      });
      const pengelolaEntries = Array.from(pengelolaMap.entries()).sort((a, b) =>
        a[0].localeCompare(b[0], 'id')
      );

      const showMoneySummary = activeCols.some((c) => c.key === 'administrasi');
      const sectionTotalNominal = sectionRecords.reduce(
        (sum, rec) => sum + Math.max(0, Number(rec.payment || 0)),
        0
      );
      const sectionPaidCount = sectionRecords.filter(
        (rec) => Number(rec.payment || 0) > 0
      ).length;
      const moneyLinesCount = showMoneySummary ? (grandTotalMoney ? 3 : 2) : 0;

      const maxLines = Math.max(itemEntries.length, pengelolaEntries.length, moneyLinesCount);
      const neededHeight = 14 + maxLines * 4.5;
      let cursorY = (doc.lastAutoTable?.finalY ?? tableStartY) + 9;

      if (cursorY + neededHeight > F4_PAPER_HEIGHT_MM - F4_PDF_MARGINS.bottom) {
        doc.addPage([F4_PAPER_WIDTH_MM, F4_PAPER_HEIGHT_MM], 'portrait');
        cursorY = F4_PDF_MARGINS.top + 6;
      }

      const leftColX = F4_PDF_MARGINS.left;
      const rightColX = F4_PDF_MARGINS.left + 58;
      const thirdColX = F4_PDF_MARGINS.left + 116;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);
      doc.text('DAFTAR ITEM :', leftColX, cursorY);
      doc.text('PENGELOLA :', rightColX, cursorY);
      if (showMoneySummary) {
        doc.text('AKUMULASI UANG MASUK :', thirdColX, cursorY);
      }

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      const lineStep = 4.6;

      itemEntries.forEach(([code, meta], idx) => {
        const emptySuffix = meta.emptyCount > 0 ? ` (+${meta.emptyCount} kosong)` : '';
        doc.text(`- ${code} : ${meta.count}${emptySuffix}`, leftColX, cursorY + 6 + idx * lineStep);
      });

      pengelolaEntries.forEach(([name, cnt], idx) => {
        doc.text(`- ${name} : ${cnt}`, rightColX, cursorY + 6 + idx * lineStep);
      });

      if (showMoneySummary) {
        const formattedSectionTotal = formatRupiah(sectionTotalNominal).replace(/\u00A0/g, ' ');
        doc.setFont('helvetica', 'bold');
        doc.text(`- Total : ${formattedSectionTotal}`, thirdColX, cursorY + 6);
        doc.setFont('helvetica', 'normal');
        doc.text(
          `- Terbayar : ${sectionPaidCount} / ${sectionRecords.length} KPM`,
          thirdColX,
          cursorY + 6 + lineStep
        );
        if (grandTotalMoney) {
          const formattedGrand = formatRupiah(grandTotalMoney.totalNominal).replace(/\u00A0/g, ' ');
          doc.setFont('helvetica', 'bold');
          doc.text(
            `- Total Semua : ${formattedGrand}`,
            thirdColX,
            cursorY + 6 + lineStep * 2
          );
          doc.setFont('helvetica', 'normal');
        }
      }

      if (
        reportTemplate?.enabled &&
        (reportTemplate.signatoryName?.trim() || reportTemplate.signatoryTitle?.trim())
      ) {
        let sigY = cursorY + 10 + maxLines * lineStep;
        if (sigY + 34 > F4_PAPER_HEIGHT_MM - F4_PDF_MARGINS.bottom) {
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
          doc.text(reportTemplate.signatoryTitle.trim(), sigX, sigY + 4.8, { align: 'center' });
        }
        if (reportTemplate.signatoryName?.trim()) {
          doc.setFont('helvetica', 'bold');
          doc.text(reportTemplate.signatoryName.trim(), sigX, sigY + 23, { align: 'center' });
        }
        if (reportTemplate.signatoryNip?.trim()) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8);
          doc.text(`NIP. ${reportTemplate.signatoryNip.trim()}`, sigX, sigY + 27.5, { align: 'center' });
        }
      }
    } else if (
      reportTemplate?.enabled &&
      (reportTemplate.signatoryName?.trim() || reportTemplate.signatoryTitle?.trim())
    ) {
      let sigY = (doc.lastAutoTable?.finalY ?? tableStartY) + 12;
      if (sigY + 34 > F4_PAPER_HEIGHT_MM - F4_PDF_MARGINS.bottom) {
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
        doc.text(reportTemplate.signatoryTitle.trim(), sigX, sigY + 4.8, { align: 'center' });
      }
      if (reportTemplate.signatoryName?.trim()) {
        doc.setFont('helvetica', 'bold');
        doc.text(reportTemplate.signatoryName.trim(), sigX, sigY + 23, { align: 'center' });
      }
      if (reportTemplate.signatoryNip?.trim()) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.text(`NIP. ${reportTemplate.signatoryNip.trim()}`, sigX, sigY + 27.5, { align: 'center' });
      }
    }
  };

  if (splitByPengelola && sortedRecords.length > 0) {
    interface PengelolaPrintGroup {
      key: string;
      label: string;
      isEmpty: boolean;
      records: KpmRecord[];
    }

    const namedGroupMap = new Map<string, PengelolaPrintGroup>();
    const emptyPengelolaRecords: KpmRecord[] = [];

    for (const rec of sortedRecords) {
      const rawPeng = (rec.pengelola || '').trim();
      const lowerPeng = rawPeng.toLowerCase();
      const isUnassigned = !rawPeng || rawPeng === '-' || lowerPeng === 'tanpa pengelola';
      if (isUnassigned) {
        emptyPengelolaRecords.push(rec);
        continue;
      }
      const existing = namedGroupMap.get(lowerPeng);
      if (existing) {
        existing.records.push(rec);
      } else {
        namedGroupMap.set(lowerPeng, {
          key: lowerPeng,
          label: rawPeng,
          isEmpty: false,
          records: [rec],
        });
      }
    }

    // Kumpulkan Baris Kosong (Empty Slots) dari proposal terkait untuk diletakkan di halaman terakhir
    const collectedEmptySlots: Array<{
      slotNumber: number;
      item: string;
      proposalName?: string;
    }> = [];
    if (includeEmptySlots) {
      const proposalTargets = new Map<
        string,
        { id?: string; namaProposal: string; tahun: string }
      >();

      if (proposalMeta && proposalMeta.namaProposal?.trim()) {
        const k = `${(proposalMeta.tahun || '').trim()}::${proposalMeta.namaProposal.trim().toLowerCase()}`;
        proposalTargets.set(k, proposalMeta);
      } else {
        for (const rec of sortedRecords) {
          if (rec.validasi !== 'accepted') continue;
          const pName = (rec.proposal || '').trim();
          if (!pName) continue;
          const yr = (rec.tahun || '').trim();
          const k = `${yr}::${pName.toLowerCase()}`;
          if (!proposalTargets.has(k)) {
            const propObj =
              (rec.proposalId ? proposals.find((p) => p.id === rec.proposalId) : undefined) ??
              proposals.find((p) => p.namaProposal === pName && (!yr || p.tahun === yr)) ??
              proposals.find((p) => p.namaProposal === pName);
            proposalTargets.set(k, {
              id: propObj?.id ?? rec.proposalId ?? undefined,
              namaProposal: propObj?.namaProposal || pName,
              tahun: propObj?.tahun || yr,
            });
          }
        }
      }

      const sortedTargets = Array.from(proposalTargets.values()).sort((a, b) => {
        const yCmp = a.tahun.localeCompare(b.tahun);
        if (yCmp !== 0) return yCmp;
        return a.namaProposal.localeCompare(b.namaProposal, 'id');
      });

      for (const target of sortedTargets) {
        const { state: slotState } = resolveProposalSlotStateForGroup(
          proposalSlotMap,
          target.id,
          target.namaProposal,
          target.tahun,
          proposals
        );
        if (!slotState || slotState.emptySlots.length === 0) continue;
        const propRecords = sourcePool.filter((r) =>
          r.validasi === 'accepted' &&
          (target.id && r.proposalId
            ? r.proposalId === target.id
            : (r.proposal || '').trim() === target.namaProposal &&
              (!target.tahun || (r.tahun || '').trim() === target.tahun))
        );
        const merged = buildMergedProposalSlots({
          groupRecords: propRecords,
          slotState,
          proposals,
          catalog: items,
          wilayahList,
        });
        for (const entry of merged) {
          if (entry.kind === 'empty') {
            collectedEmptySlots.push({
              slotNumber: entry.slotNumber,
              item: (entry.emptySlot.item || '').trim().toUpperCase(),
              proposalName: target.namaProposal,
            });
          }
        }
      }
    }

    const groups: PengelolaPrintGroup[] = Array.from(namedGroupMap.values()).sort((a, b) =>
      a.label.localeCompare(b.label, 'id')
    );

    const hasLastEmptyPage = emptyPengelolaRecords.length > 0 || collectedEmptySlots.length > 0;
    if (hasLastEmptyPage) {
      const emptyLabel =
        emptyPengelolaRecords.length > 0 && collectedEmptySlots.length > 0
          ? 'Tanpa Pengelola & Baris Kosong'
          : emptyPengelolaRecords.length > 0
            ? 'Tanpa Pengelola'
            : 'Baris Kosong';
      groups.push({
        key: '__TANPA_PENGELOLA__',
        label: emptyLabel,
        isEmpty: true,
        records: emptyPengelolaRecords,
      });
    }

    const grandTotalMoney =
      groups.length > 1
        ? {
            totalNominal: sortedRecords.reduce(
              (sum, rec) => sum + Math.max(0, Number(rec.payment || 0)),
              0
            ),
            paidCount: sortedRecords.filter((rec) => Number(rec.payment || 0) > 0).length,
            totalCount: sortedRecords.length,
          }
        : undefined;

    groups.forEach((group, idx) => {
      if (idx > 0) {
        doc.addPage([F4_PAPER_WIDTH_MM, F4_PAPER_HEIGHT_MM], 'portrait');
      }

      const emptyCountInSection = group.isEmpty ? collectedEmptySlots.length : 0;
      const sectionTitle = group.isEmpty
        ? group.label
        : `Pengelola: ${group.label}`;
      const countParts: string[] = [];
      if (group.records.length > 0) countParts.push(`${group.records.length} KPM`);
      if (emptyCountInSection > 0) countParts.push(`${emptyCountInSection} Baris Kosong`);
      const sectionSubtitle = [
        title.trim(),
        countParts.length > 0 ? `Total: ${countParts.join(' + ')}` : '',
      ]
        .filter(Boolean)
        .join('  ·  ');

      const sortedGroupRecords = [...group.records].sort((a, b) => {
        const yearCmp = (a.tahun || '').localeCompare(b.tahun || '');
        if (yearCmp !== 0) return yearCmp;
        const propCmp = (a.proposal || '').localeCompare(b.proposal || '', 'id');
        if (propCmp !== 0) return propCmp;
        const slotCmp = resolveRecordSlotOrder(a) - resolveRecordSlotOrder(b);
        if (slotCmp !== 0) return slotCmp;
        return (a.nama || '').localeCompare(b.nama || '', 'id');
      });

      renderSection({
        sectionRecords: sortedGroupRecords,
        sectionTitle,
        sectionSubtitle,
        proposalTitleForAutoKel: proposalMeta?.namaProposal,
        grandTotalMoney: idx === groups.length - 1 ? grandTotalMoney : undefined,
        customEmptySlots: group.isEmpty && collectedEmptySlots.length > 0 ? collectedEmptySlots : undefined,
        useSequentialRowNumber: false,
      });
    });
  } else if (splitByProposal && sortedRecords.length > 0) {
    interface ProposalPrintGroup {
      key: string;
      tahun: string;
      proposalName: string;
      label: string;
      isStandalone: boolean;
      records: KpmRecord[];
    }
    const groupMap = new Map<string, ProposalPrintGroup>();
    for (const rec of sortedRecords) {
      const propName = (rec.proposal || '').trim();
      const tahun = (rec.tahun || '').trim();
      const isStandalone = !propName;
      const label = propName
        ? propName
        : rec.validasi === 'rejected'
          ? 'Arsip Berkas Ditolak'
          : 'Database KPM';
      const key = isStandalone
        ? rec.validasi === 'rejected'
          ? '__ARSIP_DITOLAK__'
          : '__DATABASE_KPM__'
        : `${tahun}::${propName}`;
      const existing = groupMap.get(key);
      if (existing) {
        existing.records.push(rec);
      } else {
        groupMap.set(key, {
          key,
          tahun: isStandalone ? '' : tahun,
          proposalName: propName,
          label,
          isStandalone,
          records: [rec],
        });
      }
    }

    const groups = Array.from(groupMap.values()).sort((a, b) => {
      if (a.isStandalone !== b.isStandalone) return a.isStandalone ? 1 : -1;
      if (a.isStandalone && b.isStandalone) {
        if (a.key === b.key) return 0;
        return a.key === '__DATABASE_KPM__' ? -1 : 1;
      }
      const yearCmp = a.tahun.localeCompare(b.tahun);
      if (yearCmp !== 0) return yearCmp;
      const isKecA = isKecamatanProposal(a.proposalName);
      const isKecB = isKecamatanProposal(b.proposalName);
      if (isKecA !== isKecB) return isKecA ? -1 : 1;
      return a.label.localeCompare(b.label, 'id');
    });

    const grandTotalMoney =
      groups.length > 1
        ? {
            totalNominal: sortedRecords.reduce(
              (sum, rec) => sum + Math.max(0, Number(rec.payment || 0)),
              0
            ),
            paidCount: sortedRecords.filter((rec) => Number(rec.payment || 0) > 0).length,
            totalCount: sortedRecords.length,
          }
        : undefined;

    groups.forEach((group, idx) => {
      if (idx > 0) {
        doc.addPage([F4_PAPER_WIDTH_MM, F4_PAPER_HEIGHT_MM], 'portrait');
      }
      const sectionTitle = group.isStandalone
        ? group.label
        : [group.label, group.tahun].filter(Boolean).join(' ').trim();
      const sectionSubtitle = [
        selectedPengelolaLabel ? `Pengelola: ${selectedPengelolaLabel}` : '',
        `Total: ${group.records.length} KPM`,
      ]
        .filter(Boolean)
        .join('  ·  ');

      renderSection({
        sectionRecords: group.records,
        sectionTitle,
        sectionSubtitle,
        proposalTitleForAutoKel: group.proposalName,
        proposalInfo: !group.isStandalone
          ? { namaProposal: group.proposalName, tahun: group.tahun }
          : undefined,
        grandTotalMoney: idx === groups.length - 1 ? grandTotalMoney : undefined,
      });
    });
  } else {
    const singleProposalInfo =
      proposalMeta && proposalMeta.namaProposal?.trim()
        ? proposalMeta
        : sortedRecords.length > 0 &&
            sortedRecords.every(
              (r) =>
                r.validasi === 'accepted' &&
                Boolean(r.proposal?.trim()) &&
                r.proposal === sortedRecords[0].proposal &&
                r.tahun === sortedRecords[0].tahun
            )
          ? {
              id: sortedRecords[0].proposalId || undefined,
              namaProposal: sortedRecords[0].proposal,
              tahun: sortedRecords[0].tahun,
            }
          : undefined;

    renderSection({
      sectionRecords: sortedRecords,
      sectionTitle: title,
      sectionSubtitle: subtitle,
      proposalInfo: singleProposalInfo,
    });
  }

  const result = await saveOrOpenPdfDocument(doc, fileName);
  return { ...result, count: sortedRecords.length };
}

interface LoadedPdfImage {
  dataUrl: string;
  format: 'JPEG' | 'PNG';
  width: number;
  height: number;
}

function appendPdfCorsCacheBuster(url: string, nonce: string): string {
  if (!url || url.startsWith('data:') || url.startsWith('blob:')) return url;
  if (typeof window !== 'undefined' && url.startsWith(window.location.origin)) return url;
  try {
    const parsed = new URL(url);
    parsed.searchParams.set('_pdfcors', nonce);
    return parsed.toString();
  } catch {
    return `${url}${url.includes('?') ? '&' : '?'}_pdfcors=${encodeURIComponent(nonce)}`;
  }
}

export function normalizePhotoSmartCropBox(
  crop?: PhotoSmartCropBox | null
): PhotoSmartCropBox | null {
  if (!crop || typeof crop !== 'object') return null;
  const rawX = Number(crop.x);
  const rawY = Number(crop.y);
  const rawW = Number(crop.w);
  const rawH = Number(crop.h);
  if (
    !Number.isFinite(rawX) ||
    !Number.isFinite(rawY) ||
    !Number.isFinite(rawW) ||
    !Number.isFinite(rawH)
  ) {
    return null;
  }

  const clampedX = Math.max(0, Math.min(0.95, rawX));
  const clampedY = Math.max(0, Math.min(0.95, rawY));
  const clampedW = Math.max(0.05, Math.min(1 - clampedX, rawW));
  const clampedH = Math.max(0.05, Math.min(1 - clampedY, rawH));

  // Kunci rasio frame tetap (w === h dalam koordinat ternormalisasi 0..1) agar ukuran
  // & posisi bingkai foto pada pratinjau maupun PDF selalu identik dan serasi.
  const scale = Math.max(0.4, Math.min(1, Math.max(clampedW, clampedH)));
  if (scale >= 0.985) {
    return null;
  }

  const cx = clampedX + clampedW / 2;
  const cy = clampedY + clampedH / 2;
  const safeX = Number(Math.max(0, Math.min(1 - scale, cx - scale / 2)).toFixed(4));
  const safeY = Number(Math.max(0, Math.min(1 - scale, cy - scale / 2)).toFixed(4));
  const safeScale = Number(scale.toFixed(4));

  return {
    ...crop,
    x: safeX,
    y: safeY,
    w: safeScale,
    h: safeScale,
  };
}

function drawImageElementToPdfJpeg(
  img: HTMLImageElement,
  maxDim = 1200,
  crop?: PhotoSmartCropBox | null
): LoadedPdfImage | null {
  try {
    const natW = img.naturalWidth || 600;
    const natH = img.naturalHeight || 800;
    const activeCrop = normalizePhotoSmartCropBox(crop);
    const sx = activeCrop ? Math.max(0, Math.round(natW * activeCrop.x)) : 0;
    const sy = activeCrop ? Math.max(0, Math.round(natH * activeCrop.y)) : 0;
    const sw = activeCrop
      ? Math.max(1, Math.min(natW - sx, Math.round(natW * activeCrop.w)))
      : natW;
    const sh = activeCrop
      ? Math.max(1, Math.min(natH - sy, Math.round(natH * activeCrop.h)))
      : natH;

    const scale = Math.min(1, maxDim / Math.max(sw, sh));
    const cw = Math.max(1, Math.round(sw * scale));
    const ch = Math.max(1, Math.round(sh * scale));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);
    const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.9);
    return { dataUrl: jpegDataUrl, format: 'JPEG', width: cw, height: ch };
  } catch {
    return null;
  }
}

function loadSingleImageForPdf(
  url: string,
  timeoutMs = 8500,
  crop?: PhotoSmartCropBox | null
): Promise<LoadedPdfImage | null> {
  return new Promise((resolve) => {
    if (!url || typeof window === 'undefined') {
      resolve(null);
      return;
    }

    let settled = false;
    const finish = (res: LoadedPdfImage | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(res);
    };

    const appBase = ((import.meta.env?.BASE_URL as string | undefined) || '/').replace(/\/+$/, '');
    const normalizedPathUrl =
      url.startsWith('/') && !url.startsWith('//') && appBase && !url.startsWith(`${appBase}/`)
        ? `${appBase}${url}`
        : url;
    const resolvedUrl =
      normalizedPathUrl.startsWith('/') && !normalizedPathUrl.startsWith('//')
        ? `${window.location.origin}${normalizedPathUrl}`
        : normalizedPathUrl;

    const timer = window.setTimeout(() => finish(null), timeoutMs);
    const img = new Image();
    const isSameOrigin = resolvedUrl.startsWith(window.location.origin);
    if (!resolvedUrl.startsWith('data:') && !resolvedUrl.startsWith('blob:') && !isSameOrigin) {
      img.crossOrigin = 'anonymous';
    }
    img.referrerPolicy = 'no-referrer';

    img.onload = () => {
      finish(drawImageElementToPdfJpeg(img, 1200, crop));
    };

    img.onerror = () => finish(null);
    img.src = resolvedUrl;
  });
}

async function fetchImageBlobForPdf(
  url: string,
  timeoutMs = 9500,
  crop?: PhotoSmartCropBox | null
): Promise<LoadedPdfImage | null> {
  if (!url || typeof window === 'undefined' || typeof fetch !== 'function') return null;
  if (url.startsWith('data:') || url.startsWith('blob:')) {
    return loadSingleImageForPdf(url, timeoutMs, crop);
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = window.setTimeout(() => controller?.abort(), timeoutMs);
  let objectUrl = '';

  try {
    const isSameOrigin =
      (url.startsWith('/') && !url.startsWith('//')) || url.startsWith(window.location.origin);
    const resp = await fetch(url, {
      method: 'GET',
      mode: isSameOrigin ? 'same-origin' : 'cors',
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: controller?.signal,
    });
    if (!resp.ok) return null;
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (ct && !ct.startsWith('image/') && ct !== 'application/octet-stream') {
      return null;
    }
    const blob = await resp.blob();
    if (!blob || blob.size < 64) return null;
    objectUrl = URL.createObjectURL(blob);
    return await loadSingleImageForPdf(objectUrl, Math.min(timeoutMs, 8000), crop);
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

let cachedServerProxySupport: boolean | null = null;

function canUseServerImageProxy(): boolean {
  if (cachedServerProxySupport === false) return false;
  if (typeof window === 'undefined') return false;
  if (Capacitor.isNativePlatform()) return false;
  const proto = window.location.protocol;
  return proto === 'https:' || proto === 'http:';
}

async function fetchViaServerImageProxy(
  targetUrl: string,
  timeoutMs = 12_000,
  crop?: PhotoSmartCropBox | null
): Promise<LoadedPdfImage | null> {
  if (!canUseServerImageProxy() || !targetUrl.startsWith('https://')) return null;
  if (typeof fetch !== 'function') return null;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = window.setTimeout(() => controller?.abort(), timeoutMs);
  let objectUrl = '';

  try {
    const proxyUrl = `/api/proxy-image?url=${encodeURIComponent(targetUrl)}`;
    const resp = await fetch(proxyUrl, {
      method: 'GET',
      mode: 'same-origin',
      cache: 'no-store',
      signal: controller?.signal,
    });
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    // Jika deployment statis (mis. SPA fallback index.html atau 404/405), nonaktifkan proxy agar tidak memperlambat ekspor
    if (resp.status === 404 || resp.status === 405 || ct.includes('text/html')) {
      cachedServerProxySupport = false;
      return null;
    }
    cachedServerProxySupport = true;
    if (!resp.ok) return null;
    if (ct && !ct.startsWith('image/') && ct !== 'application/octet-stream') return null;
    const blob = await resp.blob();
    if (!blob || blob.size < 64) return null;
    objectUrl = URL.createObjectURL(blob);
    return await loadSingleImageForPdf(objectUrl, Math.min(timeoutMs, 8500), crop);
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

async function resolveKpmPortraitForPdf(
  docFile?: KpmDocumentFile,
  options?: { forceRetry?: boolean; crop?: PhotoSmartCropBox | null }
): Promise<LoadedPdfImage | null> {
  if (!docFile) return null;
  const crop = options?.crop || null;

  if (isLocalPendingDocument(docFile)) {
    const pendingDataUrl = await getPendingPhotoDataUrlByDoc(docFile).catch(() => null);
    if (pendingDataUrl) {
      const loadedPending = await loadSingleImageForPdf(pendingDataUrl, 9000, crop);
      if (loadedPending) return loadedPending;
    }
  }

  if (docFile.dataUrl && docFile.dataUrl.startsWith('data:image/')) {
    const loadedInline = await loadSingleImageForPdf(docFile.dataUrl, 9000, crop);
    if (loadedInline) return loadedInline;
  }

  const directUrl = getDocumentDirectUrl(docFile);
  const thumbUrl = getDocumentThumbnailUrl(docFile);
  const fileId = extractDriveFileId(
    docFile.fileId || directUrl || thumbUrl || docFile.viewUrl || docFile.dataUrl
  );

  // Urutkan kandidat URL paling ramah CORS terlebih dahulu:
  // lh3.googleusercontent.com/d/<id>=w1400 memberi gambar langsung ukuran besar
  // tanpa bentrok dengan cache non-CORS <img> milik DriveImage.
  const remoteCandidates = Array.from(
    new Set(
      [
        fileId ? `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=w1600` : '',
        fileId ? `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=s1200` : '',
        thumbUrl && !thumbUrl.startsWith('data:') ? thumbUrl : '',
        fileId
          ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1600`
          : '',
        directUrl && !directUrl.startsWith('data:') ? directUrl : '',
      ].filter(Boolean)
    )
  );

  if (remoteCandidates.length === 0) return null;

  const timeoutMs = options?.forceRetry ? 13_000 : 9000;
  const nonce = options?.forceRetry ? `r${Date.now()}` : '1';

  // Tahap 1: Coba fetch CORS langsung pada kandidat utama (cepat jika CORS diizinkan)
  const primaryDirect = await fetchImageBlobForPdf(remoteCandidates[0], timeoutMs, crop);
  if (primaryDirect) return primaryDirect;

  // Tahap 2: Jika berada di web dengan server Express, langsung gunakan proxy same-origin
  // (/api/proxy-image) yang kebal CORS & cache-poisoning Google Drive
  if (canUseServerImageProxy()) {
    const proxyTargets = Array.from(
      new Set(
        [
          remoteCandidates[0],
          fileId
            ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1600`
            : '',
          directUrl && !directUrl.startsWith('data:') ? directUrl : '',
        ].filter(Boolean)
      )
    );
    for (const targetUrl of proxyTargets) {
      const proxied = await fetchViaServerImageProxy(
        targetUrl,
        options?.forceRetry ? 15_000 : 12_000,
        crop
      );
      if (proxied) return proxied;
      if (cachedServerProxySupport === false) break;
    }
  }

  // Tahap 3: Fallback fetch CORS untuk kandidat lainnya (mis. di hosting statis / Capacitor)
  for (const url of remoteCandidates.slice(1)) {
    const loaded = await fetchImageBlobForPdf(url, timeoutMs, crop);
    if (loaded) return loaded;
  }

  // Tahap 4: Fallback <img> crossOrigin="anonymous" dengan query cache-buster unik
  for (const url of remoteCandidates) {
    const bustedUrl = appendPdfCorsCacheBuster(url, nonce);
    const loaded = await loadSingleImageForPdf(bustedUrl, timeoutMs, crop);
    if (loaded) return loaded;
  }

  return null;
}

export interface ExportSingleKpmPdfOptions {
  record: KpmRecord;
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  wilayahList?: WilayahKabKota[];
}

interface SingleKpmDensityPreset {
  photoW: number;
  photoH: number;
  identityCol0W: number;
  sectionGap: number;
  t1Font: number;
  t1PadY: number;
  t2Font: number;
  t2PadY: number;
  t3Font: number;
  t3PadY: number;
  t4Font: number;
  t4PadY: number;
}

const SINGLE_KPM_DENSITY_PRESETS: SingleKpmDensityPreset[] = [
  {
    photoW: 54,
    photoH: 72,
    identityCol0W: 43,
    sectionGap: 5,
    t1Font: 9.2,
    t1PadY: 2.35,
    t2Font: 9.3,
    t2PadY: 2.5,
    t3Font: 9.0,
    t3PadY: 2.35,
    t4Font: 8.8,
    t4PadY: 2.25,
  },
  {
    photoW: 49.5,
    photoH: 66,
    identityCol0W: 43,
    sectionGap: 4,
    t1Font: 8.8,
    t1PadY: 1.9,
    t2Font: 8.9,
    t2PadY: 2.0,
    t3Font: 8.6,
    t3PadY: 1.85,
    t4Font: 8.5,
    t4PadY: 1.85,
  },
  {
    photoW: 45,
    photoH: 60,
    identityCol0W: 42,
    sectionGap: 3.2,
    t1Font: 8.4,
    t1PadY: 1.55,
    t2Font: 8.5,
    t2PadY: 1.65,
    t3Font: 8.1,
    t3PadY: 1.45,
    t4Font: 8.1,
    t4PadY: 1.5,
  },
  {
    photoW: 40.5,
    photoH: 54,
    identityCol0W: 41,
    sectionGap: 2.6,
    t1Font: 8.0,
    t1PadY: 1.25,
    t2Font: 8.0,
    t2PadY: 1.3,
    t3Font: 7.5,
    t3PadY: 1.15,
    t4Font: 7.7,
    t4PadY: 1.2,
  },
  {
    photoW: 36,
    photoH: 48,
    identityCol0W: 40,
    sectionGap: 2.1,
    t1Font: 7.6,
    t1PadY: 1.0,
    t2Font: 7.6,
    t2PadY: 1.05,
    t3Font: 7.0,
    t3PadY: 0.9,
    t4Font: 7.3,
    t4PadY: 0.95,
  },
  {
    photoW: 33,
    photoH: 44,
    identityCol0W: 39,
    sectionGap: 1.7,
    t1Font: 7.2,
    t1PadY: 0.85,
    t2Font: 7.2,
    t2PadY: 0.85,
    t3Font: 6.5,
    t3PadY: 0.72,
    t4Font: 7.0,
    t4PadY: 0.8,
  },
];

export async function exportSingleKpmToPdf({
  record,
  proposals,
  items,
  wilayahList = INITIAL_WILAYAH_LIST,
}: ExportSingleKpmPdfOptions): Promise<{ savedFileName: string; openedNative: boolean }> {
  // Ukuran kertas Full A4 Portrait (210mm x 297mm) — dijamin 1 lembar untuk 1 KPM
  const A4_WIDTH_MM = 210;
  const A4_HEIGHT_MM = 297;
  const A4_MARGIN = { top: 12, right: 14, bottom: 12, left: 14 };
  const A4_PRINT_WIDTH = A4_WIDTH_MM - A4_MARGIN.left - A4_MARGIN.right; // 182mm

  const domicile = resolveProposalDomicile(record.proposal, proposals, record.tahun, wilayahList);
  const kelurahan = record.kelurahan?.trim() || domicile.kelurahan || '-';
  const rawKec = record.kecamatan?.trim() || domicile.kecamatan || '';
  const kecamatan = rawKec
    ? /^kecamatan\s+/i.test(rawKec)
      ? rawKec
      : `Kecamatan ${rawKec}`
    : '-';

  const pkg = resolvePackageForKpm(items, record.tahun, record.item);
  const itemLabel =
    pkg.name && pkg.name !== pkg.code ? `${pkg.code} — ${pkg.name}` : record.item || '-';

  const dtsenFound = DTSEN_OPTION_ITEMS.find((d) => d.value === record.dtsen);
  const dtsenShort = formatDesilValue(record.dtsen);
  const dtsenText =
    dtsenShort !== '-'
      ? `Desil ${dtsenShort}`
      : dtsenFound
        ? dtsenFound.label
        : record.dtsen || 'Non-DTSEN';

  const statusText =
    record.validasi === 'accepted'
      ? 'Diterima'
      : record.validasi === 'rejected'
        ? 'Ditolak'
        : 'Menunggu';

  const statusColor: [number, number, number] =
    record.validasi === 'accepted'
      ? [15, 118, 110]
      : record.validasi === 'rejected'
        ? [190, 18, 60]
        : [180, 83, 9];

  const heroPhotoMeta = getPrimaryKpmPhotoWithMeta(record.documents);
  const heroPhotoDoc = heroPhotoMeta?.doc;
  const loadedPortrait = await resolveKpmPortraitForPdf(heroPhotoDoc);

  const subStatuses = getKpmSubItemStatusList(record, items);
  const docs = record.documents;
  const rumahCount = Array.isArray(docs.rumah) ? docs.rumah.length : docs.rumah ? 1 : 0;
  const lainnyaCount = Array.isArray(docs.lainnya) ? docs.lainnya.length : 0;
  const rtRwText = `${record.rt ? record.rt.padStart(3, '0') : '-'} / ${record.rw ? record.rw.padStart(3, '0') : '-'}`;
  const printedAtStr = formatUploadDateTime(new Date().toISOString());

  const renderSingleKpmPage = (preset: SingleKpmDensityPreset): { doc: AutoTableDoc; finalY: number } => {
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: [A4_WIDTH_MM, A4_HEIGHT_MM],
      compress: true,
    }) as AutoTableDoc;

    // 1. Header Dokumen A4 (tanpa QR Code)
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14.5);
    doc.setTextColor(15, 23, 42);
    doc.text('PROFIL DATA KPM', A4_MARGIN.left, A4_MARGIN.top + 5.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Kode Register: ${record.registerCode || '-'}   ·   Tahun Anggaran: ${record.tahun}`,
      A4_MARGIN.left,
      A4_MARGIN.top + 11.5
    );

    const rightTextEdge = A4_WIDTH_MM - A4_MARGIN.right;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...statusColor);
    doc.text(`STATUS: ${statusText.toUpperCase()}`, rightTextEdge, A4_MARGIN.top + 5.5, {
      align: 'right',
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('MASDETA', rightTextEdge, A4_MARGIN.top + 11.5, { align: 'right' });

    const dividerY = A4_MARGIN.top + 15.5;
    doc.setDrawColor(15, 118, 110);
    doc.setLineWidth(0.5);
    doc.line(A4_MARGIN.left, dividerY, A4_WIDTH_MM - A4_MARGIN.right, dividerY);

    // 2. Blok Atas: Foto (Kiri) + Identitas KPM (Kanan)
    const topBlockY = dividerY + 4.5;
    const photoW = preset.photoW;
    const photoH = preset.photoH;
    const photoX = A4_MARGIN.left;

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.rect(photoX, topBlockY, photoW, photoH, 'FD');

    if (loadedPortrait) {
      const padImg = 1.2;
      const availW = photoW - padImg * 2;
      const availH = photoH - padImg * 2;
      const imgRatio = loadedPortrait.width / loadedPortrait.height;
      const boxRatio = availW / availH;
      let drawW = availW;
      let drawH = availH;
      if (imgRatio > boxRatio) {
        drawH = availW / imgRatio;
      } else {
        drawW = availH * imgRatio;
      }
      const drawX = photoX + (photoW - drawW) / 2;
      const drawY = topBlockY + (photoH - drawH) / 2;
      doc.addImage(loadedPortrait.dataUrl, loadedPortrait.format, drawX, drawY, drawW, drawH);
    } else {
      const initials = (record.nama || 'KPM')
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((s) => s[0]?.toUpperCase() || '')
        .join('');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(15);
      doc.setTextColor(148, 163, 184);
      doc.text(initials || 'KPM', photoX + photoW / 2, topBlockY + photoH / 2 - 2, {
        align: 'center',
      });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.text(
        heroPhotoDoc ? 'Foto tersimpan di Drive' : 'Belum ada foto',
        photoX + photoW / 2,
        topBlockY + photoH / 2 + 5.5,
        { align: 'center' }
      );
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      heroPhotoMeta?.label || 'Foto KPM',
      photoX + photoW / 2,
      topBlockY + photoH + 3.8,
      { align: 'center' }
    );

    const identityGap = 5;
    const identityX = photoX + photoW + identityGap;
    const identityW = A4_PRINT_WIDTH - photoW - identityGap;

    autoTable(doc, {
      startY: topBlockY,
      margin: { ...A4_MARGIN, left: identityX },
      tableWidth: identityW,
      rowPageBreak: 'avoid',
      head: [['01. IDENTITAS KPM', 'KETERANGAN']],
      body: [
        ['Nama Lengkap', (record.nama || '-').toUpperCase()],
        ['NIK KTP', record.nikKtp || '-'],
        ['Nomor Kartu Keluarga', record.nikKk || '-'],
        ['Pekerjaan', record.pekerjaan || '-'],
        ['No. HP / Kontak', formatPhoneForPdf(record.kontak) || '-'],
        ['RT / RW', rtRwText],
        ['Kelurahan / Desa', kelurahan],
        ['Kecamatan', kecamatan],
      ],
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: preset.t1Font,
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.22,
        cellPadding: { top: preset.t1PadY, right: 2.4, bottom: preset.t1PadY, left: 2.4 },
        valign: 'middle',
      },
      headStyles: {
        fillColor: [15, 118, 110],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: preset.t1Font,
        lineColor: [15, 118, 110],
        lineWidth: 0.25,
      },
      columnStyles: {
        0: {
          cellWidth: preset.identityCol0W,
          fontStyle: 'bold',
          fillColor: [248, 250, 252],
          textColor: [51, 65, 85],
        },
        1: { cellWidth: identityW - preset.identityCol0W },
      },
    });

    // 3. Blok Tengah: Data Usulan & Bantuan (1-line header)
    const afterTopY = Math.max(
      topBlockY + photoH + 6.5,
      (doc.lastAutoTable?.finalY ?? topBlockY + photoH) + preset.sectionGap
    );

    autoTable(doc, {
      startY: afterTopY,
      margin: A4_MARGIN,
      tableWidth: A4_PRINT_WIDTH,
      rowPageBreak: 'avoid',
      head: [['02. ALAMAT & USULAN', 'KETERANGAN']],
      body: [
        ['Alamat Lengkap', record.alamat || '-'],
        ['Proposal Pengajuan', `${record.proposal || '-'} (Tahun ${record.tahun})`],
        ['Item Bantuan', itemLabel],
        ['Klasifikasi DTSEN', dtsenText],
        ['Pengelola Lapangan', record.pengelola || '-'],
        ['Status Validasi Berkas', statusText],
        ['Catatan Petugas', record.catatan?.trim() || '-'],
      ],
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: preset.t2Font,
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.22,
        cellPadding: { top: preset.t2PadY, right: 3, bottom: preset.t2PadY, left: 3 },
        valign: 'middle',
      },
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        fontSize: preset.t2Font,
        lineColor: [148, 163, 184],
        lineWidth: 0.25,
      },
      columnStyles: {
        0: { cellWidth: 48, fontStyle: 'bold', fillColor: [248, 250, 252], textColor: [51, 65, 85] },
        1: { cellWidth: A4_PRINT_WIDTH - 48 },
      },
    });

    // 4. Blok Bawah 1: Rincian Sub-Item Bantuan
    const afterMidY = (doc.lastAutoTable?.finalY ?? afterTopY + 60) + preset.sectionGap;

    autoTable(doc, {
      startY: afterMidY,
      margin: A4_MARGIN,
      tableWidth: A4_PRINT_WIDTH,
      rowPageBreak: 'avoid',
      head: [['NO', '03. RINCIAN SUB-ITEM BANTUAN', 'STATUS PENYALURAN', 'PEMBARUAN']],
      body:
        subStatuses.length > 0
          ? subStatuses.map((sub, i) => [
              String(i + 1).padStart(2, '0'),
              sub.name,
              sub.delivered ? 'Sudah Diterima' : 'Belum Diterima',
              sub.updatedAt ? formatUploadDateTime(sub.updatedAt) : '-',
            ])
          : [['-', 'Belum ada rincian sub-item pada paket bantuan ini', '-', '-']],
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: preset.t3Font,
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.22,
        cellPadding: { top: preset.t3PadY, right: 2.5, bottom: preset.t3PadY, left: 2.5 },
        valign: 'middle',
      },
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        fontSize: preset.t3Font,
        halign: 'center',
        lineColor: [148, 163, 184],
        lineWidth: 0.25,
      },
      columnStyles: {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: A4_PRINT_WIDTH - 90 },
        2: { cellWidth: 40, halign: 'center' },
        3: { cellWidth: 38, halign: 'center' },
      },
    });

    // 5. Blok Bawah 2: Kelengkapan Dokumen (1-line header)
    const afterSubY = (doc.lastAutoTable?.finalY ?? afterMidY + 26) + preset.sectionGap;

    autoTable(doc, {
      startY: afterSubY,
      margin: A4_MARGIN,
      tableWidth: A4_PRINT_WIDTH,
      rowPageBreak: 'avoid',
      head: [['04. KELENGKAPAN', 'STATUS', 'DOKUMEN LAINNYA', 'STATUS']],
      body: [
        [
          'Foto KTP',
          docs.ktp ? 'Tersedia' : 'Belum diunggah',
          'Foto Survey Lapangan',
          docs.survey ? 'Tersedia' : 'Belum diunggah',
        ],
        [
          'Foto Kartu Keluarga (KK)',
          docs.kk ? 'Tersedia' : 'Belum diunggah',
          'Foto Rumah',
          rumahCount > 0 ? `${rumahCount} foto tersedia` : 'Belum diunggah',
        ],
        [
          'Foto Calon Penerima',
          docs.penerima ? 'Tersedia' : 'Belum diunggah',
          'Foto Lainnya',
          lainnyaCount > 0 ? `${lainnyaCount} foto tersedia` : 'Belum diunggah',
        ],
      ],
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: preset.t4Font,
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.22,
        cellPadding: { top: preset.t4PadY, right: 2.5, bottom: preset.t4PadY, left: 2.5 },
        valign: 'middle',
      },
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        fontSize: preset.t4Font,
        lineColor: [148, 163, 184],
        lineWidth: 0.25,
      },
      columnStyles: {
        0: { cellWidth: 48, fontStyle: 'bold', fillColor: [248, 250, 252], textColor: [51, 65, 85] },
        1: { cellWidth: 43 },
        2: { cellWidth: 48, fontStyle: 'bold', fillColor: [248, 250, 252], textColor: [51, 65, 85] },
        3: { cellWidth: A4_PRINT_WIDTH - 139 },
      },
    });

    const finalY = doc.lastAutoTable?.finalY ?? afterSubY + 25;
    return { doc, finalY };
  };

  const maxAllowedTableBottom = A4_HEIGHT_MM - A4_MARGIN.bottom - 7;
  let chosen = renderSingleKpmPage(SINGLE_KPM_DENSITY_PRESETS[0]);
  for (let i = 0; i < SINGLE_KPM_DENSITY_PRESETS.length; i += 1) {
    const attempt = i === 0 ? chosen : renderSingleKpmPage(SINGLE_KPM_DENSITY_PRESETS[i]);
    chosen = attempt;
    if (attempt.doc.getNumberOfPages() === 1 && attempt.finalY <= maxAllowedTableBottom) {
      break;
    }
  }

  const finalDoc = chosen.doc;
  const footerLineY = A4_HEIGHT_MM - A4_MARGIN.bottom - 3;
  const effectiveFooterY = Math.max(
    chosen.finalY + 5.5,
    Math.min(A4_HEIGHT_MM - 8, footerLineY)
  );

  finalDoc.setDrawColor(226, 232, 240);
  finalDoc.setLineWidth(0.25);
  finalDoc.line(
    A4_MARGIN.left,
    effectiveFooterY - 3.5,
    A4_WIDTH_MM - A4_MARGIN.right,
    effectiveFooterY - 3.5
  );

  finalDoc.setFont('helvetica', 'normal');
  finalDoc.setFontSize(8.2);
  finalDoc.setTextColor(100, 116, 139);
  finalDoc.text('Dokumen Profil KPM · Sistem Informasi MASDETA', A4_MARGIN.left, effectiveFooterY);
  finalDoc.text(
    `Dicetak pada ${printedAtStr}`,
    A4_WIDTH_MM - A4_MARGIN.right,
    effectiveFooterY,
    { align: 'right' }
  );

  const safeName = `${record.tahun}_${record.nama}_${record.registerCode || 'kpm'}`;
  return saveOrOpenPdfDocument(finalDoc, safeName);
}

export interface ExportKuponPdfOptions {
  records: KpmRecord[];
  allRecords?: KpmRecord[];
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  wilayahList?: WilayahKabKota[];
  proposalSlotMap?: ProposalSlotMap;
  schedules?: ScheduleEventItem[];
  scheduleBookId?: string;
  scheduleBooks?: ScheduleBook[];
  scheduleBookMap?: Record<string, string>;
  couponConfig?: CouponPrintConfig;
  resolvePerProposalSchedule?: boolean;
  mode?: 'single' | 'bulk';
  fileName?: string;
}

function drawCouponCard(
  doc: jsPDF,
  {
    x,
    y,
    cardW,
    cardH,
    noKupon,
    record,
    proposals,
    wilayahList,
    couponConfig,
    loadedKalbarLogo,
    loadedGerindraLogo,
  }: {
    x: number;
    y: number;
    cardW: number;
    cardH: number;
    noKupon: string;
    record: KpmRecord;
    proposals: ProposalRecord[];
    wilayahList: WilayahKabKota[];
    couponConfig: CouponPrintConfig;
    loadedKalbarLogo?: LoadedPdfImage | null;
    loadedGerindraLogo?: LoadedPdfImage | null;
  }
) {
  const showKelurahan = isKecamatanScopedProposalForCoupon(record, proposals);
  const dom = resolveKpmDomicile(record, proposals, wilayahList);
  const displayKel = (record.kelurahan || dom.kelurahan || '').replace(/^(kelurahan|desa)\s+/i, '').trim() || '-';
  const propLabel = (record.proposal || '').trim() || (record.validasi === 'rejected' ? 'Arsip Berkas Ditolak' : 'Database KPM');
  const tahunStr = (record.tahun || '').trim() || String(new Date().getFullYear());

  // Outer border kartu kupon (88 x 54 mm)
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.32);
  doc.roundedRect(x, y, cardW, cardH, 1.4, 1.4, 'FD');

  // Kiri atas: No. Kupon (tanpa kode item)
  const noBoxX = x + 2.6;
  const noBoxY = y + 4.8;
  const noBoxW = 16;
  const noBoxH = 11.2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6);
  doc.setTextColor(71, 85, 105);
  doc.text('No. Kupon', noBoxX + noBoxW / 2, y + 3.6, { align: 'center' });

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(30, 41, 59);
  doc.setLineWidth(0.35);
  doc.roundedRect(noBoxX, noBoxY, noBoxW, noBoxH, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(noKupon.length > 3 ? 11.5 : 14);
  doc.setTextColor(15, 23, 42);
  doc.text(noKupon, noBoxX + noBoxW / 2, noBoxY + 7.6, { align: 'center' });

  // Area Header Kanan No. Kupon: Logo Kalbar (opsional) · Judul · Logo Gerindra (opsional)
  const headerLeft = x + 20.0;
  const headerRight = x + cardW - 2.6;
  const logoBoxW = 10.6;
  const logoBoxH = 11.4;
  const logoBoxY = y + 3.8;

  const drawCouponLogo = (img: LoadedPdfImage, boxX: number) => {
    const ratio = (img.width || 1) / (img.height || 1);
    let dw = logoBoxW;
    let dh = logoBoxH;
    if (ratio > logoBoxW / logoBoxH) {
      dh = logoBoxW / ratio;
    } else {
      dw = logoBoxH * ratio;
    }
    doc.addImage(
      img.dataUrl,
      img.format,
      boxX + (logoBoxW - dw) / 2,
      logoBoxY + (logoBoxH - dh) / 2,
      dw,
      dh
    );
  };

  if (loadedKalbarLogo) {
    drawCouponLogo(loadedKalbarLogo, headerLeft);
  }
  if (loadedGerindraLogo) {
    drawCouponLogo(loadedGerindraLogo, headerRight - logoBoxW);
  }

  const hasAnyLogo = Boolean(loadedKalbarLogo || loadedGerindraLogo);
  const titleAreaLeft = loadedKalbarLogo ? headerLeft + logoBoxW + 1.2 : headerLeft;
  const titleAreaRight = loadedGerindraLogo ? headerRight - logoBoxW - 1.2 : headerRight;
  const titleCenterX = (titleAreaLeft + titleAreaRight) / 2;

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  if (hasAnyLogo) {
    doc.setFontSize(8.8);
    doc.text('KUPON PEMBAGIAN', titleCenterX, y + 8.3, { align: 'center' });
    doc.text(`TAHUN ${tahunStr}`, titleCenterX, y + 12.6, { align: 'center' });
  } else {
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.16);
    doc.setFontSize(13.2);
    doc.text('KUPON PEMBAGIAN', titleCenterX, y + 8.1, {
      align: 'center',
      renderingMode: 'fillThenStroke',
    });
    doc.setLineWidth(0.14);
    doc.setFontSize(12.2);
    doc.text(`TAHUN ${tahunStr}`, titleCenterX, y + 13.5, {
      align: 'center',
      renderingMode: 'fillThenStroke',
    });
  }

  // Kotak isi informasi KPM (Item/UNI disembunyikan)
  const innerX = x + 2.5;
  const innerY = y + 18.0;
  const innerW = cardW - 5.0; // 83mm
  const innerH = 30.8;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.24);
  doc.roundedRect(innerX, innerY, innerW, innerH, 1.1, 1.1, 'FD');

  const rows: { label: string; value: string; bold?: boolean }[] = [
    { label: 'Nama', value: (record.nama || '-').toUpperCase(), bold: true },
    { label: 'NIK', value: record.nikKtp || '-' },
    { label: 'Proposal', value: propLabel },
  ];
  if (showKelurahan) {
    rows.push({ label: 'Kelurahan', value: displayKel });
  }
  rows.push({ label: 'Jadwal', value: couponConfig.jadwal?.trim() || '-' });
  rows.push({ label: 'Lokasi', value: couponConfig.lokasi?.trim() || '-' });

  const labelX = innerX + 2.0;
  const colonX = innerX + 17.5;
  const valueX = innerX + 19.3;
  const maxValW = innerW - 21.0; // ~62mm

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  const prepared = rows.map((row) => {
    doc.setFont('helvetica', row.bold ? 'bold' : 'normal');
    const lines = doc.splitTextToSize(row.value, maxValW).slice(0, 2) as string[];
    return { ...row, lines };
  });

  const totalLines = prepared.reduce((sum, r) => sum + Math.max(1, r.lines.length), 0);
  const availInnerH = innerH - 3.6;
  const lineStep = Math.min(4.4, Math.max(3.1, availInnerH / Math.max(totalLines, 1)));
  let rowY = innerY + (totalLines <= 5 ? 4.3 : 3.7);

  for (const row of prepared) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(51, 65, 85);
    doc.text(row.label, labelX, rowY);
    doc.text(':', colonX, rowY);

    doc.setFont('helvetica', row.bold ? 'bold' : 'normal');
    doc.setTextColor(15, 23, 42);
    row.lines.forEach((ln, li) => {
      doc.text(ln, valueX, rowY + li * lineStep);
    });

    rowY += Math.max(1, row.lines.length) * lineStep;
  }

  // Catatan kaki kupon
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.1);
  doc.setTextColor(15, 23, 42);
  doc.text(
    couponConfig.footerText?.trim() || DEFAULT_COUPON_CONFIG.footerText,
    x + cardW / 2,
    y + cardH - 2.0,
    { align: 'center' }
  );
}

export async function exportKuponPdf({
  records,
  allRecords,
  proposals,
  items,
  wilayahList = INITIAL_WILAYAH_LIST,
  proposalSlotMap = {},
  schedules = [],
  scheduleBookId,
  scheduleBooks,
  scheduleBookMap,
  couponConfig = DEFAULT_COUPON_CONFIG,
  resolvePerProposalSchedule,
  mode = 'bulk',
  fileName,
}: ExportKuponPdfOptions): Promise<{ savedFileName: string; openedNative: boolean; count: number }> {
  const CARD_W = 88;
  const CARD_H = 54;
  const COL_GAP = 5;
  const ROW_GAP = 5;
  const CARDS_PER_ROW = 2;
  const CARDS_PER_COL = 5;
  const CARDS_PER_PAGE = CARDS_PER_ROW * CARDS_PER_COL;

  const sourcePool = allRecords && allRecords.length > 0 ? allRecords : records;
  const shouldAutoResolveSchedule =
    resolvePerProposalSchedule !== undefined ? resolvePerProposalSchedule : mode === 'bulk';
  const couponBookOpts =
    scheduleBookId || scheduleBooks || scheduleBookMap
      ? { scheduleBookId, scheduleBooks, scheduleBookMap }
      : undefined;

  const targetRecords =
    mode === 'single'
      ? records.slice(0, 1)
      : records.filter((r) => r.validasi === 'accepted' && Boolean((r.proposal || '').trim()));

  if (targetRecords.length === 0) {
    throw new Error('Tidak ada KPM berstatus Diterima pada proposal aktif untuk dicetak kupon.');
  }

  const getCouponNumber = (rec: KpmRecord, fallbackIdx: number): { num: number; label: string } => {
    const slotNo = getKpmSlotNumberInProposal(
      rec,
      sourcePool,
      proposals,
      items,
      wilayahList,
      proposalSlotMap
    );
    const absenNo = getAbsenSeq(rec.registerCode);
    const num =
      slotNo && slotNo > 0
        ? slotNo
        : absenNo < 999999
          ? absenNo
          : fallbackIdx + 1;
    return { num, label: String(num).padStart(2, '0') };
  };

  const kalbarLogoUrl = (couponConfig.logoKalbarUrl || '').trim();
  const gerindraLogoUrl = (couponConfig.logoGerindraUrl || '').trim();
  const [loadedKalbarLogo, loadedGerindraLogo] = await Promise.all([
    kalbarLogoUrl ? loadSingleImageForPdf(kalbarLogoUrl) : Promise.resolve(null),
    gerindraLogoUrl ? loadSingleImageForPdf(gerindraLogoUrl) : Promise.resolve(null),
  ]);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [F4_PAPER_WIDTH_MM, F4_PAPER_HEIGHT_MM],
    compress: true,
  });

  if (mode === 'single') {
    const rec = targetRecords[0];
    const { label } = getCouponNumber(rec, 0);
    const effectiveConfig = shouldAutoResolveSchedule
      ? resolveCouponScheduleForRecord(rec, schedules, proposals, couponConfig, couponBookOpts)
      : couponConfig;
    drawCouponCard(doc, {
      x: F4_PDF_MARGINS.left,
      y: F4_PDF_MARGINS.top,
      cardW: CARD_W,
      cardH: CARD_H,
      noKupon: label,
      record: rec,
      proposals,
      wilayahList,
      couponConfig: effectiveConfig,
      loadedKalbarLogo,
      loadedGerindraLogo,
    });

    const defaultName = `Kupon_${rec.tahun || 'KPM'}_${rec.nama}_${label}`;
    const res = await saveOrOpenPdfDocument(doc, fileName || defaultName);
    return { ...res, count: 1 };
  }

  // Kelompokkan per proposal (tahun + nama proposal) sehingga jumlah kupon presisi per proposal
  const groups = new Map<string, KpmRecord[]>();
  for (const rec of targetRecords) {
    const key = `${(rec.tahun || '').trim()}::${(rec.proposal || '').trim()}`;
    const list = groups.get(key) ?? [];
    list.push(rec);
    groups.set(key, list);
  }

  const sortedGroups = Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0], 'id'));
  let isFirstPageOverall = true;

  for (const [, groupRecs] of sortedGroups) {
    const withNum = groupRecs
      .map((rec, i) => ({ rec, ...getCouponNumber(rec, i) }))
      .sort((a, b) => a.num - b.num || a.rec.nama.localeCompare(b.rec.nama, 'id'));

    const pageCount = Math.ceil(withNum.length / CARDS_PER_PAGE);
    for (let pageIdx = 0; pageIdx < pageCount; pageIdx += 1) {
      if (!isFirstPageOverall) {
        doc.addPage([F4_PAPER_WIDTH_MM, F4_PAPER_HEIGHT_MM], 'portrait');
      }
      isFirstPageOverall = false;

      for (let slotIdxOnPage = 0; slotIdxOnPage < CARDS_PER_PAGE; slotIdxOnPage += 1) {
        const entryIdx = slotIdxOnPage * pageCount + pageIdx;
        if (entryIdx >= withNum.length) continue;

        const entry = withNum[entryIdx];
        const colIdx = slotIdxOnPage % CARDS_PER_ROW;
        const rowIdx = Math.floor(slotIdxOnPage / CARDS_PER_ROW);
        const x = F4_PDF_MARGINS.left + colIdx * (CARD_W + COL_GAP);
        const y = F4_PDF_MARGINS.top + rowIdx * (CARD_H + ROW_GAP);

        const effectiveConfig = shouldAutoResolveSchedule
          ? resolveCouponScheduleForRecord(entry.rec, schedules, proposals, couponConfig, couponBookOpts)
          : couponConfig;

        drawCouponCard(doc, {
          x,
          y,
          cardW: CARD_W,
          cardH: CARD_H,
          noKupon: entry.label,
          record: entry.rec,
          proposals,
          wilayahList,
          couponConfig: effectiveConfig,
          loadedKalbarLogo,
          loadedGerindraLogo,
        });
      }
    }
  }

  const defaultBulkName = `Cetak_Kupon_${targetRecords.length}_KPM`;
  const res = await saveOrOpenPdfDocument(doc, fileName || defaultBulkName);
  return { ...res, count: targetRecords.length };
}

interface FenceDensityPreset {
  bodyFontSize: number;
  titleFontSize: number;
  subTitleFontSize: number;
  lineHeightFactor: number;
  idRowStep: number;
  tableHeadFontSize: number;
  tableBodyFontSize: number;
  cellPadY: number;
  cellPadX: number;
  minCellHeight: number;
  gapScale: number;
  minBlankRowsBast: number;
  minBlankRowsSptjm: number;
}

const FENCE_DENSITY_PRESETS: FenceDensityPreset[] = [
  {
    bodyFontSize: 10,
    titleFontSize: 11,
    subTitleFontSize: 10,
    lineHeightFactor: 1.48,
    idRowStep: 5.5,
    tableHeadFontSize: 9.5,
    tableBodyFontSize: 9.2,
    cellPadY: 2.1,
    cellPadX: 2.2,
    minCellHeight: 8.2,
    gapScale: 1.0,
    minBlankRowsBast: 4,
    minBlankRowsSptjm: 0,
  },
  {
    bodyFontSize: 9.6,
    titleFontSize: 10.6,
    subTitleFontSize: 9.6,
    lineHeightFactor: 1.4,
    idRowStep: 5.0,
    tableHeadFontSize: 9.1,
    tableBodyFontSize: 8.8,
    cellPadY: 1.65,
    cellPadX: 2.0,
    minCellHeight: 7.0,
    gapScale: 0.84,
    minBlankRowsBast: 0,
    minBlankRowsSptjm: 0,
  },
  {
    bodyFontSize: 9.1,
    titleFontSize: 10.3,
    subTitleFontSize: 9.2,
    lineHeightFactor: 1.32,
    idRowStep: 4.55,
    tableHeadFontSize: 8.6,
    tableBodyFontSize: 8.3,
    cellPadY: 1.35,
    cellPadX: 1.8,
    minCellHeight: 6.0,
    gapScale: 0.72,
    minBlankRowsBast: 0,
    minBlankRowsSptjm: 0,
  },
  {
    bodyFontSize: 8.5,
    titleFontSize: 10.0,
    subTitleFontSize: 8.8,
    lineHeightFactor: 1.24,
    idRowStep: 4.15,
    tableHeadFontSize: 8.1,
    tableBodyFontSize: 7.8,
    cellPadY: 1.05,
    cellPadX: 1.6,
    minCellHeight: 5.1,
    gapScale: 0.58,
    minBlankRowsBast: 0,
    minBlankRowsSptjm: 0,
  },
  {
    bodyFontSize: 8.0,
    titleFontSize: 9.6,
    subTitleFontSize: 8.4,
    lineHeightFactor: 1.18,
    idRowStep: 3.8,
    tableHeadFontSize: 7.5,
    tableBodyFontSize: 7.2,
    cellPadY: 0.78,
    cellPadX: 1.4,
    minCellHeight: 4.3,
    gapScale: 0.48,
    minBlankRowsBast: 0,
    minBlankRowsSptjm: 0,
  },
  {
    bodyFontSize: 7.4,
    titleFontSize: 9.2,
    subTitleFontSize: 8.0,
    lineHeightFactor: 1.13,
    idRowStep: 3.45,
    tableHeadFontSize: 6.9,
    tableBodyFontSize: 6.6,
    cellPadY: 0.55,
    cellPadX: 1.2,
    minCellHeight: 3.65,
    gapScale: 0.38,
    minBlankRowsBast: 0,
    minBlankRowsSptjm: 0,
  },
];

function drawOfficialDinsosKop(
  doc: AutoTableDoc,
  kopConfig: BastTemplateConfig,
  loadedKopLogo: LoadedPdfImage | null
): number {
  const left = F4_PDF_MARGINS.left; // 20mm
  const right = F4_PAPER_WIDTH_MM - F4_PDF_MARGINS.right; // 201mm
  const centerX = left + PRINTABLE_WIDTH_MM / 2;
  const topY = F4_PDF_MARGINS.top; // 10mm (FIXATED mentok batas margin atas)

  const logoW = loadedKopLogo ? 17 : 0;
  const logoH = loadedKopLogo ? 21 : 0;
  if (loadedKopLogo) {
    const imgRatio = loadedKopLogo.width / Math.max(loadedKopLogo.height, 1);
    let drawW = logoW;
    let drawH = logoH;
    if (imgRatio > logoW / logoH) {
      drawH = logoW / imgRatio;
    } else {
      drawW = logoH * imgRatio;
    }
    doc.addImage(
      loadedKopLogo.dataUrl,
      loadedKopLogo.format,
      left + (logoW - drawW) / 2,
      topY + (logoH - drawH) / 2,
      drawW,
      drawH
    );
  }

  const kopCenterX = loadedKopLogo ? left + logoW + (PRINTABLE_WIDTH_MM - logoW) / 2 : centerX;

  doc.setTextColor(15, 23, 42);
  if (kopConfig.orgHeaderLine1?.trim()) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(12);
    doc.text(kopConfig.orgHeaderLine1.trim().toUpperCase(), kopCenterX, topY + 4.5, {
      align: 'center',
    });
  }
  if (kopConfig.orgHeaderLine2?.trim()) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15.5);
    doc.text(kopConfig.orgHeaderLine2.trim().toUpperCase(), kopCenterX, topY + 10.5, {
      align: 'center',
    });
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.3);
  if (kopConfig.orgAddress1?.trim()) {
    doc.text(kopConfig.orgAddress1.trim(), kopCenterX, topY + 14.8, { align: 'center' });
  }
  if (kopConfig.orgAddress2?.trim()) {
    doc.text(kopConfig.orgAddress2.trim(), kopCenterX, topY + 18.5, { align: 'center' });
  }
  if (kopConfig.orgAddress3?.trim()) {
    doc.text(kopConfig.orgAddress3.trim(), kopCenterX, topY + 22.2, { align: 'center' });
  }

  const lineY = topY + 25.2;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.75);
  doc.line(left, lineY, right, lineY);
  doc.setLineWidth(0.25);
  doc.line(left, lineY + 1.1, right, lineY + 1.1);
  return lineY + 1.1; // 36.3mm
}

function estimateSinglePageTableHeight(
  doc: AutoTableDoc,
  headRow: string[],
  bodyRows: string[][],
  colWidths: number[],
  headFontSize: number,
  bodyFontSize: number,
  cellPadY: number,
  cellPadX: number,
  minCellHeight: number
): number {
  const PT_TO_MM = 0.352778;
  const LINE_FACTOR = 1.18;

  const measureRow = (cells: string[], fontSize: number, bold: boolean): number => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    let maxLines = 1;
    for (let c = 0; c < colWidths.length; c += 1) {
      const txt = String(cells[c] ?? '');
      if (!txt) continue;
      const availW = Math.max(4, colWidths[c] - cellPadX * 2);
      const wrapped = doc.splitTextToSize(txt, availW) as string[];
      if (wrapped.length > maxLines) {
        maxLines = wrapped.length;
      }
    }
    const textH = maxLines * fontSize * PT_TO_MM * LINE_FACTOR + cellPadY * 2;
    return Math.max(minCellHeight, textH);
  };

  let total = measureRow(headRow, headFontSize, true);
  for (const row of bodyRows) {
    total += measureRow(row, bodyFontSize, false);
  }
  return total;
}

function resolveAutoFitPreset(
  measureHeightForPreset: (preset: FenceDensityPreset) => number,
  availableMiddleH: number
): { preset: FenceDensityPreset; estimatedH: number } {
  for (const preset of FENCE_DENSITY_PRESETS) {
    const estimatedH = measureHeightForPreset(preset);
    if (estimatedH <= availableMiddleH) {
      return { preset, estimatedH };
    }
  }

  // Fallback ekstrem (misal sub-item kustom sangat banyak 15-25+ baris): kompresi progresif ekstra
  const base = FENCE_DENSITY_PRESETS[FENCE_DENSITY_PRESETS.length - 1];
  for (let step = 1; step <= 8; step += 1) {
    const scale = Math.max(0.45, 1 - step * 0.07);
    const customPreset: FenceDensityPreset = {
      bodyFontSize: Math.max(6.2, Number((base.bodyFontSize * scale).toFixed(2))),
      titleFontSize: Math.max(8.2, Number((base.titleFontSize * scale).toFixed(2))),
      subTitleFontSize: Math.max(7.0, Number((base.subTitleFontSize * scale).toFixed(2))),
      lineHeightFactor: Math.max(1.06, Number((base.lineHeightFactor - step * 0.01).toFixed(2))),
      idRowStep: Math.max(2.9, Number((base.idRowStep * scale).toFixed(2))),
      tableHeadFontSize: Math.max(5.8, Number((base.tableHeadFontSize * scale).toFixed(2))),
      tableBodyFontSize: Math.max(5.6, Number((base.tableBodyFontSize * scale).toFixed(2))),
      cellPadY: Math.max(0.28, Number((base.cellPadY * scale).toFixed(2))),
      cellPadX: Math.max(0.85, Number((base.cellPadX * scale).toFixed(2))),
      minCellHeight: Math.max(2.75, Number((base.minCellHeight * scale).toFixed(2))),
      gapScale: Math.max(0.22, Number((base.gapScale * scale).toFixed(2))),
      minBlankRowsBast: 0,
      minBlankRowsSptjm: 0,
    };
    const estimatedH = measureHeightForPreset(customPreset);
    if (estimatedH <= availableMiddleH) {
      return { preset: customPreset, estimatedH };
    }
  }

  const ultra = {
    ...base,
    bodyFontSize: 6.2,
    idRowStep: 2.8,
    tableHeadFontSize: 5.6,
    tableBodyFontSize: 5.4,
    cellPadY: 0.25,
    cellPadX: 0.8,
    minCellHeight: 2.6,
    gapScale: 0.2,
    minBlankRowsBast: 0,
    minBlankRowsSptjm: 0,
  };
  return { preset: ultra, estimatedH: measureHeightForPreset(ultra) };
}

function renderSingleBastPage(
  doc: AutoTableDoc,
  {
    record,
    allRecords,
    proposals,
    items,
    wilayahList,
    proposalSlotMap,
    bastConfig,
    loadedKopLogo,
    loadedSig,
  }: {
    record: KpmRecord;
    allRecords: KpmRecord[];
    proposals: ProposalRecord[];
    items: ItemBantuan[];
    wilayahList: WilayahKabKota[];
    proposalSlotMap: ProposalSlotMap;
    bastConfig: BastTemplateConfig;
    loadedKopLogo: LoadedPdfImage | null;
    loadedSig: LoadedPdfImage | null;
  }
) {
  const PT_TO_MM = 0.352778;
  const left = F4_PDF_MARGINS.left; // 20mm
  const right = F4_PAPER_WIDTH_MM - F4_PDF_MARGINS.right; // 201mm
  const centerX = left + PRINTABLE_WIDTH_MM / 2;
  const bottomEdgeY = F4_PAPER_HEIGHT_MM - F4_PDF_MARGINS.bottom; // 300mm

  // 1. PAGAR ATAS: KOP DINAS SOSIAL MENTOK MARGIN ATAS (10mm)
  const kopEndY = drawOfficialDinsosKop(doc, bastConfig, loadedKopLogo);

  const leftSigX = left + PRINTABLE_WIDTH_MM * 0.23;
  const rightSigX = left + PRINTABLE_WIDTH_MM * 0.77;
  const sigColMaxW = PRINTABLE_WIDTH_MM * 0.40;

  const pejabatNama = bastConfig.pejabatNama?.trim() || DEFAULT_BAST_TEMPLATE.pejabatNama;
  const pejabatJabatan =
    bastConfig.pejabatJabatan?.trim() || DEFAULT_BAST_TEMPLATE.pejabatJabatan;
  const pejabatPangkat =
    bastConfig.pejabatPangkat !== undefined
      ? bastConfig.pejabatPangkat.trim()
      : DEFAULT_BAST_TEMPLATE.pejabatPangkat;
  const pejabatNipLine = formatOfficialNipLine(
    bastConfig.pejabatNip?.trim() || DEFAULT_BAST_TEMPLATE.pejabatNip
  );
  const kpmFullName = (record.bast?.recipientName || record.nama || '-').toUpperCase();

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  const leftJabLines = doc.splitTextToSize(pejabatJabatan, sigColMaxW) as string[];
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  const kpmSigNameLines = (doc.splitTextToSize(kpmFullName, sigColMaxW) as string[]).slice(0, 2);

  // Siapkan data konten tengah
  const subStatuses = getKpmSubItemStatusList(record, items);
  const pkg = resolvePackageForKpm(items, record.tahun, record.item);
  const rawTableRows: string[][] =
    subStatuses.length > 0
      ? subStatuses.map((s, i) => [
          `${i + 1}.`,
          s.baseName || s.name,
          s.satuan || 'Unit',
          String(s.volume > 0 ? s.volume : 1),
          'Berfungsi Dengan Baik dan Lengkap',
        ])
      : [
          [
            '1.',
            pkg.name && pkg.name !== pkg.code ? pkg.name : record.item || 'Paket Bantuan',
            'Unit',
            '1',
            'Berfungsi Dengan Baik dan Lengkap',
          ],
        ];

  const dateWords = bastConfig.tanggalSerahTerimaCustomText?.trim()
    ? bastConfig.tanggalSerahTerimaCustomText.trim()
    : formatIndonesianDateWords(
        bastConfig.tanggalSerahTerimaIso?.trim() || DEFAULT_BAST_TEMPLATE.tanggalSerahTerimaIso
      );
  const locationText = formatBastProposalLocation(record, proposals, wilayahList);
  const nomorSk = bastConfig.nomorSk?.trim() || DEFAULT_BAST_TEMPLATE.nomorSk;
  const nomorPesanan = bastConfig.nomorPesanan?.trim() || DEFAULT_BAST_TEMPLATE.nomorPesanan;
  const tanggalPemesanan =
    bastConfig.tanggalPemesanan?.trim() || DEFAULT_BAST_TEMPLATE.tanggalPemesanan;
  const tahunAnggaran =
    (record.tahun || '').trim() ||
    (bastConfig.tanggalSerahTerimaIso ? bastConfig.tanggalSerahTerimaIso.slice(0, 4) : '') ||
    '2026';

  const p1 =
    `Pada hari ini ${dateWords} bertempat di ${locationText} berdasarkan Keputusan Kepala Dinas Sosial Provinsi Kalimantan Barat. ` +
    `Nomor : ${nomorSk} ` +
    `tentang Barang Untuk Dijual/Diserahkan Kepada Masyarakat Berupa Peralatan Kerja Bagi Keluarga Fakir Miskin Potensial ` +
    `Kegiatan Pengelolaan Data Fakir Miskin Cakupan Daerah Provinsi Sub Kegiatan Fasilitasi Bantuan Pengembangan Ekonomi Masyarakat ` +
    `Tahun Anggaran ${tahunAnggaran} ` +
    `Berdasarkan Surat Pesanan Nomor : ${nomorPesanan} Tanggal ${tanggalPemesanan}.`;

  const slotNo = getKpmSlotNumberInProposal(
    record,
    allRecords,
    proposals,
    items,
    wilayahList,
    proposalSlotMap
  );
  const absenSeq = getAbsenSeq(record.registerCode);
  const noBantuanNum =
    slotNo && slotNo > 0 ? slotNo : absenSeq < 999999 ? absenSeq : null;
  const noBantuanStr = noBantuanNum ? String(noBantuanNum).padStart(2, '0') : '01';

  const idValX = left + 38;
  const idMaxW = right - idValX;
  const nominalRaw =
    bastConfig.nilaiNominalText?.trim() || DEFAULT_BAST_TEMPLATE.nilaiNominalText;
  const isDottedBlank = !nominalRaw || /^[.\s_…-]+$/.test(nominalRaw);
  const p2 = isDottedBlank
    ? 'Dengan ini PIHAK PERTAMA secara sah telah menyerahkan barang berupa 1 (satu) paket bantuan peralatan kerja dengan rincian barang sebagai berikut :'
    : `Dengan ini PIHAK PERTAMA secara sah telah menyerahkan barang berupa 1 (satu) paket bantuan peralatan kerja senilai ${nominalRaw} dengan rincian barang sebagai berikut :`;
  const pClose =
    'Maka PIHAK KEDUA menyatakan telah menerima bantuan diatas dalam keadaan sadar dengan kondisi barang bantuan yang di berikan “berfungsi dengan baik dan lengkap”. Demikian berita acara ini dibuat untuk digunakan sebagaimana mestinya.';

  const colWidths = [11, 61, 17, 17, 75]; // sum = 181mm
  const headRow = ['No.', 'Nama Barang', 'Satuan', 'Volume', 'Keterangan'];

  const buildTableRowsForPreset = (preset: FenceDensityPreset): string[][] => {
    const rows = rawTableRows.map((r) => [...r]);
    while (rows.length < preset.minBlankRowsBast) {
      rows.push(['', '', '', '', '']);
    }
    return rows;
  };

  const getBastSigMetrics = (preset: FenceDensityPreset) => {
    const sigScale = Math.max(0.7, preset.gapScale);
    const sigGap = 6.8 * Math.max(0.65, preset.gapScale);
    const sigTitleH = 4.6 * sigScale;
    const jabLineStep = 4.0 * sigScale;
    const jabH = Math.max(1, leftJabLines.length) * jabLineStep;
    const signingSpaceH = 16.5 * Math.max(0.7, preset.gapScale);
    const extraKpmOffset = Math.max(0, kpmSigNameLines.length - 1) * 3.8;
    const pangkatOffset = pejabatPangkat ? 4.8 : 0;
    const nipOffset = 4.3;
    const totalSigH =
      sigTitleH + jabH + signingSpaceH + extraKpmOffset + pangkatOffset + nipOffset;
    return {
      sigGap,
      sigTitleH,
      jabLineStep,
      jabH,
      signingSpaceH,
      extraKpmOffset,
      pangkatOffset,
      nipOffset,
      totalSigH,
    };
  };

  // Ruang total di bawah Kop Surat sampai batas margin bawah (agar selalu 1 halaman F4)
  const middleStartBaseY = kopEndY + 5.8; // 42.1mm
  const totalAvailableH = Math.max(120, bottomEdgeY - middleStartBaseY);

  const measureBastTotalHeight = (preset: FenceDensityPreset): number => {
    const gs = preset.gapScale;
    const bodyStep = preset.bodyFontSize * PT_TO_MM * preset.lineHeightFactor;
    let h = 0;

    // Judul + Nomor BAST
    h += 4.8 * gs;
    h += 6.4 * gs;

    // Paragraf 1
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(preset.bodyFontSize);
    const p1Lines = doc.splitTextToSize(p1, PRINTABLE_WIDTH_MM) as string[];
    h += p1Lines.length * bodyStep + 4.2 * gs;

    // Lead + Pihak Pertama + Pihak Kedua
    h += 5.2 * gs;
    const jabLines = doc.splitTextToSize(pejabatJabatan, idMaxW) as string[];
    const idJabStep = Math.max(3.3, preset.idRowStep * 0.9);
    h += preset.idRowStep;
    h += jabLines.length * idJabStep + 0.8 * gs;
    h += 5.8 * gs;
    h += preset.idRowStep * 2;
    h += 5.8 * gs;

    // Paragraf penyerahan
    const p2Lines = doc.splitTextToSize(p2, PRINTABLE_WIDTH_MM) as string[];
    h += p2Lines.length * bodyStep + 5.6 * gs;

    // Tabel Rincian Barang
    const rows = buildTableRowsForPreset(preset);
    const tableH = estimateSinglePageTableHeight(
      doc,
      headRow,
      rows,
      colWidths,
      preset.tableHeadFontSize,
      preset.tableBodyFontSize,
      preset.cellPadY,
      preset.cellPadX,
      preset.minCellHeight
    );
    h += tableH + 7.4 * gs;

    // Paragraf Penutup
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(preset.bodyFontSize);
    const pCloseLines = doc.splitTextToSize(pClose, PRINTABLE_WIDTH_MM) as string[];
    h += pCloseLines.length * bodyStep;

    // Blok Tanda Tangan mengikuti baris akhir paragraf penutup
    const sigMetrics = getBastSigMetrics(preset);
    h += sigMetrics.sigGap + sigMetrics.totalSigH;
    return h;
  };

  const { preset } = resolveAutoFitPreset(measureBastTotalHeight, totalAvailableH);
  const gs = preset.gapScale;
  const bodyStep = preset.bodyFontSize * PT_TO_MM * preset.lineHeightFactor;
  const sigMetrics = getBastSigMetrics(preset);

  let cursorY = middleStartBaseY;

  // 2. KONTEN TENGAH MENGALIR ALAMI
  const titleText = 'BERITA ACARA SERAH TERIMA BARANG';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(preset.titleFontSize);
  doc.setTextColor(15, 23, 42);
  doc.text(titleText, centerX, cursorY, { align: 'center' });

  cursorY += 4.8 * gs;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(preset.subTitleFontSize);
  const nomorBastRaw = (bastConfig.nomorBast ?? '').trim();
  if (nomorBastRaw) {
    const nomorBastDisplay = /^nomor\s*[:.]/i.test(nomorBastRaw)
      ? nomorBastRaw
      : `Nomor : ${nomorBastRaw}`;
    doc.text(nomorBastDisplay, centerX, cursorY, { align: 'center' });
  }
  cursorY += 6.4 * gs;

  // Paragraf pembuka
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(preset.bodyFontSize);
  doc.setTextColor(15, 23, 42);
  const p1Lines = doc.splitTextToSize(p1, PRINTABLE_WIDTH_MM) as string[];
  doc.text(p1, left, cursorY, {
    maxWidth: PRINTABLE_WIDTH_MM,
    align: 'justify',
    lineHeightFactor: preset.lineHeightFactor,
  });
  cursorY += p1Lines.length * bodyStep + 4.2 * gs;

  // Identitas Pihak Pertama & Kedua
  doc.text('Kami yang bertanda tangan dibawah ini :', left, cursorY);
  cursorY += 5.2 * gs;

  const idLabelX = left + 9;
  const idColonX = left + 35;

  doc.setFont('helvetica', 'normal');
  doc.text('Nama', idLabelX, cursorY);
  doc.text(':', idColonX, cursorY);
  doc.setFont('helvetica', 'bold');
  doc.text(pejabatNama, idValX, cursorY);
  cursorY += preset.idRowStep;

  doc.setFont('helvetica', 'normal');
  doc.text('Jabatan', idLabelX, cursorY);
  doc.text(':', idColonX, cursorY);
  const jabatanLines = doc.splitTextToSize(pejabatJabatan, idMaxW) as string[];
  const idJabStep = Math.max(3.3, preset.idRowStep * 0.9);
  doc.text(jabatanLines, idValX, cursorY);
  cursorY += jabatanLines.length * idJabStep + 0.8 * gs;

  doc.text('selanjutnya disebut sebagai ', idLabelX, cursorY);
  const p1PrefixW = doc.getTextWidth('selanjutnya disebut sebagai ');
  doc.setFont('helvetica', 'bold');
  doc.text('PIHAK PERTAMA', idLabelX + p1PrefixW, cursorY);
  cursorY += 5.8 * gs;

  doc.setFont('helvetica', 'normal');
  doc.text('Nama', idLabelX, cursorY);
  doc.text(':', idColonX, cursorY);
  doc.setFont('helvetica', 'bold');
  doc.text(kpmFullName, idValX, cursorY);
  cursorY += preset.idRowStep;

  doc.setFont('helvetica', 'normal');
  doc.text('No. Bantuan', idLabelX, cursorY);
  doc.text(':', idColonX, cursorY);
  doc.text(noBantuanStr, idValX, cursorY);
  cursorY += preset.idRowStep;

  doc.text('sebagai Keluarga Penerima Manfaat (KPM) selanjutnya disebut sebagai ', idLabelX, cursorY);
  const p2PrefixW = doc.getTextWidth(
    'sebagai Keluarga Penerima Manfaat (KPM) selanjutnya disebut sebagai '
  );
  doc.setFont('helvetica', 'bold');
  doc.text('PIHAK KEDUA', idLabelX + p2PrefixW, cursorY);
  cursorY += 5.8 * gs;

  // Paragraf penyerahan
  const p2Lines = doc.splitTextToSize(p2, PRINTABLE_WIDTH_MM) as string[];
  doc.setFont('helvetica', 'normal');
  doc.text(p2, left, cursorY, {
    maxWidth: PRINTABLE_WIDTH_MM,
    align: 'justify',
    lineHeightFactor: preset.lineHeightFactor,
  });
  cursorY += p2Lines.length * bodyStep + 5.6 * gs;

  // Tabel rincian barang (selalu 1 halaman)
  const tableRows = buildTableRowsForPreset(preset);
  autoTable(doc, {
    startY: cursorY,
    margin: {
      top: F4_PDF_MARGINS.top,
      right: F4_PDF_MARGINS.right,
      bottom: 2,
      left: F4_PDF_MARGINS.left,
    },
    tableWidth: PRINTABLE_WIDTH_MM,
    pageBreak: 'avoid',
    rowPageBreak: 'avoid',
    head: [headRow],
    body: tableRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: preset.tableBodyFontSize,
      minCellHeight: preset.minCellHeight,
      textColor: [15, 23, 42],
      lineColor: [30, 41, 59],
      lineWidth: 0.25,
      valign: 'middle',
      cellPadding: {
        top: preset.cellPadY,
        right: preset.cellPadX,
        bottom: preset.cellPadY,
        left: preset.cellPadX,
      },
    },
    headStyles: {
      fillColor: [255, 255, 255],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: preset.tableHeadFontSize,
      halign: 'center',
      lineColor: [30, 41, 59],
      lineWidth: 0.28,
    },
    columnStyles: {
      0: { cellWidth: colWidths[0], halign: 'center' },
      1: { cellWidth: colWidths[1], halign: 'left' },
      2: { cellWidth: colWidths[2], halign: 'center' },
      3: { cellWidth: colWidths[3], halign: 'center' },
      4: { cellWidth: colWidths[4], halign: 'center' },
    },
  });

  const pCloseLines = doc.splitTextToSize(pClose, PRINTABLE_WIDTH_MM) as string[];
  const maxCloseY = bottomEdgeY - sigMetrics.totalSigH - sigMetrics.sigGap - pCloseLines.length * bodyStep;
  const rawCloseY = (doc.lastAutoTable?.finalY ?? cursorY + 30) + 7.4 * gs;
  const closeY = Math.min(rawCloseY, Math.max(cursorY + 5, maxCloseY));

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(preset.bodyFontSize);
  doc.setTextColor(15, 23, 42);
  doc.text(pClose, left, closeY, {
    maxWidth: PRINTABLE_WIDTH_MM,
    align: 'justify',
    lineHeightFactor: preset.lineHeightFactor,
  });

  // 3. BLOK TANDA TANGAN MENGIKUTI BARIS AKHIR (TIDAK FIXATED KE BAWAH)
  const pCloseEndY = closeY + pCloseLines.length * bodyStep;
  const sigTopY = Math.min(
    pCloseEndY + sigMetrics.sigGap,
    bottomEdgeY - sigMetrics.totalSigH
  );
  const jabTopY = sigTopY + sigMetrics.sigTitleH;
  const jabBottomY = jabTopY + sigMetrics.jabH;
  const nameY = jabBottomY + sigMetrics.signingSpaceH;
  const pangkatY = nameY + sigMetrics.extraKpmOffset + sigMetrics.pangkatOffset;
  const nipY = pangkatY + sigMetrics.nipOffset;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('PIHAK PERTAMA', leftSigX, sigTopY, { align: 'center' });
  doc.text('PIHAK KEDUA', rightSigX, sigTopY, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.1);
  doc.text(leftJabLines, leftSigX, jabTopY, { align: 'center' });
  doc.text('Keluarga Penerima Manfaat (KPM)', rightSigX, jabTopY, { align: 'center' });

  // Kotak Materai Rp. 10.000 tepat di tengah antara dua tanda tangan
  const materaiW = 16;
  const materaiH = Math.min(10.5, Math.max(8, sigMetrics.signingSpaceH - 4));
  const materaiX = left + PRINTABLE_WIDTH_MM * 0.5 - materaiW / 2;
  const materaiY = jabBottomY + (sigMetrics.signingSpaceH - materaiH) / 2 - 1.5;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.28);
  doc.rect(materaiX, materaiY, materaiW, materaiH);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.text('MATERAI', materaiX + materaiW / 2, materaiY + materaiH * 0.42, { align: 'center' });
  doc.text('RP. 10.000', materaiX + materaiW / 2, materaiY + materaiH * 0.76, { align: 'center' });

  if (loadedSig) {
    const boxW = 40;
    const boxH = Math.max(10, sigMetrics.signingSpaceH - 4.2);
    const imgRatio = loadedSig.width / Math.max(loadedSig.height, 1);
    let drawW = boxW;
    let drawH = boxH;
    if (imgRatio > boxW / boxH) {
      drawH = boxW / imgRatio;
    } else {
      drawW = boxH * imgRatio;
    }
    doc.addImage(
      loadedSig.dataUrl,
      loadedSig.format,
      rightSigX - drawW / 2,
      jabBottomY + 0.5 + (boxH - drawH) / 2,
      drawW,
      drawH
    );
  }

  // Nama PIHAK PERTAMA & PIHAK KEDUA beserta garis tanda tangan simetris & sejajar
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.4);
  const pejabatW = doc.getTextWidth(pejabatNama);
  const kpmMaxW = kpmSigNameLines.reduce((mx, ln) => Math.max(mx, doc.getTextWidth(ln)), 0);
  const sharedSigLineW = Math.max(
    46,
    Math.min(sigColMaxW * 0.88, Math.max(pejabatW, kpmMaxW) + 10)
  );
  const sharedSigLineY = nameY + sigMetrics.extraKpmOffset + 1.0;

  doc.text(pejabatNama, leftSigX, nameY, { align: 'center' });
  doc.text(kpmSigNameLines, rightSigX, nameY, { align: 'center' });

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.32);
  doc.line(
    leftSigX - sharedSigLineW / 2,
    sharedSigLineY,
    leftSigX + sharedSigLineW / 2,
    sharedSigLineY
  );
  doc.line(
    rightSigX - sharedSigLineW / 2,
    sharedSigLineY,
    rightSigX + sharedSigLineW / 2,
    sharedSigLineY
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.0);
  if (pejabatPangkat) {
    doc.text(pejabatPangkat, leftSigX, pangkatY, { align: 'center' });
    if (pejabatNipLine) {
      doc.text(pejabatNipLine, leftSigX, nipY, { align: 'center' });
    }
  } else if (pejabatNipLine) {
    doc.text(pejabatNipLine, leftSigX, nameY + sigMetrics.extraKpmOffset + 4.8, { align: 'center' });
  }
}

function renderSingleSptjmPage(
  doc: AutoTableDoc,
  {
    record,
    allRecords,
    proposals,
    items,
    wilayahList,
    proposalSlotMap,
    kopConfig,
    sptjmConfig,
    loadedKopLogo,
  }: {
    record: KpmRecord;
    allRecords: KpmRecord[];
    proposals: ProposalRecord[];
    items: ItemBantuan[];
    wilayahList: WilayahKabKota[];
    proposalSlotMap: ProposalSlotMap;
    kopConfig: BastTemplateConfig;
    sptjmConfig: SptjmTemplateConfig;
    loadedKopLogo: LoadedPdfImage | null;
  }
) {
  const PT_TO_MM = 0.352778;
  const left = F4_PDF_MARGINS.left; // 20mm
  const right = F4_PAPER_WIDTH_MM - F4_PDF_MARGINS.right; // 201mm
  const centerX = left + PRINTABLE_WIDTH_MM / 2;
  const bottomEdgeY = F4_PAPER_HEIGHT_MM - F4_PDF_MARGINS.bottom; // 300mm

  // 1. PAGAR ATAS: KOP DINAS SOSIAL MENTOK MARGIN ATAS (10mm)
  const kopEndY = drawOfficialDinsosKop(doc, kopConfig, loadedKopLogo);

  const leftSigX = left + PRINTABLE_WIDTH_MM * 0.25;
  const rightSigX = left + PRINTABLE_WIDTH_MM * 0.75;
  const sigColMaxW = PRINTABLE_WIDTH_MM * 0.45;

  const tempat = sptjmConfig.tempat?.trim() || DEFAULT_SPTJM_TEMPLATE.tempat;
  const tanggalText = formatSptjmFullDate(sptjmConfig);
  const pejabatJabatan =
    sptjmConfig.pejabatJabatan?.trim() || DEFAULT_SPTJM_TEMPLATE.pejabatJabatan;
  const pejabatNama =
    sptjmConfig.pejabatNama?.trim() || DEFAULT_SPTJM_TEMPLATE.pejabatNama;
  const pejabatNipLine = formatOfficialNipLine(
    sptjmConfig.pejabatNip?.trim() || DEFAULT_SPTJM_TEMPLATE.pejabatNip
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.4);
  const leftJabLines = doc.splitTextToSize(pejabatJabatan, sigColMaxW) as string[];

  const subStatuses = getKpmSubItemStatusList(record, items);
  const pkg = resolvePackageForKpm(items, record.tahun, record.item);
  const rawTableRows: string[][] =
    subStatuses.length > 0
      ? subStatuses.map((s, i) => [
          `${i + 1}.`,
          s.baseName || s.name,
          s.satuan || 'Unit',
          String(s.volume > 0 ? s.volume : 1),
          'Berfungsi Dengan Baik dan Lengkap',
        ])
      : [
          [
            '1.',
            pkg.name && pkg.name !== pkg.code ? pkg.name : record.item || 'Paket Bantuan',
            'Unit',
            '1',
            'Berfungsi Dengan Baik dan Lengkap',
          ],
        ];

  const slotNo = getKpmSlotNumberInProposal(
    record,
    allRecords,
    proposals,
    items,
    wilayahList,
    proposalSlotMap
  );
  const absenSeq = getAbsenSeq(record.registerCode);
  const noBantuanNum =
    slotNo && slotNo > 0 ? slotNo : absenSeq < 999999 ? absenSeq : null;
  const noBantuanStr = noBantuanNum ? String(noBantuanNum).padStart(2, '0') : '01';

  const kpmFullName = (record.nama || '-').toUpperCase();
  const rawAlamat = (record.alamat || '').trim();
  const kpmAlamatText = rawAlamat && rawAlamat !== '-' ? rawAlamat : '';
  const locationText = formatBastProposalLocation(record, proposals, wilayahList);

  const pIntro =
    `Berkenaan dengan permohonan bantuan peralatan kerja di ${locationText}. ` +
    `Kegiatan pengelolaan data fakir miskin cakupan daerah Provinsi sub kegiatan fasilitasi bantuan pengembangan ekonomi Masyarakat pada Dinas Sosial Provinsi Kalimantan Barat yang telah direalisasikan barang-barang / peralatan berupa :`;

  const pWill =
    'Akan saya gunakan sesuai dengan proposal/ajuan saya dan dengan ini menyatakan dengan sebenar benarnya bahwa :';

  const statementPoints = [
    'Bertanggungjawab mutlak terhadap penggunaan bantuan tersebut diatas;',
    'Bersedia memenuhi kewajiban yang ada, yaitu bertanggung jawab secara formil dan materil atas penggunaan bantuan peralatan kerja yang diterima serta bersedia menyampaikan laporan pemanfaatannya kepada pihak yang berwenang secara berjenjang;',
    'Bersedia dan kooperatif terhadap auditor/pemeriksa yang akan melakukan pemeriksaan atas keabsahan laporan yang saya sampaikan terhadap pemanfaatan bantuan yang diterima;',
    'Tidak akan memperjual belikan bantuan yang telah diterima dari Dinas Sosial Provinsi Kalimantan Barat.',
  ];

  const pClose =
    'Demikian surat pernyataan ini saya buat dengan sebenar-benarnya. Apabila di kemudian hari terbukti terdapat keterangan yang tidak benar atau saya melanggar ketentuan terkait pemanfaatan bantuan ini, saya bersedia menanggung segala konsekuensi hukum, administratif, dan/atau finansial yang timbul tanpa hak untuk menuntut kompensasi dari pihak manapun.';

  const idLabelX = left;
  const idColonX = left + 25;
  const idValX = left + 28.5;
  const idMaxW = right - idValX;

  const numColX = left + 4;
  const pointTextX = left + 10.5;
  const pointMaxW = right - pointTextX;

  const colWidths = [11, 59, 17, 17, 77]; // sum = 181mm
  const headRow = ['No.', 'Nama Barang', 'Satuan', 'Volume', 'Keterangan'];

  const buildTableRowsForPreset = (preset: FenceDensityPreset): string[][] => {
    const rows = rawTableRows.map((r) => [...r]);
    while (rows.length < preset.minBlankRowsSptjm) {
      rows.push(['', '', '', '', '']);
    }
    return rows;
  };

  const getSptjmSigMetrics = (preset: FenceDensityPreset) => {
    const sigScale = Math.max(0.7, preset.gapScale);
    const sigGap = 7.0 * Math.max(0.65, preset.gapScale);
    const mengetahuiRowH = 4.6 * sigScale;
    const jabLineStep = 4.0 * sigScale;
    const jabH = Math.max(1, leftJabLines.length) * jabLineStep;
    const signingSpaceH = 18.0 * Math.max(0.68, preset.gapScale);
    const nipOffset = 4.8;
    const totalSigH = mengetahuiRowH + jabH + signingSpaceH + nipOffset;
    return {
      sigGap,
      mengetahuiRowH,
      jabLineStep,
      jabH,
      signingSpaceH,
      nipOffset,
      totalSigH,
    };
  };

  const middleStartBaseY = kopEndY + 6.5; // 42.8mm
  const totalAvailableH = Math.max(120, bottomEdgeY - middleStartBaseY);

  const measureSptjmTotalHeight = (preset: FenceDensityPreset): number => {
    const gs = preset.gapScale;
    const bodyStep = preset.bodyFontSize * PT_TO_MM * preset.lineHeightFactor;
    let h = 0;

    // Judul SPTJM (tanpa nomor surat)
    h += 8.0 * gs;

    // 'Saya yang bertanda tangan dibawah ini :' + Nama, Alamat, No. Bantuan
    h += 5.8 * gs;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(preset.bodyFontSize);
    const namaLines = doc.splitTextToSize(kpmFullName, idMaxW) as string[];
    const alamatLines = kpmAlamatText
      ? (doc.splitTextToSize(kpmAlamatText, idMaxW) as string[])
      : [''];
    h += Math.max(1, namaLines.length) * preset.idRowStep;
    h += Math.max(1, alamatLines.length) * preset.idRowStep;
    h += preset.idRowStep + 3.4 * gs;

    // Paragraf pembuka
    const pIntroLines = doc.splitTextToSize(pIntro, PRINTABLE_WIDTH_MM) as string[];
    h += pIntroLines.length * bodyStep + 5.2 * gs;

    // Tabel Rincian Barang
    const rows = buildTableRowsForPreset(preset);
    const tableH = estimateSinglePageTableHeight(
      doc,
      headRow,
      rows,
      colWidths,
      preset.tableHeadFontSize,
      preset.tableBodyFontSize,
      preset.cellPadY,
      preset.cellPadX,
      preset.minCellHeight
    );
    h += tableH + 7.2 * gs;

    // Kalimat lead 4 poin
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(preset.bodyFontSize);
    const pWillLines = doc.splitTextToSize(pWill, PRINTABLE_WIDTH_MM) as string[];
    h += pWillLines.length * bodyStep + 1.4 * gs;

    // 4 poin pernyataan
    for (const pt of statementPoints) {
      const ptLines = doc.splitTextToSize(pt, pointMaxW) as string[];
      h += ptLines.length * bodyStep + 0.8 * gs;
    }
    h += 2.6 * gs;

    // Paragraf Penutup
    const pCloseLines = doc.splitTextToSize(pClose, PRINTABLE_WIDTH_MM) as string[];
    h += pCloseLines.length * bodyStep;

    // Blok Tanggal & Tanda Tangan mengikuti baris akhir
    const sigMetrics = getSptjmSigMetrics(preset);
    h += sigMetrics.sigGap + sigMetrics.totalSigH;
    return h;
  };

  const { preset } = resolveAutoFitPreset(measureSptjmTotalHeight, totalAvailableH);
  const gs = preset.gapScale;
  const bodyStep = preset.bodyFontSize * PT_TO_MM * preset.lineHeightFactor;
  const sigMetrics = getSptjmSigMetrics(preset);

  let cursorY = middleStartBaseY;

  // Judul Resmi (persis contoh PDF: bold uppercase tanpa garis bawah & tanpa nomor surat)
  const titleText = 'SURAT PERNYATAAN TANGGUNG JAWAB MUTLAK (SPTJM)';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(preset.titleFontSize);
  doc.setTextColor(15, 23, 42);
  doc.text(titleText, centerX, cursorY, { align: 'center' });
  cursorY += 8.0 * gs;

  // Identitas Yang Membuat Pernyataan (KPM)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(preset.bodyFontSize);
  doc.text('Saya yang bertanda tangan dibawah ini :', left, cursorY);
  cursorY += 5.8 * gs;

  doc.text('Nama', idLabelX, cursorY);
  doc.text(':', idColonX, cursorY);
  const namaLines = doc.splitTextToSize(kpmFullName, idMaxW) as string[];
  doc.text(namaLines, idValX, cursorY);
  cursorY += Math.max(1, namaLines.length) * preset.idRowStep;

  doc.text('Alamat', idLabelX, cursorY);
  doc.text(':', idColonX, cursorY);
  const alamatLines = kpmAlamatText
    ? (doc.splitTextToSize(kpmAlamatText, idMaxW) as string[])
    : [];
  if (alamatLines.length > 0) {
    doc.text(alamatLines, idValX, cursorY);
  }
  cursorY += Math.max(1, alamatLines.length) * preset.idRowStep;

  doc.text('No. Bantuan', idLabelX, cursorY);
  doc.text(':', idColonX, cursorY);
  doc.text(noBantuanStr, idValX, cursorY);
  cursorY += preset.idRowStep + 3.4 * gs;

  // Paragraf Permohonan & Realisasi Barang
  const pIntroLines = doc.splitTextToSize(pIntro, PRINTABLE_WIDTH_MM) as string[];
  doc.text(pIntro, left, cursorY, {
    maxWidth: PRINTABLE_WIDTH_MM,
    align: 'justify',
    lineHeightFactor: preset.lineHeightFactor,
  });
  cursorY += pIntroLines.length * bodyStep + 5.2 * gs;

  // Tabel Rincian Barang
  const tableRows = buildTableRowsForPreset(preset);
  autoTable(doc, {
    startY: cursorY,
    margin: {
      top: F4_PDF_MARGINS.top,
      right: F4_PDF_MARGINS.right,
      bottom: 2,
      left: F4_PDF_MARGINS.left,
    },
    tableWidth: PRINTABLE_WIDTH_MM,
    pageBreak: 'avoid',
    rowPageBreak: 'avoid',
    head: [headRow],
    body: tableRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: preset.tableBodyFontSize,
      minCellHeight: preset.minCellHeight,
      textColor: [15, 23, 42],
      lineColor: [30, 41, 59],
      lineWidth: 0.25,
      valign: 'middle',
      cellPadding: {
        top: preset.cellPadY,
        right: preset.cellPadX,
        bottom: preset.cellPadY,
        left: preset.cellPadX,
      },
    },
    headStyles: {
      fillColor: [255, 255, 255],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: preset.tableHeadFontSize,
      halign: 'center',
      lineColor: [30, 41, 59],
      lineWidth: 0.28,
    },
    columnStyles: {
      0: { cellWidth: colWidths[0], halign: 'center' },
      1: { cellWidth: colWidths[1], halign: 'left' },
      2: { cellWidth: colWidths[2], halign: 'center' },
      3: { cellWidth: colWidths[3], halign: 'center' },
      4: { cellWidth: colWidths[4], halign: 'center' },
    },
  });

  cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 30) + 7.2 * gs;

  // Pernyataan 4 poin bernomor
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(preset.bodyFontSize);
  doc.setTextColor(15, 23, 42);
  const pWillLines = doc.splitTextToSize(pWill, PRINTABLE_WIDTH_MM) as string[];
  doc.text(pWill, left, cursorY, {
    maxWidth: PRINTABLE_WIDTH_MM,
    align: 'justify',
    lineHeightFactor: preset.lineHeightFactor,
  });
  cursorY += pWillLines.length * bodyStep + 1.4 * gs;

  statementPoints.forEach((pt, idx) => {
    doc.text(`${idx + 1}.`, numColX, cursorY);
    const ptLines = doc.splitTextToSize(pt, pointMaxW) as string[];
    doc.text(pt, pointTextX, cursorY, {
      maxWidth: pointMaxW,
      align: 'justify',
      lineHeightFactor: preset.lineHeightFactor,
    });
    cursorY += ptLines.length * bodyStep + 0.8 * gs;
  });
  cursorY += 2.6 * gs;

  // Paragraf Penutup
  const pCloseLines = doc.splitTextToSize(pClose, PRINTABLE_WIDTH_MM) as string[];
  const maxCloseY =
    bottomEdgeY - sigMetrics.totalSigH - sigMetrics.sigGap - pCloseLines.length * bodyStep;
  const closeY = Math.min(cursorY, Math.max(middleStartBaseY + 30, maxCloseY));

  doc.text(pClose, left, closeY, {
    maxWidth: PRINTABLE_WIDTH_MM,
    align: 'justify',
    lineHeightFactor: preset.lineHeightFactor,
  });

  // 2. BLOK TANGGAL & TANDA TANGAN 2 KOLOM MENGIKUTI BARIS AKHIR
  const pCloseEndY = closeY + pCloseLines.length * bodyStep;
  const mengetahuiY = Math.min(
    pCloseEndY + sigMetrics.sigGap,
    bottomEdgeY - sigMetrics.totalSigH
  );
  const jabTopY = mengetahuiY + sigMetrics.mengetahuiRowH;
  const nameY = jabTopY + sigMetrics.jabH + sigMetrics.signingSpaceH;
  const nipY = nameY + sigMetrics.nipOffset;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.4);
  doc.setTextColor(15, 23, 42);
  doc.text('MENGETAHUI', leftSigX, mengetahuiY, { align: 'center' });
  doc.text(`${tempat}, ${tanggalText}`, rightSigX, mengetahuiY, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.text(leftJabLines, leftSigX, jabTopY, { align: 'center' });
  doc.text('Yang Menyatakan,', rightSigX, jabTopY, { align: 'center' });

  // Kiri: Pejabat (bold) + NIP & Kanan: Nama KPM, dengan garis tanda tangan simetris sejajar
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.4);
  const pejabatW = doc.getTextWidth(pejabatNama);
  doc.text(pejabatNama, leftSigX, nameY, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.4);
  const kpmW = doc.getTextWidth(kpmFullName);
  doc.text(kpmFullName, rightSigX, nameY, { align: 'center' });

  const sharedSptjmLineW = Math.max(
    46,
    Math.min(sigColMaxW * 0.9, Math.max(pejabatW, kpmW) + 12)
  );
  const sigLineY = nameY + 1.0;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.32);
  doc.line(
    leftSigX - sharedSptjmLineW / 2,
    sigLineY,
    leftSigX + sharedSptjmLineW / 2,
    sigLineY
  );
  doc.line(
    rightSigX - sharedSptjmLineW / 2,
    sigLineY,
    rightSigX + sharedSptjmLineW / 2,
    sigLineY
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  if (pejabatNipLine) {
    doc.text(pejabatNipLine, leftSigX, nipY, { align: 'center' });
  }
}

export interface ExportKpmBastPdfOptions {
  record: KpmRecord;
  allRecords?: KpmRecord[];
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  wilayahList?: WilayahKabKota[];
  proposalSlotMap?: ProposalSlotMap;
  schedules?: ScheduleEventItem[];
  scheduleBooks?: ScheduleBook[];
  scheduleBookMap?: Record<string, string>;
  reportTemplate?: ReportTemplateConfig;
  bastConfig?: BastTemplateConfig;
  proposalBastMap?: ProposalBastMap;
  useProposalBastMap?: boolean;
}

export async function exportKpmBastToPdf({
  record,
  allRecords,
  proposals,
  items,
  wilayahList = INITIAL_WILAYAH_LIST,
  proposalSlotMap = {},
  schedules = [],
  scheduleBooks,
  scheduleBookMap = {},
  reportTemplate,
  bastConfig = DEFAULT_BAST_TEMPLATE,
  proposalBastMap,
  useProposalBastMap = false,
}: ExportKpmBastPdfOptions): Promise<{ savedFileName: string; openedNative: boolean }> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [F4_PAPER_WIDTH_MM, F4_PAPER_HEIGHT_MM],
    compress: true,
  }) as AutoTableDoc;

  const matchedProp =
    (record.proposalId ? proposals.find((p) => p.id === record.proposalId) : undefined) ??
    proposals.find((p) => p.namaProposal === record.proposal && p.tahun === record.tahun) ??
    proposals.find((p) => p.namaProposal === record.proposal);

  const bastSchedule = resolveBastScheduleForProposal(
    matchedProp?.namaProposal || record.proposal,
    matchedProp?.tahun || record.tahun,
    schedules,
    scheduleBooks,
    scheduleBookMap
  );
  const effectiveConfig = applyBastScheduleDateToBastConfig(
    resolveEffectiveBastConfig(
      bastConfig,
      useProposalBastMap ? proposalBastMap : undefined,
      matchedProp?.id,
      reportTemplate,
      matchedProp?.tahun || record.tahun
    ),
    bastSchedule
  );

  const logoUrl = (effectiveConfig.kopLogoDataUrl || '').trim() || DEFAULT_KOP_LOGO_URL;
  const loadedKopLogo = logoUrl ? await loadSingleImageForPdf(logoUrl) : null;
  const sigDoc =
    record.bast?.signatureDoc ||
    (record.documents.lainnya || []).find((d) =>
      (d.fileName || '').toUpperCase().startsWith('BAST-TTD-')
    );
  const loadedSig = await resolveKpmPortraitForPdf(sigDoc);

  renderSingleBastPage(doc, {
    record,
    allRecords: allRecords && allRecords.length > 0 ? allRecords : [record],
    proposals,
    items,
    wilayahList,
    proposalSlotMap,
    bastConfig: effectiveConfig,
    loadedKopLogo,
    loadedSig,
  });

  const safeName = `BAST_${record.tahun || 'KPM'}_${record.nama}_${record.registerCode || 'kpm'}`;
  return saveOrOpenPdfDocument(doc, safeName);
}

export interface ExportKpmSptjmPdfOptions {
  record: KpmRecord;
  allRecords?: KpmRecord[];
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  wilayahList?: WilayahKabKota[];
  proposalSlotMap?: ProposalSlotMap;
  schedules?: ScheduleEventItem[];
  scheduleBooks?: ScheduleBook[];
  scheduleBookMap?: Record<string, string>;
  reportTemplate?: ReportTemplateConfig;
  bastConfig?: BastTemplateConfig;
  sptjmConfig?: SptjmTemplateConfig;
}

export async function exportKpmSptjmToPdf({
  record,
  allRecords,
  proposals,
  items,
  wilayahList = INITIAL_WILAYAH_LIST,
  proposalSlotMap = {},
  schedules = [],
  scheduleBooks,
  scheduleBookMap = {},
  reportTemplate,
  bastConfig = DEFAULT_BAST_TEMPLATE,
  sptjmConfig = DEFAULT_SPTJM_TEMPLATE,
}: ExportKpmSptjmPdfOptions): Promise<{ savedFileName: string; openedNative: boolean }> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [F4_PAPER_WIDTH_MM, F4_PAPER_HEIGHT_MM],
    compress: true,
  }) as AutoTableDoc;

  const kopConfig = resolveEffectiveBastConfig(bastConfig, undefined, undefined, reportTemplate);
  const effectiveSptjm = resolveEffectiveSptjmConfigForRecord(
    sptjmConfig,
    record,
    proposals,
    schedules,
    scheduleBooks,
    scheduleBookMap
  );
  const logoUrl = (kopConfig.kopLogoDataUrl || '').trim() || DEFAULT_KOP_LOGO_URL;
  const loadedKopLogo = logoUrl ? await loadSingleImageForPdf(logoUrl) : null;

  renderSingleSptjmPage(doc, {
    record,
    allRecords: allRecords && allRecords.length > 0 ? allRecords : [record],
    proposals,
    items,
    wilayahList,
    proposalSlotMap,
    kopConfig,
    sptjmConfig: effectiveSptjm,
    loadedKopLogo,
  });

  const safeName = `SPTJM_${record.tahun || 'KPM'}_${record.nama}_${record.registerCode || 'kpm'}`;
  return saveOrOpenPdfDocument(doc, safeName);
}

export interface ExportKpmBastBulkPdfOptions {
  records: KpmRecord[];
  allRecords?: KpmRecord[];
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  wilayahList?: WilayahKabKota[];
  proposalSlotMap?: ProposalSlotMap;
  schedules?: ScheduleEventItem[];
  scheduleBooks?: ScheduleBook[];
  scheduleBookMap?: Record<string, string>;
  reportTemplate?: ReportTemplateConfig;
  bastConfig?: BastTemplateConfig;
  proposalBastMap?: ProposalBastMap;
  fileName?: string;
}

export async function exportKpmBastBulkToPdf({
  records,
  allRecords,
  proposals,
  items,
  wilayahList = INITIAL_WILAYAH_LIST,
  proposalSlotMap = {},
  schedules = [],
  scheduleBooks,
  scheduleBookMap = {},
  reportTemplate,
  bastConfig = DEFAULT_BAST_TEMPLATE,
  proposalBastMap,
  fileName,
}: ExportKpmBastBulkPdfOptions): Promise<{ savedFileName: string; openedNative: boolean; count: number }> {
  if (records.length === 0) {
    throw new Error('Tidak ada data KPM yang memenuhi filter untuk dicetak BAST.');
  }

  const pool = allRecords && allRecords.length > 0 ? allRecords : records;
  const sortedRecords = [...records].sort((a, b) => {
    const yearCmp = (a.tahun || '').localeCompare(b.tahun || '');
    if (yearCmp !== 0) return yearCmp;
    const propCmp = (a.proposal || '').localeCompare(b.proposal || '', 'id');
    if (propCmp !== 0) return propCmp;
    const slotA =
      getKpmSlotNumberInProposal(a, pool, proposals, items, wilayahList, proposalSlotMap) ??
      getAbsenSeq(a.registerCode);
    const slotB =
      getKpmSlotNumberInProposal(b, pool, proposals, items, wilayahList, proposalSlotMap) ??
      getAbsenSeq(b.registerCode);
    if (slotA !== slotB) return slotA - slotB;
    return a.nama.localeCompare(b.nama, 'id');
  });

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [F4_PAPER_WIDTH_MM, F4_PAPER_HEIGHT_MM],
    compress: true,
  }) as AutoTableDoc;

  const kopLogoCache = new Map<string, LoadedPdfImage | null>();
  const getCachedKopLogo = async (url: string): Promise<LoadedPdfImage | null> => {
    if (kopLogoCache.has(url)) return kopLogoCache.get(url) ?? null;
    const loaded = url ? await loadSingleImageForPdf(url) : null;
    kopLogoCache.set(url, loaded);
    return loaded;
  };

  for (let i = 0; i < sortedRecords.length; i += 1) {
    const rec = sortedRecords[i];
    if (i > 0) {
      doc.addPage([F4_PAPER_WIDTH_MM, F4_PAPER_HEIGHT_MM], 'portrait');
    }
    const matchedProp =
      (rec.proposalId ? proposals.find((p) => p.id === rec.proposalId) : undefined) ??
      proposals.find((p) => p.namaProposal === rec.proposal && p.tahun === rec.tahun) ??
      proposals.find((p) => p.namaProposal === rec.proposal);

    const bastSchedule = resolveBastScheduleForProposal(
      matchedProp?.namaProposal || rec.proposal,
      matchedProp?.tahun || rec.tahun,
      schedules,
      scheduleBooks,
      scheduleBookMap
    );
    const effectiveConfig = applyBastScheduleDateToBastConfig(
      resolveEffectiveBastConfig(
        bastConfig,
        proposalBastMap,
        matchedProp?.id,
        reportTemplate,
        matchedProp?.tahun || rec.tahun
      ),
      bastSchedule
    );
    const logoUrl = (effectiveConfig.kopLogoDataUrl || '').trim() || DEFAULT_KOP_LOGO_URL;
    const loadedKopLogo = await getCachedKopLogo(logoUrl);

    const sigDoc =
      rec.bast?.signatureDoc ||
      (rec.documents.lainnya || []).find((d) =>
        (d.fileName || '').toUpperCase().startsWith('BAST-TTD-')
      );
    const loadedSig = await resolveKpmPortraitForPdf(sigDoc);

    renderSingleBastPage(doc, {
      record: rec,
      allRecords: pool,
      proposals,
      items,
      wilayahList,
      proposalSlotMap,
      bastConfig: effectiveConfig,
      loadedKopLogo,
      loadedSig,
    });
  }

  const resolvedName = fileName || `BAST_Bulk_${sortedRecords.length}_KPM`;
  const res = await saveOrOpenPdfDocument(doc, resolvedName);
  return { ...res, count: sortedRecords.length };
}

export interface ExportKpmSptjmBulkPdfOptions {
  records: KpmRecord[];
  allRecords?: KpmRecord[];
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  wilayahList?: WilayahKabKota[];
  proposalSlotMap?: ProposalSlotMap;
  schedules?: ScheduleEventItem[];
  scheduleBooks?: ScheduleBook[];
  scheduleBookMap?: Record<string, string>;
  reportTemplate?: ReportTemplateConfig;
  bastConfig?: BastTemplateConfig;
  sptjmConfig?: SptjmTemplateConfig;
  fileName?: string;
}

export async function exportKpmSptjmBulkToPdf({
  records,
  allRecords,
  proposals,
  items,
  wilayahList = INITIAL_WILAYAH_LIST,
  proposalSlotMap = {},
  schedules = [],
  scheduleBooks,
  scheduleBookMap = {},
  reportTemplate,
  bastConfig = DEFAULT_BAST_TEMPLATE,
  sptjmConfig = DEFAULT_SPTJM_TEMPLATE,
  fileName,
}: ExportKpmSptjmBulkPdfOptions): Promise<{ savedFileName: string; openedNative: boolean; count: number }> {
  if (records.length === 0) {
    throw new Error('Tidak ada data KPM yang memenuhi filter untuk dicetak SPTJM.');
  }

  const pool = allRecords && allRecords.length > 0 ? allRecords : records;
  const sortedRecords = [...records].sort((a, b) => {
    const yearCmp = (a.tahun || '').localeCompare(b.tahun || '');
    if (yearCmp !== 0) return yearCmp;
    const propCmp = (a.proposal || '').localeCompare(b.proposal || '', 'id');
    if (propCmp !== 0) return propCmp;
    const slotA =
      getKpmSlotNumberInProposal(a, pool, proposals, items, wilayahList, proposalSlotMap) ??
      getAbsenSeq(a.registerCode);
    const slotB =
      getKpmSlotNumberInProposal(b, pool, proposals, items, wilayahList, proposalSlotMap) ??
      getAbsenSeq(b.registerCode);
    if (slotA !== slotB) return slotA - slotB;
    return a.nama.localeCompare(b.nama, 'id');
  });

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [F4_PAPER_WIDTH_MM, F4_PAPER_HEIGHT_MM],
    compress: true,
  }) as AutoTableDoc;

  const kopConfig = resolveEffectiveBastConfig(bastConfig, undefined, undefined, reportTemplate);
  const logoUrl = (kopConfig.kopLogoDataUrl || '').trim() || DEFAULT_KOP_LOGO_URL;
  const loadedKopLogo = logoUrl ? await loadSingleImageForPdf(logoUrl) : null;

  for (let i = 0; i < sortedRecords.length; i += 1) {
    const rec = sortedRecords[i];
    if (i > 0) {
      doc.addPage([F4_PAPER_WIDTH_MM, F4_PAPER_HEIGHT_MM], 'portrait');
    }
    const effectiveSptjm = resolveEffectiveSptjmConfigForRecord(
      sptjmConfig,
      rec,
      proposals,
      schedules,
      scheduleBooks,
      scheduleBookMap
    );
    renderSingleSptjmPage(doc, {
      record: rec,
      allRecords: pool,
      proposals,
      items,
      wilayahList,
      proposalSlotMap,
      kopConfig,
      sptjmConfig: effectiveSptjm,
      loadedKopLogo,
    });
  }

  const resolvedName = fileName || `SPTJM_Bulk_${sortedRecords.length}_KPM`;
  const res = await saveOrOpenPdfDocument(doc, resolvedName);
  return { ...res, count: sortedRecords.length };
}

export interface SubItemRecapPdfOptions {
  records: KpmRecord[];
  items: ItemBantuan[];
  selectedYear: string;
  proposalTypeFilter?: 'all' | ProposalTipe;
  reportTemplate?: ReportTemplateConfig;
  fileName?: string;
}

export async function exportSubItemRecapToPdf({
  records,
  items,
  selectedYear,
  proposalTypeFilter = 'all',
  reportTemplate,
  fileName,
}: SubItemRecapPdfOptions): Promise<{ savedFileName: string; openedNative: boolean }> {
  const scopedRecords = records.filter(
    (rec) => rec.validasi === 'accepted' && (selectedYear === 'all' || rec.tahun === selectedYear)
  );

  const overallRecap = computeSubItemRecap(scopedRecords, items);
  const yearLabel = selectedYear === 'all' ? 'Semua Tahun' : selectedYear || 'Tanpa Tahun';

  // Kelompokkan per kode item utama
  const byItemCode = new Map<string, KpmRecord[]>();
  for (const rec of scopedRecords) {
    const code = (rec.item || '').trim() || 'TANPA-ITEM';
    const arr = byItemCode.get(code) ?? [];
    arr.push(rec);
    byItemCode.set(code, arr);
  }

  const sortedItemCodes = Array.from(byItemCode.keys()).sort((a, b) => {
    const rankA = getItemHierarchyRank(a, selectedYear, items);
    const rankB = getItemHierarchyRank(b, selectedYear, items);
    if (rankA !== rankB) return rankA - rankB;
    return a.localeCompare(b, 'id');
  });

  const itemSummaryEntries = sortedItemCodes.map((code) => {
    const itemRecs = byItemCode.get(code) ?? [];
    const refYear = selectedYear !== 'all' ? selectedYear : itemRecs[0]?.tahun || '';
    const pkg = resolvePackageForKpm(items, refYear, code);
    const itemRecap = computeSubItemRecap(itemRecs, items);
    const completeKpm = itemRecap.kpmRows.filter((r) => r.debtStatus === 'complete').length;
    const totalKpm = itemRecs.length;
    const pendingKpm = totalKpm - completeKpm;

    // Urutkan sub-item sesuai urutan katalog item jika tersedia
    const catalogOrder = new Map<string, number>();
    pkg.subItems.forEach((subName, idx) => {
      catalogOrder.set(normalizeSubItemKey(subName), idx);
    });
    const sortedSubAggregates = [...itemRecap.aggregates].sort((a, b) => {
      const ordA = catalogOrder.get(normalizeSubItemKey(a.key || a.name)) ?? 9999;
      const ordB = catalogOrder.get(normalizeSubItemKey(b.key || b.name)) ?? 9999;
      if (ordA !== ordB) return ordA - ordB;
      return a.name.localeCompare(b.name, 'id');
    });

    return {
      code,
      name: pkg.name && pkg.name !== code ? pkg.name : code,
      subItemCount: pkg.subItems.length,
      totalKpm,
      completeKpm,
      pendingKpm,
      totalUnits: itemRecap.totalUnits,
      totalDelivered: itemRecap.totalDelivered,
      totalPending: itemRecap.totalPending,
      subAggregates: sortedSubAggregates,
    };
  });

  const totalPackages = overallRecap.kpmRows.length;
  const deliveredPackages = overallRecap.kpmRows.filter((r) => r.debtStatus === 'complete').length;
  const pendingPackages = totalPackages - deliveredPackages;
  const pctPackages = totalPackages > 0 ? Math.round((deliveredPackages / totalPackages) * 100) : 0;
  const pctUnits =
    overallRecap.totalUnits > 0
      ? Math.round((overallRecap.totalDelivered / overallRecap.totalUnits) * 100)
      : 0;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [F4_PAPER_WIDTH_MM, F4_PAPER_HEIGHT_MM],
    compress: true,
  }) as AutoTableDoc;

  let cursorY = F4_PDF_MARGINS.top;
  const centerX = F4_PDF_MARGINS.left + PRINTABLE_WIDTH_MM / 2;

  if (reportTemplate?.enabled) {
    if (reportTemplate.orgHeaderLine1?.trim()) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(15, 23, 42);
      doc.text(reportTemplate.orgHeaderLine1.trim().toUpperCase(), centerX, cursorY + 4.5, {
        align: 'center',
      });
      cursorY += 5.2;
    }
    if (reportTemplate.orgHeaderLine2?.trim()) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 118, 110);
      doc.text(reportTemplate.orgHeaderLine2.trim(), centerX, cursorY + 4, { align: 'center' });
      cursorY += 4.8;
    }
    if (reportTemplate.orgAddress?.trim()) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(71, 85, 105);
      doc.text(reportTemplate.orgAddress.trim(), centerX, cursorY + 3.5, { align: 'center' });
      cursorY += 4.5;
    }
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.5);
    doc.line(F4_PDF_MARGINS.left, cursorY + 1, F4_PAPER_WIDTH_MM - F4_PDF_MARGINS.right, cursorY + 1);
    doc.setLineWidth(0.2);
    doc.line(
      F4_PDF_MARGINS.left,
      cursorY + 2.1,
      F4_PAPER_WIDTH_MM - F4_PDF_MARGINS.right,
      cursorY + 2.1
    );
    cursorY += 6;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(15, 23, 42);
  doc.text('REKAPITULASI ITEM & SUB-ITEM BANTUAN', F4_PDF_MARGINS.left, cursorY + 4);

  const tipeSubtitlePart =
    proposalTypeFilter === 'all' ? 'Semua Tipe Proposal' : `Proposal ${proposalTypeFilter}`;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Tahun Anggaran: ${yearLabel}   ·   ${tipeSubtitlePart}   ·   KPM Diterima   ·   Dicetak: ${formatUploadDateTime(new Date().toISOString())}`,
    F4_PDF_MARGINS.left,
    cursorY + 9.2
  );
  cursorY += 13;

  // Ringkasan Eksekutif
  autoTable(doc, {
    startY: cursorY,
    margin: {
      top: F4_PDF_MARGINS.top,
      right: F4_PDF_MARGINS.right,
      bottom: F4_PDF_MARGINS.bottom + 8,
      left: F4_PDF_MARGINS.left,
    },
    tableWidth: PRINTABLE_WIDTH_MM,
    head: [['TOTAL PAKET KPM', 'PAKET LENGKAP', 'TOTAL UNIT SUB-ITEM', 'UNIT DITERIMA', 'UNIT BELUM']],
    body: [
      [
        `${totalPackages} Paket`,
        `${deliveredPackages} Paket (${pctPackages}%)`,
        `${overallRecap.totalUnits} Unit`,
        `${overallRecap.totalDelivered} Unit (${pctUnits}%)`,
        `${overallRecap.totalPending} Unit`,
      ],
    ],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.8,
      fontStyle: 'bold',
      halign: 'center',
      valign: 'middle',
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.22,
      cellPadding: { top: 2.2, right: 2, bottom: 2.2, left: 2 },
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontSize: 7.8,
      fontStyle: 'bold',
    },
  });

  cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 18) + 6;

  // Bagian 1: Rekapitulasi per Paket Item
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('1. Rekapitulasi Paket Item Utama', F4_PDF_MARGINS.left, cursorY);
  cursorY += 2.5;

  const itemTableBody: (string | number)[][] = itemSummaryEntries.map((row, idx) => [
    String(idx + 1).padStart(2, '0'),
    row.code,
    row.name,
    row.subItemCount,
    row.totalKpm,
    row.completeKpm,
    row.pendingKpm,
  ]);

  if (itemSummaryEntries.length > 0) {
    itemTableBody.push([
      '',
      'TOTAL',
      `${itemSummaryEntries.length} Jenis Item`,
      itemSummaryEntries.reduce((s, r) => s + r.subItemCount, 0),
      totalPackages,
      deliveredPackages,
      pendingPackages,
    ]);
  } else {
    itemTableBody.push(['-', '-', 'Belum ada data item diterima pada tahun ini', 0, 0, 0, 0]);
  }

  autoTable(doc, {
    startY: cursorY,
    margin: {
      top: F4_PDF_MARGINS.top,
      right: F4_PDF_MARGINS.right,
      bottom: F4_PDF_MARGINS.bottom + 8,
      left: F4_PDF_MARGINS.left,
    },
    tableWidth: PRINTABLE_WIDTH_MM,
    head: [['NO', 'KODE', 'NAMA PAKET ITEM', 'SUB-ITEM', 'TOTAL PAKET', 'LENGKAP', 'BELUM']],
    body: itemTableBody,
    theme: 'grid',
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    styles: {
      font: 'helvetica',
      fontSize: 8.4,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.22,
      valign: 'middle',
      cellPadding: { top: 2, right: 2.2, bottom: 2, left: 2.2 },
    },
    headStyles: {
      fillColor: [15, 118, 110],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 11, halign: 'center' },
      1: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
      2: { cellWidth: PRINTABLE_WIDTH_MM - 109, halign: 'left' },
      3: { cellWidth: 19, halign: 'center' },
      4: { cellWidth: 23, halign: 'center', fontStyle: 'bold' },
      5: { cellWidth: 19, halign: 'center' },
      6: { cellWidth: 19, halign: 'center' },
    },
    didParseCell: (data) => {
      if (
        itemSummaryEntries.length > 0 &&
        data.section === 'body' &&
        data.row.index === itemTableBody.length - 1
      ) {
        data.cell.styles.fillColor = [241, 245, 249];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 30) + 7;
  if (cursorY > F4_PAPER_HEIGHT_MM - 38) {
    doc.addPage([F4_PAPER_WIDTH_MM, F4_PAPER_HEIGHT_MM], 'portrait');
    cursorY = F4_PDF_MARGINS.top + 2;
  }

  // Bagian 2: Rincian Lengkap Sub-Item per Item
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Rincian Sub-Item per Paket Item', F4_PDF_MARGINS.left, cursorY);
  cursorY += 2.5;

  // Sub-item yang muncul di lebih dari 1 paket item digabung jadi 1 baris akumulasi di bawah
  const sharedAggregates = [...overallRecap.aggregates]
    .filter((agg) => agg.packageSources.length > 1)
    .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  const sharedSubKeySet = new Set(
    sharedAggregates.map((agg) => normalizeSubItemKey(agg.key || agg.name))
  );

  const subDetailBody: (string | number)[][] = [];
  const sharedRowIndices = new Set<number>();
  let rowCounter = 1;
  for (const itemEntry of itemSummaryEntries) {
    if (itemEntry.subAggregates.length === 0) {
      subDetailBody.push([
        String(rowCounter++).padStart(2, '0'),
        itemEntry.code,
        itemEntry.name,
        '(Belum ada sub-item terdaftar)',
        itemEntry.totalKpm,
        itemEntry.completeKpm,
        itemEntry.pendingKpm,
        itemEntry.totalKpm > 0
          ? `${Math.round((itemEntry.completeKpm / itemEntry.totalKpm) * 100)}%`
          : '0%',
      ]);
    } else {
      const uniqueSubs = itemEntry.subAggregates.filter(
        (sub) => !sharedSubKeySet.has(normalizeSubItemKey(sub.key || sub.name))
      );
      if (uniqueSubs.length === 0) {
        subDetailBody.push([
          String(rowCounter++).padStart(2, '0'),
          itemEntry.code,
          `${itemEntry.name} (${itemEntry.totalKpm} Paket)`,
          '(Seluruh sub-item digabung di akumulasi bawah)',
          '-',
          '-',
          '-',
          '-',
        ]);
      } else {
        uniqueSubs.forEach((sub, subIdx) => {
          const pct =
            sub.totalNeeded > 0 ? Math.round((sub.deliveredCount / sub.totalNeeded) * 100) : 0;
          subDetailBody.push([
            String(rowCounter++).padStart(2, '0'),
            subIdx === 0 ? itemEntry.code : '',
            subIdx === 0 ? `${itemEntry.name} (${itemEntry.totalKpm} Paket)` : '',
            sub.name,
            `${sub.totalNeeded} ${sub.satuan || 'Unit'}`,
            sub.deliveredCount,
            sub.pendingCount,
            `${pct}%`,
          ]);
        });
      }
    }
  }

  for (const shared of sharedAggregates) {
    const pct =
      shared.totalNeeded > 0 ? Math.round((shared.deliveredCount / shared.totalNeeded) * 100) : 0;
    const sourceCodes = shared.packageSources.map((s) => s.code).join(', ');
    const idx = subDetailBody.length;
    sharedRowIndices.add(idx);
    subDetailBody.push([
      String(rowCounter++).padStart(2, '0'),
      'MULTI',
      `Gabungan (${sourceCodes})`,
      shared.name,
      `${shared.totalNeeded} ${shared.satuan || 'Unit'}`,
      shared.deliveredCount,
      shared.pendingCount,
      `${pct}%`,
    ]);
  }

  if (itemSummaryEntries.length > 0) {
    subDetailBody.push([
      '',
      'TOTAL',
      'Seluruh Item & Sub-Item',
      `${overallRecap.aggregates.length} Sub-Item`,
      `${overallRecap.totalUnits} Unit`,
      overallRecap.totalDelivered,
      overallRecap.totalPending,
      `${pctUnits}%`,
    ]);
  } else {
    subDetailBody.push(['-', '-', '-', 'Belum ada rincian sub-item tersedia', 0, 0, 0, '0%']);
  }

  autoTable(doc, {
    startY: cursorY,
    margin: {
      top: F4_PDF_MARGINS.top,
      right: F4_PDF_MARGINS.right,
      bottom: F4_PDF_MARGINS.bottom + 8,
      left: F4_PDF_MARGINS.left,
    },
    tableWidth: PRINTABLE_WIDTH_MM,
    head: [['NO', 'KODE', 'PAKET ITEM', 'SUB-ITEM', 'JUMLAH', 'DITERIMA', 'BELUM', 'PROGRES']],
    body: subDetailBody,
    theme: 'grid',
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    styles: {
      font: 'helvetica',
      fontSize: 8.2,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.22,
      valign: 'middle',
      cellPadding: { top: 1.9, right: 2, bottom: 1.9, left: 2 },
    },
    headStyles: {
      fillColor: [15, 118, 110],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.8,
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 17, halign: 'center', fontStyle: 'bold' },
      2: { cellWidth: 44, halign: 'left', fontStyle: 'bold' },
      3: { cellWidth: PRINTABLE_WIDTH_MM - 142, halign: 'left' },
      4: { cellWidth: 19, halign: 'center' },
      5: { cellWidth: 18, halign: 'center' },
      6: { cellWidth: 15, halign: 'center' },
      7: { cellWidth: 19, halign: 'center' },
    },
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      if (sharedRowIndices.has(data.row.index)) {
        data.cell.styles.fillColor = [240, 253, 250];
        if (data.column.index === 1) {
          data.cell.styles.textColor = [15, 118, 110];
        }
        if (data.column.index === 3 || data.column.index === 4) {
          data.cell.styles.fontStyle = 'bold';
        }
      }
      if (
        itemSummaryEntries.length > 0 &&
        data.row.index === subDetailBody.length - 1
      ) {
        data.cell.styles.fillColor = [241, 245, 249];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  // Nomor halaman pada footer
  const totalPages = doc.getNumberOfPages();
  const footerScope =
    proposalTypeFilter === 'all' ? yearLabel : `${yearLabel} · ${proposalTypeFilter}`;
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `MASDETA · Rekapitulasi Item & Sub-Item (${footerScope})`,
      F4_PDF_MARGINS.left,
      F4_PAPER_HEIGHT_MM - 5.5
    );
    doc.text(
      `Halaman ${i} dari ${totalPages}`,
      F4_PAPER_WIDTH_MM - F4_PDF_MARGINS.right,
      F4_PAPER_HEIGHT_MM - 5.5,
      { align: 'right' }
    );
  }

  const tipeSlug = proposalTypeFilter === 'all' ? '' : `-${proposalTypeFilter.toLowerCase()}`;
  const resolvedFileName =
    fileName ||
    `masdeta-rekap-item-subitem-${selectedYear === 'all' ? 'semua-tahun' : selectedYear}${tipeSlug}`;
  return saveOrOpenPdfDocument(doc, resolvedFileName);
}

export interface ExportSchedulesPdfOptions {
  schedules: import('../types/kpm').ScheduleEventItem[];
  title?: string;
  bookLabel?: string;
  books?: ScheduleBook[];
  scheduleBookMap?: Record<string, string>;
  showBookColumn?: boolean;
  selectedYear?: string;
  fileName?: string;
  reportTemplate?: ReportTemplateConfig;
}

export async function exportSchedulesToPdf({
  schedules,
  title = 'JADWAL KEGIATAN & TARGET PROPOSAL',
  bookLabel,
  books = DEFAULT_SCHEDULE_BOOKS,
  scheduleBookMap = {},
  showBookColumn = false,
  selectedYear = 'all',
  fileName,
  reportTemplate,
}: ExportSchedulesPdfOptions): Promise<{ savedFileName: string; openedNative: boolean; count: number }> {
  const catLabelMap = SCHEDULE_CATEGORY_LABELS;

  const todayStr = getTodayLocalIsoDate();
  const sorted = [...schedules].sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    const dateCmp = (a.targetDate || '').localeCompare(b.targetDate || '');
    if (dateCmp !== 0) return dateCmp;
    return (a.targetTime || '99:99').localeCompare(b.targetTime || '99:99');
  });

  const completedCount = sorted.filter((s) => s.completed).length;
  const overdueCount = sorted.filter((s) => !s.completed && s.targetDate < todayStr).length;
  const activeCount = sorted.length - completedCount;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [F4_PAPER_WIDTH_MM, F4_PAPER_HEIGHT_MM],
    compress: true,
  }) as AutoTableDoc;

  let cursorY = F4_PDF_MARGINS.top;
  const centerX = F4_PDF_MARGINS.left + PRINTABLE_WIDTH_MM / 2;

  if (reportTemplate?.enabled) {
    if (reportTemplate.orgHeaderLine1?.trim()) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(15, 23, 42);
      doc.text(reportTemplate.orgHeaderLine1.trim().toUpperCase(), centerX, cursorY + 4.5, {
        align: 'center',
      });
      cursorY += 5.2;
    }
    if (reportTemplate.orgHeaderLine2?.trim()) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 118, 110);
      doc.text(reportTemplate.orgHeaderLine2.trim(), centerX, cursorY + 4, { align: 'center' });
      cursorY += 4.8;
    }
    if (reportTemplate.orgAddress?.trim()) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(71, 85, 105);
      doc.text(reportTemplate.orgAddress.trim(), centerX, cursorY + 3.5, { align: 'center' });
      cursorY += 4.5;
    }
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.5);
    doc.line(F4_PDF_MARGINS.left, cursorY + 1, F4_PAPER_WIDTH_MM - F4_PDF_MARGINS.right, cursorY + 1);
    doc.setLineWidth(0.2);
    doc.line(
      F4_PDF_MARGINS.left,
      cursorY + 2.1,
      F4_PAPER_WIDTH_MM - F4_PDF_MARGINS.right,
      cursorY + 2.1
    );
    cursorY += 6;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(15, 23, 42);
  doc.text(title, F4_PDF_MARGINS.left, cursorY + 4);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(71, 85, 105);
  const yearLabel = selectedYear === 'all' ? 'Semua Tahun' : `Tahun ${selectedYear}`;
  const bookMetaPart = bookLabel ? `Buku: ${bookLabel}   ·   ` : '';
  doc.text(
    `${bookMetaPart}Cakupan: ${yearLabel}   ·   Total: ${sorted.length} Agenda   ·   Dicetak: ${formatUploadDateTime(new Date().toISOString())}`,
    F4_PDF_MARGINS.left,
    cursorY + 9.2
  );
  cursorY += 13;

  autoTable(doc, {
    startY: cursorY,
    margin: {
      top: F4_PDF_MARGINS.top,
      right: F4_PDF_MARGINS.right,
      bottom: F4_PDF_MARGINS.bottom + 8,
      left: F4_PDF_MARGINS.left,
    },
    tableWidth: PRINTABLE_WIDTH_MM,
    head: [['TOTAL AGENDA', 'AKTIF / TERJADWAL', 'MELEWATI TARGET', 'SELESAI']],
    body: [[`${sorted.length} Agenda`, `${activeCount} Agenda`, `${overdueCount} Agenda`, `${completedCount} Agenda`]],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.8,
      fontStyle: 'bold',
      halign: 'center',
      valign: 'middle',
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.22,
      cellPadding: { top: 2.2, right: 2, bottom: 2.2, left: 2 },
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontSize: 7.8,
      fontStyle: 'bold',
    },
  });

  cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 18) + 6;

  const bookMapById = new Map(books.map((b) => [b.id, b]));
  const tableHead = showBookColumn
    ? [['NO', 'BUKU / BAB', 'HARI, TANGGAL & JAM', 'KELURAHAN / PROPOSAL', 'KATEGORI', 'TAHUN', 'LOKASI', 'STATUS']]
    : [['NO', 'HARI, TANGGAL & JAM', 'KELURAHAN / PROPOSAL', 'KATEGORI / AGENDA', 'TAHUN', 'LOKASI', 'STATUS']];

  const tableBody: string[][] =
    sorted.length === 0
      ? [showBookColumn ? ['-', '-', '-', '-', '-', '-', '-', '-'] : ['-', '-', '-', '-', '-', '-', '-']]
      : sorted.map((ev, idx) => {
          const isOverdue = !ev.completed && ev.targetDate < todayStr;
          const statusText = ev.completed ? 'Selesai' : isOverdue ? 'Terlambat' : 'Terjadwal';
          const formattedDate = formatScheduleIndonesianDate(ev.targetDate, ev.targetDay);
          const dateTimeStr = ev.targetTime ? `${formattedDate}\nPukul ${ev.targetTime}` : formattedDate;
          const categoryLabel = catLabelMap[ev.category] || ev.title || ev.category;
          const proposalTitle = ev.proposalName?.trim() || 'Umum / Tanpa Proposal';
          const cleanLocation =
            (ev.location || '')
              .trim()
              .replace(/^lokasi\s*:\s*/i, '')
              .trim() || '-';
          const bId = resolveScheduleBookId(ev, scheduleBookMap, books);
          const bookObj = bookMapById.get(bId);
          const bookCell = bookObj
            ? bookObj.subtitle
              ? `${bookObj.title}\n${bookObj.subtitle}`
              : bookObj.title
            : bId;
          if (showBookColumn) {
            return [
              String(idx + 1).padStart(2, '0'),
              bookCell,
              dateTimeStr,
              proposalTitle,
              categoryLabel,
              ev.tahun || '-',
              cleanLocation,
              statusText,
            ];
          }
          return [
            String(idx + 1).padStart(2, '0'),
            dateTimeStr,
            proposalTitle,
            categoryLabel,
            ev.tahun || '-',
            cleanLocation,
            statusText,
          ];
        });

  autoTable(doc, {
    startY: cursorY,
    margin: {
      top: F4_PDF_MARGINS.top,
      right: F4_PDF_MARGINS.right,
      bottom: F4_PDF_MARGINS.bottom + 8,
      left: F4_PDF_MARGINS.left,
    },
    tableWidth: PRINTABLE_WIDTH_MM,
    head: tableHead,
    body: tableBody,
    theme: 'grid',
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    styles: {
      font: 'helvetica',
      fontSize: 8.2,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.22,
      valign: 'middle',
      cellPadding: { top: 2.1, right: 2, bottom: 2.1, left: 2 },
    },
    headStyles: {
      fillColor: [15, 118, 110],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.8,
      halign: 'center',
    },
    columnStyles: showBookColumn
      ? {
          0: { cellWidth: 8.5, halign: 'center' },
          1: { cellWidth: 24, halign: 'left' },
          2: { cellWidth: 29, halign: 'center' },
          3: { cellWidth: 34, halign: 'left', fontStyle: 'bold' },
          4: { cellWidth: 23, halign: 'left' },
          5: { cellWidth: 12, halign: 'center' },
          6: { cellWidth: PRINTABLE_WIDTH_MM - 148.5, halign: 'left' },
          7: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
        }
      : {
          0: { cellWidth: 9, halign: 'center' },
          1: { cellWidth: 31, halign: 'center' },
          2: { cellWidth: 36, halign: 'left', fontStyle: 'bold' },
          3: { cellWidth: 26, halign: 'left' },
          4: { cellWidth: 13, halign: 'center' },
          5: { cellWidth: PRINTABLE_WIDTH_MM - 133.5, halign: 'left' },
          6: { cellWidth: 18.5, halign: 'center', fontStyle: 'bold' },
        },
  });

  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `MASDETA · ${bookLabel || 'Jadwal & Target Proposal'} (${yearLabel})`,
      F4_PDF_MARGINS.left,
      F4_PAPER_HEIGHT_MM - 5.5
    );
    doc.text(
      `Halaman ${i} dari ${totalPages}`,
      F4_PAPER_WIDTH_MM - F4_PDF_MARGINS.right,
      F4_PAPER_HEIGHT_MM - 5.5,
      { align: 'right' }
    );
  }

  const bookSlug = bookLabel
    ? `-${bookLabel
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')}`
    : '';
  const resolvedFileName =
    fileName || `masdeta-jadwal${bookSlug}-${selectedYear === 'all' ? 'semua' : selectedYear}`;
  const res = await saveOrOpenPdfDocument(doc, resolvedFileName);
  return { ...res, count: sorted.length };
}



export interface ExportKpmSubItemChecklistPdfOptions {
  records: KpmRecord[];
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  wilayahList?: WilayahKabKota[];
  title: string;
  subtitle?: string;
  fileName: string;
  statusFilter?: KpmSubItemStatusFilter;
  reportTemplate?: ReportTemplateConfig;
  splitByProposal?: boolean;
  autoExcludeKelurahanWhenInProposalTitle?: boolean;
  showProposalColumn?: boolean;
  showKelurahanColumn?: boolean;
  showPengelolaColumn?: boolean;
  showKontakColumn?: boolean;
  selectedPengelolaLabel?: string;
}

interface SubItemBreakdownAggregate {
  itemCode: string;
  itemName: string;
  itemRank: number;
  subKey: string;
  subName: string;
  subOrder: number;
  satuan: string;
  kpmTotal: number;
  kpmDelivered: number;
  kpmPending: number;
  qtyTotal: number;
  qtyDelivered: number;
  qtyPending: number;
}

interface ComputedChecklistTotals {
  totalKpm: number;
  completeKpm: number;
  partialKpm: number;
  unstartedKpm: number;
  noSubItemKpm: number;
  totalSubItemUnits: number;
  deliveredSubItemUnits: number;
  pendingSubItemUnits: number;
  breakdownRows: SubItemBreakdownAggregate[];
}

function computeChecklistTotalsForRecords(
  recs: KpmRecord[],
  items: ItemBantuan[]
): ComputedChecklistTotals {
  let completeKpm = 0;
  let partialKpm = 0;
  let unstartedKpm = 0;
  let noSubItemKpm = 0;
  let totalSubItemUnits = 0;
  let deliveredSubItemUnits = 0;
  let pendingSubItemUnits = 0;

  const map = new Map<string, SubItemBreakdownAggregate>();

  for (const rec of recs) {
    const pkg = resolvePackageForKpm(items, rec.tahun, rec.item);
    const statuses = getKpmSubItemStatusList(rec, items);

    if (statuses.length === 0) {
      noSubItemKpm += 1;
      continue;
    }

    const delivCount = statuses.filter((s) => s.delivered).length;
    if (delivCount === statuses.length) {
      completeKpm += 1;
    } else if (delivCount > 0) {
      partialKpm += 1;
    } else {
      unstartedKpm += 1;
    }

    const itemCode = (pkg.code || rec.item || '-').trim() || '-';
    const itemName = pkg.name && pkg.name !== itemCode ? pkg.name : itemCode;
    const itemRank = getItemHierarchyRank(itemCode, rec.tahun, items);

    statuses.forEach((sub, subIdx) => {
      const qty = sub.volume > 0 ? sub.volume : 1;
      const satuan = sub.satuan || 'Unit';
      totalSubItemUnits += qty;
      if (sub.delivered) {
        deliveredSubItemUnits += qty;
      } else {
        pendingSubItemUnits += qty;
      }

      const aggKey = `${itemCode.toUpperCase()}::${sub.key}`;
      const existing = map.get(aggKey);
      if (existing) {
        existing.kpmTotal += 1;
        if (sub.delivered) existing.kpmDelivered += 1;
        else existing.kpmPending += 1;
        existing.qtyTotal += qty;
        if (sub.delivered) existing.qtyDelivered += qty;
        else existing.qtyPending += qty;
      } else {
        map.set(aggKey, {
          itemCode,
          itemName,
          itemRank,
          subKey: sub.key,
          subName: sub.baseName || sub.name,
          subOrder: subIdx,
          satuan,
          kpmTotal: 1,
          kpmDelivered: sub.delivered ? 1 : 0,
          kpmPending: sub.delivered ? 0 : 1,
          qtyTotal: qty,
          qtyDelivered: sub.delivered ? qty : 0,
          qtyPending: sub.delivered ? 0 : qty,
        });
      }
    });
  }

  const breakdownRows = Array.from(map.values()).sort((a, b) => {
    if (a.itemRank !== b.itemRank) return a.itemRank - b.itemRank;
    const codeCmp = a.itemCode.localeCompare(b.itemCode, 'id');
    if (codeCmp !== 0) return codeCmp;
    if (a.subOrder !== b.subOrder) return a.subOrder - b.subOrder;
    return a.subName.localeCompare(b.subName, 'id');
  });

  return {
    totalKpm: recs.length,
    completeKpm,
    partialKpm,
    unstartedKpm,
    noSubItemKpm,
    totalSubItemUnits,
    deliveredSubItemUnits,
    pendingSubItemUnits,
    breakdownRows,
  };
}

export async function exportKpmSubItemChecklistToPdf({
  records,
  proposals,
  items,
  wilayahList = INITIAL_WILAYAH_LIST,
  title,
  subtitle,
  fileName,
  statusFilter = 'all',
  reportTemplate,
  splitByProposal = false,
  autoExcludeKelurahanWhenInProposalTitle = false,
  showProposalColumn = false,
  showKelurahanColumn = false,
  showPengelolaColumn = false,
  showKontakColumn = false,
  selectedPengelolaLabel,
}: ExportKpmSubItemChecklistPdfOptions): Promise<{
  savedFileName: string;
  openedNative: boolean;
  count: number;
}> {
  if (records.length === 0) {
    throw new Error('Tidak ada data KPM yang cocok dengan filter Sub-Item saat ini.');
  }

  const sortedRecords = [...records].sort((a, b) => {
    const yearCmp = (a.tahun || '').localeCompare(b.tahun || '');
    if (yearCmp !== 0) return yearCmp;
    const propCmp = (a.proposal || '').localeCompare(b.proposal || '', 'id');
    if (propCmp !== 0) return propCmp;
    const seqCmp = getAbsenSeq(a.registerCode) - getAbsenSeq(b.registerCode);
    if (seqCmp !== 0) return seqCmp;
    const rankCmp =
      getItemHierarchyRank(a.item, a.tahun, items) - getItemHierarchyRank(b.item, b.tahun, items);
    if (rankCmp !== 0) return rankCmp;
    return a.createdAt.localeCompare(b.createdAt);
  });

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [F4_PAPER_WIDTH_MM, F4_PAPER_HEIGHT_MM],
    compress: true,
  }) as AutoTableDoc;

  const loadedReportLogo = reportTemplate?.enabled
    ? await loadSingleImageForPdf((reportTemplate.kopLogoDataUrl || '').trim() || DEFAULT_KOP_LOGO_URL)
    : null;

  const drawReportHeaderKop = (startTopY: number): number => {
    if (!reportTemplate?.enabled) return startTopY;
    const logoSpaceW = loadedReportLogo ? 16 : 0;
    if (loadedReportLogo) {
      const ratio = loadedReportLogo.width / Math.max(loadedReportLogo.height, 1);
      let drawW = 14;
      let drawH = 17.5;
      if (ratio > drawW / drawH) {
        drawH = drawW / ratio;
      } else {
        drawW = drawH * ratio;
      }
      doc.addImage(
        loadedReportLogo.dataUrl,
        loadedReportLogo.format,
        F4_PDF_MARGINS.left + (logoSpaceW - drawW) / 2,
        startTopY + Math.max(0, (17.5 - drawH) / 2),
        drawW,
        drawH
      );
    }

    const centerX = F4_PDF_MARGINS.left + logoSpaceW + (PRINTABLE_WIDTH_MM - logoSpaceW) / 2;
    let textBottomY = startTopY;
    if (reportTemplate.orgHeaderLine1?.trim()) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text(reportTemplate.orgHeaderLine1.trim().toUpperCase(), centerX, textBottomY + 4.5, {
        align: 'center',
      });
      textBottomY += 5.5;
    }
    if (reportTemplate.orgHeaderLine2?.trim()) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 118, 110);
      doc.text(reportTemplate.orgHeaderLine2.trim(), centerX, textBottomY + 4, { align: 'center' });
      textBottomY += 5;
    }
    if (reportTemplate.orgAddress?.trim()) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      doc.text(reportTemplate.orgAddress.trim(), centerX, textBottomY + 3.5, { align: 'center' });
      textBottomY += 5;
    }
    const headerEnd = Math.max(textBottomY, loadedReportLogo ? startTopY + 18 : textBottomY);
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
    return headerEnd + 5;
  };

  const drawSignatoryIfEnabled = (afterY: number) => {
    if (
      !reportTemplate?.enabled ||
      (!reportTemplate.signatoryName?.trim() && !reportTemplate.signatoryTitle?.trim())
    ) {
      return;
    }
    let sigY = afterY + 10;
    if (sigY + 34 > F4_PAPER_HEIGHT_MM - F4_PDF_MARGINS.bottom - 5) {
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
      doc.text(reportTemplate.signatoryTitle.trim(), sigX, sigY + 4.8, { align: 'center' });
    }
    if (reportTemplate.signatoryName?.trim()) {
      doc.setFont('helvetica', 'bold');
      doc.text(reportTemplate.signatoryName.trim(), sigX, sigY + 23, { align: 'center' });
    }
    if (reportTemplate.signatoryNip?.trim()) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.text(`NIP. ${reportTemplate.signatoryNip.trim()}`, sigX, sigY + 27.5, { align: 'center' });
    }
  };

  const renderTotalsRecapBlock = ({
    totals,
    heading,
    startY,
  }: {
    totals: ComputedChecklistTotals;
    heading: string;
    startY: number;
  }): number => {
    let cursorY = startY;
    if (cursorY + 46 > F4_PAPER_HEIGHT_MM - F4_PDF_MARGINS.bottom - 6) {
      doc.addPage([F4_PAPER_WIDTH_MM, F4_PAPER_HEIGHT_MM], 'portrait');
      cursorY = F4_PDF_MARGINS.top + 2;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.8);
    doc.setTextColor(15, 23, 42);
    doc.text(heading, F4_PDF_MARGINS.left, cursorY);
    cursorY += 2.6;

    const incompleteKpmCount = totals.partialKpm + totals.unstartedKpm;
    const pctDelivered =
      totals.totalSubItemUnits > 0
        ? Math.round((totals.deliveredSubItemUnits / totals.totalSubItemUnits) * 100)
        : 0;

    // 1. Ringkasan KPM & Total Unit Sub-Item
    autoTable(doc, {
      startY: cursorY,
      margin: {
        top: F4_PDF_MARGINS.top,
        right: F4_PDF_MARGINS.right,
        bottom: F4_PDF_MARGINS.bottom + 7,
        left: F4_PDF_MARGINS.left,
      },
      tableWidth: PRINTABLE_WIDTH_MM,
      rowPageBreak: 'avoid',
      head: [
        [
          'TOTAL KPM',
          'KPM LENGKAP',
          'KPM BELUM LENGKAP',
          'TOTAL SUB-ITEM',
          'SUDAH DITERIMA',
          'BELUM DITERIMA',
        ],
      ],
      body: [
        [
          `${totals.totalKpm} KPM`,
          `${totals.completeKpm} KPM`,
          `${incompleteKpmCount} KPM`,
          `${totals.totalSubItemUnits} Unit`,
          `${totals.deliveredSubItemUnits} Unit (${pctDelivered}%)`,
          `${totals.pendingSubItemUnits} Unit`,
        ],
      ],
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8.2,
        fontStyle: 'bold',
        halign: 'center',
        valign: 'middle',
        textColor: [15, 23, 42],
        lineColor: [148, 163, 184],
        lineWidth: 0.24,
        cellPadding: { top: 2.0, right: 1.5, bottom: 2.0, left: 1.5 },
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontSize: 7.2,
        fontStyle: 'bold',
      },
      didParseCell: (data) => {
        if (data.section === 'body') {
          if (data.column.index === 1 || data.column.index === 4) {
            data.cell.styles.textColor = [15, 118, 110];
          } else if (data.column.index === 2 || data.column.index === 5) {
            data.cell.styles.textColor =
              (data.column.index === 2 ? incompleteKpmCount : totals.pendingSubItemUnits) > 0
                ? [190, 18, 60]
                : [15, 118, 110];
          }
        }
      },
    });

    cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 14) + 3.5;

    // 2. Listing Total Rekap Per Sub-Item (Sudah vs Belum)
    const breakdownBody: (string | number)[][] = totals.breakdownRows.map((row, idx) => [
      String(idx + 1).padStart(2, '0'),
      row.itemCode,
      row.subName,
      `${row.qtyTotal} ${row.satuan}`,
      `${row.qtyDelivered} ${row.satuan} (${row.kpmDelivered} KPM)`,
      `${row.qtyPending} ${row.satuan} (${row.kpmPending} KPM)`,
    ]);

    if (totals.breakdownRows.length > 0) {
      breakdownBody.push([
        '',
        'TOTAL',
        `Seluruh Sub-Item (${totals.breakdownRows.length} jenis)`,
        `${totals.totalSubItemUnits} Unit`,
        `${totals.deliveredSubItemUnits} Unit`,
        `${totals.pendingSubItemUnits} Unit`,
      ]);
    } else {
      breakdownBody.push(['-', '-', 'Belum ada rincian sub-item terdaftar', '-', '-', '-']);
    }

    autoTable(doc, {
      startY: cursorY,
      margin: {
        top: F4_PDF_MARGINS.top,
        right: F4_PDF_MARGINS.right,
        bottom: F4_PDF_MARGINS.bottom + 7,
        left: F4_PDF_MARGINS.left,
      },
      tableWidth: PRINTABLE_WIDTH_MM,
      head: [
        [
          'NO',
          'ITEM',
          'NAMA SUB-ITEM',
          'TOTAL KEBUTUHAN',
          'TOTAL SUDAH DITERIMA',
          'TOTAL BELUM DITERIMA',
        ],
      ],
      body: breakdownBody,
      theme: 'grid',
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      styles: {
        font: 'helvetica',
        fontSize: 8.0,
        textColor: [15, 23, 42],
        lineColor: [148, 163, 184],
        lineWidth: 0.22,
        valign: 'middle',
        cellPadding: { top: 1.7, right: 2, bottom: 1.7, left: 2 },
      },
      headStyles: {
        fillColor: [15, 118, 110],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.4,
        halign: 'center',
      },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
        2: { cellWidth: PRINTABLE_WIDTH_MM - 117, halign: 'left' },
        3: { cellWidth: 27, halign: 'center', fontStyle: 'bold' },
        4: { cellWidth: 32, halign: 'center' },
        5: { cellWidth: 32, halign: 'center' },
      },
      didParseCell: (data) => {
        if (data.section !== 'body') return;
        const isTotalRow =
          totals.breakdownRows.length > 0 && data.row.index === breakdownBody.length - 1;
        if (isTotalRow) {
          data.cell.styles.fillColor = [241, 245, 249];
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.fontSize = 8.4;
        }
        if (data.column.index === 4) {
          data.cell.styles.textColor = [15, 118, 110];
          data.cell.styles.fontStyle = 'bold';
        } else if (data.column.index === 5) {
          const pendingQty = isTotalRow
            ? totals.pendingSubItemUnits
            : totals.breakdownRows[data.row.index]?.qtyPending ?? 0;
          data.cell.styles.textColor = pendingQty > 0 ? [190, 18, 60] : [15, 118, 110];
          data.cell.styles.fontStyle = 'bold';
        }
      },
    });

    return doc.lastAutoTable?.finalY ?? cursorY + 20;
  };

  const renderChecklistSection = (sectionOpts: {
    sectionRecords: KpmRecord[];
    sectionTitle: string;
    sectionSubtitle?: string;
    proposalTitleForAutoKel?: string;
    recapHeading: string;
  }): number => {
    const {
      sectionRecords,
      sectionTitle,
      sectionSubtitle,
      proposalTitleForAutoKel,
      recapHeading,
    } = sectionOpts;

    const shouldOmitKelurahan =
      autoExcludeKelurahanWhenInProposalTitle &&
      proposalTitleForAutoKel !== undefined &&
      !shouldAutoIncludeKelurahanColumn(proposalTitleForAutoKel);

    const includeKel = showKelurahanColumn && !shouldOmitKelurahan;
    const includeProp = showProposalColumn;
    const includePengelola = showPengelolaColumn;
    const includeKontak = showKontakColumn;

    const headerTopY = drawReportHeaderKop(F4_PDF_MARGINS.top);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.setTextColor(15, 23, 42);
    doc.text(sectionTitle.trim() || 'Rekap Sub-Item KPM', F4_PDF_MARGINS.left, headerTopY + 5.5);

    let tableStartY = headerTopY + 10.5;
    if (sectionSubtitle && sectionSubtitle.trim()) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(71, 85, 105);
      doc.text(sectionSubtitle.trim(), F4_PDF_MARGINS.left, headerTopY + 10.2);
      tableStartY = headerTopY + 14;
    }

    type ColSpec = {
      id:
        | 'no'
        | 'item'
        | 'nama'
        | 'proposal'
        | 'kelurahan'
        | 'pengelola'
        | 'kontak'
        | 'delivered'
        | 'pending'
        | 'status';
      header: string;
      width: number;
      halign: 'left' | 'center' | 'right';
    };

    const optCols: ColSpec[] = [];
    if (includeProp) {
      optCols.push({ id: 'proposal', header: 'PROPOSAL', width: 22, halign: 'left' });
    }
    if (includeKel) {
      optCols.push({ id: 'kelurahan', header: 'KELURAHAN', width: 20, halign: 'left' });
    }
    if (includePengelola) {
      optCols.push({ id: 'pengelola', header: 'PENGELOLA', width: 18, halign: 'left' });
    }
    if (includeKontak) {
      optCols.push({ id: 'kontak', header: 'KONTAK', width: 19, halign: 'center' });
    }

    const optTotalW = optCols.reduce((s, c) => s + c.width, 0);
    const fixedNoW = 8.5;
    const fixedItemW = 12.5;
    const fixedStatusW = 16.5;
    const namaW = optCols.length >= 2 ? 25 : optCols.length === 1 ? 28 : 32;
    const remainingForSubs = Math.max(
      52,
      PRINTABLE_WIDTH_MM - fixedNoW - fixedItemW - namaW - fixedStatusW - optTotalW
    );
    const deliveredW = Number((remainingForSubs * 0.48).toFixed(2));
    const pendingW = Number((remainingForSubs - deliveredW).toFixed(2));

    const columns: ColSpec[] = [
      { id: 'no', header: 'NO', width: fixedNoW, halign: 'center' },
      { id: 'item', header: 'ITEM', width: fixedItemW, halign: 'center' },
      { id: 'nama', header: 'NAMA KPM', width: namaW, halign: 'left' },
      ...optCols,
      { id: 'delivered', header: 'SUB-ITEM DITERIMA', width: deliveredW, halign: 'left' },
      { id: 'pending', header: 'SUB-ITEM BELUM DITERIMA', width: pendingW, halign: 'left' },
      { id: 'status', header: 'STATUS', width: fixedStatusW, halign: 'center' },
    ];

    const colCount = columns.length;
    const bodyFontSize = colCount <= 6 ? 8.1 : colCount <= 8 ? 7.4 : 6.8;
    const headFontSize = colCount <= 6 ? 7.8 : colCount <= 8 ? 7.2 : 6.6;
    const padY = colCount <= 6 ? 2.1 : 1.75;
    const padX = colCount <= 6 ? 1.8 : 1.3;

    const columnStyles: Record<number, Partial<Styles>> = {};
    columns.forEach((col, idx) => {
      columnStyles[idx] = {
        cellWidth: col.width,
        halign: col.halign,
      };
    });

    const deliveredColIdx = columns.findIndex((c) => c.id === 'delivered');
    const pendingColIdx = columns.findIndex((c) => c.id === 'pending');
    const statusColIdx = columns.findIndex((c) => c.id === 'status');

    type RowMeta = {
      statusKind: 'complete' | 'partial' | 'unstarted' | 'empty';
      hasDelivered: boolean;
      hasPending: boolean;
    };
    const rowMetas: RowMeta[] = [];

    const formatSubLabel = (sub: { baseName: string; name: string; volume: number; satuan: string }) => {
      const base = (sub.baseName || sub.name || '').trim();
      if (sub.volume > 1) {
        return `• ${base} (${sub.volume} ${sub.satuan || 'Unit'})`;
      }
      return `• ${base}`;
    };

    const bodyRows = sectionRecords.map((rec, rowIdx) => {
      const seq = getAbsenSeq(rec.registerCode);
      const absenText = seq < 999999 ? String(seq).padStart(2, '0') : String(rowIdx + 1).padStart(2, '0');
      const domicile = resolveKpmDomicile(rec, proposals, wilayahList);
      const statuses = getKpmSubItemStatusList(rec, items);
      const deliveredList = statuses.filter((s) => s.delivered);
      const pendingList = statuses.filter((s) => !s.delivered);

      const statusKind: RowMeta['statusKind'] =
        statuses.length === 0
          ? 'empty'
          : pendingList.length === 0
            ? 'complete'
            : deliveredList.length > 0
              ? 'partial'
              : 'unstarted';

      rowMetas.push({
        statusKind,
        hasDelivered: deliveredList.length > 0,
        hasPending: pendingList.length > 0,
      });

      const deliveredText =
        statuses.length === 0
          ? '-'
          : deliveredList.length > 0
            ? deliveredList.map(formatSubLabel).join('\n')
            : '-';

      const pendingText =
        statuses.length === 0
          ? '(Belum ada daftar sub-item)'
          : pendingList.length > 0
            ? pendingList.map(formatSubLabel).join('\n')
            : 'Lengkap';

      const statusText =
        statuses.length === 0
          ? '-'
          : `${deliveredList.length}/${statuses.length}\n${
              statusKind === 'complete'
                ? 'Lengkap'
                : statusKind === 'partial'
                  ? 'Sebagian'
                  : 'Belum'
            }`;

      return columns.map((col) => {
        switch (col.id) {
          case 'no':
            return absenText;
          case 'item':
            return rec.item || '-';
          case 'nama':
            return (rec.nama || '-').toUpperCase();
          case 'proposal':
            return (
              (rec.proposal || '').trim() ||
              (rec.validasi === 'rejected' ? 'Arsip Berkas Ditolak' : 'Database KPM')
            );
          case 'kelurahan':
            return (domicile.kelurahan || '-').trim() || '-';
          case 'pengelola':
            return (rec.pengelola || '-').trim() || '-';
          case 'kontak':
            return formatPhoneForPdf(rec.kontak) || '-';
          case 'delivered':
            return deliveredText;
          case 'pending':
            return pendingText;
          case 'status':
            return statusText;
          default:
            return '-';
        }
      });
    });

    autoTable(doc, {
      startY: tableStartY,
      margin: {
        top: F4_PDF_MARGINS.top,
        right: F4_PDF_MARGINS.right,
        bottom: F4_PDF_MARGINS.bottom + 7,
        left: F4_PDF_MARGINS.left,
      },
      tableWidth: PRINTABLE_WIDTH_MM,
      head: [columns.map((c) => c.header)],
      body: bodyRows,
      theme: 'grid',
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      styles: {
        font: 'helvetica',
        fontSize: bodyFontSize,
        minCellHeight: 8.5,
        textColor: [15, 23, 42],
        lineColor: [30, 41, 59],
        lineWidth: 0.22,
        valign: 'middle',
        cellPadding: { top: padY, right: padX, bottom: padY, left: padX },
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [252, 211, 77],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        fontSize: headFontSize,
        minCellHeight: 8.5,
        halign: 'center',
        valign: 'middle',
        lineColor: [30, 41, 59],
        lineWidth: 0.25,
        cellPadding: { top: padY + 0.3, right: 1.0, bottom: padY + 0.3, left: 1.0 },
      },
      columnStyles,
      didParseCell: (data) => {
        if (data.section !== 'body') return;
        const meta = rowMetas[data.row.index];
        if (!meta) return;
        if (data.column.index === deliveredColIdx) {
          data.cell.styles.textColor = meta.hasDelivered ? [15, 118, 110] : [148, 163, 184];
        } else if (data.column.index === pendingColIdx) {
          if (meta.statusKind === 'complete') {
            data.cell.styles.textColor = [15, 118, 110];
            data.cell.styles.fontStyle = 'bold';
          } else if (meta.hasPending) {
            data.cell.styles.textColor = [180, 83, 9];
          } else {
            data.cell.styles.textColor = [100, 116, 139];
          }
        } else if (data.column.index === statusColIdx) {
          data.cell.styles.fontStyle = 'bold';
          if (meta.statusKind === 'complete') {
            data.cell.styles.textColor = [15, 118, 110];
          } else if (meta.statusKind === 'partial') {
            data.cell.styles.textColor = [180, 83, 9];
          } else if (meta.statusKind === 'unstarted') {
            data.cell.styles.textColor = [190, 18, 60];
          } else {
            data.cell.styles.textColor = [100, 116, 139];
          }
        }
      },
    });

    const sectionTotals = computeChecklistTotalsForRecords(sectionRecords, items);
    const afterTableY = (doc.lastAutoTable?.finalY ?? tableStartY + 20) + 6;
    return renderTotalsRecapBlock({
      totals: sectionTotals,
      heading: recapHeading,
      startY: afterTableY,
    });
  };

  const statusTagLabel =
    statusFilter === 'incomplete'
      ? 'Filter: Belum Lengkap'
      : statusFilter === 'complete'
        ? 'Filter: Sudah Lengkap'
        : 'Semua Status Sub-Item';

  let finalBlockEndY: number = F4_PDF_MARGINS.top;

  if (splitByProposal) {
    interface ChecklistGroup {
      key: string;
      tahun: string;
      proposalName: string;
      label: string;
      isStandalone: boolean;
      records: KpmRecord[];
    }
    const groupMap = new Map<string, ChecklistGroup>();
    for (const rec of sortedRecords) {
      const propName = (rec.proposal || '').trim();
      const tahun = (rec.tahun || '').trim();
      const isStandalone = !propName;
      const label = propName
        ? propName
        : rec.validasi === 'rejected'
          ? 'Arsip Berkas Ditolak'
          : 'Database KPM';
      const key = isStandalone
        ? rec.validasi === 'rejected'
          ? '__ARSIP_DITOLAK__'
          : '__DATABASE_KPM__'
        : `${tahun}::${propName}`;
      const existing = groupMap.get(key);
      if (existing) {
        existing.records.push(rec);
      } else {
        groupMap.set(key, {
          key,
          tahun: isStandalone ? '' : tahun,
          proposalName: propName,
          label,
          isStandalone,
          records: [rec],
        });
      }
    }

    const groups = Array.from(groupMap.values()).sort((a, b) => {
      if (a.isStandalone !== b.isStandalone) return a.isStandalone ? 1 : -1;
      if (a.isStandalone && b.isStandalone) {
        if (a.key === b.key) return 0;
        return a.key === '__DATABASE_KPM__' ? -1 : 1;
      }
      const yearCmp = a.tahun.localeCompare(b.tahun);
      if (yearCmp !== 0) return yearCmp;
      const isKecA = isKecamatanProposal(a.proposalName);
      const isKecB = isKecamatanProposal(b.proposalName);
      if (isKecA !== isKecB) return isKecA ? -1 : 1;
      return a.label.localeCompare(b.label, 'id');
    });

    groups.forEach((group, idx) => {
      if (idx > 0) {
        doc.addPage([F4_PAPER_WIDTH_MM, F4_PAPER_HEIGHT_MM], 'portrait');
      }
      const secTitle = `Rekap Sub-Item KPM · ${
        group.isStandalone ? group.label : [group.label, group.tahun].filter(Boolean).join(' ')
      }`;
      const secSub = [
        statusTagLabel,
        selectedPengelolaLabel ? `Pengelola: ${selectedPengelolaLabel}` : '',
        `Total: ${group.records.length} KPM`,
      ]
        .filter(Boolean)
        .join('  ·  ');

      finalBlockEndY = renderChecklistSection({
        sectionRecords: group.records,
        sectionTitle: secTitle,
        sectionSubtitle: secSub,
        proposalTitleForAutoKel: group.proposalName,
        recapHeading:
          groups.length > 1
            ? `Rekap Total Sub-Item (${group.label})`
            : 'REKAP TOTAL LISTING SUB-ITEM (SUDAH & BELUM DITERIMA)',
      });
    });

    if (groups.length > 1) {
      const grandTotals = computeChecklistTotalsForRecords(sortedRecords, items);
      finalBlockEndY = renderTotalsRecapBlock({
        totals: grandTotals,
        heading: `REKAP TOTAL KESELURUHAN (${groups.length} PROPOSAL · ${sortedRecords.length} KPM)`,
        startY: finalBlockEndY + 8,
      });
    }
  } else {
    const resolvedSubtitle = [
      subtitle?.trim() || '',
      statusTagLabel,
      `Dicetak: ${formatUploadDateTime(new Date().toISOString())}`,
    ]
      .filter(Boolean)
      .join('  ·  ');

    finalBlockEndY = renderChecklistSection({
      sectionRecords: sortedRecords,
      sectionTitle: title,
      sectionSubtitle: resolvedSubtitle,
      recapHeading: 'REKAP TOTAL LISTING SUB-ITEM (SUDAH & BELUM DITERIMA)',
    });
  }

  drawSignatoryIfEnabled(finalBlockEndY);

  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `MASDETA · Rekap Sub-Item KPM (${sortedRecords.length} KPM)`,
      F4_PDF_MARGINS.left,
      F4_PAPER_HEIGHT_MM - 5.5
    );
    doc.text(
      `Halaman ${i} dari ${totalPages}`,
      F4_PAPER_WIDTH_MM - F4_PDF_MARGINS.right,
      F4_PAPER_HEIGHT_MM - 5.5,
      { align: 'right' }
    );
  }

  const result = await saveOrOpenPdfDocument(doc, fileName);
  return { ...result, count: sortedRecords.length };
}

export interface ExportNomorDinsosOptions {
  records: KpmRecord[];
  allRecords?: KpmRecord[];
  proposals: ProposalRecord[];
  targetProposals?: ProposalRecord[];
  items: ItemBantuan[];
  wilayahList?: WilayahKabKota[];
  proposalSlotMap?: ProposalSlotMap;
  includeEmptySlots?: boolean;
  provinsiLabel?: string;
  prefixLabel?: string;
  fileName?: string;
}

export async function exportNomorDinsosToPdf({
  records,
  allRecords,
  proposals,
  targetProposals,
  items,
  wilayahList = INITIAL_WILAYAH_LIST,
  proposalSlotMap = {},
  includeEmptySlots = true,
  provinsiLabel = 'PROVINSI KALIMANTAN BARAT',
  prefixLabel = 'DINSOS',
  fileName,
}: ExportNomorDinsosOptions): Promise<{ savedFileName: string; openedNative: boolean; count: number }> {
  // Kertas F4 Folio: 216mm x 330mm (dilipat 2 & dipotong di tengah = 216mm x 165mm per label)
  const PAPER_W = 216;
  const PAPER_H = 330;
  const HALF_H = PAPER_H / 2; // 165mm

  const sourcePool = allRecords && allRecords.length > 0 ? allRecords : records;
  const targetRecords = records.filter(
    (r) => r.validasi === 'accepted' && Boolean((r.proposal || '').trim())
  );

  const matchProposalForRecord = (rec: Pick<KpmRecord, 'proposalId' | 'proposal' | 'tahun'>) =>
    (rec.proposalId ? proposals.find((p) => p.id === rec.proposalId) : undefined) ??
    proposals.find(
      (p) => p.namaProposal === (rec.proposal || '').trim() && p.tahun === (rec.tahun || '').trim()
    ) ??
    proposals.find((p) => p.namaProposal === (rec.proposal || '').trim());

  interface DinsosProposalGroup {
    key: string;
    tahun: string;
    proposalName: string;
    proposalObj?: ProposalRecord;
    records: KpmRecord[];
  }

  const groupsMap = new Map<string, DinsosProposalGroup>();
  for (const rec of targetRecords) {
    const pName = (rec.proposal || '').trim();
    const yr = (rec.tahun || '').trim();
    const matchedProp = matchProposalForRecord(rec);
    const key = matchedProp ? `id::${matchedProp.id}` : `${yr}::${pName}`;
    const existing = groupsMap.get(key);
    if (existing) {
      existing.records.push(rec);
    } else {
      groupsMap.set(key, {
        key,
        tahun: matchedProp?.tahun || yr,
        proposalName: matchedProp?.namaProposal || pName,
        proposalObj: matchedProp,
        records: [rec],
      });
    }
  }

  if (targetProposals && targetProposals.length > 0) {
    for (const prop of targetProposals) {
      const key = `id::${prop.id}`;
      if (!groupsMap.has(key)) {
        const propRecs = targetRecords.filter((r) =>
          r.proposalId
            ? r.proposalId === prop.id
            : (r.proposal || '').trim() === prop.namaProposal &&
              (r.tahun || '').trim() === prop.tahun
        );
        groupsMap.set(key, {
          key,
          tahun: prop.tahun,
          proposalName: prop.namaProposal,
          proposalObj: prop,
          records: propRecs,
        });
      }
    }
  }

  const sortedGroups = Array.from(groupsMap.values()).sort((a, b) => {
    const yCmp = a.tahun.localeCompare(b.tahun);
    if (yCmp !== 0) return yCmp;
    const isKecA = isKecamatanProposal(a.proposalName);
    const isKecB = isKecamatanProposal(b.proposalName);
    if (isKecA !== isKecB) return isKecA ? -1 : 1;
    return a.proposalName.localeCompare(b.proposalName, 'id');
  });

  if (sortedGroups.length === 0) {
    throw new Error('Tidak ada KPM atau proposal aktif untuk dicetak Nomor DINSOS.');
  }

  const getDinsosNumber = (rec: KpmRecord, fallbackIdx: number): number => {
    const slotNo = getKpmSlotNumberInProposal(
      rec,
      sourcePool,
      proposals,
      items,
      wilayahList,
      proposalSlotMap
    );
    const absenNo = getAbsenSeq(rec.registerCode);
    return slotNo && slotNo > 0 ? slotNo : absenNo < 999999 ? absenNo : fallbackIdx + 1;
  };

  const labelTasks: Array<{ tahun: string; locationLines: string[]; numLabel: string }> = [];

  for (const group of sortedGroups) {
    const allAcceptedInProp = sourcePool.filter(
      (r) =>
        r.validasi === 'accepted' &&
        Boolean((r.proposal || '').trim()) &&
        (group.proposalObj
          ? r.proposalId
            ? r.proposalId === group.proposalObj.id
            : (r.proposal || '').trim() === group.proposalObj.namaProposal &&
              (r.tahun || '').trim() === group.proposalObj.tahun
          : (r.proposal || '').trim() === group.proposalName &&
            (!group.tahun || (r.tahun || '').trim() === group.tahun))
    );

    const { state: slotState } = resolveProposalSlotStateForGroup(
      proposalSlotMap,
      group.proposalObj?.id,
      group.proposalName,
      group.tahun,
      proposals
    );
    const mergedAll = buildMergedProposalSlots({
      groupRecords: allAcceptedInProp,
      slotState,
      proposals,
      catalog: items,
      wilayahList,
    });
    const maxMergedSlot = mergedAll.reduce((mx, entry) => Math.max(mx, entry.slotNumber), 0);
    const quota =
      group.proposalObj?.jumlahKpm && group.proposalObj.jumlahKpm > 0
        ? group.proposalObj.jumlahKpm
        : 0;

    const isFullProposalScope =
      includeEmptySlots &&
      (group.records.length === 0 || group.records.length >= allAcceptedInProp.length);

    const locationLines = formatNomorDinsosLocationLines(
      group.proposalName,
      group.tahun,
      proposals,
      wilayahList,
      group.records[0] || allAcceptedInProp[0]
    );

    if (isFullProposalScope) {
      const totalFixed = Math.max(maxMergedSlot, quota, group.records.length);
      for (let num = 1; num <= totalFixed; num += 1) {
        labelTasks.push({
          tahun: group.tahun,
          locationLines,
          numLabel: String(num).padStart(2, '0'),
        });
      }
    } else {
      const nums = Array.from(
        new Set(group.records.map((rec, i) => getDinsosNumber(rec, i)))
      ).sort((a, b) => a - b);
      for (const num of nums) {
        labelTasks.push({
          tahun: group.tahun,
          locationLines,
          numLabel: String(num).padStart(2, '0'),
        });
      }
    }
  }

  if (labelTasks.length === 0) {
    throw new Error('Tidak ada label Nomor DINSOS yang dapat dicetak untuk filter aktif.');
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [PAPER_W, PAPER_H],
    compress: true,
  });

  const cleanProv = (provinsiLabel || 'PROVINSI KALIMANTAN BARAT').trim().toUpperCase();
  const cleanPrefix = (prefixLabel || 'DINSOS').trim().toUpperCase();
  const centerX = PAPER_W / 2;
  const maxTextW = PAPER_W - 28; // Margin kiri-kanan 14mm (~1.4 cm) agar teks maksimal memenuhi kertas

  const drawCutGuideLine = () => {
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.25);
    doc.setLineDashPattern([3.5, 2.5], 0);
    doc.line(0, HALF_H, PAPER_W, HALF_H);
    doc.setLineDashPattern([], 0);
  };

  const drawHalfLabel = (
    halfStartY: number,
    tahunValue: string,
    rawDomLines: string[],
    numLabel: string
  ) => {
    const tahunText = `TAHUN ${(tahunValue || '').trim() || new Date().getFullYear()}`;
    const heroText = `${cleanPrefix} ${numLabel}`;

    // 1. Header Provinsi & Tahun (skala otomatis hingga 27pt, muat 1 baris lebar penuh)
    doc.setFont('helvetica', 'bold');
    let headerFontSize = 27;
    doc.setFontSize(headerFontSize);
    while (
      (doc.getTextWidth(cleanProv) > maxTextW || doc.getTextWidth(tahunText) > maxTextW) &&
      headerFontSize > 16
    ) {
      headerFontSize -= 1;
      doc.setFontSize(headerFontSize);
    }

    // 2. Lokasi/Judul Proposal: muat rapi hingga 4 baris (contoh: Jalan + Kelurahan + Kecamatan + Kota)
    let domFontSize = rawDomLines.length >= 4 ? 22 : 26;
    doc.setFontSize(domFontSize);
    while (
      rawDomLines.some((line) => doc.getTextWidth(line) > maxTextW) &&
      domFontSize > 14
    ) {
      domFontSize -= 1;
      doc.setFontSize(domFontSize);
    }
    const domLines: string[] = [];
    for (const line of rawDomLines) {
      const wrapped = doc.splitTextToSize(line, maxTextW) as string[];
      domLines.push(...wrapped);
    }

    // 3. Hero Nomor DINSOS: skala maksimal memenuhi lebar kertas (188mm) & sangat tebal
    let heroFontSize = 110;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(heroFontSize);
    while (doc.getTextWidth(heroText) > maxTextW - 2 && heroFontSize > 36) {
      heroFontSize -= 1;
      doc.setFontSize(heroFontSize);
    }

    // Hitung metrik vertikal agar terpusat persis (center-middle) di area 216mm x 165mm
    const headerCapH = headerFontSize * 0.255;
    const headerLineStep = headerFontSize * 0.43;
    const topBlockH = headerLineStep + headerCapH;

    const heroCapH = heroFontSize * 0.255;

    const domCapH = domFontSize * 0.255;
    const domLineStep = domFontSize * 0.42;
    const bottomBlockH =
      domLines.length > 0 ? (domLines.length - 1) * domLineStep + domCapH : 0;

    let gapAfterHeader = domLines.length >= 4 ? 17 : 22;
    let gapBeforeDom = domLines.length >= 4 ? 16 : 22;
    const maxAllowedStackH = HALF_H - 22; // Sisakan minimal ~1.1 cm margin atas & bawah
    const fixedContentH = topBlockH + heroCapH + (domLines.length > 0 ? bottomBlockH : 0);
    if (domLines.length > 0 && fixedContentH + gapAfterHeader + gapBeforeDom > maxAllowedStackH) {
      const availableGap = Math.max(18, maxAllowedStackH - fixedContentH);
      gapAfterHeader = availableGap / 2;
      gapBeforeDom = availableGap / 2;
    }

    const totalStackH =
      topBlockH +
      gapAfterHeader +
      heroCapH +
      (domLines.length > 0 ? gapBeforeDom + bottomBlockH : 0);

    const blockTopY = halfStartY + (HALF_H - totalStackH) / 2;

    doc.setTextColor(0, 0, 0);
    doc.setDrawColor(0, 0, 0);
    doc.setFont('helvetica', 'bold');

    // Cetak 1. Header Provinsi & Tahun
    doc.setFontSize(headerFontSize);
    const headerLine1Y = blockTopY + headerCapH;
    doc.text(cleanProv, centerX, headerLine1Y, { align: 'center' });
    doc.text(tahunText, centerX, headerLine1Y + headerLineStep, { align: 'center' });

    // Cetak 2. Hero Nomor DINSOS (fill + stroke agar ekstra tebal & tegas saat difoto)
    doc.setFontSize(heroFontSize);
    const heroStrokeW = Math.min(0.95, Math.max(0.45, heroFontSize * 0.0088));
    doc.setLineWidth(heroStrokeW);
    doc.setLineJoin('round');
    const heroBaselineY = blockTopY + topBlockH + gapAfterHeader + heroCapH;
    doc.text(heroText, centerX, heroBaselineY, {
      align: 'center',
      renderingMode: 'fillThenStroke',
    });
    doc.setLineWidth(0.25);

    // Cetak 3. Judul Proposal & Wilayah
    if (domLines.length > 0) {
      doc.setFontSize(domFontSize);
      const domStartBaselineY = heroBaselineY + gapBeforeDom + domCapH;
      domLines.forEach((line, lineIdx) => {
        doc.text(line, centerX, domStartBaselineY + lineIdx * domLineStep, { align: 'center' });
      });
    }
  };

  // Susun Tumpuk (Cut & Stack): halaman p berisi label [p] di atas dan [p + P] di bawah
  // sehingga 1x potong tengah langsung menghasilkan 2 tumpukan berurutan (atas ditaruh di atas bawah).
  const dinsosPageCount = Math.ceil(labelTasks.length / 2);
  for (let pageIdx = 0; pageIdx < dinsosPageCount; pageIdx += 1) {
    if (pageIdx > 0) {
      doc.addPage([PAPER_W, PAPER_H], 'portrait');
    }
    drawCutGuideLine();

    const topTask = labelTasks[pageIdx];
    if (topTask) {
      drawHalfLabel(0, topTask.tahun, topTask.locationLines, topTask.numLabel);
    }

    const bottomTask = labelTasks[pageIdx + dinsosPageCount];
    if (bottomTask) {
      drawHalfLabel(HALF_H, bottomTask.tahun, bottomTask.locationLines, bottomTask.numLabel);
    }
  }

  const defaultName = `Nomor_DINSOS_${labelTasks.length}_Label`;
  const res = await saveOrOpenPdfDocument(doc, fileName || defaultName);
  return { ...res, count: labelTasks.length };
}

export async function exportTroubleshootingToPdf(
  result: TroubleshootingReconcileResult,
  options?: {
    fileName?: string;
    reportTemplate?: ReportTemplateConfig;
  }
): Promise<{ savedFileName: string; openedNative: boolean; count: number }> {
  // Kertas F4 Landscape (330mm x 216mm) agar 7 kolom lengkap beserta Keterangan Perubahan terbaca lega & siap cetak
  const PAGE_W = 330;
  const PAGE_H = 216;
  const MARGIN = { top: 12, right: 12, bottom: 13, left: 12 };
  const PRINT_W = PAGE_W - MARGIN.left - MARGIN.right; // 306mm

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [PAGE_W, PAGE_H],
    compress: true,
  }) as AutoTableDoc;

  const tpl = options?.reportTemplate;
  const loadedLogo = tpl?.enabled
    ? await loadSingleImageForPdf((tpl.kopLogoDataUrl || '').trim() || DEFAULT_KOP_LOGO_URL)
    : null;

  let cursorY = MARGIN.top;

  // Kop Surat opsional jika diaktifkan di Pengaturan Template Laporan
  if (tpl?.enabled) {
    const logoSpaceW = loadedLogo ? 16 : 0;
    if (loadedLogo) {
      const ratio = loadedLogo.width / Math.max(loadedLogo.height, 1);
      let drawW = 13;
      let drawH = 16;
      if (ratio > drawW / drawH) {
        drawH = drawW / ratio;
      } else {
        drawW = drawH * ratio;
      }
      doc.addImage(
        loadedLogo.dataUrl,
        loadedLogo.format,
        MARGIN.left + (logoSpaceW - drawW) / 2,
        cursorY,
        drawW,
        drawH
      );
    }

    const centerX = MARGIN.left + logoSpaceW + (PRINT_W - logoSpaceW) / 2;
    let textY = cursorY + 4;
    if (tpl.orgHeaderLine1?.trim()) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text(tpl.orgHeaderLine1.trim().toUpperCase(), centerX, textY, { align: 'center' });
      textY += 4.8;
    }
    if (tpl.orgHeaderLine2?.trim()) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 118, 110);
      doc.text(tpl.orgHeaderLine2.trim(), centerX, textY, { align: 'center' });
      textY += 4.5;
    }
    if (tpl.orgAddress?.trim()) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      doc.text(tpl.orgAddress.trim(), centerX, textY, { align: 'center' });
      textY += 4;
    }
    cursorY = Math.max(textY + 1, loadedLogo ? cursorY + 17 : textY + 1);
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.45);
    doc.line(MARGIN.left, cursorY, PAGE_W - MARGIN.right, cursorY);
    cursorY += 5;
  }

  // Judul Dokumen Resmi Hasil Penyesuaian
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(15, 23, 42);
  doc.text('HASIL REKONSILIASI & PENYESUAIAN URUTAN KPM TERHADAP KUOTA BAST DINAS', MARGIN.left, cursorY + 3.5);
  cursorY += 7.5;

  const generatedDate = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(result.generatedAt || Date.now()));

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Proposal: ${result.proposalTitle}   ·   BAST Dinas: ${result.bastTitle}   ·   Dicetak: ${generatedDate}`,
    MARGIN.left,
    cursorY
  );
  cursorY += 4.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 118, 110);
  doc.text(
    `Ringkasan: Kuota BAST ${result.totals.kuotaBast} Unit  |  Usulan Proposal ${result.totals.usulanKpm} KPM  |  Terisi ${result.totals.terisi} KPM  |  Baris Kosong ${result.totals.barisKosong}  |  Dikeluarkan (Over Limit) ${result.totals.dikeluarkan}`,
    MARGIN.left,
    cursorY
  );
  cursorY += 5.5;

  if (result.sequenceAnomalies && result.sequenceAnomalies.length > 0) {
    const warnLines = result.sequenceAnomalies.flatMap((anom, idx) =>
      doc.splitTextToSize(`${idx + 1}. ${anom.message}`, PRINT_W - 8) as string[]
    );
    const boxH = 7.5 + warnLines.length * 3.8;
    doc.setFillColor(255, 241, 242);
    doc.setDrawColor(225, 29, 72);
    doc.setLineWidth(0.35);
    doc.roundedRect(MARGIN.left, cursorY, PRINT_W, boxH, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(159, 18, 57);
    doc.text(
      `PERINGATAN KEKELIRUAN NOMOR URUT BAST DINAS (${result.sequenceAnomalies.length} TEMUAN):`,
      MARGIN.left + 3,
      cursorY + 4.3
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(136, 19, 55);
    let wy = cursorY + 8.2;
    for (const line of warnLines) {
      doc.text(line, MARGIN.left + 3, wy);
      wy += 3.8;
    }
    cursorY += boxH + 4.5;
  } else {
    cursorY += 0.5;
  }

  // BAGIAN 1: TABEL UTAMA DAFTAR KPM HASIL PENYESUAIAN KUOTA BAST
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `1. Tabel Utama Daftar KPM Hasil Penyesuaian Kuota BAST (No. 01 s.d. ${String(
      result.totals.kuotaBast
    ).padStart(2, '0')})`,
    MARGIN.left,
    cursorY
  );
  cursorY += 2.8;

  const mainBody = result.mainRows.map((r) => [
    r.noUrutText,
    r.kodeItem,
    r.isEmpty ? '-' : r.nama,
    r.isEmpty ? '-' : r.nik,
    r.isEmpty ? '-' : r.alamat,
    r.isEmpty ? '-' : r.pengelola,
    r.keterangan,
  ]);

  autoTable(doc, {
    startY: cursorY,
    margin: { top: MARGIN.top, right: MARGIN.right, bottom: MARGIN.bottom, left: MARGIN.left },
    head: [
      [
        'No. Urut',
        'Kode Item',
        'Nama Penerima (KPM)',
        'NIK',
        'Alamat & Kelurahan',
        'Pengelola',
        'Keterangan Perubahan',
      ],
    ],
    body: mainBody,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.4,
      cellPadding: { top: 1.8, right: 2, bottom: 1.8, left: 2 },
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [15, 118, 110],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.6,
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 14, halign: 'center', fontStyle: 'bold' },
      1: { cellWidth: 17, halign: 'center', fontStyle: 'bold' },
      2: { cellWidth: 38, halign: 'left', fontStyle: 'bold' },
      3: { cellWidth: 28, halign: 'center' },
      4: { cellWidth: 68, halign: 'left' },
      5: { cellWidth: 25, halign: 'left' },
      6: { cellWidth: 116, halign: 'left' },
    },
    didParseCell: (hookData) => {
      if (hookData.section === 'body') {
        const rowData = result.mainRows[hookData.row.index];
        if (rowData?.hasSequenceWarning) {
          hookData.cell.styles.fillColor = [255, 241, 242]; // #FFF1F2
          if (hookData.column.index === 0 || hookData.column.index === 1) {
            hookData.cell.styles.textColor = [190, 18, 60];
          } else if (hookData.column.index === 6) {
            hookData.cell.styles.textColor = [136, 19, 55];
          }
        } else if (rowData?.isEmpty) {
          hookData.cell.styles.fillColor = [254, 252, 232]; // #FEFCE8
          if (hookData.column.index >= 2 && hookData.column.index <= 5) {
            hookData.cell.styles.textColor = [148, 163, 184];
            hookData.cell.styles.halign = 'center';
          } else if (hookData.column.index === 6) {
            hookData.cell.styles.textColor = [146, 64, 14];
            hookData.cell.styles.fontStyle = 'bold';
          }
        }
      }
    },
  });

  // BAGIAN 2: TABEL TERPISAH KPM YANG DIKELUARKAN (OVER LIMIT BAST)
  let nextY = (doc.lastAutoTable?.finalY ?? cursorY) + 8;
  if (nextY + 26 > PAGE_H - MARGIN.bottom) {
    doc.addPage([PAGE_W, PAGE_H], 'landscape');
    nextY = MARGIN.top + 4;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(
    '2. Daftar KPM yang Dikeluarkan (Melebihi Kuota/Limit BAST)',
    MARGIN.left,
    nextY
  );
  nextY += 2.8;

  if (result.excludedRows.length === 0) {
    autoTable(doc, {
      startY: nextY,
      margin: { top: MARGIN.top, right: MARGIN.right, bottom: MARGIN.bottom, left: MARGIN.left },
      head: [
        [
          'No.',
          'No. Asal Proposal',
          'Kode Item',
          'Nama Penerima (KPM)',
          'Alamat & Kelurahan',
          'Pengelola',
          'Keterangan Alasan Pengeluaran',
        ],
      ],
      body: [
        [
          {
            content: `Tidak ada KPM yang dikeluarkan — seluruh ${result.totals.usulanKpm} KPM usulan Proposal masuk dalam batas kuota BAST Dinas.`,
            colSpan: 7,
            styles: { halign: 'center', textColor: [15, 118, 110], fontStyle: 'bold' },
          },
        ],
      ],
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.6,
        cellPadding: 2.5,
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [180, 83, 9],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        halign: 'center',
      },
    });
  } else {
    autoTable(doc, {
      startY: nextY,
      margin: { top: MARGIN.top, right: MARGIN.right, bottom: MARGIN.bottom, left: MARGIN.left },
      head: [
        [
          'No.',
          'No. Asal Proposal',
          'Kode Item',
          'Nama Penerima (KPM)',
          'Alamat & Kelurahan',
          'Pengelola',
          'Keterangan Alasan Pengeluaran',
        ],
      ],
      body: result.excludedRows.map((r) => [
        r.noText,
        r.noAsalProposal,
        r.kodeItem,
        r.nama,
        r.alamat,
        r.pengelola,
        r.keterangan,
      ]),
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        cellPadding: { top: 2, right: 2, bottom: 2, left: 2 },
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
        textColor: [15, 23, 42],
        valign: 'middle',
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [190, 18, 60],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.6,
        halign: 'center',
      },
      columnStyles: {
        0: { cellWidth: 12, halign: 'center', fontStyle: 'bold' },
        1: { cellWidth: 22, halign: 'center' },
        2: { cellWidth: 17, halign: 'center', fontStyle: 'bold' },
        3: { cellWidth: 42, halign: 'left', fontStyle: 'bold' },
        4: { cellWidth: 74, halign: 'left' },
        5: { cellWidth: 26, halign: 'left' },
        6: { cellWidth: 113, halign: 'left' },
      },
    });
  }

  // BAGIAN 3: SATU TABEL REKAPITULASI PERBANDINGAN KUOTA ITEM (BAST VS PROPOSAL)
  let recapY = (doc.lastAutoTable?.finalY ?? nextY) + 9;
  const estimatedRecapHeight = 22 + (result.itemComparisons.length + 1) * 7;
  if (recapY + estimatedRecapHeight > PAGE_H - MARGIN.bottom) {
    doc.addPage([PAGE_W, PAGE_H], 'landscape');
    recapY = MARGIN.top + 4;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('3. Rekapitulasi Perbandingan Kuota Item (BAST vs Proposal)', MARGIN.left, recapY);
  recapY += 2.8;

  const recapRows = result.itemComparisons.map((item) => [
    item.kodeItem,
    item.rincianBarangBast,
    String(item.kuotaBast),
    String(item.usulanKpm),
    String(item.terisi),
    String(item.barisKosong),
    String(item.dikeluarkan),
  ]);

  recapRows.push([
    'TOTAL',
    `Seluruh Paket Item (${result.itemComparisons.length} Kode)`,
    String(result.totals.kuotaBast),
    String(result.totals.usulanKpm),
    String(result.totals.terisi),
    String(result.totals.barisKosong),
    String(result.totals.dikeluarkan),
  ]);

  autoTable(doc, {
    startY: recapY,
    margin: { top: MARGIN.top, right: MARGIN.right, bottom: MARGIN.bottom, left: MARGIN.left },
    head: [
      [
        'Kode Item',
        'Rincian Paket Barang BAST',
        'Kuota BAST',
        'Usulan KPM',
        'Terisi (Masuk)',
        'Baris Kosong',
        'Dikeluarkan (Over Limit)',
      ],
    ],
    body: recapRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: { top: 2.2, right: 2.4, bottom: 2.2, left: 2.4 },
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
      valign: 'middle',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 24, halign: 'center', fontStyle: 'bold' },
      1: { cellWidth: 132, halign: 'left' },
      2: { cellWidth: 28, halign: 'center', fontStyle: 'bold' },
      3: { cellWidth: 28, halign: 'center' },
      4: { cellWidth: 30, halign: 'center', fontStyle: 'bold' },
      5: { cellWidth: 28, halign: 'center' },
      6: { cellWidth: 36, halign: 'center' },
    },
    didParseCell: (hookData) => {
      if (hookData.section === 'body' && hookData.row.index === recapRows.length - 1) {
        hookData.cell.styles.fillColor = [241, 245, 249];
        hookData.cell.styles.fontStyle = 'bold';
        hookData.cell.styles.textColor = [15, 23, 42];
      }
    },
  });

  // Footer nomor halaman di tiap halaman
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `MASDETA · Rekonsiliasi KPM & BAST Dinas   ·   Halaman ${p} dari ${pageCount}`,
      PAGE_W - MARGIN.right,
      PAGE_H - 5,
      { align: 'right' }
    );
  }

  const defaultFileName = `Troubleshooting_Rekonsiliasi_${result.proposalTitle}`;
  const saved = await saveOrOpenPdfDocument(doc, options?.fileName || defaultFileName);
  return { ...saved, count: result.mainRows.length };
}

export interface ExportRabPdfOptions {
  judul: string;
  summary: RabCalculatedSummary;
  fileName?: string;
}

export async function exportRabToPdf(
  options: ExportRabPdfOptions
): Promise<{ savedFileName: string; openedNative: boolean; count: number }> {
  const { summary } = options;
  const cleanTitle = (options.judul || 'RENCANA ANGGARAN BIAYA (RAB)').trim().toUpperCase();

  // A4 Portrait (210mm x 297mm)
  const PAGE_W = 210;
  const PAGE_H = 297;
  const MARGIN = { top: 14, right: 14, bottom: 14, left: 14 };
  const CONTENT_W = PAGE_W - MARGIN.left - MARGIN.right; // 182mm

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  }) as AutoTableDoc;

  // Judul dokumen rata tengah tebal (konsisten dengan PDF referensi)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  const titleLines = doc.splitTextToSize(cleanTitle, CONTENT_W) as string[];
  let cursorY = MARGIN.top + 2;
  titleLines.forEach((line) => {
    doc.text(line, PAGE_W / 2, cursorY, { align: 'center' });
    cursorY += 5.2;
  });
  cursorY += 2;

  // =========================================================================
  // BAGIAN 1: TABEL REKAPITULASI SELURUH BARANG (DIKELOMPOKKAN PER MASTER ITEM)
  // =========================================================================
  interface RecapRowMeta {
    isSpacer: boolean;
    isBalancer: boolean;
    isZero: boolean;
  }

  const recapBody: Array<Array<string | { content: string; colSpan?: number; styles?: Partial<Styles> }>> = [];
  const recapMeta: RecapRowMeta[] = [];

  summary.packages.forEach((pkg, pkgIdx) => {
    if (pkgIdx > 0) {
      recapBody.push([
        {
          content: '',
          colSpan: 5,
          styles: {
            fillColor: [255, 255, 255],
            minCellHeight: 3.2,
            cellPadding: 0,
            lineWidth: { top: 0.25, right: 0, bottom: 0.25, left: 0 },
            lineColor: [15, 23, 42],
          },
        },
      ]);
      recapMeta.push({ isSpacer: true, isBalancer: false, isZero: false });
    }

    pkg.subItems.forEach((sub) => {
      const isZero = sub.jumlahHarga === 0;
      recapBody.push([
        sub.namaBarang,
        `${sub.volumePerPaket} ${sub.satuan}`,
        formatRupiahCurrency(sub.hargaSatuan, { withDecimals: true }),
        `${sub.jumlahVolume} ${sub.satuan}`,
        formatRupiahCurrency(sub.jumlahHarga, { zeroAsDash: true }),
      ]);
      recapMeta.push({
        isSpacer: false,
        isBalancer: sub.isBalancer,
        isZero,
      });
    });
  });

  autoTable(doc, {
    startY: cursorY,
    margin: { top: MARGIN.top, right: MARGIN.right, bottom: MARGIN.bottom, left: MARGIN.left },
    head: [['Nama Barang', 'Volume Satuan', 'Harga Satuan', 'Jumlah Volume', 'Jumlah Harga']],
    body: recapBody,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.2,
      cellPadding: { top: 1.5, right: 2.2, bottom: 1.5, left: 2.2 },
      lineColor: [15, 23, 42],
      lineWidth: 0.22,
      textColor: [15, 23, 42],
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [248, 250, 252],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 8.4,
      halign: 'center',
      lineColor: [15, 23, 42],
      lineWidth: 0.28,
    },
    columnStyles: {
      0: { cellWidth: 54, halign: 'left' },
      1: { cellWidth: 24, halign: 'center' },
      2: { cellWidth: 36, halign: 'right' },
      3: { cellWidth: 26, halign: 'center' },
      4: { cellWidth: 42, halign: 'right' },
    },
    didParseCell: (hookData) => {
      if (hookData.section !== 'body') return;
      const meta = recapMeta[hookData.row.index];
      if (!meta || meta.isSpacer) return;
      if (hookData.column.index === 2 && meta.isBalancer) {
        hookData.cell.styles.textColor = [220, 38, 38]; // #DC2626
        hookData.cell.styles.fontStyle = 'bold';
      }
      if (hookData.column.index === 4 && meta.isZero) {
        hookData.cell.styles.textColor = [100, 116, 139];
      }
    },
  });

  // Ringkasan Total & Total Penerima di bawah Tabel 1
  let summaryY = (doc.lastAutoTable?.finalY ?? cursorY) + 3.5;
  if (summaryY + 24 > PAGE_H - MARGIN.bottom) {
    doc.addPage('a4', 'portrait');
    summaryY = MARGIN.top;
  }

  autoTable(doc, {
    startY: summaryY,
    margin: { top: MARGIN.top, right: MARGIN.right, bottom: MARGIN.bottom, left: MARGIN.left },
    body: [
      [
        {
          content: 'Total',
          colSpan: 4,
          styles: { halign: 'center', fontStyle: 'bold', textColor: [15, 23, 42] },
        },
        {
          content: formatRupiahCurrency(summary.totalTerhitung, { withDecimals: true }),
          styles: { halign: 'right', fontStyle: 'bold', textColor: [220, 38, 38] },
        },
      ],
      [
        {
          content: 'Total Penerima',
          colSpan: 3,
          styles: { halign: 'center', fontStyle: 'bold', fillColor: [248, 250, 252] },
        },
        {
          content: `${summary.totalPenerima} Orang`,
          styles: { halign: 'center', fontStyle: 'bold', fillColor: [248, 250, 252] },
        },
        {
          content: formatRupiahCurrency(summary.totalAnggaranTarget),
          styles: { halign: 'right', fontStyle: 'bold', fillColor: [248, 250, 252] },
        },
      ],
    ],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.6,
      cellPadding: { top: 2, right: 2.2, bottom: 2, left: 2.2 },
      lineColor: [15, 23, 42],
      lineWidth: 0.28,
      textColor: [15, 23, 42],
      valign: 'middle',
    },
    columnStyles: {
      0: { cellWidth: 54 },
      1: { cellWidth: 24 },
      2: { cellWidth: 36 },
      3: { cellWidth: 26 },
      4: { cellWidth: 42 },
    },
  });

  // =========================================================================
  // BAGIAN 2: TABEL RINCIAN PER MASTER ITEM (PER PAKET)
  // =========================================================================
  let pkgCursorY = (doc.lastAutoTable?.finalY ?? summaryY) + 8;

  // Pastikan Bagian 2 dimulai rapi (jika ruang tersisa < 48mm, pindah halaman baru)
  if (pkgCursorY + 48 > PAGE_H - MARGIN.bottom) {
    doc.addPage('a4', 'portrait');
    pkgCursorY = MARGIN.top;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('RINCIAN ANGGARAN PER PAKET MASTER ITEM', MARGIN.left, pkgCursorY);
  pkgCursorY += 3.2;

  summary.packages.forEach((pkg) => {
    const estimatedBoxHeight = 14 + (pkg.subItems.length + 1) * 6.4;
    if (pkgCursorY + estimatedBoxHeight > PAGE_H - MARGIN.bottom) {
      doc.addPage('a4', 'portrait');
      pkgCursorY = MARGIN.top;
    }

    const pkgBody: Array<Array<string | { content: string; rowSpan?: number; colSpan?: number; styles?: Partial<Styles> }>> = [];
    const balancerFlags: boolean[] = [];

    pkg.subItems.forEach((sub, subIdx) => {
      const row: Array<string | { content: string; rowSpan?: number; colSpan?: number; styles?: Partial<Styles> }> = [
        sub.namaBarang,
        `${sub.volumePerPaket} ${sub.satuan}`,
        formatRupiahCurrency(sub.hargaSatuan, { withDecimals: true }),
        `${sub.jumlahVolume} ${sub.satuan}`,
        formatRupiahCurrency(sub.jumlahHarga, { zeroAsDash: true }),
      ];

      if (subIdx === 0) {
        row.push({
          content: `${pkg.jumlahPenerima} Orang`,
          rowSpan: pkg.subItems.length,
          styles: {
            halign: 'center',
            valign: 'middle',
            fontStyle: 'bold',
            textColor: pkg.jumlahPenerima > 0 ? [15, 23, 42] : [148, 163, 184],
          },
        });
      }

      pkgBody.push(row);
      balancerFlags.push(sub.isBalancer);
    });

    // Footer Total per paket Master Item
    pkgBody.push([
      {
        content: `Total (${pkg.kode} · ${pkg.namaPaket})`,
        colSpan: 4,
        styles: {
          halign: 'center',
          fontStyle: 'bold',
          fillColor: [248, 250, 252],
          textColor: [15, 23, 42],
        },
      },
      {
        content: formatRupiahCurrency(pkg.subtotalHarga, { zeroAsDash: true }),
        styles: {
          halign: 'right',
          fontStyle: 'bold',
          fillColor: [248, 250, 252],
          textColor: pkg.subtotalHarga > 0 ? [15, 23, 42] : [100, 116, 139],
        },
      },
      {
        content: '',
        styles: {
          fillColor: [248, 250, 252],
        },
      },
    ]);

    autoTable(doc, {
      startY: pkgCursorY,
      margin: { top: MARGIN.top, right: MARGIN.right, bottom: MARGIN.bottom, left: MARGIN.left },
      head: [
        [
          'Nama & Jenis Barang',
          'Volume Satuan',
          'Harga Satuan',
          'Jumlah Volume',
          'Jumlah Harga',
          'Jumlah Penerima',
        ],
      ],
      body: pkgBody,
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: { top: 1.5, right: 2, bottom: 1.5, left: 2 },
        lineColor: [15, 23, 42],
        lineWidth: 0.22,
        textColor: [15, 23, 42],
        valign: 'middle',
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        fontSize: 8,
        halign: 'center',
        lineColor: [15, 23, 42],
        lineWidth: 0.25,
      },
      columnStyles: {
        0: { cellWidth: 48, halign: 'left' },
        1: { cellWidth: 22, halign: 'center' },
        2: { cellWidth: 32, halign: 'right' },
        3: { cellWidth: 22, halign: 'center' },
        4: { cellWidth: 34, halign: 'right' },
        5: { cellWidth: 24, halign: 'center' },
      },
      didParseCell: (hookData) => {
        if (hookData.section !== 'body') return;
        const idx = hookData.row.index;
        if (idx < balancerFlags.length && hookData.column.index === 2 && balancerFlags[idx]) {
          hookData.cell.styles.textColor = [220, 38, 38];
          hookData.cell.styles.fontStyle = 'bold';
        }
      },
    });

    pkgCursorY = (doc.lastAutoTable?.finalY ?? pkgCursorY) + 4.5;
  });

  // Baris Grand Total akhir dengan highlight merah muda lembut (sesuai PDF referensi)
  if (pkgCursorY + 14 > PAGE_H - MARGIN.bottom) {
    doc.addPage('a4', 'portrait');
    pkgCursorY = MARGIN.top;
  }

  autoTable(doc, {
    startY: pkgCursorY,
    margin: { top: MARGIN.top, right: MARGIN.right, bottom: MARGIN.bottom, left: MARGIN.left },
    body: [
      [
        {
          content: 'TOTAL',
          colSpan: 4,
          styles: {
            halign: 'center',
            fontStyle: 'bold',
            fontSize: 9.2,
            fillColor: [254, 205, 211], // #FECDD3
            textColor: [15, 23, 42],
          },
        },
        {
          content: formatRupiahCurrency(summary.totalTerhitung),
          colSpan: 2,
          styles: {
            halign: 'right',
            fontStyle: 'bold',
            fontSize: 9.2,
            fillColor: [254, 205, 211],
            textColor: [185, 28, 28], // #B91C1C
          },
        },
      ],
    ],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      cellPadding: { top: 2.3, right: 2.5, bottom: 2.3, left: 2.5 },
      lineColor: [15, 23, 42],
      lineWidth: 0.3,
      valign: 'middle',
    },
    columnStyles: {
      0: { cellWidth: 48 },
      1: { cellWidth: 22 },
      2: { cellWidth: 32 },
      3: { cellWidth: 22 },
      4: { cellWidth: 34 },
      5: { cellWidth: 24 },
    },
  });

  // Nomor halaman kecil di pojok kanan bawah
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `MASDETA · RAB ${summary.totalPenerima} KPM (Rp ${formatRupiahPlain(summary.totalTerhitung)})   ·   Halaman ${p} dari ${totalPages}`,
      PAGE_W - MARGIN.right,
      PAGE_H - 6,
      { align: 'right' }
    );
  }

  const safeBudgetLabel = formatRupiahPlain(summary.totalAnggaranTarget || summary.totalTerhitung);
  const defaultFileName = `RAB_${summary.totalPenerima}_KPM_Total_${safeBudgetLabel}`;
  const saved = await saveOrOpenPdfDocument(doc, options.fileName || defaultFileName);
  return { ...saved, count: summary.totalPenerima };
}

// ============================================================================
// EKSPOR PDF: CAT NOMOR BARANG (RENTANG NOMOR ITEM PER LOKASI / PROPOSAL)
// Mendukung pilihan orientasi Portrait & Landscape serta kertas A4 & F4.
// ============================================================================

export interface ExportCatNomorBarangPdfOptions {
  records: KpmRecord[];
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  wilayahList?: WilayahKabKota[];
  proposalSlotMap?: ProposalSlotMap;
  selectedYear: string;
  proposalNameFilter?: string;
  proposalTipeFilter?: 'all' | ProposalTipe;
  proposalKeysFilter?: string[];
  orientation: CatNomorOrientation;
  paperSize?: CatNomorPaperSize;
  fileName?: string;
}

export async function exportCatNomorBarangToPdf(
  options: ExportCatNomorBarangPdfOptions
): Promise<{
  savedFileName: string;
  openedNative: boolean;
  proposalCount: number;
  totalSlots: number;
}> {
  const orientation: CatNomorOrientation = options.orientation || 'landscape';
  const paperSize: CatNomorPaperSize = options.paperSize || 'a4';
  const matrix = buildCatNomorBarangMatrix(options);

  if (matrix.rows.length === 0) {
    throw new Error(
      'Tidak ada data proposal/KPM diterima pada filter terpilih untuk dicetak ke PDF Cat Nomor Barang.'
    );
  }

  // Ukuran halaman dalam mm: A4 (210x297) atau F4 (216x330)
  const shortSide = paperSize === 'f4' ? 216 : 210;
  const longSide = paperSize === 'f4' ? 330 : 297;
  const pageW = orientation === 'landscape' ? longSide : shortSide;
  const pageH = orientation === 'landscape' ? shortSide : longSide;

  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: [pageW, pageH],
    compress: true,
  });

  const isLandscape = orientation === 'landscape';
  const tipeBadgeText =
    options.proposalTipeFilter && options.proposalTipeFilter !== 'all'
      ? ` · Proposal ${options.proposalTipeFilter}`
      : '';
  const yearHeadingText =
    matrix.yearLabel === 'Semua Tahun'
      ? `Semua Tahun${tipeBadgeText}`
      : `Tahun ${matrix.yearLabel}${tipeBadgeText}`;

  // MODE 1 PROPOSAL (SATUAN): Cetak full 1 lembar ukuran besar dalam format grid kartu multi-baris
  if (matrix.rows.length === 1) {
    const singleRow = matrix.rows[0];
    const sMargin = isLandscape
      ? { top: 9, right: 9, bottom: 10, left: 9 }
      : { top: 9, right: 8, bottom: 10, left: 8 };
    const sPrintableW = pageW - sMargin.left - sMargin.right;

    // Header besar 1 proposal
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isLandscape ? 11.5 : 10);
    doc.setTextColor(30, 58, 95);
    doc.text('CAT NOMOR BARANG', sMargin.left, sMargin.top + 4);

    const rightHeaderTop = [
      singleRow.tahun ? `Tahun ${singleRow.tahun}` : matrix.yearLabel,
      singleRow.tipe ? `Proposal ${singleRow.tipe}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    doc.setFontSize(isLandscape ? 11 : 9.5);
    doc.setTextColor(30, 58, 95);
    doc.text(rightHeaderTop, pageW - sMargin.right, sMargin.top + 4, { align: 'right' });

    // Judul Lokasi / Proposal sangat besar
    let propTitleSize = isLandscape ? 22 : 17;
    const maxTitleW = sPrintableW * 0.7;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(propTitleSize);
    while (propTitleSize > 12 && doc.getTextWidth(singleRow.proposalName) > maxTitleW) {
      propTitleSize -= 0.8;
      doc.setFontSize(propTitleSize);
    }
    doc.setTextColor(15, 23, 42);
    doc.text(singleRow.proposalName, sMargin.left, sMargin.top + 13);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isLandscape ? 10.5 : 9);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Total ${singleRow.totalSlots} Nomor Slot · ${matrix.columns.length} Item`,
      pageW - sMargin.right,
      sMargin.top + 13,
      { align: 'right' }
    );

    doc.setDrawColor(30, 58, 95);
    doc.setLineWidth(0.75);
    doc.line(sMargin.left, sMargin.top + 17.5, pageW - sMargin.right, sMargin.top + 17.5);

    const gridStartY = sMargin.top + 21;
    const footerReserve = 7;
    const gridAvailH = pageH - sMargin.bottom - footerReserve - gridStartY;

    const totalCols = Math.max(1, matrix.columns.length);
    let cols = 5;
    if (isLandscape) {
      if (totalCols <= 4) cols = totalCols;
      else if (totalCols <= 8) cols = Math.ceil(totalCols / 2);
      else if (totalCols <= 10) cols = 5;
      else if (totalCols <= 12) cols = 4;
      else if (totalCols <= 15) cols = 5;
      else cols = 6;
    } else {
      if (totalCols <= 3) cols = totalCols;
      else if (totalCols <= 6) cols = 2;
      else if (totalCols <= 12) cols = 3;
      else cols = 4;
    }
    const gridRows = Math.max(1, Math.ceil(totalCols / cols));
    const gapX = isLandscape ? 4.5 : 3.8;
    const gapY = isLandscape ? 4.5 : 3.8;
    const cardW = (sPrintableW - gapX * (cols - 1)) / cols;
    const cardH = (gridAvailH - gapY * (gridRows - 1)) / gridRows;

    matrix.columns.forEach((col, idx) => {
      const rIdx = Math.floor(idx / cols);
      const cIdx = idx % cols;
      const x = sMargin.left + cIdx * (cardW + gapX);
      const y = gridStartY + rIdx * (cardH + gapY);

      const rangeText = singleRow.rangesByItem[col.code] || '—';
      const unitCount = singleRow.countsByItem[col.code] || 0;
      const hasItems = rangeText !== '—' && unitCount > 0;

      // Latar belakang kartu
      if (hasItems) {
        doc.setFillColor(255, 255, 255);
      } else {
        doc.setFillColor(248, 250, 252);
      }
      doc.roundedRect(x, y, cardW, cardH, 2.2, 2.2, 'F');

      // Pita header item di atas kartu
      const headerH = Math.min(22, Math.max(13, cardH * 0.28));
      if (hasItems) {
        doc.setFillColor(30, 58, 95);
      } else {
        doc.setFillColor(226, 232, 240);
      }
      doc.roundedRect(x, y, cardW, headerH, 2.2, 2.2, 'F');
      doc.rect(x, y + headerH * 0.45, cardW, headerH * 0.55, 'F');

      // Kode item besar & jumlah unit
      const codeFontSize = Math.min(18, Math.max(12.5, cardH * 0.24));
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(codeFontSize);
      if (hasItems) {
        doc.setTextColor(255, 255, 255);
      } else {
        doc.setTextColor(71, 85, 105);
      }
      doc.text(col.code, x + 3.2, y + headerH * 0.4, { baseline: 'middle' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(Math.min(10, Math.max(7.8, cardW * 0.145)));
      if (hasItems) {
        doc.setTextColor(191, 219, 254);
      } else {
        doc.setTextColor(100, 116, 139);
      }
      doc.text(hasItems ? `${unitCount} Unit` : 'Kosong', x + cardW - 3.2, y + headerH * 0.38, {
        align: 'right',
        baseline: 'middle',
      });

      // Nama item di bawah kode
      const subNameFont = Math.min(9.5, Math.max(7.2, cardH * 0.125));
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(subNameFont);
      if (hasItems) {
        doc.setTextColor(226, 232, 240);
      } else {
        doc.setTextColor(100, 116, 139);
      }
      const displaySubName = col.name && col.name.length <= 30 ? col.name : col.shortLabel;
      const wrappedSub = (
        doc.splitTextToSize(displaySubName, Math.max(14, cardW - 6.4)) as string[]
      ).slice(0, 1);
      doc.text(wrappedSub, x + 3.2, y + headerH * 0.77, { baseline: 'middle' });

      // Border luar kartu
      if (hasItems) {
        doc.setDrawColor(30, 58, 95);
        doc.setLineWidth(0.6);
      } else {
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.35);
      }
      doc.roundedRect(x, y, cardW, cardH, 2.2, 2.2, 'S');

      // Area isi rentang nomor barang sangat besar
      const bodyY = y + headerH;
      const bodyH = cardH - headerH;
      const cx = x + cardW / 2;
      const cy = bodyY + bodyH / 2;

      if (!hasItems) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(Math.min(28, bodyH * 0.45));
        doc.setTextColor(148, 163, 184);
        doc.text('—', cx, cy - 1.5, { align: 'center', baseline: 'middle' });
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.2);
        doc.text('Tidak ada penerima', cx, cy + 7, { align: 'center', baseline: 'middle' });
      } else {
        const lines = rangeText.split('\n').filter(Boolean);
        const maxWidthAllowed = Math.max(14, cardW - 6);
        const ptToMm = 25.4 / 72;
        const maxByHeight =
          lines.length === 1
            ? Math.min(36, ((bodyH - 8) * 0.56) / ptToMm)
            : lines.length === 2
              ? Math.min(26, ((bodyH - 8) / (2 * 1.28)) / ptToMm)
              : Math.min(20, ((bodyH - 6) / (lines.length * 1.24)) / ptToMm);

        let rangeFont = Math.max(12, maxByHeight);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(rangeFont);
        const longestLine = lines.reduce((a, b) => (a.length >= b.length ? a : b), '');
        while (rangeFont > 11 && doc.getTextWidth(longestLine) > maxWidthAllowed) {
          rangeFont -= 0.6;
          doc.setFontSize(rangeFont);
        }

        const lineHeightMm = rangeFont * ptToMm * 1.24;
        const blockH = lineHeightMm * lines.length;
        const firstLineY = cy - blockH / 2 + lineHeightMm / 2;

        doc.setTextColor(15, 23, 42);
        lines.forEach((line, lIdx) => {
          doc.text(line, cx, firstLineY + lIdx * lineHeightMm, {
            align: 'center',
            baseline: 'middle',
          });
        });
      }
    });

    // Footer halaman tunggal
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(isLandscape ? 8.2 : 7.5);
    doc.setTextColor(100, 116, 139);
    const footerY = pageH - 5;
    doc.text(
      `CAT NOMOR BARANG — ${singleRow.proposalName} (${rightHeaderTop})`,
      sMargin.left,
      footerY
    );
    doc.text(
      `Format Full 1 Lembar · ${singleRow.totalSlots} Nomor`,
      pageW - sMargin.right,
      footerY,
      { align: 'right' }
    );

    const orientationLabel = isLandscape ? 'Landscape' : 'Portrait';
    const paperLabel = paperSize.toUpperCase();
    const safeProp = singleRow.proposalName
      .replace(/[^a-zA-Z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '_')
      .slice(0, 40);
    const safeYear = (singleRow.tahun || matrix.yearLabel).replace(/\s+/g, '_');
    const safeTipe = singleRow.tipe ? `_${singleRow.tipe}` : '';
    const defaultFileName = `CAT_NOMOR_BARANG_${safeProp}_${safeYear}${safeTipe}_${orientationLabel}_${paperLabel}`;
    const saved = await saveOrOpenPdfDocument(doc, options.fileName || defaultFileName);

    return {
      ...saved,
      proposalCount: matrix.totalProposals,
      totalSlots: matrix.totalSlots,
    };
  }

  const margin = isLandscape
    ? { top: 11, right: 10, bottom: 13, left: 10 }
    : { top: 10, right: 7.5, bottom: 12, left: 7.5 };
  const printableW = pageW - margin.left - margin.right;

  const colCount = Math.max(1, matrix.columns.length);

  // Lebar kolom presisi: pastikan kolom Lokasi cukup lebar agar tidak memotong kata di tengah
  const noColW = isLandscape ? 11 : 8.5;
  const lokasiColW = isLandscape
    ? Math.min(60, Math.max(50, printableW * 0.2))
    : Math.min(40, Math.max(35, printableW * 0.195));
  const itemPoolW = Math.max(60, printableW - noColW - lokasiColW);
  const itemColW = itemPoolW / colCount;

  const locationYearSub =
    matrix.yearLabel === 'Semua Tahun' ? 'Semua Tahun' : `Tahun ${matrix.yearLabel}`;

  // Header judul hanya di halaman 1 (bersih seperti referensi Landscape)
  const titleY = margin.top + 4.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isLandscape ? 14 : 12);
  doc.setTextColor(30, 58, 95); // #1E3A5F
  doc.text('CAT NOMOR BARANG', margin.left, titleY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isLandscape ? 10.5 : 9.5);
  doc.setTextColor(51, 65, 85); // #334155
  doc.text(yearHeadingText, pageW - margin.right, titleY, { align: 'right' });

  doc.setDrawColor(30, 58, 95);
  doc.setLineWidth(0.45);
  doc.line(margin.left, titleY + 2.4, pageW - margin.right, titleY + 2.4);

  const tableStartY = titleY + 5.2;

  // Ukuran font dinamis agar angka rentang "01 – 08" selalu pas 1 baris
  const bodyFontSize = isLandscape
    ? colCount <= 10
      ? 8.8
      : colCount <= 12
        ? 8.0
        : 7.2
    : colCount <= 10
      ? 7.3
      : colCount <= 12
        ? 6.6
        : 6.0;
  const lokasiFontSize = isLandscape ? 8.6 : 7.2;
  const headCodeFontSize = isLandscape
    ? colCount <= 10
      ? 8.5
      : 7.6
    : colCount <= 10
      ? 7.2
      : 6.4;
  const headSubFontSize = isLandscape ? 6.8 : 5.6;

  // Susun header 2 baris: [No., Lokasi (rowSpan 2), ITEM (colSpan N)] + [kode & nama item]
  const headRow1 = [
    {
      content: 'No.',
      rowSpan: 2,
      styles: {
        halign: 'center' as const,
        valign: 'middle' as const,
        fontStyle: 'bold' as const,
        fontSize: isLandscape ? 8.8 : 7.5,
      },
    },
    {
      content: `Lokasi\n${locationYearSub}`,
      rowSpan: 2,
      styles: {
        halign: 'center' as const,
        valign: 'middle' as const,
        fontStyle: 'bold' as const,
        fontSize: isLandscape ? 8.5 : 7.3,
      },
    },
    {
      content: 'ITEM',
      colSpan: matrix.columns.length,
      styles: {
        halign: 'center' as const,
        valign: 'middle' as const,
        fontStyle: 'bold' as const,
        fontSize: isLandscape ? 8.8 : 7.6,
        cellPadding: { top: 1.8, right: 1, bottom: 1.8, left: 1 },
      },
    },
  ];

  const headRow2 = matrix.columns.map((col) => ({
    content: `${col.code}\n${col.shortLabel}`,
    styles: {
      halign: 'center' as const,
      valign: 'middle' as const,
      fontStyle: 'bold' as const,
      fontSize: headCodeFontSize,
      cellPadding: {
        top: isLandscape ? 2.0 : 1.5,
        right: 0.7,
        bottom: isLandscape ? 2.0 : 1.5,
        left: 0.7,
      },
    },
  }));

  const bodyRows = matrix.rows.map((row, idx) => {
    const lokasiLabel =
      matrix.yearLabel === 'Semua Tahun' && row.tahun
        ? `${row.proposalName} (${row.tahun})`
        : row.proposalName;

    return [
      String(idx + 1),
      lokasiLabel,
      ...matrix.columns.map((col) => row.rangesByItem[col.code] || '—'),
    ];
  });

  const columnStyles: Record<number, Partial<Styles>> = {
    0: {
      cellWidth: noColW,
      halign: 'center',
      fontStyle: 'bold',
      textColor: [51, 65, 85],
    },
    1: {
      cellWidth: lokasiColW,
      halign: 'left',
      fontStyle: 'bold',
      fontSize: lokasiFontSize,
      textColor: [15, 23, 42],
      cellPadding: {
        top: isLandscape ? 2.8 : 2.1,
        right: isLandscape ? 2.5 : 1.8,
        bottom: isLandscape ? 2.8 : 2.1,
        left: isLandscape ? 2.5 : 1.8,
      },
    },
  };

  matrix.columns.forEach((_, idx) => {
    columnStyles[idx + 2] = {
      cellWidth: itemColW,
      halign: 'center',
      fontStyle: 'bold',
      fontSize: bodyFontSize,
      cellPadding: {
        top: isLandscape ? 2.8 : 2.1,
        right: 0.6,
        bottom: isLandscape ? 2.8 : 2.1,
        left: 0.6,
      },
    };
  });

  autoTable(doc, {
    startY: tableStartY,
    margin: {
      top: margin.top,
      right: margin.right,
      bottom: margin.bottom,
      left: margin.left,
    },
    head: [headRow1, headRow2],
    body: bodyRows,
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: bodyFontSize,
      lineColor: [203, 213, 225], // #CBD5E1
      lineWidth: 0.25,
      valign: 'middle',
      overflow: 'linebreak',
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: [30, 58, 95], // #1E3A5F
      textColor: [255, 255, 255],
      lineColor: [51, 79, 115],
      lineWidth: 0.25,
      fontStyle: 'bold',
      halign: 'center',
      valign: 'middle',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252], // #F8FAFC
    },
    columnStyles,
    didParseCell: (hookData) => {
      // Baris 2 header item: kecilkan sub-nama secara visual menggunakan custom draw
      if (hookData.section === 'head' && hookData.row.index === 1) {
        hookData.cell.styles.textColor = [30, 58, 95]; // sembunyikan teks default, digambar 2 gaya di didDrawCell
      }
      if (hookData.section === 'head' && hookData.row.index === 0 && hookData.column.index === 1) {
        hookData.cell.styles.textColor = [30, 58, 95]; // digambar 2 gaya (Lokasi bold + Tahun normal) di didDrawCell
      }
      // Sel kosong "—" diberi warna abu lembut agar rentang nomor langsung menonjol
      if (hookData.section === 'body' && hookData.column.index >= 2) {
        const txt = String(hookData.cell.raw ?? '').trim();
        if (txt === '—' || txt === '-') {
          hookData.cell.styles.textColor = [148, 163, 184]; // #94A3B8
          hookData.cell.styles.fontStyle = 'normal';
        }
      }
    },
    didDrawCell: (hookData) => {
      if (hookData.section !== 'head') return;
      const { x, y, width, height } = hookData.cell;
      const cx = x + width / 2;

      // Gambar ulang header Lokasi (baris 1 bold, baris 2 tipis)
      if (hookData.row.index === 0 && hookData.column.index === 1) {
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(isLandscape ? 9 : 7.8);
        doc.text('Lokasi', cx, y + height * 0.43, { align: 'center', baseline: 'middle' });

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(isLandscape ? 7.6 : 6.4);
        doc.setTextColor(203, 213, 225);
        doc.text(locationYearSub, cx, y + height * 0.68, { align: 'center', baseline: 'middle' });
        return;
      }

      // Gambar ulang header tiap item (baris 1: KODE bold, baris 2: nama pendek normal)
      if (hookData.row.index === 1 && hookData.column.index >= 2) {
        const colMeta = matrix.columns[hookData.column.index - 2];
        if (!colMeta) return;

        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(headCodeFontSize);
        doc.text(colMeta.code, cx, y + height * 0.34, { align: 'center', baseline: 'middle' });

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(headSubFontSize);
        doc.setTextColor(219, 234, 254);
        const subLines = doc.splitTextToSize(colMeta.shortLabel, Math.max(8, width - 1.4)) as string[];
        const trimmedSub = subLines.slice(0, 2);
        const subStartY = trimmedSub.length > 1 ? y + height * 0.64 : y + height * 0.72;
        doc.text(trimmedSub, cx, subStartY, {
          align: 'center',
          baseline: 'middle',
          lineHeightFactor: 1.08,
        });
      }
    },
  });

  // Footer tiap halaman (kiri: judul + tahun, kanan: halaman)
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(isLandscape ? 8 : 7.2);
    doc.setTextColor(100, 116, 139);
    const footerY = pageH - 5.5;
    doc.text(`CAT NOMOR BARANG — ${yearHeadingText}`, margin.left, footerY);
    doc.text(`Halaman ${p} dari ${totalPages}`, pageW - margin.right, footerY, {
      align: 'right',
    });
  }

  const orientationLabel = isLandscape ? 'Landscape' : 'Portrait';
  const paperLabel = paperSize.toUpperCase();
  const safeYear = matrix.yearLabel.replace(/\s+/g, '_');
  const safeTipe =
    options.proposalTipeFilter && options.proposalTipeFilter !== 'all'
      ? `_${options.proposalTipeFilter}`
      : '';
  const defaultFileName = `CAT_NOMOR_BARANG_${safeYear}${safeTipe}_${orientationLabel}_${paperLabel}`;
  const saved = await saveOrOpenPdfDocument(doc, options.fileName || defaultFileName);

  return {
    ...saved,
    proposalCount: matrix.totalProposals,
    totalSlots: matrix.totalSlots,
  };
}

// ============================================================================
// EXPORT DAFTAR ABSENSI DINAS SOSIAL (F4 PORTRAIT · 216 × 330 mm)
// ============================================================================



export interface ExportAbsensiDinsosPdfOptions {
  records: KpmRecord[];
  allRecords?: KpmRecord[];
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  wilayahList?: WilayahKabKota[];
  proposalSlotMap?: ProposalSlotMap;
  schedules?: ScheduleEventItem[];
  scheduleBookId?: string;
  scheduleBooks?: ScheduleBook[];
  bastConfig?: BastTemplateConfig;
  reportTemplate?: ReportTemplateConfig;
  /** Jika diisi untuk 1 proposal spesifik, override jadwal/lokasi manual */
  manualOverride?: AbsensiManualOverride;
  /** Fallback jika proposal belum punya jadwal di buku yang dipilih */
  fallbackFields?: AbsensiManualOverride;
  /** Batasi ke 1 proposal spesifik (dari Detail Proposal) */
  singleProposal?: ProposalRecord;
  fileName?: string;
}

export async function exportAbsensiDinsosToPdf(
  options: ExportAbsensiDinsosPdfOptions
): Promise<{ savedFileName: string; openedNative: boolean; proposalCount: number; totalRows: number }> {
  const {
    records,
    allRecords,
    proposals,
    items,
    wilayahList = INITIAL_WILAYAH_LIST,
    proposalSlotMap = {},
    schedules = [],
    scheduleBookId,
    scheduleBooks,
    bastConfig = DEFAULT_BAST_TEMPLATE,
    reportTemplate,
    manualOverride,
    fallbackFields,
    singleProposal,
    fileName,
  } = options;

  const acceptedSource = (allRecords && allRecords.length > 0 ? allRecords : records).filter(
    (r) => r.validasi === 'accepted'
  );

  interface AbsensiTargetProposal {
    id: string;
    namaProposal: string;
    tahun: string;
  }

  // Tentukan daftar proposal target
  let targetProposals: AbsensiTargetProposal[] = [];
  if (singleProposal) {
    targetProposals = [
      {
        id: singleProposal.id,
        namaProposal: singleProposal.namaProposal,
        tahun: singleProposal.tahun,
      },
    ];
  } else {
    const proposalById = new Map<string, ProposalRecord>();
    proposals.forEach((p) => proposalById.set(p.id, p));

    const matchedIds = new Set<string>();
    const syntheticMap = new Map<string, AbsensiTargetProposal>();

    records.forEach((rec) => {
      if (rec.validasi !== 'accepted') return;
      const matched =
        (rec.proposalId ? proposalById.get(rec.proposalId) : undefined) ??
        proposals.find((p) => p.namaProposal === rec.proposal && p.tahun === rec.tahun) ??
        proposals.find((p) => p.namaProposal === rec.proposal);
      if (matched) {
        matchedIds.add(matched.id);
      } else if ((rec.proposal || '').trim()) {
        const synKey = `${rec.tahun || ''}::${rec.proposal.trim().toLowerCase()}`;
        if (!syntheticMap.has(synKey)) {
          syntheticMap.set(synKey, {
            id: `syn-${synKey}`,
            tahun: rec.tahun || '',
            namaProposal: rec.proposal.trim(),
          });
        }
      }
    });

    const listFromDb: AbsensiTargetProposal[] = proposals
      .filter((p) => matchedIds.has(p.id))
      .map((p) => ({ id: p.id, namaProposal: p.namaProposal, tahun: p.tahun }));
    const combined: AbsensiTargetProposal[] = [
      ...listFromDb,
      ...Array.from(syntheticMap.values()),
    ];

    // Urutkan konsisten berdasarkan Kecamatan -> Proposal -> Tahun
    const byKec = new Map<string, AbsensiTargetProposal[]>();
    combined.forEach((prop) => {
      const kec =
        resolveProposalKecamatanCategory(prop.namaProposal, proposals, prop.tahun, wilayahList) ||
        'Lainnya';
      const arr = byKec.get(kec) || [];
      arr.push(prop);
      byKec.set(kec, arr);
    });
    const sortedKecNames = Array.from(byKec.keys()).sort(sortKecamatanCategoryNames);
    targetProposals = sortedKecNames.flatMap((kec) =>
      sortProposalsWithinKecamatan(byKec.get(kec) || [], (p) => p.namaProposal)
    );
  }

  if (targetProposals.length === 0) {
    throw new Error('Tidak ada data proposal/KPM aktif untuk dibuatkan daftar absensi.');
  }

  const pageW = F4_PAPER_WIDTH_MM; // 216 mm
  const pageH = 330; // F4 Folio 216 × 330 mm (sesuai format Absen Dinsos)
  const marginX = 18;
  const contentW = pageW - marginX * 2; // 180 mm

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [pageW, pageH],
    compress: true,
  }) as AutoTableDoc;

  const kopConfig = resolveEffectiveBastConfig(bastConfig, undefined, undefined, reportTemplate);
  const logoUrl = (kopConfig.kopLogoDataUrl || '').trim() || DEFAULT_KOP_LOGO_URL;
  const loadedKopLogo = logoUrl ? await loadSingleImageForPdf(logoUrl) : null;

  let totalRowsRendered = 0;

  targetProposals.forEach((prop, propIdx) => {
    if (propIdx > 0) {
      doc.addPage();
    }

    const propRecords = acceptedSource.filter((r) =>
      r.proposalId
        ? r.proposalId === prop.id
        : r.proposal === prop.namaProposal && (!prop.tahun || r.tahun === prop.tahun)
    );

    const slotResolution = resolveProposalSlotStateForGroup(
      proposalSlotMap,
      prop.id,
      prop.namaProposal,
      prop.tahun
    );
    const mergedSlots = buildMergedProposalSlots({
      groupRecords: propRecords,
      slotState: slotResolution.state,
      proposals,
      catalog: items,
      wilayahList,
    });

    const rows: string[][] = mergedSlots.map((slot) => {
      const noStr = String(slot.slotNumber).padStart(2, '0');
      const namaStr = slot.kind === 'kpm' ? (slot.record.nama || '').trim().toUpperCase() : '';
      return [noStr, namaStr, '', ''];
    });
    totalRowsRendered += rows.length;

    // Resolve jadwal dari buku jadwal yang dipilih
    const matchedSchedule = resolveScheduleForProposalInBook(
      prop.namaProposal,
      prop.tahun,
      schedules,
      scheduleBookId,
      scheduleBooks
    );
    const autoFields = formatAbsensiScheduleFields(matchedSchedule);

    const isSingle = Boolean(singleProposal);
    const tanggalVal =
      (isSingle && manualOverride?.tanggal !== undefined
        ? manualOverride.tanggal
        : autoFields.tanggal || fallbackFields?.tanggal || ''
      ).trim();
    const hariVal =
      (isSingle && manualOverride?.hari !== undefined
        ? manualOverride.hari
        : autoFields.hari || fallbackFields?.hari || ''
      ).trim();
    const pukulVal =
      (isSingle && manualOverride?.pukul !== undefined
        ? manualOverride.pukul
        : autoFields.pukul || fallbackFields?.pukul || ''
      ).trim();
    const lokasiKegiatanVal =
      (isSingle && manualOverride?.lokasiKegiatan !== undefined
        ? manualOverride.lokasiKegiatan
        : prop.namaProposal || ''
      ).trim();

    // --- Blok Logo Provinsi (kiri) + Metadata Kegiatan (kanan) di Halaman 1 Proposal ---
    const metaTopY = 29;
    const metaX = marginX + 37; // x = 55mm
    const metaW = pageW - marginX - metaX; // 143mm
    const labelX = metaX + 1.5;
    const colonX = metaX + 34;
    const valX = metaX + 38;
    const valMaxW = metaW - 39.5;
    const baseRowH = 6.9;

    const metaRows: Array<{ label: string; value: string }> = [
      { label: 'Tanggal', value: tanggalVal },
      { label: 'Hari', value: hariVal },
      { label: 'Pukul', value: pukulVal },
      { label: 'Lokasi Kegiatan', value: lokasiKegiatanVal },
      { label: '', value: '' },
    ];

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor(0, 0, 0);
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.25);

    // Garis atas blok metadata
    doc.line(metaX, metaTopY, metaX + metaW, metaTopY);

    let cursorY = metaTopY;
    metaRows.forEach((row) => {
      const wrappedVal = row.value
        ? (doc.splitTextToSize(row.value, valMaxW) as string[])
        : [''];
      const rowHeight = Math.max(baseRowH, wrappedVal.length * 4.7 + 2.4);
      const textStartY = cursorY + 4.8;

      if (row.label) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10.5);
        doc.text(row.label, labelX, textStartY);
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10.5);
      doc.text(':', colonX, textStartY);

      if (row.value) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10.5);
        wrappedVal.forEach((line, lIdx) => {
          doc.text(line, valX, textStartY + lIdx * 4.7);
        });
      }

      cursorY += rowHeight;
      doc.line(metaX, cursorY, metaX + metaW, cursorY);
    });

    const metaTotalH = cursorY - metaTopY;

    // Gambar Logo Provinsi Kalimantan Barat di sebelah kiri blok metadata (proporsional & center vertikal)
    if (loadedKopLogo) {
      const boxW = 24;
      const boxH = Math.min(28, metaTotalH - 2);
      const ratio =
        loadedKopLogo.width > 0 && loadedKopLogo.height > 0
          ? loadedKopLogo.width / loadedKopLogo.height
          : 0.82;
      let drawW = boxW;
      let drawH = drawW / ratio;
      if (drawH > boxH) {
        drawH = boxH;
        drawW = drawH * ratio;
      }
      const logoX = marginX + (34 - drawW) / 2;
      const logoY = metaTopY + (metaTotalH - drawH) / 2;
      try {
        doc.addImage(loadedKopLogo.dataUrl, loadedKopLogo.format, logoX, logoY, drawW, drawH);
      } catch {
        // Lewati bila format gambar tidak didukung
      }
    }

    // --- Tabel Absensi 4 Kolom (No., Nama, Tanda Tangan, Keterangan) ---
    autoTable(doc, {
      startY: cursorY + 5,
      margin: { top: 28, right: marginX, bottom: 20, left: marginX },
      head: [['No.', 'Nama', 'Tanda Tangan', 'Keterangan']],
      body: rows.length > 0 ? rows : [['01', '', '', '']],
      theme: 'grid',
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      styles: {
        font: 'helvetica',
        fontSize: 10,
        textColor: [0, 0, 0],
        lineColor: [0, 0, 0],
        lineWidth: 0.25,
        valign: 'middle',
        cellPadding: { top: 2, right: 2.5, bottom: 2, left: 2.5 },
        minCellHeight: 10.2,
      },
      headStyles: {
        fillColor: [232, 236, 239],
        textColor: [0, 0, 0],
        fontStyle: 'bold',
        fontSize: 10.5,
        halign: 'center',
        valign: 'middle',
        minCellHeight: 9.5,
      },
      columnStyles: {
        0: { cellWidth: 14, halign: 'center' },
        1: { cellWidth: 76, halign: 'left' },
        2: { cellWidth: 46, halign: 'center' },
        3: { cellWidth: contentW - 14 - 76 - 46, halign: 'left' },
      },
    });
  });

  // --- Header & Footer Dinas Sosial Provinsi Kalimantan Barat pada SETIAP halaman ---
  const totalPages = doc.getNumberOfPages();
  const footerLine1 =
    'Jalan Sutan Syahrir Nomor 3 Pontianak, Kalimantan Barat 78116 Telepon (0561) 732523 \u2013 732524';
  const footerLine2 =
    'Laman www.dinsos.kalbarprov.go.id Pos-el dinsos@kalbarprov.go.id';

  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);

    // Header (sesuai Absen_Dinsos.pdf)
    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(13);
    doc.text('PEMERINTAH PROVINSI KALIMANTAN BARAT', pageW / 2, 14.5, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('DINAS SOSIAL', pageW / 2, 21.5, { align: 'center' });

    // Footer
    doc.setTextColor(71, 85, 105);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(footerLine1, pageW / 2, pageH - 12.5, { align: 'center' });
    doc.text(footerLine2, pageW / 2, pageH - 8.5, { align: 'center' });
  }

  const defaultFileName = singleProposal
    ? `Absensi_${singleProposal.tahun || 'DINSOS'}_${singleProposal.namaProposal}`
    : `Absensi_DINSOS_${targetProposals.length}_Proposal`;

  const saved = await saveOrOpenPdfDocument(doc, fileName || defaultFileName);

  return {
    ...saved,
    proposalCount: targetProposals.length,
    totalRows: totalRowsRendered,
  };
}

export interface ExportProposalChangeRecapPdfOptions {
  proposal: ProposalRecord;
  changes: ProposalChangeLogEntry[];
  items?: ItemBantuan[];
  wilayahList?: WilayahKabKota[];
  bastConfig?: BastTemplateConfig;
  reportTemplate?: ReportTemplateConfig;
  totalActiveKpm?: number;
  emptySlotsCount?: number;
  filterLabel?: string;
  fileName?: string;
}

function formatChangeTimestampId(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso || '-';
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'Mei',
    'Jun',
    'Jul',
    'Agu',
    'Sep',
    'Okt',
    'Nov',
    'Des',
  ];
  const dd = String(dt.getDate()).padStart(2, '0');
  const mm = months[dt.getMonth()] || 'Jan';
  const yy = dt.getFullYear();
  const hh = String(dt.getHours()).padStart(2, '0');
  const mi = String(dt.getMinutes()).padStart(2, '0');
  return `${dd} ${mm} ${yy}, ${hh}:${mi}`;
}

export async function exportProposalChangeRecapToPdf(
  options: ExportProposalChangeRecapPdfOptions
): Promise<{ savedFileName: string; openedNative: boolean; totalChanges: number }> {
  const {
    proposal,
    changes,
    items = [],
    wilayahList = INITIAL_WILAYAH_LIST,
    bastConfig = DEFAULT_BAST_TEMPLATE,
    reportTemplate,
    totalActiveKpm = 0,
    emptySlotsCount = 0,
    filterLabel,
    fileName,
  } = options;

  const pageW = F4_PAPER_WIDTH_MM; // 216 mm
  const pageH = 330; // F4 Folio 216 x 330 mm
  const marginX = 15;
  const contentW = pageW - marginX * 2; // 186 mm

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [pageW, pageH],
    compress: true,
  }) as AutoTableDoc;

  const kopConfig = resolveEffectiveBastConfig(bastConfig, undefined, undefined, reportTemplate);
  const logoUrl = (kopConfig.kopLogoDataUrl || '').trim() || DEFAULT_KOP_LOGO_URL;
  const loadedLogo = logoUrl ? await loadSingleImageForPdf(logoUrl) : null;

  // --- Kop Surat Dinas Sosial ---
  let y = 12;
  const logoBoxW = 16;
  if (loadedLogo) {
    const ratio =
      loadedLogo.width > 0 && loadedLogo.height > 0 ? loadedLogo.width / loadedLogo.height : 0.85;
    let drawW = 14;
    let drawH = drawW / ratio;
    if (drawH > 18) {
      drawH = 18;
      drawW = drawH * ratio;
    }
    try {
      doc.addImage(loadedLogo.dataUrl, loadedLogo.format, marginX + (logoBoxW - drawW) / 2, y, drawW, drawH);
    } catch {
      // Abaikan bila gagal render gambar
    }
  }

  const textCenterX = loadedLogo ? marginX + logoBoxW + (contentW - logoBoxW) / 2 : pageW / 2;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text((kopConfig.orgHeaderLine1 || 'PEMERINTAH PROVINSI KALIMANTAN BARAT').toUpperCase(), textCenterX, y + 4.5, {
    align: 'center',
  });
  doc.setFontSize(13.5);
  doc.text((kopConfig.orgHeaderLine2 || 'DINAS SOSIAL').toUpperCase(), textCenterX, y + 10, {
    align: 'center',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  const addrParts = [kopConfig.orgAddress1, kopConfig.orgAddress2].filter(Boolean).join(' · ');
  if (addrParts) {
    doc.text(addrParts, textCenterX, y + 14.5, { align: 'center' });
  }

  y += 19;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.6);
  doc.line(marginX, y, pageW - marginX, y);
  doc.setLineWidth(0.2);
  doc.line(marginX, y + 0.9, pageW - marginX, y + 0.9);
  y += 7;

  // --- Judul Laporan ---
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('REKAPITULASI PERUBAHAN DATA PROPOSAL', pageW / 2, y, { align: 'center' });
  y += 4.8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'Laporan Spesifik Pergantian Penerima Manfaat (KPM) & Perubahan Item Bantuan',
    pageW / 2,
    y,
    { align: 'center' }
  );
  y += 6;

  // --- Ringkasan Statistik & Metadata Proposal ---
  const dom = resolveProposalDomicile(proposal.namaProposal, [proposal], proposal.tahun, wilayahList);
  const wilayahLabel = [dom.kelurahan, dom.kecamatan, dom.kabKota].filter(Boolean).join(', ') || '-';
  const quotaTarget = proposal.jumlahKpm ?? 66;
  const countReplaced = changes.filter((c) => c.kind === 'kpm_replaced').length;
  const countItemChanged = changes.filter((c) => c.kind === 'item_changed').length;
  const countVacated = changes.filter((c) => c.kind === 'kpm_vacated').length;
  const countAdded = changes.filter((c) => c.kind === 'kpm_added').length;

  const summaryParts = [
    countReplaced > 0 ? `${countReplaced} Pergantian KPM` : '',
    countItemChanged > 0 ? `${countItemChanged} Pergantian Item` : '',
    countVacated > 0 ? `${countVacated} KPM Keluar / Kosong` : '',
    countAdded > 0 ? `${countAdded} KPM Masuk` : '',
  ].filter(Boolean);

  const metaBoxStartY = y;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, metaBoxStartY, contentW, 24, 1.5, 1.5, 'FD');

  doc.setFontSize(8.5);
  const leftColX = marginX + 3;
  const leftValX = marginX + 30;
  const rightColX = marginX + 98;
  const rightValX = marginX + 126;

  const drawMetaPair = (lx: number, vx: number, rowY: number, label: string, val: string, maxW: number) => {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(label, lx, rowY);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    const clipped = doc.splitTextToSize(val || '-', maxW)[0] || '-';
    doc.text(clipped, vx, rowY);
  };

  drawMetaPair(leftColX, leftValX, metaBoxStartY + 5.5, 'Nama Proposal', `: ${proposal.namaProposal}`, 64);
  drawMetaPair(
    leftColX,
    leftValX,
    metaBoxStartY + 11.2,
    'Tahun / Tipe',
    `: ${proposal.tahun || '-'} (${proposal.tipe || 'Murni'})`,
    64
  );
  drawMetaPair(leftColX, leftValX, metaBoxStartY + 16.9, 'Wilayah', `: ${wilayahLabel}`, 64);

  drawMetaPair(
    rightColX,
    rightValX,
    metaBoxStartY + 5.5,
    'KPM / Kuota',
    `: ${totalActiveKpm} / ${quotaTarget} KPM${emptySlotsCount > 0 ? ` (${emptySlotsCount} Kosong)` : ''}`,
    57
  );
  drawMetaPair(rightColX, rightValX, metaBoxStartY + 11.2, 'No. BAST', `: ${kopConfig.nomorBast || '-'}`, 57);
  drawMetaPair(
    rightColX,
    rightValX,
    metaBoxStartY + 16.9,
    'Total Catatan',
    `: ${changes.length} Perubahan${filterLabel ? ` (${filterLabel})` : ''}`,
    57
  );

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.setFontSize(7.8);
  const ringkasanText =
    summaryParts.length > 0 ? `Rincian: ${summaryParts.join(' · ')}` : 'Rincian: Belum ada catatan perubahan';
  doc.text(ringkasanText, leftColX, metaBoxStartY + 21.8);

  y = metaBoxStartY + 28.5;

  const getItemDisplay = (code?: string) => {
    const clean = (code || '').trim();
    if (!clean) return '-';
    const found = items.find(
      (it) => it.code.trim().toUpperCase() === clean.toUpperCase() && (!proposal.tahun || it.tahun === proposal.tahun)
    ) ?? items.find((it) => it.code.trim().toUpperCase() === clean.toUpperCase());
    return found && found.name !== found.code ? `${found.code} (${found.name})` : clean;
  };

  const kindLabelMap: Record<ProposalChangeLogEntry['kind'], string> = {
    kpm_replaced: 'Pergantian\nKPM',
    item_changed: 'Pergantian\nItem',
    kpm_vacated: 'KPM Keluar\n(Kosong)',
    kpm_added: 'KPM Masuk\n(Baru)',
  };

  const bodyRows = changes.map((entry, idx) => {
    const slotText =
      entry.slotNumber && entry.slotNumber > 0
        ? `#${String(entry.slotNumber).padStart(2, '0')}`
        : '-';
    const jenisText = kindLabelMap[entry.kind] || entry.kind;

    let beforeLines: string[] = [];
    let afterLines: string[] = [];

    if (entry.kind === 'kpm_replaced') {
      beforeLines = [
        (entry.oldKpmName || '-').toUpperCase(),
        entry.oldNik ? `NIK: ${entry.oldNik}` : '',
        `Item: ${getItemDisplay(entry.oldItem)}`,
        entry.oldKelurahan ? `Kel. ${entry.oldKelurahan}` : '',
      ].filter(Boolean);
      afterLines = [
        (entry.newKpmName || '-').toUpperCase(),
        entry.newNik ? `NIK: ${entry.newNik}` : '',
        `Item: ${getItemDisplay(entry.newItem)}`,
        entry.newKelurahan ? `Kel. ${entry.newKelurahan}` : '',
      ].filter(Boolean);
    } else if (entry.kind === 'item_changed') {
      const kpmTitle = (entry.oldKpmName || entry.newKpmName || '-').toUpperCase();
      beforeLines = [
        kpmTitle,
        entry.oldNik ? `NIK: ${entry.oldNik}` : '',
        `Item Lama: ${getItemDisplay(entry.oldItem)}`,
      ].filter(Boolean);
      afterLines = [
        kpmTitle,
        `Item Baru: ${getItemDisplay(entry.newItem)}`,
      ].filter(Boolean);
    } else if (entry.kind === 'kpm_vacated') {
      beforeLines = [
        (entry.oldKpmName || '-').toUpperCase(),
        entry.oldNik ? `NIK: ${entry.oldNik}` : '',
        `Item: ${getItemDisplay(entry.oldItem)}`,
        entry.oldKelurahan ? `Kel. ${entry.oldKelurahan}` : '',
      ].filter(Boolean);
      afterLines = ['(Baris Kosong — Menunggu Pengganti)'];
    } else {
      beforeLines = ['(Slot / Pendaftaran Baru)'];
      afterLines = [
        (entry.newKpmName || '-').toUpperCase(),
        entry.newNik ? `NIK: ${entry.newNik}` : '',
        `Item: ${getItemDisplay(entry.newItem)}`,
        entry.newKelurahan ? `Kel. ${entry.newKelurahan}` : '',
      ].filter(Boolean);
    }

    const noteLines = [
      formatChangeTimestampId(entry.timestamp),
      entry.actorName ? `Oleh: ${entry.actorName}` : '',
      entry.reason ? `Ket: ${entry.reason}` : '',
    ].filter(Boolean);

    return [
      String(idx + 1),
      slotText,
      jenisText,
      beforeLines.join('\n'),
      afterLines.join('\n'),
      noteLines.join('\n'),
    ];
  });

  if (bodyRows.length === 0) {
    bodyRows.push([
      '-',
      '-',
      '-',
      'Belum ada catatan pergantian KPM atau perubahan item pada proposal ini.',
      '-',
      '-',
    ]);
  }

  autoTable(doc, {
    startY: y,
    margin: { top: 16, right: marginX, bottom: 20, left: marginX },
    head: [
      [
        'NO',
        'NO.\nURUT',
        'JENIS\nPERUBAHAN',
        'DATA LAMA (SEBELUM)',
        'DATA BARU (PENGGANTI / SESUDAH)',
        'WAKTU & KETERANGAN',
      ],
    ],
    body: bodyRows,
    theme: 'grid',
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    styles: {
      font: 'helvetica',
      fontSize: 8.2,
      textColor: [15, 23, 42],
      lineColor: [148, 163, 184],
      lineWidth: 0.2,
      valign: 'top',
      cellPadding: { top: 2.2, right: 2.2, bottom: 2.2, left: 2.2 },
    },
    headStyles: {
      fillColor: [15, 118, 110], // teal-700 resmi
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'center',
      valign: 'middle',
      minCellHeight: 9,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 9, halign: 'center' },
      1: { cellWidth: 14, halign: 'center', fontStyle: 'bold' },
      2: { cellWidth: 25, halign: 'center', fontStyle: 'bold' },
      3: { cellWidth: 51, halign: 'left' },
      4: { cellWidth: 51, halign: 'left' },
      5: { cellWidth: contentW - 9 - 14 - 25 - 51 - 51, halign: 'left', fontSize: 7.7 },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 2 && changes[data.row.index]) {
        const kind = changes[data.row.index].kind;
        if (kind === 'kpm_replaced') {
          data.cell.styles.textColor = [15, 118, 110];
        } else if (kind === 'item_changed') {
          data.cell.styles.textColor = [29, 78, 216];
        } else if (kind === 'kpm_vacated') {
          data.cell.styles.textColor = [180, 83, 9];
        } else {
          data.cell.styles.textColor = [4, 120, 87];
        }
      }
    },
  });

  // --- Blok Tanda Tangan di Akhir ---
  const finalY = doc.lastAutoTable?.finalY ?? y + 30;
  const sigHeight = 36;
  let sigY = finalY + 10;
  if (sigY + sigHeight > pageH - 18) {
    doc.addPage();
    sigY = 20;
  }

  const cityName = (reportTemplate?.city || 'Pontianak').trim() || 'Pontianak';
  const nowDate = new Date();
  const monthsLong = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
  ];
  const datePrintedStr = `${nowDate.getDate()} ${monthsLong[nowDate.getMonth()] || ''} ${nowDate.getFullYear()}`;
  const sigX = pageW - marginX - 66;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  doc.text(`${cityName}, ${datePrintedStr}`, sigX, sigY);
  doc.text(
    (reportTemplate?.signatoryTitle || 'Koordinator / Penanggung Jawab').trim(),
    sigX,
    sigY + 4.8
  );

  const sigName = (reportTemplate?.signatoryName || '').trim();
  const sigNip = formatOfficialNipLine(reportTemplate?.signatoryNip);
  if (sigName) {
    doc.setFont('helvetica', 'bold');
    doc.text(sigName, sigX, sigY + 23);
    doc.setFont('helvetica', 'normal');
    if (sigNip) {
      doc.setFontSize(8.2);
      doc.text(sigNip, sigX, sigY + 27.5);
    }
  } else {
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.25);
    doc.line(sigX, sigY + 23, sigX + 58, sigY + 23);
  }

  // Footer nomor halaman pada setiap halaman
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Rekap Perubahan Proposal · ${proposal.namaProposal} (${proposal.tahun || '-'})`,
      marginX,
      pageH - 9
    );
    doc.text(`Halaman ${p} dari ${totalPages}`, pageW - marginX, pageH - 9, { align: 'right' });
  }

  const defaultName = `Rekap_Perubahan_${proposal.tahun || 'Proposal'}_${proposal.namaProposal}`;
  const saved = await saveOrOpenPdfDocument(doc, fileName || defaultName);

  return {
    ...saved,
    totalChanges: changes.length,
  };
}

export interface ExportAbsenDinasPesertaPdfOptions {
  variant: AbsenDinasVariant;
  records: KpmRecord[];
  allRecords?: KpmRecord[];
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  wilayahList?: WilayahKabKota[];
  proposalSlotMap?: ProposalSlotMap;
  singleProposal?: Pick<ProposalRecord, 'id' | 'namaProposal' | 'tahun'>;
  extraBlankRows?: number;
  locationOverride?: string;
  handoverName?: string;
  handoverNip?: string;
  fileName?: string;
}

function formatAbsenDinasAddress(
  rec: KpmRecord,
  proposals: ProposalRecord[],
  wilayahList: WilayahKabKota[]
): string {
  const dom = resolveKpmDomicile(rec, proposals, wilayahList);
  const rawAddr = (rec.alamat || '').trim().toUpperCase();

  const pad3 = (v?: string) => {
    const t = (v || '').trim();
    if (!t || t === '-') return '';
    return /^\d+$/.test(t) ? t.padStart(3, '0') : t.toUpperCase();
  };
  const rtStr = pad3(rec.rt);
  const rwStr = pad3(rec.rw);
  const rtRwPart =
    rtStr && rwStr
      ? `RT ${rtStr} RW ${rwStr}`
      : rtStr
        ? `RT ${rtStr}`
        : rwStr
          ? `RW ${rwStr}`
          : '';

  const hasRt = /\bRT\s*\d/i.test(rawAddr);
  const kelName = (dom.kelurahan || rec.kelurahan || '').trim().toUpperCase();
  const kecName = (dom.kecamatan || rec.kecamatan || '').trim().toUpperCase();
  const kotaName = (dom.kabKota || rec.kabKota || '').trim().toUpperCase();

  const tokens: string[] = [];
  if (rawAddr) tokens.push(rawAddr);
  if (rtRwPart && !hasRt) tokens.push(rtRwPart);
  if (kelName && !rawAddr.includes(kelName)) {
    tokens.push(kelName.startsWith('KELURAHAN') ? kelName : `KELURAHAN ${kelName}`);
  }
  if (kecName && !rawAddr.includes(kecName)) {
    tokens.push(kecName.startsWith('KECAMATAN') ? kecName : `KECAMATAN ${kecName}`);
  }
  if (kotaName && !rawAddr.includes(kotaName)) {
    tokens.push(kotaName);
  }

  return tokens.join(' ') || '-';
}

export async function exportAbsenDinasPesertaToPdf(
  options: ExportAbsenDinasPesertaPdfOptions
): Promise<{ savedFileName: string; openedNative: boolean; proposalCount: number; totalRows: number }> {
  const {
    variant,
    records,
    allRecords,
    proposals,
    items,
    wilayahList = INITIAL_WILAYAH_LIST,
    proposalSlotMap = {},
    singleProposal,
    extraBlankRows = 0,
    locationOverride,
    handoverName,
    handoverNip,
    fileName,
  } = options;

  const acceptedSource = (allRecords && allRecords.length > 0 ? allRecords : records).filter(
    (r) => r.validasi === 'accepted'
  );

  interface TargetProp {
    id: string;
    namaProposal: string;
    tahun: string;
  }

  let targetProposals: TargetProp[] = [];
  if (singleProposal) {
    targetProposals = [
      {
        id: singleProposal.id,
        namaProposal: singleProposal.namaProposal,
        tahun: singleProposal.tahun,
      },
    ];
  } else {
    const proposalById = new Map<string, ProposalRecord>();
    proposals.forEach((p) => proposalById.set(p.id, p));
    const matchedIds = new Set<string>();
    const syntheticMap = new Map<string, TargetProp>();

    records.forEach((rec) => {
      if (rec.validasi !== 'accepted') return;
      const matched =
        (rec.proposalId ? proposalById.get(rec.proposalId) : undefined) ??
        proposals.find((p) => p.namaProposal === rec.proposal && p.tahun === rec.tahun) ??
        proposals.find((p) => p.namaProposal === rec.proposal);
      if (matched) {
        matchedIds.add(matched.id);
      } else if ((rec.proposal || '').trim()) {
        const synKey = `${rec.tahun || ''}::${rec.proposal.trim().toLowerCase()}`;
        if (!syntheticMap.has(synKey)) {
          syntheticMap.set(synKey, {
            id: `syn-${synKey}`,
            tahun: rec.tahun || '',
            namaProposal: rec.proposal.trim(),
          });
        }
      }
    });

    const listFromDb: TargetProp[] = proposals
      .filter((p) => matchedIds.has(p.id))
      .map((p) => ({ id: p.id, namaProposal: p.namaProposal, tahun: p.tahun }));
    const combined: TargetProp[] = [...listFromDb, ...Array.from(syntheticMap.values())];

    const byKec = new Map<string, TargetProp[]>();
    combined.forEach((prop) => {
      const kec =
        resolveProposalKecamatanCategory(prop.namaProposal, proposals, prop.tahun, wilayahList) ||
        'Lainnya';
      const arr = byKec.get(kec) || [];
      arr.push(prop);
      byKec.set(kec, arr);
    });
    const sortedKecNames = Array.from(byKec.keys()).sort(sortKecamatanCategoryNames);
    targetProposals = sortedKecNames.flatMap((kec) =>
      sortProposalsWithinKecamatan(byKec.get(kec) || [], (p) => p.namaProposal)
    );
  }

  if (targetProposals.length === 0) {
    throw new Error('Tidak ada data proposal/KPM aktif untuk dibuatkan absen dinas.');
  }

  const pageW = F4_PAPER_WIDTH_MM; // 216 mm
  const pageH = 330; // F4 Folio 216 x 330 mm
  const marginX = 13;
  const contentW = pageW - marginX * 2; // 190 mm

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [pageW, pageH],
    compress: true,
  }) as AutoTableDoc;

  const extraCount = Math.max(0, Math.min(30, Math.floor(extraBlankRows || 0)));
  let totalRowsRendered = 0;

  targetProposals.forEach((prop, propIdx) => {
    if (propIdx > 0) {
      doc.addPage();
    }

    const propRecords = acceptedSource.filter((r) =>
      r.proposalId
        ? r.proposalId === prop.id
        : r.proposal === prop.namaProposal && (!prop.tahun || r.tahun === prop.tahun)
    );
    const slotResolution = resolveProposalSlotStateForGroup(
      proposalSlotMap,
      prop.id,
      prop.namaProposal,
      prop.tahun
    );
    const mergedSlots = buildMergedProposalSlots({
      groupRecords: propRecords,
      slotState: slotResolution.state,
      proposals,
      catalog: items,
      wilayahList,
    });

    const rows: string[][] = mergedSlots.map((slot) => {
      const noStr = String(slot.slotNumber);
      if (slot.kind !== 'kpm') {
        return [noStr, '', '', '', ''];
      }
      const rec = slot.record;
      const namaStr = (rec.nama || '').trim().toUpperCase();
      const nikStr = (rec.nikKtp || '').replace(/\D/g, '') || (rec.nikKtp || '').trim();
      const addrStr = formatAbsenDinasAddress(rec, proposals, wilayahList);
      return [noStr, namaStr, nikStr, addrStr, ''];
    });

    const lastNum =
      mergedSlots.length > 0 ? mergedSlots[mergedSlots.length - 1].slotNumber : 0;
    const minMakanMinumEnd = variant === 'makan_minum' ? 70 : 0;
    const targetEndNum = Math.max(minMakanMinumEnd, lastNum + extraCount);
    for (let nextNum = lastNum + 1; nextNum <= targetEndNum; nextNum += 1) {
      rows.push([String(nextNum), '', '', '', '']);
    }
    if (rows.length === 0) {
      rows.push(['1', '', '', '', '']);
    }
    totalRowsRendered += rows.length;

    const locationText =
      (singleProposal && locationOverride?.trim()
        ? locationOverride.trim().toUpperCase()
        : formatAbsenDinasLocationText(prop.namaProposal, proposals, prop.tahun, wilayahList)
      ).trim();

    const titlePrefix =
      variant === 'makan_minum'
        ? 'DAFTAR MAKAN MINUM PESERTA PENERIMA BANTUAN PERALATAN KERJA DI'
        : 'DAFTAR HADIR PESERTA PENERIMA BANTUAN PERALATAN KERJA DI';
    const fullTitle = `${titlePrefix} ${locationText}`.trim();

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(0, 0, 0);
    const titleLines = doc.splitTextToSize(fullTitle, contentW - 8) as string[];
    const titleStartY = 17;
    titleLines.forEach((line, idx) => {
      doc.text(line, pageW / 2, titleStartY + idx * 4.8, { align: 'center' });
    });

    const tableStartY = titleStartY + titleLines.length * 4.8 + 2.5;

    autoTable(doc, {
      startY: tableStartY,
      margin: { top: 14, right: marginX, bottom: 14, left: marginX },
      head: [['NO', 'NAMA', 'NIK', 'ALAMAT', 'TANDA TANGAN']],
      body: rows,
      theme: 'grid',
      showHead: 'firstPage',
      rowPageBreak: 'avoid',
      styles: {
        font: 'times',
        fontSize: 8.5,
        textColor: [0, 0, 0],
        lineColor: [0, 0, 0],
        lineWidth: 0.25,
        valign: 'middle',
        cellPadding: { top: 2, right: 2, bottom: 2, left: 2 },
        minCellHeight: 13.6,
      },
      headStyles: {
        font: 'helvetica',
        fillColor: [255, 255, 255],
        textColor: [0, 0, 0],
        fontStyle: 'bold',
        fontSize: 9,
        halign: 'center',
        valign: 'middle',
        minCellHeight: 7.5,
        lineWidth: 0.3,
        lineColor: [0, 0, 0],
      },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 42, halign: 'left' },
        2: { cellWidth: 33, halign: 'center' },
        3: { cellWidth: 68, halign: 'left', fontSize: 8 },
        4: { cellWidth: contentW - 10 - 42 - 33 - 68, halign: 'center' },
      },
    });

    // Untuk Daftar Makan & Minum, tambahkan blok YANG MENYERAHKAN + NIP di akhir tabel
    if (variant === 'makan_minum') {
      const finalY = doc.lastAutoTable?.finalY ?? tableStartY + 20;
      const sigBlockH = 34;
      let sigY = finalY + 5.5;
      if (sigY + sigBlockH > pageH - 10) {
        doc.addPage();
        sigY = 20;
      }

      const sigX = pageW - marginX - 54;
      doc.setFont('times', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(0, 0, 0);
      doc.text('YANG MENYERAHKAN,', sigX, sigY);

      const cleanHandoverName = (handoverName || '').trim();
      const cleanHandoverNip = normalizePejabatNipNumber(handoverNip).trim();
      const nameY = sigY + 22;

      if (cleanHandoverName) {
        doc.setFont('times', 'bold');
        doc.text(`( ${cleanHandoverName} )`, sigX, nameY);
      } else {
        doc.setFont('times', 'normal');
        doc.text('(                                   )', sigX, nameY);
      }

      doc.setFont('times', 'normal');
      doc.text(cleanHandoverNip ? `NIP. ${cleanHandoverNip}` : 'NIP.', sigX, nameY + 4.5);
    }
  });

  const prefixName = variant === 'makan_minum' ? 'Daftar_Makan_Minum' : 'Daftar_Hadir';
  const defaultFileName = singleProposal
    ? `${prefixName}_${singleProposal.tahun || 'DINSOS'}_${singleProposal.namaProposal}`
    : `${prefixName}_DINSOS_${targetProposals.length}_Proposal`;

  const saved = await saveOrOpenPdfDocument(doc, fileName || defaultFileName);

  return {
    ...saved,
    proposalCount: targetProposals.length,
    totalRows: totalRowsRendered,
  };
}



export interface ExportAbsenArsipPdfOptions {
  records: KpmRecord[];
  allRecords?: KpmRecord[];
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  wilayahList?: WilayahKabKota[];
  proposalSlotMap?: ProposalSlotMap;
  schedules?: ScheduleEventItem[];
  scheduleBookId?: string;
  scheduleBooks?: ScheduleBook[];
  singleProposal?: ProposalRecord;
  manualOverride?: AbsenArsipManualOverride;
  fallbackFields?: AbsenArsipManualOverride;
  footerYearOverride?: string;
  extraBlankRows?: number;
  logoUrl?: string;
  fileName?: string;
}

export async function exportAbsenArsipToPdf(
  options: ExportAbsenArsipPdfOptions
): Promise<{ savedFileName: string; openedNative: boolean; proposalCount: number; totalRows: number }> {
  const {
    records,
    allRecords,
    proposals,
    items,
    wilayahList = INITIAL_WILAYAH_LIST,
    proposalSlotMap = {},
    schedules = [],
    scheduleBookId,
    scheduleBooks,
    singleProposal,
    manualOverride,
    fallbackFields,
    footerYearOverride,
    extraBlankRows = 0,
    logoUrl = DEFAULT_DPRD_LOGO_URL,
    fileName,
  } = options;

  const acceptedSource = (allRecords && allRecords.length > 0 ? allRecords : records).filter(
    (r) => r.validasi === 'accepted'
  );

  interface TargetProp {
    id: string;
    namaProposal: string;
    tahun: string;
  }

  let targetProposals: TargetProp[] = [];
  if (singleProposal) {
    targetProposals = [
      {
        id: singleProposal.id,
        namaProposal: singleProposal.namaProposal,
        tahun: singleProposal.tahun,
      },
    ];
  } else {
    const proposalById = new Map<string, ProposalRecord>();
    proposals.forEach((p) => proposalById.set(p.id, p));
    const matchedIds = new Set<string>();
    const syntheticMap = new Map<string, TargetProp>();

    records.forEach((rec) => {
      if (rec.validasi !== 'accepted') return;
      const matched =
        (rec.proposalId ? proposalById.get(rec.proposalId) : undefined) ??
        proposals.find((p) => p.namaProposal === rec.proposal && p.tahun === rec.tahun) ??
        proposals.find((p) => p.namaProposal === rec.proposal);
      if (matched) {
        matchedIds.add(matched.id);
      } else if ((rec.proposal || '').trim()) {
        const synKey = `${rec.tahun || ''}::${rec.proposal.trim().toLowerCase()}`;
        if (!syntheticMap.has(synKey)) {
          syntheticMap.set(synKey, {
            id: `syn-${synKey}`,
            tahun: rec.tahun || '',
            namaProposal: rec.proposal.trim(),
          });
        }
      }
    });

    const listFromDb: TargetProp[] = proposals
      .filter((p) => matchedIds.has(p.id))
      .map((p) => ({ id: p.id, namaProposal: p.namaProposal, tahun: p.tahun }));
    const combined: TargetProp[] = [...listFromDb, ...Array.from(syntheticMap.values())];

    const byKec = new Map<string, TargetProp[]>();
    combined.forEach((prop) => {
      const kec =
        resolveProposalKecamatanCategory(prop.namaProposal, proposals, prop.tahun, wilayahList) ||
        'Lainnya';
      const arr = byKec.get(kec) || [];
      arr.push(prop);
      byKec.set(kec, arr);
    });
    const sortedKecNames = Array.from(byKec.keys()).sort(sortKecamatanCategoryNames);
    targetProposals = sortedKecNames.flatMap((kec) =>
      sortProposalsWithinKecamatan(byKec.get(kec) || [], (p) => p.namaProposal)
    );
  }

  if (targetProposals.length === 0) {
    throw new Error('Tidak ada data proposal/KPM aktif untuk dibuatkan Absen Arsip.');
  }

  const pageW = F4_PAPER_WIDTH_MM; // 216 mm
  const pageH = 330; // F4 Folio 216 x 330 mm
  const marginX = 18;
  const contentW = pageW - marginX * 2; // 180 mm

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [pageW, pageH],
    compress: true,
  }) as AutoTableDoc;

  const loadedDprdLogo = logoUrl ? await loadSingleImageForPdf(logoUrl) : null;
  const extraCount = Math.max(0, Math.min(30, Math.floor(extraBlankRows || 0)));
  let totalRowsRendered = 0;
  const pageFooterYearMap = new Map<number, string>();

  targetProposals.forEach((prop, propIdx) => {
    if (propIdx > 0) {
      doc.addPage();
    }
    const proposalStartPage = doc.getNumberOfPages();

    const propRecords = acceptedSource.filter((r) =>
      r.proposalId
        ? r.proposalId === prop.id
        : r.proposal === prop.namaProposal && (!prop.tahun || r.tahun === prop.tahun)
    );
    const slotResolution = resolveProposalSlotStateForGroup(
      proposalSlotMap,
      prop.id,
      prop.namaProposal,
      prop.tahun,
      proposals
    );
    const mergedSlots = buildMergedProposalSlots({
      groupRecords: propRecords,
      slotState: slotResolution.state,
      proposals,
      catalog: items,
      wilayahList,
    });

    const recordById = new Map<string, KpmRecord>();
    (allRecords && allRecords.length > 0 ? allRecords : records).forEach((r) => {
      recordById.set(r.id, r);
    });

    const rows: string[][] = mergedSlots.map((slot, slotIdx) => {
      const noStr = String(slot.slotNumber).padStart(2, '0');
      if (slot.kind !== 'kpm') {
        let emptyItemStr = (slot.emptySlot.item || '').trim().toUpperCase();
        if (!emptyItemStr && slot.emptySlot.previousKpmId) {
          emptyItemStr = (recordById.get(slot.emptySlot.previousKpmId)?.item || '')
            .trim()
            .toUpperCase();
        }
        if (!emptyItemStr) {
          let prevItem = '';
          for (let i = slotIdx - 1; i >= 0; i -= 1) {
            const candidate = mergedSlots[i];
            if (candidate.kind === 'kpm') {
              prevItem = (candidate.record.item || '').trim().toUpperCase();
              break;
            }
            if ((candidate.emptySlot.item || '').trim()) {
              prevItem = (candidate.emptySlot.item || '').trim().toUpperCase();
              break;
            }
          }
          let nextItem = '';
          for (let i = slotIdx + 1; i < mergedSlots.length; i += 1) {
            const candidate = mergedSlots[i];
            if (candidate.kind === 'kpm') {
              nextItem = (candidate.record.item || '').trim().toUpperCase();
              break;
            }
            if ((candidate.emptySlot.item || '').trim()) {
              nextItem = (candidate.emptySlot.item || '').trim().toUpperCase();
              break;
            }
          }
          if (prevItem && prevItem === nextItem) {
            emptyItemStr = prevItem;
          } else if (prevItem && !nextItem) {
            emptyItemStr = prevItem;
          } else if (!prevItem && nextItem) {
            emptyItemStr = nextItem;
          }
        }
        return [noStr, '', '', '', emptyItemStr, '', ''];
      }
      const namaStr = (slot.record.nama || '').trim().toUpperCase();
      const rawKontak = (slot.record.kontak || '').trim();
      const kontakDigits = rawKontak.replace(/\D/g, '');
      const waStr = kontakDigits.length >= 7 ? formatPhoneForPdf(rawKontak) : '';
      const itemStr = (slot.record.item || '').trim().toUpperCase();
      return [noStr, namaStr, '', waStr, itemStr, '', ''];
    });

    const lastNum =
      mergedSlots.length > 0 ? mergedSlots[mergedSlots.length - 1].slotNumber : 0;
    for (let e = 1; e <= extraCount; e += 1) {
      rows.push([String(lastNum + e).padStart(2, '0'), '', '', '', '', '', '']);
    }
    if (rows.length === 0) {
      rows.push(['01', '', '', '', '', '', '']);
    }
    totalRowsRendered += rows.length;

    const matchedSchedule = resolveScheduleForProposalInBook(
      prop.namaProposal,
      prop.tahun,
      schedules,
      scheduleBookId,
      scheduleBooks
    );
    const autoFields = formatAbsensiScheduleFields(matchedSchedule);

    const isSingle = Boolean(singleProposal);
    const tanggalVal = (
      isSingle && manualOverride?.tanggal !== undefined
        ? manualOverride.tanggal
        : autoFields.tanggal || fallbackFields?.tanggal || ''
    ).trim();
    const hariVal = (
      isSingle && manualOverride?.hari !== undefined
        ? manualOverride.hari
        : autoFields.hari || fallbackFields?.hari || ''
    ).trim();
    const pukulVal = (
      isSingle && manualOverride?.pukul !== undefined
        ? manualOverride.pukul
        : autoFields.pukul || fallbackFields?.pukul || ''
    ).trim();
    const judulKegiatanVal = (
      isSingle && manualOverride?.judulKegiatan !== undefined
        ? manualOverride.judulKegiatan
        : prop.namaProposal || ''
    ).trim();
    const lokasiPembagianVal = (
      isSingle && manualOverride?.lokasiPembagian !== undefined
        ? manualOverride.lokasiPembagian
        : matchedSchedule?.location || fallbackFields?.lokasiPembagian || ''
    ).trim();

    // --- Blok Logo DPRD Kalbar (kiri) + Metadata Kegiatan (kanan) di Halaman 1 Proposal ---
    const metaTopY = 29;
    const metaX = marginX + 37;
    const metaW = pageW - marginX - metaX; // 143 mm
    const labelX = metaX + 1.5;
    const colonX = metaX + 36;
    const valX = metaX + 40;
    const valMaxW = metaW - 41.5;
    const baseRowH = 6.6;

    const metaRows: Array<{ label: string; value: string }> = [
      { label: 'Tanggal', value: tanggalVal },
      { label: 'Hari', value: hariVal },
      { label: 'Pukul', value: pukulVal },
      { label: 'Judul Kegiatan', value: judulKegiatanVal },
      { label: 'Lokasi Pembagian', value: lokasiPembagianVal },
      { label: '', value: '' },
    ];

    doc.setFont('times', 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor(0, 0, 0);
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.25);

    doc.line(metaX, metaTopY, metaX + metaW, metaTopY);

    let cursorY = metaTopY;
    metaRows.forEach((row) => {
      const wrappedVal = row.value
        ? (doc.splitTextToSize(row.value, valMaxW) as string[])
        : [''];
      const rowHeight = Math.max(baseRowH, wrappedVal.length * 4.5 + 2.2);
      const textStartY = cursorY + 4.6;

      if (row.label) {
        doc.setFont('times', 'normal');
        doc.setFontSize(10.5);
        doc.text(row.label, labelX, textStartY);
      }
      doc.setFont('times', 'normal');
      doc.setFontSize(10.5);
      doc.text(':', colonX, textStartY);

      if (row.value) {
        doc.setFont('times', 'normal');
        doc.setFontSize(10.5);
        wrappedVal.forEach((line, lIdx) => {
          doc.text(line, valX, textStartY + lIdx * 4.5);
        });
      }

      cursorY += rowHeight;
      doc.line(metaX, cursorY, metaX + metaW, cursorY);
    });

    const metaTotalH = cursorY - metaTopY;

    if (loadedDprdLogo) {
      const boxW = 24;
      const boxH = Math.min(28, metaTotalH - 4);
      const ratio =
        loadedDprdLogo.width > 0 && loadedDprdLogo.height > 0
          ? loadedDprdLogo.width / loadedDprdLogo.height
          : 0.79;
      let drawW = boxW;
      let drawH = drawW / ratio;
      if (drawH > boxH) {
        drawH = boxH;
        drawW = drawH * ratio;
      }
      const logoX = marginX + (34 - drawW) / 2;
      const logoY = metaTopY + (metaTotalH - drawH) / 2;
      try {
        doc.addImage(loadedDprdLogo.dataUrl, loadedDprdLogo.format, logoX, logoY, drawW, drawH);
      } catch {
        // Lewati jika gagal render gambar
      }
    }

    // --- Tabel Absen Arsip 7 Kolom (No., Nama, Tanda Tangan, No. Whatsapp, Item, Stat, Ket) ---
    autoTable(doc, {
      startY: cursorY + 4.5,
      margin: { top: 28, right: marginX, bottom: 20, left: marginX },
      head: [['No.', 'Nama', 'Tanda Tangan', 'No. Whatsapp', 'Item', 'Stat', 'Ket']],
      body: rows,
      theme: 'grid',
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      styles: {
        font: 'times',
        fontSize: 9.5,
        textColor: [0, 0, 0],
        lineColor: [0, 0, 0],
        lineWidth: 0.25,
        valign: 'middle',
        cellPadding: { top: 1.8, right: 2, bottom: 1.8, left: 2 },
        minCellHeight: 10.2,
      },
      headStyles: {
        font: 'times',
        fillColor: [255, 255, 255],
        textColor: [0, 0, 0],
        fontStyle: 'normal',
        fontSize: 9.5,
        halign: 'center',
        valign: 'middle',
        minCellHeight: 9.5,
        lineWidth: 0.25,
        lineColor: [0, 0, 0],
      },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 50, halign: 'left' },
        2: { cellWidth: 30, halign: 'center' },
        3: { cellWidth: 34, halign: 'center' },
        4: { cellWidth: 17, halign: 'center' },
        5: { cellWidth: 14, halign: 'center' },
        6: { cellWidth: contentW - 10 - 50 - 30 - 34 - 17 - 14, halign: 'left' },
      },
    });

    const proposalEndPage = doc.getNumberOfPages();
    const resolvedFooterYear = (
      (isSingle && manualOverride?.footerYear) ||
      footerYearOverride ||
      prop.tahun ||
      String(new Date().getFullYear())
    ).trim();
    for (let p = proposalStartPage; p <= proposalEndPage; p += 1) {
      pageFooterYearMap.set(p, resolvedFooterYear);
    }
  });

  // --- Header & Footer DPRD Provinsi Kalimantan Barat pada SETIAP halaman ---
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);

    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(12.5);
    doc.text('DEWAN PERWAKILAN RAKYAT DAERAH', pageW / 2, 14.5, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15.5);
    doc.text('PROVINSI KALIMANTAN BARAT', pageW / 2, 21.2, { align: 'center' });

    const fYear = pageFooterYearMap.get(p) || '2025';
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text('- - - - - - - - - -  A R S P  - - - - - - - - - -', pageW / 2, pageH - 13, {
      align: 'center',
    });
    doc.setFontSize(7.8);
    doc.text(`DPRD PROVINSI KALIMANTAN BARAT ${fYear}`, pageW / 2, pageH - 8.5, {
      align: 'center',
    });
  }

  const defaultFileName = singleProposal
    ? `Absen_Arsip_-_${singleProposal.namaProposal}_${singleProposal.tahun || 'DPRD'}`
    : `Absen_Arsip_DPRD_${targetProposals.length}_Proposal`;

  const saved = await saveOrOpenPdfDocument(doc, fileName || defaultFileName);

  return {
    ...saved,
    proposalCount: targetProposals.length,
    totalRows: totalRowsRendered,
  };
}

export interface ExportProposalPhotoLpjOptions {
  proposal: ProposalRecord;
  mergedSlots: MergedProposalSlot[];
  items: ItemBantuan[];
  wilayahList?: WilayahKabKota[];
  reportTemplate?: ReportTemplateConfig;
  layoutMode?: '4up' | '6up';
  photoCategory?: SingleDocumentKey;
  kelurahanFilter?: string;
  statusFilterLabel?: string;
  fileName?: string;
  onProgress?: (done: number, total: number) => void;
}

export async function exportProposalPhotoLpjPdf({
  proposal,
  mergedSlots,
  items,
  wilayahList = INITIAL_WILAYAH_LIST,
  reportTemplate,
  layoutMode = '4up',
  photoCategory = 'penerima',
  kelurahanFilter,
  statusFilterLabel,
  fileName,
  onProgress,
}: ExportProposalPhotoLpjOptions): Promise<{
  savedFileName: string;
  openedNative: boolean;
  count: number;
  photoLoadedCount: number;
}> {
  const kpmEntries = mergedSlots.filter(
    (entry): entry is Extract<MergedProposalSlot, { kind: 'kpm' }> => entry.kind === 'kpm'
  );

  if (kpmEntries.length === 0) {
    throw new Error('Tidak ada data KPM pada daftar untuk dicetak ke PDF LPJ Foto.');
  }

  // Load foto secara paralel bertahap (batch 4) agar cepat dan aman memori
  const loadedImages = new Map<string, LoadedPdfImage | null>();
  let photoLoadedCount = 0;
  const BATCH_SIZE = 4;
  for (let i = 0; i < kpmEntries.length; i += BATCH_SIZE) {
    const batch = kpmEntries.slice(i, i + BATCH_SIZE);
    const res = await Promise.all(
      batch.map(async (entry) => {
        const docFile = entry.record.documents[photoCategory];
        if (!docFile || !hasRenderableMedia(docFile)) return { id: entry.record.id, img: null };
        const img = await resolveKpmPortraitForPdf(docFile);
        return { id: entry.record.id, img };
      })
    );
    for (const item of res) {
      loadedImages.set(item.id, item.img);
      if (item.img) photoLoadedCount += 1;
    }
    onProgress?.(Math.min(i + BATCH_SIZE, kpmEntries.length), kpmEntries.length);
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [F4_PAPER_WIDTH_MM, F4_PAPER_HEIGHT_MM],
  });

  const pageW = F4_PAPER_WIDTH_MM; // 216mm
  const pageH = F4_PAPER_HEIGHT_MM; // 310mm
  const marginLeft = 14;
  const marginRight = 14;
  const marginTop = 12;
  const marginBottom = 13;
  const contentW = pageW - marginLeft - marginRight; // 188mm

  const cols = 2;
  const rows = layoutMode === '6up' ? 3 : 2;
  const perPage = cols * rows;
  const colGap = 5;
  const rowGap = 4.5;
  const cardW = (contentW - colGap) / cols;

  const categoryTitleLabel =
    photoCategory === 'penerima'
      ? 'FOTO PENERIMA'
      : photoCategory === 'survey'
        ? 'FOTO SURVEY'
        : photoCategory === 'ktp'
          ? 'FOTO KTP'
          : 'FOTO KK';

  const institutionName = (
    (reportTemplate?.enabled ? reportTemplate.orgHeaderLine1 : '') ||
    'DOKUMENTASI PENYALURAN BANTUAN PERALATAN KERJA'
  ).trim();
  const subInstName = (
    (reportTemplate?.enabled ? reportTemplate.orgHeaderLine2 : '') ||
    `LAPORAN PERTANGGUNGJAWABAN (LPJ) ${categoryTitleLabel}`
  ).trim();

  const attendedCount = kpmEntries.filter((e) => Boolean(e.record.attendance?.present)).length;
  const withPhotoCount = kpmEntries.filter((e) => hasRenderableMedia(e.record.documents[photoCategory])).length;

  const drawPageHeader = (pageIndex: number) => {
    doc.setTextColor(15, 23, 42);
    if (pageIndex === 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.text(institutionName.toUpperCase(), marginLeft, marginTop + 3.5);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(15, 118, 110);
      doc.text(
        `${proposal.namaProposal}${proposal.tahun ? ` (${proposal.tahun})` : ''}`,
        marginLeft,
        marginTop + 9.2
      );

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(71, 85, 105);
      const subtitleParts = [
        subInstName,
        kelurahanFilter && kelurahanFilter !== 'all' ? `Kel. ${kelurahanFilter}` : '',
        statusFilterLabel ? `Filter: ${statusFilterLabel}` : '',
      ].filter(Boolean);
      doc.text(subtitleParts.join(' · '), marginLeft, marginTop + 14);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(
        `Total: ${kpmEntries.length} KPM · Foto: ${withPhotoCount} · Hadir: ${attendedCount}`,
        pageW - marginRight,
        marginTop + 9.2,
        { align: 'right' }
      );
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `Cetak: ${formatIndonesianShortDate()}`,
        pageW - marginRight,
        marginTop + 14,
        { align: 'right' }
      );

      doc.setDrawColor(15, 118, 110);
      doc.setLineWidth(0.5);
      doc.line(marginLeft, marginTop + 16.5, pageW - marginRight, marginTop + 16.5);
      return marginTop + 20;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(
      `LPJ FOTO PENYALURAN · ${proposal.namaProposal}${proposal.tahun ? ` (${proposal.tahun})` : ''}`,
      marginLeft,
      marginTop + 3
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      kelurahanFilter && kelurahanFilter !== 'all' ? `Kel. ${kelurahanFilter}` : 'Dokumentasi KPM',
      pageW - marginRight,
      marginTop + 3,
      { align: 'right' }
    );
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.line(marginLeft, marginTop + 5.5, pageW - marginRight, marginTop + 5.5);
    return marginTop + 9;
  };

  const totalPages = Math.ceil(kpmEntries.length / perPage);

  for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
    if (pageIdx > 0) {
      doc.addPage([F4_PAPER_WIDTH_MM, F4_PAPER_HEIGHT_MM], 'portrait');
    }
    const gridStartY = drawPageHeader(pageIdx);
    const availH = pageH - marginBottom - gridStartY;
    const cardH = (availH - rowGap * (rows - 1)) / rows;
    const infoBlockH = layoutMode === '6up' ? 23 : 27;
    const photoPad = 2.2;
    const photoAreaH = Math.max(20, cardH - infoBlockH - photoPad * 2);

    const slice = kpmEntries.slice(pageIdx * perPage, (pageIdx + 1) * perPage);
    slice.forEach((entry, localIdx) => {
      const rIdx = Math.floor(localIdx / cols);
      const cIdx = localIdx % cols;
      const x = marginLeft + cIdx * (cardW + colGap);
      const y = gridStartY + rIdx * (cardH + rowGap);

      // Card outer frame
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.3);
      doc.roundedRect(x, y, cardW, cardH, 1.8, 1.8, 'FD');

      // Photo frame inside card
      const px = x + photoPad;
      const py = y + photoPad;
      const pw = cardW - photoPad * 2;
      const ph = photoAreaH;
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.rect(px, py, pw, ph, 'FD');

      const rec = entry.record;
      const seqLabel = String(entry.slotNumber).padStart(2, '0');
      const loadedImg = loadedImages.get(rec.id) ?? null;

      if (loadedImg) {
        const imgRatio = loadedImg.width / loadedImg.height;
        const boxRatio = pw / ph;
        let drawW = pw - 1;
        let drawH = ph - 1;
        if (imgRatio > boxRatio) {
          drawH = drawW / imgRatio;
        } else {
          drawW = drawH * imgRatio;
        }
        const drawX = px + (pw - drawW) / 2;
        const drawY = py + (ph - drawH) / 2;
        try {
          doc.addImage(loadedImg.dataUrl, loadedImg.format, drawX, drawY, drawW, drawH);
        } catch {
          // leave box cleanly drawn
        }
      } else {
        const hasDoc = hasRenderableMedia(rec.documents[photoCategory]);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(148, 163, 184);
        doc.text(
          hasDoc ? 'Foto tidak dapat dimuat (Offline/CORS)' : `Belum ada ${categoryTitleLabel}`,
          px + pw / 2,
          py + ph / 2,
          { align: 'center', maxWidth: pw - 6 }
        );
      }

      // Slot badge at top-left of photo
      doc.setFillColor(15, 118, 110);
      doc.roundedRect(px + 1.5, py + 1.5, 10.5, 5.2, 1, 1, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(255, 255, 255);
      doc.text(`#${seqLabel}`, px + 6.75, py + 5.1, { align: 'center' });

      // Text info block below photo
      const infoY = py + ph + 3.4;
      const dom = resolveKpmDomicile(rec, [proposal], wilayahList);
      const pkg = resolvePackageForKpm(items, rec.tahun || proposal.tahun, rec.item);
      const itemText = pkg?.name ? `${rec.item} (${pkg.name})` : rec.item || 'Tanpa Item';

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(layoutMode === '6up' ? 8.3 : 9.2);
      doc.setTextColor(15, 23, 42);
      const nameLines = doc.splitTextToSize(`${seqLabel}. ${rec.nama}`, cardW - 5) as string[];
      doc.text(nameLines[0] || rec.nama, x + 2.5, infoY);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(layoutMode === '6up' ? 7.2 : 7.8);
      doc.setTextColor(71, 85, 105);
      const nikItemLine = `NIK: ${rec.nikKtp || '-'} · ${itemText}`;
      const nikItemCut = (doc.splitTextToSize(nikItemLine, cardW - 5) as string[])[0] || nikItemLine;
      doc.text(nikItemCut, x + 2.5, infoY + 4.1);

      const addrParts = [
        dom.kelurahan || rec.kelurahan,
        rec.rt || rec.rw ? `RT ${rec.rt || '-'}/RW ${rec.rw || '-'}` : '',
        rec.pengelola ? `Pengelola: ${rec.pengelola}` : '',
      ].filter(Boolean);
      const addrLine = addrParts.join(' · ') || rec.alamat || '-';
      const addrCut = (doc.splitTextToSize(addrLine, cardW - 5) as string[])[0] || addrLine;
      doc.text(addrCut, x + 2.5, infoY + 8.0);

      // Attendance + Representative line
      const att = rec.attendance;
      const isPresent = Boolean(att?.present);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(layoutMode === '6up' ? 7.1 : 7.6);
      if (isPresent) {
        doc.setTextColor(15, 118, 110);
        const rep = att?.representativeName?.trim();
        const rel = att?.representativeRelation?.trim();
        const repText = rep ? ` · Diwakilkan: ${rep}${rel ? ` (${rel})` : ''}` : '';
        const attText = `HADIR${repText}`;
        const attCut = (doc.splitTextToSize(attText, cardW - 5) as string[])[0] || attText;
        doc.text(attCut, x + 2.5, infoY + 12.1);
      } else {
        doc.setTextColor(180, 83, 9);
        doc.text('BELUM HADIR', x + 2.5, infoY + 12.1);
      }
    });

    // Page footer
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `MASDETA · Dokumentasi Penyaluran Bantuan (${layoutMode === '6up' ? '6' : '4'} Foto/Hal)`,
      marginLeft,
      pageH - 7
    );
    doc.text(`Halaman ${pageIdx + 1} dari ${totalPages}`, pageW - marginRight, pageH - 7, {
      align: 'right',
    });
  }

  const kelSuffix = kelurahanFilter && kelurahanFilter !== 'all' ? `_${kelurahanFilter}` : '';
  const defaultName = `LPJ_Foto_${proposal.namaProposal}${kelSuffix}_${proposal.tahun || '2026'}`;
  const saved = await saveOrOpenPdfDocument(doc, fileName || defaultName);

  return {
    ...saved,
    count: kpmEntries.length,
    photoLoadedCount,
  };
}

// ============================================================================
// LAPORAN DOKUMENTASI FOTO RESMI (F4 PORTRAIT 215 x 330 mm)
// Margin: Atas 15mm, Bawah 15mm, Kanan 15mm, Kiri 20mm (Frame: 180 x 300 mm)
// ============================================================================

export const LAPORAN_F4_PORTRAIT_WIDTH_MM = 215;
export const LAPORAN_F4_PORTRAIT_HEIGHT_MM = 330;
export const LAPORAN_F4_PORTRAIT_MARGINS_MM = {
  top: 15,
  bottom: 15,
  right: 15,
  left: 20,
} as const;

export const LAPORAN_F4_LANDSCAPE_WIDTH_MM = 330;
export const LAPORAN_F4_LANDSCAPE_HEIGHT_MM = 215;
export const LAPORAN_F4_LANDSCAPE_MARGINS_MM = {
  top: 15,
  bottom: 15,
  right: 15,
  left: 20,
} as const;

export type LaporanOrientation = 'portrait' | 'landscape';
export type LaporanKpmLabelFormat = 'number_name' | 'number_name_item' | 'number_only';
export type LaporanClosingPlacement = 'fill_last_page' | 'new_page';

export interface LaporanKopConfig {
  line1: string;
  line2: string;
  line3: string;
  line4: string;
  logoUrl?: string;
}

export const DEFAULT_LAPORAN_KOP: LaporanKopConfig = {
  line1: 'DINAS SOSIAL PEMERINTAH PROVINSI KALIMANTAN BARAT',
  line2: 'Jl. Sutan Syahrir No. 3, Kel. Sui Bangkong, Kec. Pontianak Kota,',
  line3: 'Kota Pontianak, Kalimantan Barat.',
  line4: 'Telp : (0561) 732523 - Email : dinsos@kalbarprov.go.id',
  logoUrl: DEFAULT_KOP_LOGO_URL,
};

export type LaporanGridCell =
  | {
      kind: 'intermezzo';
      id: string;
      section: 'page1' | 'page2' | 'closing';
      photo: ProposalReportAlbumPhoto;
      caption?: string;
    }
  | {
      kind: 'kpm';
      id: string;
      slotNumber: number;
      record: KpmRecord;
      itemCode: string;
      file?: KpmDocumentFile;
    }
  | {
      kind: 'empty';
      id: string;
    };

export interface LaporanPageDefinition {
  pageNumber: number;
  kind: 'intermezzo-1' | 'intermezzo-2' | 'kpm' | 'closing';
  label: string;
  cells: [LaporanGridCell, LaporanGridCell, LaporanGridCell, LaporanGridCell];
}

export interface BuildLaporanPagesOptions {
  mergedSlots: MergedProposalSlot[];
  album?: ProposalReportAlbum | null;
  includePage1?: boolean;
  includePage2?: boolean;
  includeClosing?: boolean;
  closingPlacement?: LaporanClosingPlacement;
  includeMissingKpmPhoto?: boolean;
}

export function resolveDefaultLaporanLocationMeta(
  proposal: ProposalRecord,
  wilayahList: WilayahKabKota[] = INITIAL_WILAYAH_LIST
): { lokasi: string; kecamatanKota: string } {
  const dom = resolveProposalDomicile(
    proposal.namaProposal,
    [proposal],
    proposal.tahun,
    wilayahList
  );
  const rawTitle = (proposal.namaProposal || dom.kelurahan || dom.kecamatan || '-').trim();

  const rawKecName = (dom.kecamatan || proposal.kecamatan || '')
    .trim()
    .replace(/^kecamatan\s+/i, '')
    .replace(/^kec\.?\s+/i, '')
    .trim();
  const rawKabKota = (dom.kabKota || proposal.kabKota || 'Kota Pontianak').trim();

  const kecLabel = rawKecName ? `KECAMATAN ${rawKecName.toUpperCase()}` : '';
  const kotaLabel = (() => {
    const clean = rawKabKota.toUpperCase();
    if (!clean) return 'KOTA PONTIANAK';
    if (/^(KOTA|KAB\.?|KABUPATEN)\s+/i.test(clean)) return clean;
    return `KOTA ${clean}`;
  })();

  const hasJalan =
    Boolean(proposal.jalan?.trim()) ||
    /\b(jl\.?|jalan|gg\.?|gang)\b/i.test(rawTitle);
  const hasKelurahan =
    Boolean(proposal.kelurahan?.trim()) ||
    /\b(kelurahan|kel\.?|desa)\b/i.test(rawTitle) ||
    (!(/\bkecamatan\b/i.test(rawTitle)) && Boolean(dom.kelurahan?.trim()));

  // Aturan Lokasi & Kecamatan / Kota:
  // 1. Judul hanya Kelurahan           -> KECAMATAN <X>\nKOTA <Y>
  // 2. Judul Jalan + Kelurahan         -> KECAMATAN <X>
  // 3. Judul hanya Kecamatan           -> KOTA <Y>
  // 4. Judul Jalan + Kecamatan         -> KOTA <Y>
  let kecamatanKota: string;
  if (hasKelurahan && !hasJalan) {
    kecamatanKota = [kecLabel, kotaLabel].filter(Boolean).join('\n') || kotaLabel;
  } else if (hasKelurahan && hasJalan) {
    kecamatanKota = kecLabel || kotaLabel;
  } else {
    kecamatanKota = kotaLabel;
  }

  return {
    lokasi: rawTitle.toUpperCase(),
    kecamatanKota: kecamatanKota.toUpperCase(),
  };
}

function padFourCells(
  cells: LaporanGridCell[],
  pagePrefix: string
): [LaporanGridCell, LaporanGridCell, LaporanGridCell, LaporanGridCell] {
  const result = cells.slice(0, 4);
  while (result.length < 4) {
    result.push({ kind: 'empty', id: `${pagePrefix}-empty-${result.length}` });
  }
  return result as [LaporanGridCell, LaporanGridCell, LaporanGridCell, LaporanGridCell];
}

export function buildLaporanDokumentasiPages({
  mergedSlots,
  album,
  includePage1 = true,
  includePage2 = true,
  includeClosing = true,
  closingPlacement = 'fill_last_page',
  includeMissingKpmPhoto = true,
}: BuildLaporanPagesOptions): LaporanPageDefinition[] {
  const pages: LaporanPageDefinition[] = [];
  const page1Photos = (album?.page1Photos || []).slice(0, 4);
  const page2Photos = (album?.page2Photos || []).slice(0, 4);
  const closingPhotos = (album?.closingPhotos || []).slice(0, 4);

  if (includePage1 && page1Photos.length > 0) {
    const cells: LaporanGridCell[] = page1Photos.map((photo, idx) => ({
      kind: 'intermezzo',
      id: `p1-${photo.id}-${idx}`,
      section: 'page1',
      photo,
      caption: photo.caption,
    }));
    pages.push({
      pageNumber: pages.length + 1,
      kind: 'intermezzo-1',
      label: 'Intermezzo 1 (Simbolis)',
      cells: padFourCells(cells, 'p1'),
    });
  }

  if (includePage2 && page2Photos.length > 0) {
    const cells: LaporanGridCell[] = page2Photos.map((photo, idx) => ({
      kind: 'intermezzo',
      id: `p2-${photo.id}-${idx}`,
      section: 'page2',
      photo,
      caption: photo.caption,
    }));
    pages.push({
      pageNumber: pages.length + 1,
      kind: 'intermezzo-2',
      label: 'Intermezzo 2 (Barang Bantuan)',
      cells: padFourCells(cells, 'p2'),
    });
  }

  const kpmCells: LaporanGridCell[] = [];
  for (const slot of mergedSlots) {
    if (slot.kind !== 'kpm') continue;
    const penerimaDoc = slot.record.documents.penerima;
    const hasPhoto = Boolean(penerimaDoc && hasRenderableMedia(penerimaDoc));
    if (!includeMissingKpmPhoto && !hasPhoto) continue;
    kpmCells.push({
      kind: 'kpm',
      id: `kpm-${slot.record.id}-${slot.slotNumber}`,
      slotNumber: slot.slotNumber,
      record: slot.record,
      itemCode: (slot.record.item || '').trim().toUpperCase(),
      file: hasPhoto ? penerimaDoc : undefined,
    });
  }

  const closingCells: LaporanGridCell[] =
    includeClosing && closingPhotos.length > 0
      ? closingPhotos.map((photo, idx) => ({
          kind: 'intermezzo',
          id: `closing-${photo.id}-${idx}`,
          section: 'closing',
          photo,
          caption: photo.caption,
        }))
      : [];

  if (kpmCells.length > 0) {
    for (let i = 0; i < kpmCells.length; i += 4) {
      const chunk = kpmCells.slice(i, i + 4);
      const firstKpm = chunk[0];
      const lastKpm = chunk[chunk.length - 1];
      const firstNum = firstKpm.kind === 'kpm' ? String(firstKpm.slotNumber).padStart(2, '0') : '';
      const lastNum = lastKpm.kind === 'kpm' ? String(lastKpm.slotNumber).padStart(2, '0') : '';
      pages.push({
        pageNumber: pages.length + 1,
        kind: 'kpm',
        label: firstNum === lastNum ? `KPM ${firstNum}` : `KPM ${firstNum}–${lastNum}`,
        cells: padFourCells(chunk, `kpm-page-${pages.length + 1}`),
      });
    }
  }

  if (closingCells.length > 0) {
    const remainingClosing = [...closingCells];
    if (closingPlacement === 'fill_last_page' && pages.length > 0) {
      const lastPage = pages[pages.length - 1];
      if (lastPage.kind === 'kpm') {
        const nextCells: LaporanGridCell[] = [...lastPage.cells];
        for (let idx = 0; idx < 4 && remainingClosing.length > 0; idx += 1) {
          if (nextCells[idx].kind === 'empty') {
            nextCells[idx] = remainingClosing.shift()!;
          }
        }
        lastPage.cells = nextCells as [
          LaporanGridCell,
          LaporanGridCell,
          LaporanGridCell,
          LaporanGridCell,
        ];
        if (remainingClosing.length < closingCells.length) {
          lastPage.label = `${lastPage.label} + Penutup`;
        }
      }
    }

    while (remainingClosing.length > 0) {
      const batch = remainingClosing.splice(0, 4);
      pages.push({
        pageNumber: pages.length + 1,
        kind: 'closing',
        label: 'Penutup',
        cells: padFourCells(batch, `closing-page-${pages.length + 1}`),
      });
    }
  }

  return pages.map((p, idx) => ({ ...p, pageNumber: idx + 1 }));
}

export function formatLaporanKpmHeaderParts(
  slotNumber: number,
  nama: string,
  itemCode: string,
  format: LaporanKpmLabelFormat
): { prefix: string; suffix: string } {
  const numStr = String(slotNumber).padStart(2, '0');
  const prefix = `KPM ${numStr}`;
  if (format === 'number_only') {
    return { prefix, suffix: '' };
  }
  const cleanName = (nama || '-').trim().toUpperCase();
  if (format === 'number_name_item' && itemCode) {
    return { prefix, suffix: ` - ${cleanName} (${itemCode})` };
  }
  return { prefix, suffix: ` - ${cleanName}` };
}

export function getReportPhotoCropKey(cell: LaporanGridCell): string {
  if (cell.kind === 'kpm') return `kpm:${cell.record.id}`;
  if (cell.kind === 'intermezzo') return `album:${cell.photo.id}`;
  return '';
}

export function getReportPhotoSignature(file?: KpmDocumentFile | null): string {
  if (!file) return '';
  return [file.fileId, file.uploadedAt, file.directUrl, file.fileName]
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .join('|')
    .slice(0, 140);
}

export interface ExportLaporanDokumentasiPortraitOptions {
  proposal: ProposalRecord;
  pages: LaporanPageDefinition[];
  programName: string;
  lokasiName: string;
  kecamatanKota: string;
  tahun: string;
  orientation?: LaporanOrientation;
  kopConfig?: Partial<LaporanKopConfig>;
  kpmLabelFormat?: LaporanKpmLabelFormat;
  showIntermezzoCaption?: boolean;
  photoCrops?: Record<string, PhotoSmartCropBox>;
  applySmartCrop?: boolean;
  totalReportPages?: number;
  totalReportPhotos?: number;
  totalReportKpmCount?: number;
  pageRangeSlug?: string;
  fileName?: string;
  onProgress?: (done: number, total: number) => void;
}

export async function exportLaporanDokumentasiPortraitPdf({
  proposal,
  pages,
  programName,
  lokasiName,
  kecamatanKota,
  tahun,
  orientation = 'portrait',
  kopConfig,
  kpmLabelFormat = 'number_only',
  showIntermezzoCaption = false,
  photoCrops,
  applySmartCrop = true,
  totalReportPages,
  totalReportPhotos,
  totalReportKpmCount,
  pageRangeSlug,
  fileName,
  onProgress,
}: ExportLaporanDokumentasiPortraitOptions): Promise<{
  savedFileName: string;
  openedNative: boolean;
  pageCount: number;
  photoLoadedCount: number;
  expectedPhotoCount: number;
  failedPhotoCount: number;
  orientation: LaporanOrientation;
}> {
  if (pages.length === 0) {
    throw new Error('Tidak ada halaman foto yang siap dicetak ke PDF Laporan.');
  }

  const effectiveKop: LaporanKopConfig = {
    ...DEFAULT_LAPORAN_KOP,
    ...kopConfig,
  };

  // Kumpulkan semua tugas muat foto unik beserta kotak auto-adjust crop jika aktif
  interface PhotoLoadTask {
    cellId: string;
    docFile: KpmDocumentFile;
    crop: PhotoSmartCropBox | null;
  }
  const tasks: PhotoLoadTask[] = [];
  let totalKpmCells = 0;
  for (const page of pages) {
    for (const cell of page.cells) {
      const cropKey = getReportPhotoCropKey(cell);
      const rawCrop = applySmartCrop && cropKey && photoCrops ? photoCrops[cropKey] : null;
      if (cell.kind === 'intermezzo' && cell.photo.file && hasRenderableMedia(cell.photo.file)) {
        const sig = getReportPhotoSignature(cell.photo.file);
        const validCrop =
          rawCrop && (!rawCrop.photoSig || rawCrop.photoSig === sig)
            ? normalizePhotoSmartCropBox(rawCrop)
            : null;
        tasks.push({ cellId: cell.id, docFile: cell.photo.file, crop: validCrop });
      } else if (cell.kind === 'kpm') {
        totalKpmCells += 1;
        if (cell.file && hasRenderableMedia(cell.file)) {
          const sig = getReportPhotoSignature(cell.file);
          const validCrop =
            rawCrop && (!rawCrop.photoSig || rawCrop.photoSig === sig)
              ? normalizePhotoSmartCropBox(rawCrop)
              : null;
          tasks.push({ cellId: cell.id, docFile: cell.file, crop: validCrop });
        }
      }
    }
  }

  const totalToLoad = tasks.length + 1; // +1 untuk logo kop
  let doneCount = 0;

  // Muat logo Pemprov Kalbar (anti-CORS cache + proxy fallback)
  let kopLogo: LoadedPdfImage | null = null;
  if (effectiveKop.logoUrl) {
    kopLogo =
      (await fetchImageBlobForPdf(effectiveKop.logoUrl, 9000)) ||
      (await fetchViaServerImageProxy(effectiveKop.logoUrl, 10_000)) ||
      (await loadSingleImageForPdf(effectiveKop.logoUrl, 9000));
  }
  doneCount += 1;
  onProgress?.(doneCount, totalToLoad);

  // Muat seluruh foto intermezzo & foto penerima KPM dalam batch 4
  const loadedImages = new Map<string, LoadedPdfImage | null>();
  let photoLoadedCount = 0;
  const failedTasks: PhotoLoadTask[] = [];
  const BATCH_SIZE = 4;
  for (let i = 0; i < tasks.length; i += BATCH_SIZE) {
    const batch = tasks.slice(i, i + BATCH_SIZE);
    const results = await Promise.all(
      batch.map(async (task) => {
        const img = await resolveKpmPortraitForPdf(task.docFile, { crop: task.crop });
        return { task, img };
      })
    );
    for (const res of results) {
      loadedImages.set(res.task.cellId, res.img);
      if (res.img) {
        photoLoadedCount += 1;
      } else {
        failedTasks.push(res.task);
      }
    }
    doneCount = Math.min(1 + i + BATCH_SIZE, totalToLoad);
    onProgress?.(doneCount, totalToLoad);
  }

  // Tahap pemulihan: jika ada foto yang gagal (mis. throttle sementara Google Drive),
  // ulangi secara berurutan (1 per 1) dengan timeout lebih panjang & proxy fallback.
  if (failedTasks.length > 0) {
    await new Promise((r) => setTimeout(r, 500));
    for (const task of failedTasks) {
      const recovered = await resolveKpmPortraitForPdf(task.docFile, {
        forceRetry: true,
        crop: task.crop,
      });
      if (recovered) {
        loadedImages.set(task.cellId, recovered);
        photoLoadedCount += 1;
      }
    }
  }

  const expectedPhotoCount = tasks.length;
  const failedPhotoCount = Math.max(0, expectedPhotoCount - photoLoadedCount);

  const isLandscape = orientation === 'landscape';
  const pageW = isLandscape ? LAPORAN_F4_LANDSCAPE_WIDTH_MM : LAPORAN_F4_PORTRAIT_WIDTH_MM;
  const pageH = isLandscape ? LAPORAN_F4_LANDSCAPE_HEIGHT_MM : LAPORAN_F4_PORTRAIT_HEIGHT_MM;
  const margins = isLandscape ? LAPORAN_F4_LANDSCAPE_MARGINS_MM : LAPORAN_F4_PORTRAIT_MARGINS_MM;

  const frameX = margins.left; // 20 mm
  const frameY = margins.top; // 15 mm
  const frameW = pageW - margins.left - margins.right; // Portrait: 180mm | Landscape: 295mm
  const frameH = pageH - margins.top - margins.bottom; // Portrait: 300mm | Landscape: 185mm

  const doc = new jsPDF({
    orientation: isLandscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: [pageW, pageH],
  });

  const drawContainedImage = (
    img: LoadedPdfImage,
    boxX: number,
    boxY: number,
    boxW: number,
    boxH: number
  ) => {
    const imgRatio = img.width / Math.max(1, img.height);
    const boxRatio = boxW / Math.max(1, boxH);
    let drawW = boxW;
    let drawH = boxH;
    if (imgRatio > boxRatio) {
      drawW = boxW;
      drawH = boxW / imgRatio;
    } else {
      drawH = boxH;
      drawW = boxH * imgRatio;
    }
    const drawX = boxX + (boxW - drawW) / 2;
    const drawY = boxY + (boxH - drawH) / 2;
    doc.addImage(img.dataUrl, img.format, drawX, drawY, drawW, drawH, undefined, 'FAST');
  };

  const drawCenteredMultiLine = (
    text: string,
    centerX: number,
    boxTopY: number,
    boxH: number,
    maxW: number,
    fontSize: number,
    fontStyle: 'normal' | 'bold',
    maxLines = 2
  ) => {
    doc.setFont('helvetica', fontStyle);
    doc.setFontSize(fontSize);
    doc.setTextColor(0, 0, 0);
    const rawLines = (text || '-')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const wrapped: string[] = [];
    for (const part of rawLines.length > 0 ? rawLines : ['-']) {
      const splitPart = doc.splitTextToSize(part, maxW) as string[];
      wrapped.push(...splitPart);
    }
    const finalLines = wrapped.slice(0, maxLines);
    const lineHeight = fontSize * 0.42;
    const totalTextH = finalLines.length * lineHeight;
    const startBaselineY = boxTopY + (boxH - totalTextH) / 2 + fontSize * 0.34;
    finalLines.forEach((line, idx) => {
      doc.text(line, centerX, startBaselineY + idx * lineHeight, { align: 'center' });
    });
  };

  const drawGridCell = (
    cell: LaporanGridCell,
    cellX: number,
    cellY: number,
    cellW: number,
    cellH: number
  ) => {
    if (cell.kind === 'empty') return;
    const padX = isLandscape ? 3.5 : 3.2;
    const padBottom = isLandscape ? 2.8 : 3.2;

    if (cell.kind === 'intermezzo') {
      const img = loadedImages.get(cell.id) || null;
      const captionText =
        showIntermezzoCaption && cell.caption?.trim() ? cell.caption.trim() : '';
      const captionH = captionText ? 6.8 : 0;
      const imgBoxX = cellX + padX;
      const imgBoxY = cellY + (isLandscape ? 2.8 : 3.2);
      const imgBoxW = cellW - padX * 2;
      const imgBoxH = cellH - (isLandscape ? 2.8 : 3.2) - padBottom - captionH;

      if (img) {
        drawContainedImage(img, imgBoxX, imgBoxY, imgBoxW, imgBoxH);
      } else {
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.2);
        doc.rect(imgBoxX, imgBoxY, imgBoxW, imgBoxH);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text('Foto gagal dimuat saat ekspor', cellX + cellW / 2, imgBoxY + imgBoxH / 2, {
          align: 'center',
        });
        doc.setDrawColor(0, 0, 0);
        doc.setLineWidth(0.35);
      }

      if (captionText) {
        drawCenteredMultiLine(
          captionText,
          cellX + cellW / 2,
          cellY + cellH - captionH - 1.2,
          captionH,
          cellW - 6,
          7.6,
          'normal'
        );
      }
      return;
    }

    // cell.kind === 'kpm'
    const stripH = isLandscape ? 7.2 : 8.5;
    const { prefix, suffix } = formatLaporanKpmHeaderParts(
      cell.slotNumber,
      cell.record.nama,
      cell.itemCode,
      kpmLabelFormat
    );

    const headerFontSize = isLandscape ? 8.2 : 8.3;
    const maxLabelW = cellW - 5;
    doc.setFontSize(headerFontSize);
    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'bold');
    const prefixW = doc.getTextWidth(prefix);
    let fittedSuffix = suffix;
    if (fittedSuffix) {
      doc.setFont('helvetica', 'normal');
      while (
        fittedSuffix.length > 4 &&
        prefixW + doc.getTextWidth(fittedSuffix) > maxLabelW
      ) {
        fittedSuffix = `${fittedSuffix.slice(0, -2).trimEnd()}…`;
      }
    }
    doc.setFont('helvetica', 'normal');
    const suffixW = fittedSuffix ? doc.getTextWidth(fittedSuffix) : 0;
    const totalLabelW = prefixW + suffixW;
    const labelStartX = isLandscape
      ? cellX + padX
      : cellX + (cellW - totalLabelW) / 2;
    const labelBaselineY = cellY + (isLandscape ? 5.2 : 5.7);

    doc.setFont('helvetica', 'bold');
    doc.text(prefix, labelStartX, labelBaselineY);
    if (fittedSuffix) {
      doc.setFont('helvetica', 'normal');
      doc.text(fittedSuffix, labelStartX + prefixW, labelBaselineY);
    }

    const img = loadedImages.get(cell.id) || null;
    const imgBoxX = cellX + padX;
    const imgBoxY = cellY + stripH + 0.8;
    const imgBoxW = cellW - padX * 2;
    const imgBoxH = cellH - stripH - 0.8 - padBottom;

    if (img) {
      drawContainedImage(img, imgBoxX, imgBoxY, imgBoxW, imgBoxH);
    } else {
      const missingText = cell.file
        ? 'Foto Gagal Dimuat Saat Ekspor'
        : 'Foto Penerima Belum Diunggah';
      doc.setDrawColor(203, 213, 225);
      doc.setFillColor(248, 250, 252);
      doc.setLineWidth(0.2);
      doc.rect(imgBoxX, imgBoxY, imgBoxW, imgBoxH, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(100, 116, 139);
      doc.text(missingText, cellX + cellW / 2, imgBoxY + imgBoxH / 2 - 2, {
        align: 'center',
      });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.text(
        `${prefix}${fittedSuffix}`,
        cellX + cellW / 2,
        imgBoxY + imgBoxH / 2 + 3.5,
        { align: 'center' }
      );
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.35);
    }
  };

  const totalPages = pages.length;
  const effectiveTotalPages = Math.max(totalReportPages ?? totalPages, totalPages);
  const cleanProgram = (programName || 'BANTUAN USAHA MANDIRI').trim().toUpperCase();
  const cleanLokasi = (lokasiName || proposal.namaProposal || '-').trim().toUpperCase();
  const cleanKecKota = (kecamatanKota || 'PONTIANAK').trim().toUpperCase();
  const cleanTahun = (tahun || proposal.tahun || '2026').trim();

  pages.forEach((page, pageIdx) => {
    if (pageIdx > 0) {
      doc.addPage([pageW, pageH], isLandscape ? 'landscape' : 'portrait');
    }

    // Garis rangka luar hitam tegas 0.35mm
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.35);
    doc.rect(frameX, frameY, frameW, frameH);

    if (!isLandscape) {
      // ==================== F4 PORTRAIT (215 x 330 mm) ====================
      const kopH = 30;
      const metaRow1H = 7.5;
      const metaRow2H = 10.5;
      const metaRow3H = 7.5;
      const metaRow4H = 10.5;
      const metaH = metaRow1H + metaRow2H + metaRow3H + metaRow4H; // 36 mm
      const gridH = frameH - kopH - metaH; // 234 mm
      const cellW = frameW / 2; // 90 mm
      const cellH = gridH / 2; // 117 mm

      const gridTopY = frameY + kopH;
      const gridMidY = gridTopY + cellH;
      const metaTopY = gridTopY + gridH;
      const midX = frameX + cellW;
      const tahunMidX = midX + cellW / 2;

      doc.line(frameX, gridTopY, frameX + frameW, gridTopY);
      doc.line(midX, gridTopY, midX, metaTopY);
      doc.line(frameX, gridMidY, frameX + frameW, gridMidY);
      doc.line(frameX, metaTopY, frameX + frameW, metaTopY);

      const metaY2 = metaTopY + metaRow1H;
      const metaY3 = metaY2 + metaRow2H;
      const metaY4 = metaY3 + metaRow3H;
      doc.line(frameX, metaY2, frameX + frameW, metaY2);
      doc.line(frameX, metaY3, frameX + frameW, metaY3);
      doc.line(frameX, metaY4, frameX + frameW, metaY4);
      doc.line(midX, metaTopY, midX, frameY + frameH);
      doc.line(tahunMidX, metaY3, tahunMidX, frameY + frameH);

      // Kop Instansi Atas
      if (kopLogo) {
        drawContainedImage(kopLogo, frameX + 6, frameY + 3.5, 21, 23);
      }

      const kopTextCenterX = frameX + 28 + (frameW - 32) / 2;
      const kopTextMaxW = frameW - 36;
      doc.setTextColor(0, 0, 0);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      const kopLine1 =
        (doc.splitTextToSize(effectiveKop.line1.trim(), kopTextMaxW) as string[])[0] ||
        effectiveKop.line1;
      doc.text(kopLine1, kopTextCenterX, frameY + 10.5, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      const kopLine2 =
        (doc.splitTextToSize(effectiveKop.line2.trim(), kopTextMaxW) as string[])[0] ||
        effectiveKop.line2;
      const kopLine3 =
        (doc.splitTextToSize(effectiveKop.line3.trim(), kopTextMaxW) as string[])[0] ||
        effectiveKop.line3;
      const kopLine4 =
        (doc.splitTextToSize(effectiveKop.line4.trim(), kopTextMaxW) as string[])[0] ||
        effectiveKop.line4;
      doc.text(kopLine2, kopTextCenterX, frameY + 15.8, { align: 'center' });
      doc.text(kopLine3, kopTextCenterX, frameY + 20.4, { align: 'center' });
      doc.text(kopLine4, kopTextCenterX, frameY + 25.0, { align: 'center' });

      // Grid Foto 2x2
      page.cells.forEach((cell, cellIdx) => {
        const col = cellIdx % 2;
        const row = Math.floor(cellIdx / 2);
        drawGridCell(cell, frameX + col * cellW, gridTopY + row * cellH, cellW, cellH);
      });

      // Metadata Bawah
      drawCenteredMultiLine('PROGRAM', frameX + cellW / 2, metaTopY, metaRow1H, cellW - 4, 8.5, 'bold');
      drawCenteredMultiLine('LOKASI', midX + cellW / 2, metaTopY, metaRow1H, cellW - 4, 8.5, 'bold');

      drawCenteredMultiLine(cleanProgram, frameX + cellW / 2, metaY2, metaRow2H, cellW - 6, 9, 'normal');
      drawCenteredMultiLine(cleanLokasi, midX + cellW / 2, metaY2, metaRow2H, cellW - 6, 9, 'normal');

      drawCenteredMultiLine('KECAMATAN / KOTA', frameX + cellW / 2, metaY3, metaRow3H, cellW - 4, 8.5, 'bold');
      drawCenteredMultiLine('TAHUN', midX + cellW / 4, metaY3, metaRow3H, cellW / 2 - 4, 8.5, 'bold');
      drawCenteredMultiLine('HALAMAN', tahunMidX + cellW / 4, metaY3, metaRow3H, cellW / 2 - 4, 8.5, 'bold');

      drawCenteredMultiLine(cleanKecKota, frameX + cellW / 2, metaY4, metaRow4H, cellW - 6, 9, 'normal');
      drawCenteredMultiLine(cleanTahun, midX + cellW / 4, metaY4, metaRow4H, cellW / 2 - 4, 9.5, 'normal');
      drawCenteredMultiLine(`${page.pageNumber || pageIdx + 1} / ${effectiveTotalPages}`, tahunMidX + cellW / 4, metaY4, metaRow4H, cellW / 2 - 4, 9.5, 'normal');
    } else {
      // ==================== F4 LANDSCAPE (330 x 215 mm) ====================
      // Kiri: Grid Foto 2x2 (220 x 185 mm) | Kanan: Panel Kop & Identitas (75 x 185 mm)
      const panelW = 75;
      const gridW = frameW - panelW; // 220 mm
      const cellW = gridW / 2; // 110 mm
      const cellH = frameH / 2; // 92.5 mm
      const panelX = frameX + gridW;
      const gridMidX = frameX + cellW;
      const gridMidY = frameY + cellH;

      // Sekat Grid Foto 2x2 (kiri) & pemisah Panel Kanan
      doc.line(panelX, frameY, panelX, frameY + frameH);
      doc.line(gridMidX, frameY, gridMidX, frameY + frameH);
      doc.line(frameX, gridMidY, panelX, gridMidY);

      // Grid Foto 2x2
      page.cells.forEach((cell, cellIdx) => {
        const col = cellIdx % 2;
        const row = Math.floor(cellIdx / 2);
        drawGridCell(cell, frameX + col * cellW, frameY + row * cellH, cellW, cellH);
      });

      // Panel Kanan: 9 baris (total 185 mm)
      const rKopH = 40;
      const rProgLblH = 10.5;
      const rProgValH = 22.5;
      const rLokLblH = 10.5;
      const rLokValH = 22.5;
      const rKecLblH = 10.5;
      const rKecValH = 27.5;
      const rFootLblH = 14;
      const rFootValH = 27; // sum = 185 mm

      const y1 = frameY + rKopH;
      const y2 = y1 + rProgLblH;
      const y3 = y2 + rProgValH;
      const y4 = y3 + rLokLblH;
      const y5 = y4 + rLokValH;
      const y6 = y5 + rKecLblH;
      const y7 = y6 + rKecValH;
      const y8 = y7 + rFootLblH;

      [y1, y2, y3, y4, y5, y6, y7, y8].forEach((y) => {
        doc.line(panelX, y, panelX + panelW, y);
      });

      const subColW = panelW / 3; // 25 mm
      doc.line(panelX + subColW, y7, panelX + subColW, frameY + frameH);
      doc.line(panelX + subColW * 2, y7, panelX + subColW * 2, frameY + frameH);

      // Baris 1 Panel Kanan: Logo + Kop Instansi
      const panelCenterX = panelX + panelW / 2;
      if (kopLogo) {
        drawContainedImage(kopLogo, panelCenterX - 7.5, frameY + 2.5, 15, 16.5);
      }

      const kopMaxW = panelW - 5;
      doc.setTextColor(0, 0, 0);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      const lKop1 = doc.splitTextToSize(effectiveKop.line1.trim(), kopMaxW) as string[];
      let kopCursorY = frameY + 22.5;
      lKop1.slice(0, 2).forEach((ln) => {
        doc.text(ln, panelCenterX, kopCursorY, { align: 'center' });
        kopCursorY += 2.8;
      });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.7);
      const addrCombined = [effectiveKop.line2.trim(), effectiveKop.line3.trim()]
        .filter(Boolean)
        .join(' ');
      const lAddr = doc.splitTextToSize(addrCombined, kopMaxW) as string[];
      lAddr.slice(0, 2).forEach((ln) => {
        doc.text(ln, panelCenterX, kopCursorY, { align: 'center' });
        kopCursorY += 2.6;
      });

      const lContact = doc.splitTextToSize(effectiveKop.line4.trim(), kopMaxW) as string[];
      lContact.slice(0, 2).forEach((ln) => {
        if (kopCursorY <= y1 - 1.5) {
          doc.text(ln, panelCenterX, kopCursorY, { align: 'center' });
          kopCursorY += 2.5;
        }
      });

      // Baris 2-7 Panel Kanan: PROGRAM, LOKASI KEGIATAN, KEC / KOTA
      drawCenteredMultiLine('PROGRAM', panelCenterX, y1, rProgLblH, panelW - 4, 8.8, 'bold');
      drawCenteredMultiLine(cleanProgram, panelCenterX, y2, rProgValH, panelW - 6, 9.2, 'normal', 3);

      drawCenteredMultiLine('LOKASI KEGIATAN', panelCenterX, y3, rLokLblH, panelW - 4, 8.8, 'bold');
      drawCenteredMultiLine(cleanLokasi, panelCenterX, y4, rLokValH, panelW - 6, 9.2, 'normal', 3);

      drawCenteredMultiLine('KEC / KOTA', panelCenterX, y5, rKecLblH, panelW - 4, 8.8, 'bold');
      drawCenteredMultiLine(cleanKecKota, panelCenterX, y6, rKecValH, panelW - 6, 9.0, 'normal', 3);

      // Baris 8-9 Panel Kanan: HAL | TOTAL | TAHUN
      const filledCellsOnPage = page.cells.filter((c) => c.kind !== 'empty').length;
      const middleHeader =
        page.kind === 'intermezzo-1'
          ? 'TOTAL\nGAMBAR'
          : page.kind === 'intermezzo-2'
            ? 'TOTAL\nPENERIMA'
            : 'TOTAL';
      const middleValue =
        page.kind === 'intermezzo-1'
          ? String(totalReportPhotos ?? expectedPhotoCount)
          : page.kind === 'intermezzo-2'
            ? String(totalReportKpmCount ?? totalKpmCells)
            : String(filledCellsOnPage);

      drawCenteredMultiLine('HAL', panelX + subColW * 0.5, y7, rFootLblH, subColW - 2, 8.2, 'bold');
      drawCenteredMultiLine(middleHeader, panelX + subColW * 1.5, y7, rFootLblH, subColW - 2, 7.6, 'bold', 2);
      drawCenteredMultiLine('TAHUN', panelX + subColW * 2.5, y7, rFootLblH, subColW - 2, 8.2, 'bold');

      drawCenteredMultiLine(`${page.pageNumber || pageIdx + 1}`, panelX + subColW * 0.5, y8, rFootValH, subColW - 2, 9.8, 'normal');
      drawCenteredMultiLine(middleValue, panelX + subColW * 1.5, y8, rFootValH, subColW - 2, 9.8, 'normal');
      drawCenteredMultiLine(cleanTahun, panelX + subColW * 2.5, y8, rFootValH, subColW - 2, 9.8, 'normal');
    }
  });

  const safeSlug = (proposal.namaProposal || 'Laporan')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '_');
  const orientSlug = isLandscape ? 'Landscape' : 'Portrait';
  const rangePart = pageRangeSlug ? `_${pageRangeSlug}` : '';
  const defaultName = `Laporan_Foto_${safeSlug}_${cleanTahun}_F4_${orientSlug}${rangePart}`;
  const saved = await saveOrOpenPdfDocument(doc, fileName || defaultName);

  return {
    ...saved,
    pageCount: totalPages,
    photoLoadedCount,
    expectedPhotoCount,
    failedPhotoCount,
    orientation,
  };
}

export const exportLaporanDokumentasiPdf = exportLaporanDokumentasiPortraitPdf;

export interface ExportExcludeVerificationPdfOptions {
  result: ExcludeReconcileResult;
  sortMode?: 'original' | 'desil';
  filterMode?: 'all' | 'exclude_only' | 'aman_only';
  includeMasdetaColumn?: boolean;
  fileName?: string;
}

export async function exportExcludeVerificationPdf({
  result,
  sortMode = 'original',
  filterMode = 'all',
  includeMasdetaColumn = false,
  fileName,
}: ExportExcludeVerificationPdfOptions): Promise<{
  savedFileName: string;
  openedNative: boolean;
  count: number;
}> {
  const { source, summary, targetProposalName } = result;

  const filtered = result.rows.filter((r) => {
    if (filterMode === 'exclude_only') return r.isExclude;
    if (filterMode === 'aman_only') return !r.isExclude;
    return true;
  });

  const sortedRows = [...filtered];
  if (sortMode === 'desil') {
    const desilRank = (d: string): number => {
      const n = Number(d);
      return Number.isFinite(n) && n > 0 ? n : 999;
    };
    sortedRows.sort((a, b) => {
      const da = desilRank(a.desil);
      const db = desilRank(b.desil);
      if (da !== db) return da - db;
      return a.no - b.no;
    });
  } else {
    sortedRows.sort((a, b) => a.no - b.no);
  }

  // F4 Landscape (330mm x 216mm) agar 7-8 kolom (termasuk Alamat & Ket Bansos) terbaca lega & tajam
  const pageW = 330;
  const pageH = 216;
  const marginX = 12;
  const marginTop = 12;
  const marginBottom = 12;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [pageW, pageH],
    compress: true,
  }) as AutoTableDoc;

  const modeLabel =
    filterMode === 'exclude_only'
      ? 'KHUSUS DAFTAR EXCLUDE & JUDI ONLINE'
      : filterMode === 'aman_only'
        ? 'KHUSUS DAFTAR AMAN / BERSIH'
        : sortMode === 'desil'
          ? 'URUT PER DESIL (100% DATA ASLI DINAS)'
          : 'URUTAN ASLI FILE DINAS';

  const docTitle = `${(source.documentTitle || 'VERIFIKASI EXCLUDE BANSOS').toUpperCase()}`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(docTitle, marginX, marginTop + 4);

  const subParts = [
    modeLabel,
    `Total: ${summary.totalRows} KPM`,
    `Exclude: ${summary.totalExclude} (Judi Online: ${summary.byCategory.exclude_judol})`,
    `Aman: ${summary.totalAman}`,
    targetProposalName ? `Audit MASDETA: ${targetProposalName}` : '',
  ].filter(Boolean);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text(subParts.join('  |  '), marginX, marginTop + 9.2);

  type TableRowMeta =
    | { kind: 'group'; label: string }
    | { kind: 'data'; row: ExcludeReconciledRow };

  const tableEntries: TableRowMeta[] = [];
  if (sortMode === 'desil') {
    let lastDesil = '__NONE__';
    for (const row of sortedRows) {
      const d = row.desil && row.desil !== '-' ? `DESIL ${row.desil}` : 'DESIL TIDAK TERCATAT';
      if (d !== lastDesil) {
        const countInGroup = sortedRows.filter(
          (x) => (x.desil && x.desil !== '-' ? `DESIL ${x.desil}` : 'DESIL TIDAK TERCATAT') === d
        ).length;
        const exclInGroup = sortedRows.filter(
          (x) =>
            (x.desil && x.desil !== '-' ? `DESIL ${x.desil}` : 'DESIL TIDAK TERCATAT') === d &&
            x.isExclude
        ).length;
        tableEntries.push({
          kind: 'group',
          label: `${d}  (${countInGroup} KPM · ${exclInGroup} Exclude)`,
        });
        lastDesil = d;
      }
      tableEntries.push({ kind: 'data', row });
    }
  } else {
    for (const row of sortedRows) {
      tableEntries.push({ kind: 'data', row });
    }
  }

  const head = includeMasdetaColumn
    ? [['NO', 'NAMA', 'NIK', 'ALAMAT', 'DESIL', 'STATUS', 'KET BANSOS (ASLI DINAS)', 'POSISI MASDETA']]
    : [['NO', 'NAMA', 'NIK', 'ALAMAT', 'DESIL', 'STATUS', 'KET BANSOS (ASLI DINAS)']];

  const colCount = head[0].length;
  const formatStatusCell = (row: ExcludeReconciledRow): string => {
    switch (row.category) {
      case 'exclude_judol':
        return 'JUDI ONLINE';
      case 'exclude_peruntukan':
        return 'TIDAK SESUAI PERUNTUKAN';
      case 'exclude_listrik':
        return 'DAYA LISTRIK > 2200';
      case 'exclude_burekol':
        return 'GAGAL BUREKOL';
      case 'exclude_lainnya':
        return 'EXCLUDE';
      default:
        return 'AMAN';
    }
  };

  const formatMasdetaCell = (row: ExcludeReconciledRow): string => {
    if (!row.matched) return 'Belum di MASDETA';
    const parts: string[] = [];
    if (row.matched.slotNumber) {
      parts.push(`Slot ${String(row.matched.slotNumber).padStart(2, '0')}`);
    }
    if (row.matched.record.item) {
      parts.push(row.matched.record.item);
    }
    if (row.matched.record.validasi === 'rejected') {
      parts.push('DITOLAK');
    } else if (row.matched.record.validasi === 'pending') {
      parts.push('DATABASE');
    } else if (row.matched.proposalName && row.matched.proposalName !== '-') {
      parts.push(row.matched.proposalName);
    }
    if (row.matched.hasReceivedGoods) {
      parts.push('SUDAH TERIMA/HADIR');
    }
    return parts.join(' · ') || '-';
  };

  const body = tableEntries.map((entry) => {
    if (entry.kind === 'group') {
      return [
        {
          content: entry.label,
          colSpan: colCount,
          styles: {
            fillColor: [226, 232, 240] as [number, number, number],
            textColor: [15, 23, 42] as [number, number, number],
            fontStyle: 'bold' as const,
            halign: 'left' as const,
            fontSize: 8.2,
          },
        },
      ];
    }
    const r = entry.row;
    const base = [
      r.noText,
      r.nama,
      r.nik || '-',
      r.alamat || '-',
      r.desil || '-',
      formatStatusCell(r),
      r.keteranganBansos || '-',
    ];
    if (includeMasdetaColumn) {
      base.push(formatMasdetaCell(r));
    }
    return base;
  });

  const usableW = pageW - marginX * 2; // 306 mm
  const columnStyles: Record<number, Partial<Styles>> = includeMasdetaColumn
    ? {
        0: { cellWidth: 11, halign: 'center' },
        1: { cellWidth: 42, halign: 'left', fontStyle: 'bold' },
        2: { cellWidth: 33, halign: 'center' },
        3: { cellWidth: 88, halign: 'left' },
        4: { cellWidth: 13, halign: 'center', fontStyle: 'bold' },
        5: { cellWidth: 32, halign: 'center', fontStyle: 'bold' },
        6: { cellWidth: 51, halign: 'left' },
        7: { cellWidth: usableW - (11 + 42 + 33 + 88 + 13 + 32 + 51), halign: 'left' },
      }
    : {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: 48, halign: 'left', fontStyle: 'bold' },
        2: { cellWidth: 35, halign: 'center' },
        3: { cellWidth: 105, halign: 'left' },
        4: { cellWidth: 14, halign: 'center', fontStyle: 'bold' },
        5: { cellWidth: 34, halign: 'center', fontStyle: 'bold' },
        6: { cellWidth: usableW - (12 + 48 + 35 + 105 + 14 + 34), halign: 'left' },
      };

  autoTable(doc, {
    startY: marginTop + 13,
    margin: { top: marginTop, right: marginX, bottom: marginBottom, left: marginX },
    tableWidth: usableW,
    head,
    body,
    theme: 'grid',
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    styles: {
      font: 'helvetica',
      fontSize: 7.6,
      minCellHeight: 7,
      textColor: [15, 23, 42],
      lineColor: [148, 163, 184],
      lineWidth: 0.2,
      valign: 'middle',
      cellPadding: { top: 1.6, right: 1.8, bottom: 1.6, left: 1.8 },
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.8,
      halign: 'center',
      valign: 'middle',
      lineColor: [30, 41, 59],
      lineWidth: 0.25,
    },
    columnStyles,
    didParseCell: (hookData) => {
      if (hookData.section !== 'body') return;
      const meta = tableEntries[hookData.row.index];
      if (!meta || meta.kind !== 'data') return;
      const r = meta.row;
      if (r.category === 'exclude_judol') {
        hookData.cell.styles.fillColor = [254, 242, 242];
        if (hookData.column.index === 5 || hookData.column.index === 6) {
          hookData.cell.styles.textColor = [185, 28, 28];
          hookData.cell.styles.fontStyle = 'bold';
        }
      } else if (r.isExclude) {
        hookData.cell.styles.fillColor = [255, 247, 237];
        if (hookData.column.index === 5 || hookData.column.index === 6) {
          hookData.cell.styles.textColor = [154, 52, 18];
          hookData.cell.styles.fontStyle = 'bold';
        }
      } else if (hookData.column.index === 5) {
        hookData.cell.styles.textColor = [6, 95, 70];
      } else if (hookData.column.index === 6 && r.keteranganBansos !== '-') {
        hookData.cell.styles.textColor = [6, 95, 70];
      }
    },
  });

  const slug = (source.documentTitle || 'Verifikasi_Exclude')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 48);
  const suffix =
    filterMode === 'exclude_only'
      ? 'Khusus_Exclude'
      : filterMode === 'aman_only'
        ? 'Khusus_Aman'
        : sortMode === 'desil'
          ? 'Per_Desil'
          : 'Urutan_Asli';
  const saved = await saveOrOpenPdfDocument(
    doc,
    fileName || `Cek_Exclude_${slug}_${suffix}`
  );
  return { ...saved, count: sortedRows.length };
}







