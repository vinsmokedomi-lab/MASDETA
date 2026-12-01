export type PdfjsModule = typeof import('pdfjs-dist/legacy/build/pdf.mjs');

export interface LoadedPdfHandle {
  pdfjs: PdfjsModule;
  doc: Awaited<ReturnType<PdfjsModule['getDocument']>['promise']>;
  destroy: () => Promise<void>;
}

let pdfjsPromise: Promise<PdfjsModule> | null = null;
let forceMainThreadWorker = false;

async function ensureMainThreadWorkerGlobal(): Promise<void> {
  const g = globalThis as unknown as { pdfjsWorker?: { WorkerMessageHandler?: unknown } };
  if (g.pdfjsWorker?.WorkerMessageHandler) return;
  // @ts-expect-error pdfjs-dist worker bundle does not ship TypeScript declarations
  const workerMod = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs');
  g.pdfjsWorker = workerMod;
}

async function getPdfjs(): Promise<PdfjsModule> {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      if (typeof window !== 'undefined' && pdfjs.GlobalWorkerOptions) {
        try {
          const workerMod = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
          if (workerMod && typeof workerMod.default === 'string' && workerMod.default) {
            pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;
          }
        } catch {
          forceMainThreadWorker = true;
        }
      }
      return pdfjs;
    })();
  }
  return pdfjsPromise;
}

async function openPdfWithTimeout(
  pdfjs: PdfjsModule,
  bytes: Uint8Array,
  timeoutMs: number
): Promise<LoadedPdfHandle> {
  const dataCopy = new Uint8Array(bytes);
  const loadingTask = pdfjs.getDocument({
    data: dataCopy,
    useWorkerFetch: false,
    disableFontFace: true,
    verbosity: 0,
  });

  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const doc = await Promise.race([
      loadingTask.promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error('PDF worker initialization timeout'));
        }, timeoutMs);
      }),
    ]);
    return {
      pdfjs,
      doc,
      destroy: async () => {
        try {
          await loadingTask.destroy();
        } catch {
          // ignore cleanup error
        }
      },
    };
  } catch (err) {
    try {
      await loadingTask.destroy();
    } catch {
      // ignore cleanup error
    }
    throw err;
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

/**
 * Membuka PDF menggunakan pdfjs-dist secara aman di Browser, PWA offline, Android Capacitor, maupun Node/CLI.
 * Jika web worker gagal/hang dalam 2.5 detik, otomatis beralih permanen ke main-thread worker agar tidak pernah RTO.
 */
export async function loadPdfDocument(bytes: Uint8Array): Promise<LoadedPdfHandle> {
  const pdfjs = await getPdfjs();

  if (typeof window !== 'undefined' && !forceMainThreadWorker) {
    try {
      return await openPdfWithTimeout(pdfjs, bytes, 2500);
    } catch {
      forceMainThreadWorker = true;
    }
  }

  if (typeof window !== 'undefined') {
    await ensureMainThreadWorkerGlobal();
  }
  return await openPdfWithTimeout(pdfjs, bytes, 15000);
}
