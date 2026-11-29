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

async function buildSmartCropDescriptor(docFile: KpmDocumentFile): Promise<SmartCropDescriptor> {
  if (isLocalPendingDocument(docFile)) {
    const pendingDataUrl = await getPendingPhotoDataUrlByDoc(docFile).catch(() => null);
    if (pendingDataUrl && pendingDataUrl.startsWith('data:image/')) {
      const mimeMatch = pendingDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
      return {
        base64: pendingDataUrl,
        mimeType: mimeMatch?.[1] || 'image/jpeg',
      };
    }
  }

  if (docFile.dataUrl && docFile.dataUrl.startsWith('data:image/')) {
    const mimeMatch = docFile.dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
    return {
      base64: docFile.dataUrl,
      mimeType: mimeMatch?.[1] || 'image/jpeg',
    };
  }

  const directUrl = getDocumentDirectUrl(docFile);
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

      const errMsg =
        typeof data.error === 'string' && data.error
          ? data.error
          : `Gagal menjalankan Auto-Adjust Foto (HTTP ${resp.status}).`;

      // Jangan retry pada error konfigurasi / izin (400/403/503)
      if (resp.status === 400 || resp.status === 403 || resp.status === 503) {
        throw new Error(errMsg);
      }

      lastError = new Error(errMsg);
      if (attempt === 0 && !params.signal?.aborted) {
        await new Promise((r) => setTimeout(r, resp.status === 429 ? 1500 : 700));
        continue;
      }
      throw lastError;
    } catch (err) {
      if (params.signal?.aborted) {
        throw new DOMException('Proses Auto-Adjust dibatalkan.', 'AbortError');
      }
      const message =
        err instanceof DOMException && err.name === 'AbortError'
          ? 'Waktu analisis foto habis. Coba ulangi.'
          : err instanceof Error
            ? err.message
            : 'Gagal menghubungi layanan Auto-Adjust Foto.';
      lastError = new Error(message);
      if (attempt === 0 && !/GEMINI_API_KEY|Kunci API|tidak valid|403/i.test(message)) {
        await new Promise((r) => setTimeout(r, 700));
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
