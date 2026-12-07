import { KpmDocumentFile, PhotoSmartCropBox } from '../types/kpm';
import { extractDriveFileId } from './driveManager';
import { getDocumentDirectUrl, getDocumentThumbnailUrl } from '../utils/imageProcessor';
import {
  getReportPhotoSignature,
  normalizePhotoSmartCropBox,
} from '../utils/pdfExporter';
import {
  getPendingPhotoDataUrlByDoc,
  isLocalPendingDocument,
} from '../utils/photoUploadManager';

interface SmartCropDescriptor {
  base64?: string;
  mimeType?: string;
  fileId?: string;
  url?: string;
  thumbnailUrl?: string;
}

async function shrinkImageSourceForSmartCrop(
  src: string,
  maxDim = 900
): Promise<{ base64: string; mimeType: string } | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !src) {
    return null;
  }
  return new Promise((resolve) => {
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:') && !src.startsWith('/')) {
      img.crossOrigin = 'anonymous';
    }
    const timer = window.setTimeout(() => resolve(null), 8000);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const natW = img.naturalWidth || 0;
        const natH = img.naturalHeight || 0;
        if (natW < 1 || natH < 1) {
          resolve(null);
          return;
        }
        const scale = Math.min(1, maxDim / Math.max(natW, natH));
        const cw = Math.max(1, Math.round(natW * scale));
        const ch = Math.max(1, Math.round(natH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, cw, ch);
        ctx.drawImage(img, 0, 0, cw, ch);
        const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.82);
        resolve({ base64: jpegDataUrl, mimeType: 'image/jpeg' });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

async function buildSmartCropDescriptor(docFile: KpmDocumentFile): Promise<SmartCropDescriptor> {
  if (isLocalPendingDocument(docFile)) {
    const pendingDataUrl = await getPendingPhotoDataUrlByDoc(docFile).catch(() => null);
    if (pendingDataUrl && pendingDataUrl.startsWith('data:image/')) {
      const shrunk = await shrinkImageSourceForSmartCrop(pendingDataUrl);
      if (shrunk) return shrunk;
      const mimeMatch = pendingDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
      return {
        base64: pendingDataUrl,
        mimeType: mimeMatch?.[1] || 'image/jpeg',
      };
    }
  }

  if (docFile.dataUrl && docFile.dataUrl.startsWith('data:image/')) {
    const shrunk = await shrinkImageSourceForSmartCrop(docFile.dataUrl);
    if (shrunk) return shrunk;
    const mimeMatch = docFile.dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
    return {
      base64: docFile.dataUrl,
      mimeType: mimeMatch?.[1] || 'image/jpeg',
    };
  }

  const directUrl = getDocumentDirectUrl(docFile);
  if (directUrl && directUrl.startsWith('/') && !directUrl.startsWith('//')) {
    const shrunk = await shrinkImageSourceForSmartCrop(directUrl);
    if (shrunk) return shrunk;
  }

  const thumbUrl = getDocumentThumbnailUrl(docFile);
  const fileId = extractDriveFileId(
    docFile.fileId || directUrl || thumbUrl || docFile.viewUrl || docFile.dataUrl
  );

  return {
    fileId: fileId || undefined,
    url: directUrl && directUrl.startsWith('https://') ? directUrl : undefined,
    thumbnailUrl: thumbUrl && thumbUrl.startsWith('https://') ? thumbUrl : undefined,
  };
}

function formatSmartCropErrorMessage(raw: string, status?: number): string {
  const trimmed = String(raw || '').trim();
  if (/API_KEY_INVALID|PERMISSION_DENIED/i.test(trimmed) || status === 403) {
    return 'Kunci API Gemini tidak valid atau belum memiliki izin. Periksa GEMINI_API_KEY pada panel Settings > Secrets.';
  }
  if (/GEMINI_API_KEY|belum terpasang|belum aktif/i.test(trimmed)) {
    return trimmed;
  }
  if (/503|UNAVAILABLE|high demand/i.test(trimmed) || status === 503) {
    return 'Server AI sedang sibuk sementara (503). Tunggu beberapa detik lalu coba ulangi.';
  }
  if (/429|RESOURCE_EXHAUSTED/i.test(trimmed) || status === 429) {
    return 'Kuota pemindaian AI sedang penuh (429). Tunggu beberapa detik lalu lanjutkan.';
  }
  if (/SMART_CROP_TIMEOUT|DEADLINE_EXCEEDED/i.test(trimmed) || status === 504) {
    return 'Waktu analisis foto oleh AI habis. Coba ulangi beberapa saat lagi.';
  }
  if (trimmed.startsWith('{') && trimmed.includes('"error"')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: { message?: string; code?: number } };
      const innerMsg = parsed?.error?.message || '';
      if (innerMsg) {
        return `Layanan Auto-Adjust Foto mengalami gangguan sementara (${parsed?.error?.code || status || 'AI'}). Coba ulangi sebentar lagi.`;
      }
    } catch {
      // Fallback below
    }
  }
  return trimmed || `Gagal menjalankan Auto-Adjust Foto${status ? ` (HTTP ${status})` : ''}.`;
}

export async function detectReportPhotoSmartCrop(params: {
  docFile: KpmDocumentFile;
  kind: 'kpm' | 'intermezzo';
  label?: string;
  signal?: AbortSignal;
}): Promise<PhotoSmartCropBox> {
  const descriptor = await buildSmartCropDescriptor(params.docFile);
  const apiBase = String(import.meta.env.VITE_API_BASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const endpoint = apiBase ? `${apiBase}/api/report/smart-crop` : '/api/report/smart-crop';

  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 35_000);
    const onExternalAbort = () => controller.abort();
    params.signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          photo: descriptor,
          kind: params.kind,
          label: params.label || '',
        }),
        signal: controller.signal,
      });

      const contentType = resp.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');
      const data = (isJson ? await resp.json().catch(() => ({})) : {}) as {
        crop?: PhotoSmartCropBox;
        error?: string;
      };

      if (resp.ok && data.crop) {
        const sig = getReportPhotoSignature(params.docFile);
        const normalized = normalizePhotoSmartCropBox(data.crop);
        if (!normalized) {
          return {
            x: 0,
            y: 0,
            w: 1,
            h: 1,
            hasFloorItem: Boolean(data.crop.hasFloorItem),
            reason: data.crop.reason || 'Foto sudah bersih & proporsional',
            photoSig: sig,
            source: 'auto',
            updatedAt: new Date().toISOString(),
          };
        }
        return {
          ...normalized,
          photoSig: sig,
          source: 'auto',
          updatedAt: new Date().toISOString(),
        };
      }

      const rawErr = typeof data.error === 'string' ? data.error : '';
      const errMsg = formatSmartCropErrorMessage(rawErr, resp.status);

      // Jangan retry pada error konfigurasi / izin / API key
      const isPermanentConfigError =
        resp.status === 400 ||
        resp.status === 403 ||
        /GEMINI_API_KEY|belum aktif|tidak valid/i.test(errMsg);
      if (isPermanentConfigError) {
        throw new Error(errMsg);
      }

      lastError = new Error(errMsg);
      if (attempt === 0 && !params.signal?.aborted) {
        await new Promise((r) => setTimeout(r, resp.status === 429 || resp.status === 503 ? 1400 : 700));
        continue;
      }
      throw lastError;
    } catch (err) {
      if (params.signal?.aborted) {
        throw new DOMException('Proses Auto-Adjust dibatalkan.', 'AbortError');
      }
      const rawMessage =
        err instanceof DOMException && err.name === 'AbortError'
          ? 'Waktu analisis foto habis. Coba ulangi.'
          : err instanceof Error
            ? err.message
            : 'Gagal menghubungi layanan Auto-Adjust Foto.';
      const message = formatSmartCropErrorMessage(rawMessage);
      lastError = new Error(message);
      if (
        attempt === 0 &&
        !/GEMINI_API_KEY|Kunci API|belum aktif|tidak valid|403/i.test(message)
      ) {
        await new Promise((r) => setTimeout(r, 800));
        continue;
      }
      throw lastError;
    } finally {
      window.clearTimeout(timer);
      params.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  throw lastError || new Error('Gagal menjalankan Auto-Adjust Foto.');
}
