import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, RotateCcw, Sparkles, X } from 'lucide-react';
import { KpmDocumentFile, PhotoSmartCropBox } from '../types/kpm';
import { normalizePhotoSmartCropBox } from '../utils/pdfExporter';
import { DriveImage } from './DriveImage';

interface CroppedReportImageProps {
  doc: KpmDocumentFile;
  alt: string;
  crop?: PhotoSmartCropBox | null;
}

/**
 * Menampilkan foto pada pratinjau laporan F4 secara presisi 1:1 dengan hasil crop PDF
 * (menggunakan kotak crop ternormalisasi 0..1 tanpa distorsi aspek).
 */
export function CroppedReportImage({ doc, alt, crop }: CroppedReportImageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [boxSize, setBoxSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [natSize, setNatSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  const activeCrop = useMemo(() => normalizePhotoSmartCropBox(crop), [crop]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setBoxSize((prev) =>
          Math.abs(prev.w - rect.width) < 0.5 && Math.abs(prev.h - rect.height) < 0.5
            ? prev
            : { w: rect.width, h: rect.height }
        );
      }
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    return undefined;
  }, []);

  if (!activeCrop) {
    return (
      <div
        ref={containerRef}
        className="flex h-full w-full items-center justify-center overflow-hidden bg-white"
      >
        <DriveImage
          doc={doc}
          alt={alt}
          loading="eager"
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
              setNatSize({ w: img.naturalWidth, h: img.naturalHeight });
            }
          }}
          className="max-h-full max-w-full object-contain"
        />
      </div>
    );
  }

  // Hitung dimensi bingkai hasil crop agar persis dengan drawContainedImage di PDF
  let frameW = 0;
  let frameH = 0;
  if (boxSize.w > 0 && boxSize.h > 0 && natSize.w > 0 && natSize.h > 0) {
    const cropRatio = (natSize.w * activeCrop.w) / Math.max(1, natSize.h * activeCrop.h);
    const boxRatio = boxSize.w / Math.max(1, boxSize.h);
    if (cropRatio > boxRatio) {
      frameW = boxSize.w;
      frameH = boxSize.w / cropRatio;
    } else {
      frameH = boxSize.h;
      frameW = boxSize.h * cropRatio;
    }
  }

  const ready = frameW > 0 && frameH > 0;

  return (
    <div
      ref={containerRef}
      className="relative flex h-full w-full items-center justify-center overflow-hidden bg-white"
    >
      {ready ? (
        <div
          className="relative overflow-hidden bg-white"
          style={{ width: `${frameW}px`, height: `${frameH}px` }}
        >
          <DriveImage
            doc={doc}
            alt={alt}
            loading="eager"
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                setNatSize((prev) =>
                  prev.w === img.naturalWidth && prev.h === img.naturalHeight
                    ? prev
                    : { w: img.naturalWidth, h: img.naturalHeight }
                );
              }
            }}
            className="absolute max-h-none max-w-none select-none"
            style={{
              width: `${(1 / activeCrop.w) * 100}%`,
              height: `${(1 / activeCrop.h) * 100}%`,
              left: `${-(activeCrop.x / activeCrop.w) * 100}%`,
              top: `${-(activeCrop.y / activeCrop.h) * 100}%`,
            }}
          />
        </div>
      ) : (
        <DriveImage
          doc={doc}
          alt={alt}
          loading="eager"
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
              setNatSize({ w: img.naturalWidth, h: img.naturalHeight });
            }
          }}
          className="max-h-full max-w-full object-contain opacity-0"
        />
      )}
    </div>
  );
}

interface ReportPhotoCropModalProps {
  title: string;
  doc: KpmDocumentFile;
  initialCrop: PhotoSmartCropBox | null;
  photoSig: string;
  isAutoDetecting?: boolean;
  onAutoDetectSingle?: () => Promise<PhotoSmartCropBox | null>;
  onSave: (nextCrop: PhotoSmartCropBox | null) => void;
  onClose: () => void;
}

function cropToZoomPan(crop: PhotoSmartCropBox | null): {
  zoomPct: number;
  panXPct: number;
  panYPct: number;
  reason: string;
  hasFloorItem: boolean;
} {
  const norm = normalizePhotoSmartCropBox(crop);
  if (!norm) {
    return {
      zoomPct: 100,
      panXPct: 50,
      panYPct: 50,
      reason: crop?.reason || '',
      hasFloorItem: Boolean(crop?.hasFloorItem),
    };
  }
  const scale = Math.max(0.4, Math.min(1, norm.w));
  const zoomPct = Math.max(100, Math.min(220, Math.round(100 / scale)));
  const maxOffset = Math.max(0.0001, 1 - scale);
  const panXPct = Math.max(0, Math.min(100, Math.round((norm.x / maxOffset) * 100)));
  const panYPct = Math.max(0, Math.min(100, Math.round((norm.y / maxOffset) * 100)));
  return {
    zoomPct,
    panXPct,
    panYPct,
    reason: norm.reason || '',
    hasFloorItem: Boolean(norm.hasFloorItem),
  };
}

export function ReportPhotoCropModal({
  title,
  doc,
  initialCrop,
  photoSig,
  isAutoDetecting = false,
  onAutoDetectSingle,
  onSave,
  onClose,
}: ReportPhotoCropModalProps) {
  const initState = useMemo(() => cropToZoomPan(initialCrop), [initialCrop]);
  const [zoomPct, setZoomPct] = useState<number>(initState.zoomPct);
  const [panXPct, setPanXPct] = useState<number>(initState.panXPct);
  const [panYPct, setPanYPct] = useState<number>(initState.panYPct);
  const [reasonNote, setReasonNote] = useState<string>(initState.reason);
  const [hasFloorItem, setHasFloorItem] = useState<boolean>(initState.hasFloorItem);
  const [detectError, setDetectError] = useState<string | null>(null);
  const [runningSingle, setRunningSingle] = useState(false);

  const previewFrameRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
    maxOffsetPxX: number;
    maxOffsetPxY: number;
  } | null>(null);

  const scale = zoomPct <= 100 ? 1 : Math.max(0.45, Math.min(1, 100 / zoomPct));
  const maxOffsetNorm = Math.max(0, 1 - scale);
  const cropX = maxOffsetNorm * (panXPct / 100);
  const cropY = maxOffsetNorm * (panYPct / 100);
  const leftPct = cropX * 100;
  const rightPct = Math.max(0, (1 - (cropX + scale)) * 100);
  const topPct = cropY * 100;
  const bottomPct = Math.max(0, (1 - (cropY + scale)) * 100);

  const draftCrop: PhotoSmartCropBox | null = useMemo(() => {
    if (zoomPct <= 100 || scale >= 0.985) return null;
    return normalizePhotoSmartCropBox({
      x: cropX,
      y: cropY,
      w: scale,
      h: scale,
      hasFloorItem,
      reason: reasonNote || 'Penyesuaian manual',
      photoSig,
      source: 'manual',
      updatedAt: new Date().toISOString(),
    });
  }, [zoomPct, scale, cropX, cropY, hasFloorItem, reasonNote, photoSig]);

  const applyCropValues = (crop: PhotoSmartCropBox | null) => {
    const next = cropToZoomPan(crop);
    setZoomPct(next.zoomPct);
    setPanXPct(next.panXPct);
    setPanYPct(next.panYPct);
    setReasonNote(crop ? next.reason : '');
    setHasFloorItem(crop ? next.hasFloorItem : false);
  };

  const handleRunAutoSingle = async () => {
    if (!onAutoDetectSingle || runningSingle || isAutoDetecting) return;
    setDetectError(null);
    setRunningSingle(true);
    try {
      const detected = await onAutoDetectSingle();
      if (detected) {
        applyCropValues(detected);
      }
    } catch (err) {
      setDetectError(
        err instanceof Error ? err.message : 'Gagal menjalankan Auto-Adjust untuk foto ini.'
      );
    } finally {
      setRunningSingle(false);
    }
  };

  const handleSave = () => {
    if (!draftCrop) {
      onSave(null);
    } else {
      onSave({
        ...draftCrop,
        photoSig,
        source: 'manual',
        updatedAt: new Date().toISOString(),
      });
    }
    onClose();
  };

  const isZoomed = zoomPct > 100;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-xs sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={`Atur Zoom Foto ${title}`}
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-bold text-slate-900">
              Atur Mini-Zoom &amp; Posisi Frame — {title}
            </h3>
            <p className="text-[11px] text-slate-500">
              Ukuran &amp; posisi frame terkunci seragam; zoom atau geser untuk merapikan fokus tanpa mengubah ukuran bingkai.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            aria-label="Tutup"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 md:grid-cols-12">
          {/* Preview Perbandingan */}
          <div className="space-y-3 md:col-span-7">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="mb-1.5 text-[11px] font-semibold text-slate-600">
                  Foto Asli + Area Frame {isZoomed ? '(Seret untuk geser)' : ''}
                </p>
                <div className="relative flex aspect-[3/4] items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100 p-1">
                  <div
                    ref={previewFrameRef}
                    onPointerDown={(e) => {
                      if (!isZoomed || !previewFrameRef.current) return;
                      const rect = previewFrameRef.current.getBoundingClientRect();
                      const maxPxX = rect.width * maxOffsetNorm;
                      const maxPxY = rect.height * maxOffsetNorm;
                      if (maxPxX <= 1 && maxPxY <= 1) return;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      dragStateRef.current = {
                        pointerId: e.pointerId,
                        startX: e.clientX,
                        startY: e.clientY,
                        startPanX: panXPct,
                        startPanY: panYPct,
                        maxOffsetPxX: Math.max(1, maxPxX),
                        maxOffsetPxY: Math.max(1, maxPxY),
                      };
                    }}
                    onPointerMove={(e) => {
                      const d = dragStateRef.current;
                      if (!d || d.pointerId !== e.pointerId) return;
                      const dx = e.clientX - d.startX;
                      const dy = e.clientY - d.startY;
                      setPanXPct(
                        Math.max(0, Math.min(100, Math.round(d.startPanX + (dx / d.maxOffsetPxX) * 100)))
                      );
                      setPanYPct(
                        Math.max(0, Math.min(100, Math.round(d.startPanY + (dy / d.maxOffsetPxY) * 100)))
                      );
                    }}
                    onPointerUp={(e) => {
                      if (dragStateRef.current?.pointerId === e.pointerId) {
                        dragStateRef.current = null;
                      }
                    }}
                    onPointerCancel={() => {
                      dragStateRef.current = null;
                    }}
                    className={`relative inline-flex max-h-full max-w-full overflow-hidden select-none ${
                      isZoomed ? 'cursor-move touch-none' : ''
                    }`}
                  >
                    <DriveImage
                      doc={doc}
                      alt={title}
                      loading="eager"
                      draggable={false}
                      className="block max-h-[260px] max-w-full object-contain pointer-events-none"
                    />
                    <div
                      className="pointer-events-none absolute border-2 border-teal-500 shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]"
                      style={{
                        left: `${leftPct}%`,
                        right: `${rightPct}%`,
                        top: `${topPct}%`,
                        bottom: `${bottomPct}%`,
                      }}
                    />
                  </div>
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-[11px] font-semibold text-teal-800">
                  Hasil Frame Terkunci (PDF)
                </p>
                <div className="aspect-[3/4] overflow-hidden rounded-xl border border-teal-200 bg-white p-1.5">
                  <CroppedReportImage doc={doc} alt={title} crop={draftCrop} />
                </div>
              </div>
            </div>

            {reasonNote && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700">
                <span className="font-semibold text-slate-900">Catatan Deteksi: </span>
                <span>{reasonNote}</span>
                {hasFloorItem && (
                  <span className="ml-1.5 font-semibold text-teal-700">
                    (Barang di lantai dijaga)
                  </span>
                )}
              </div>
            )}

            {detectError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {detectError}
              </div>
            )}
          </div>

          {/* Controls */}
          <div className="space-y-4 md:col-span-5">
            {onAutoDetectSingle && (
              <button
                type="button"
                disabled={runningSingle || isAutoDetecting}
                onClick={() => void handleRunAutoSingle()}
                className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {runningSingle ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Mendeteksi Subjek &amp; Barang...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Auto-Adjust Foto Ini</span>
                  </>
                )}
              </button>
            )}

            <div className="space-y-3.5 rounded-xl border border-slate-200 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">Zoom &amp; Geser (Frame Terkunci)</span>
                <button
                  type="button"
                  onClick={() => applyCropValues(null)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Reset Asli</span>
                </button>
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px] text-slate-600 tabular-nums">
                  <span>Tingkat Zoom</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setZoomPct((z) => Math.max(100, z - 5))}
                      disabled={zoomPct <= 100}
                      className="inline-flex h-5 w-5 items-center justify-center rounded border border-slate-200 bg-white font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                      aria-label="Zoom out"
                    >
                      −
                    </button>
                    <span className="min-w-[38px] text-center font-semibold text-slate-900">
                      {zoomPct}%
                    </span>
                    <button
                      type="button"
                      onClick={() => setZoomPct((z) => Math.min(220, z + 5))}
                      disabled={zoomPct >= 220}
                      className="inline-flex h-5 w-5 items-center justify-center rounded border border-slate-200 bg-white font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                      aria-label="Zoom in"
                    >
                      +
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={100}
                  max={220}
                  step={1}
                  value={zoomPct}
                  onChange={(e) => setZoomPct(Number(e.target.value))}
                  className="mt-1.5 w-full accent-teal-700"
                />
              </div>

              <div className={!isZoomed ? 'opacity-50' : ''}>
                <div className="flex justify-between text-[11px] text-slate-600 tabular-nums">
                  <span>Geser Kiri ↔ Kanan</span>
                  <span className="font-semibold text-slate-900">{panXPct}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  disabled={!isZoomed}
                  value={panXPct}
                  onChange={(e) => setPanXPct(Number(e.target.value))}
                  className="mt-1 w-full accent-teal-700 disabled:cursor-not-allowed"
                />
              </div>

              <div className={!isZoomed ? 'opacity-50' : ''}>
                <div className="flex justify-between text-[11px] text-slate-600 tabular-nums">
                  <span>Geser Atas ↔ Bawah</span>
                  <span className="font-semibold text-slate-900">{panYPct}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  disabled={!isZoomed}
                  value={panYPct}
                  onChange={(e) => setPanYPct(Number(e.target.value))}
                  className="mt-1 w-full accent-teal-700 disabled:cursor-not-allowed"
                />
              </div>

              {isZoomed && (
                <button
                  type="button"
                  onClick={() => {
                    setPanXPct(50);
                    setPanYPct(50);
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Tengahkan Posisi Foto
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="min-h-[38px] rounded-xl bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800"
          >
            Simpan Penyesuaian
          </button>
        </div>
      </div>
    </div>
  );
}
