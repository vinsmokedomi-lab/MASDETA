import { Capacitor, registerPlugin } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';

interface MasdetaGalleryPlugin {
  savePhoto(options: {
    base64: string;
    fileName: string;
    mimeType?: string;
    album?: string;
  }): Promise<{
    saved: boolean;
    uri?: string;
    album?: string;
    fileName?: string;
  }>;
}

const MasdetaGallery = registerPlugin<MasdetaGalleryPlugin>('MasdetaGallery');

export interface NativeGallerySaveResult {
  saved: boolean;
  usedMediaStore: boolean;
  locationLabel: string;
  uri?: string;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

/**
 * Menyimpan foto ke Galeri HP Android menggunakan MediaStore API (Pictures/MASDETA)
 * agar langsung tampil di aplikasi Galeri / Google Photos tanpa izin tambahan di Android 10–15,
 * serta otomatis memindai MediaScanner pada Android 9 ke bawah.
 */
export async function saveImageBytesToNativeGallery(params: {
  bytes: ArrayBuffer;
  mimeType: string;
  fileName: string;
  album?: string;
}): Promise<NativeGallerySaveResult> {
  if (!Capacitor.isNativePlatform()) {
    return { saved: false, usedMediaStore: false, locationLabel: '' };
  }

  const album = (params.album || 'MASDETA').trim() || 'MASDETA';
  const safeFileName = (params.fileName || `MASDETA_${Date.now()}.jpg`)
    .replace(/[\\/:*?"<>|]+/g, '_')
    .trim();
  const mimeType = params.mimeType || 'image/jpeg';
  const base64Data = uint8ArrayToBase64(new Uint8Array(params.bytes));

  // 1. Jalur utama: Plugin native Android MediaStore (langsung muncul di Galeri HP)
  try {
    const res = await MasdetaGallery.savePhoto({
      base64: base64Data,
      fileName: safeFileName,
      mimeType,
      album,
    });
    if (res?.saved) {
      return {
        saved: true,
        usedMediaStore: true,
        locationLabel: `Galeri HP (Album ${album})`,
        uri: res.uri,
      };
    }
  } catch {
    // Fallback ke Capacitor Filesystem untuk APK versi lama sebelum plugin native terpasang
  }

  // 2. Fallback untuk APK lama yang belum memiliki MasdetaGalleryPlugin
  const fallbackTargets: Array<{ directory: Directory; path: string; label: string }> = [
    {
      directory: Directory.ExternalStorage,
      path: `Pictures/${album}/${safeFileName}`,
      label: `Galeri (Pictures/${album})`,
    },
    {
      directory: Directory.Documents,
      path: `${album}/Foto/${safeFileName}`,
      label: `Dokumen/${album}`,
    },
  ];

  for (const target of fallbackTargets) {
    try {
      await Filesystem.writeFile({
        directory: target.directory,
        path: target.path,
        data: base64Data,
        recursive: true,
      });
      return {
        saved: true,
        usedMediaStore: false,
        locationLabel: target.label,
      };
    } catch {
      // Lanjut ke target berikutnya
    }
  }

  return { saved: false, usedMediaStore: false, locationLabel: '' };
}
