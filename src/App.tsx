import {
  ReactNode,
  Suspense,
  lazy,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  MessageSquare,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { isSupabaseConfigured } from './lib/supabaseClient';
import {
  appendKpmAuditLogsInSupabase,
  checkSupabaseSchemaReady,
  deleteKpmRecordWithSideEffectsInSupabase,
  deleteKpmsBatchInSupabase,
  deletePengelolaInSupabase,
  deleteProposalRabConfigFromSupabase,
  deleteProposalStyleUsageInSupabase,
  deleteScheduleFromSupabase,
  fetchAppStateSlice,
  fetchAppStateSlicesBatch,
  fetchChatDeliveryWatermarks,
  fetchDocumentTemplatesBatch,
  fetchKpmAuditLogsForKpm,
  fetchKpmDocumentsByKpmId,
  fetchKpmExtraDocumentsForKpmIds,
  fetchKpmSubItemDeliveriesByKpmId,
  fetchOperationalDataFromSupabase,
  fetchOperationalLogsFromSupabase,
  fetchProposalRabConfigsFromSupabase,
  fetchProposalStyleHistoryFromSupabase,
  fetchSchedulesFromSupabase,
  invalidateMasterReferenceCache,
  isSchemaMissingError,
  recordProposalStyleUsageInSupabase,
  runAdminDataActionInSupabase,
  saveAppStateSlice,
  saveDocumentTemplateInSupabase,
  saveProposalRabConfigInSupabase,
  supabaseAdminControlInternalUser,
  supabaseCreateInternalUserBySuperAdmin,
  supabaseDeleteInternalUser,
  supabaseDeleteProposalDirect,
  supabaseFetchDirectMessages,
  supabaseFetchInternalUsers,
  supabaseFetchUnreadChatCount,
  supabaseLogin,
  supabaseMarkDirectMessagesDelivered,
  supabaseMarkDirectMessagesRead,
  supabaseMarkOfflineKeepalive,
  supabaseRegisterInternalUser,
  supabaseSendDirectMessage,
  supabaseSetUserPresence,
  supabaseUpdateInternalUserProfile,
  supabaseUpdateProposalLockStatus,
  supabaseVerifyUserPassword,
  syncWilayahInSupabase,
  updateKpmBerkasDikembalikanInSupabase,
  updateKpmDocumentsInSupabase,
  updateKpmStatusesBatchInSupabase,
  updateProposalChecklistInSupabase,
  upsertCatalogItemsInSupabase,
  upsertKpmRecordsBatchInSupabase,
  upsertKpmSubItemDeliveriesInSupabase,
  upsertPekerjaanListInSupabase,
  upsertPengelolaInSupabase,
  upsertProposalInSupabase,
  upsertProposalsBatchInSupabase,
  upsertScheduleInSupabase,
} from './services/supabaseData';
import {
  INITIAL_INTERNAL_USERS,
  INITIAL_ITEM_LIST,
  INITIAL_KPM_AUDIT_LOGS,
  INITIAL_PENGELOLA_LIST,
  INITIAL_PROPOSAL_HISTORY,
  INITIAL_PROPOSAL_LIST,
  INITIAL_WILAYAH_LIST,
  PEKERJAAN_OPTIONS,
  SAMPLE_KPM_RECORDS,
} from './data/kpmOptions';
import {
  createEmptyProposalChecklist,
  normalizeProposalChecklist,
} from './utils/proposalChecklist';
import {
  AppNotificationItem,
  BastTemplateConfig,
  CouponPrintConfig,
  DEFAULT_BAST_TEMPLATE,
  DEFAULT_COUPON_CONFIG,
  DEFAULT_PEJABAT_LIST,
  DEFAULT_REPORT_TEMPLATE,
  DEFAULT_SCHEDULE_BOOKS,
  DEFAULT_SPTJM_TEMPLATE,
  DirectChatMessage,
  InternalUser,
  InternalUserRole,
  InternalUserStatus,
  ItemBantuan,
  KpmAttendanceInfo,
  KpmAuditLogEntry,
  KpmBastInfo,
  KpmDeleteAction,
  KpmDocumentFile,
  KpmDocuments,
  KpmFormValues,
  KpmRecord,
  PejabatProfile,
  PengelolaBookingItem,
  PengelolaProfile,
  ProposalBastMap,
  ProposalChangeLogEntry,
  ProposalChecklist,
  ProposalDestinationType,
  ProposalDocuments,
  ProposalEmptySlot,
  ProposalFormValues,
  ProposalKpmHistoryEntry,
  ProposalLockStatus,
  ProposalRabMap,
  ProposalRecord,
  ProposalReportMetaEntry,
  ProposalReportMetaMap,
  ProposalSlotMap,
  ProposalSlotState,
  ProposalStyleUsageRecord,
  ReportTemplateConfig,
  SavedProposalRabConfig,
  SCHEDULE_CATEGORY_LABELS,
  ScheduleBook,
  ScheduleBooksState,
  ScheduleCategory,
  ScheduleEventItem,
  SharedKpmCard,
  SingleDocumentKey,
  SlotRemovalMode,
  SptjmTemplateConfig,
  TrashRecordItem,
  TroubleshootingApplyDetailRecord,
  TroubleshootingApplyQuotaChangeItem,
  TroubleshootingKpmPreApplyState,
  TroubleshootingReconcileSnapshot,
  UserPermissions,
  UserPresenceStatus,
  ValidationStatus,
  WilayahKabKota,
  resolveScheduleBookId,
} from './types/kpm';
import {
  buildSlotShiftAuditLogs,
  buildTroubleshootingApplyDetail,
} from './utils/reconcileApplyDetailBuilder';
import {
  ProposalQuotaDiscrepancyItem,
  TroubleshootingReconcileResult,
} from './utils/troubleshootingReconciler';
import type {
  ExcludeApplyResult,
  ExcludeApplyTarget,
} from './components/TroubleshootingExcludePanel';
import {
  getTodayLocalIsoDate,
  normalizePejabatNipNumber,
  resolveEffectiveProposalExecutionStatus,
  upgradeLegacyBastConfigTo2026,
  upgradeLegacySptjmConfigTo2026,
} from './utils/pdfFormatHelpers';
import {
  assignKpmToProposalSlot,
  buildMergedProposalSlots,
  clearSampleRecordsOnce,
  collapseKpmSlotsInMap,
  diffKpmRecordChanges,
  formatValidationLabel,
  generateRegisterCode,
  getKpmSlotNumberInProposal,
  getProposalSlotKey,
  hasRenderableMedia,
  isLegacyDummyProposal,
  loadCustomYears,
  loadInternalUsers,
  loadItemList,
  loadKpmAuditLogs,
  loadKpmRecords,
  loadPekerjaanList,
  loadPengelolaList,
  loadProposalHistory,
  loadProposals,
  loadWilayahList,
  moveProposalSlotToIndex,
  normalizeKpmRouting,
  normalizeSubItemKey,
  recalculateProposalRegisterCodes,
  removeDocumentFromDrive,
  removeEmptySlotFromMap,
  replaceKpmInProposalSlotMap,
  resolveKpmDomicile,
  resolvePackageForKpm,
  resolveProposalDomicile,
  resolveProposalSlotStateForGroup,
  sanitizeProposalSlotMap,
  saveCustomYears,
  saveInternalUsers,
  saveItemList,
  saveKpmAuditLogs,
  saveKpmRecords,
  savePekerjaanList,
  savePengelolaList,
  saveProposalHistory,
  saveProposals,
  saveWilayahList,
  swapKpmToEmptyProposalSlot,
  upgradeCatalogTendaKursi,
  uploadImageDocumentToDrive,
  vacateKpmSlotsInMap,
} from './utils/imageProcessor';
import { loadIdbSnapshot, saveIdbValue } from './utils/indexedDbStorage';
import {
  enqueueOfflineAction,
  getOfflineQueue,
  removeOfflineAction,
} from './utils/offlineQueue';
import { TAHUN_OPTIONS } from './data/kpmOptions';
import { importProposalKpmFromCsv } from './utils/csvImporter';
import { LazyViewFallback } from './components/LazyViewFallback';
import type { RecapDrillTarget } from './components/SubItemRecapView';
const KpmRegistrationForm = lazy(() =>
  import('./components/KpmRegistrationForm').then((m) => ({ default: m.KpmRegistrationForm }))
);
const KpmDetailView = lazy(() =>
  import('./components/KpmDetailView').then((m) => ({ default: m.KpmDetailView }))
);
const SubItemRecapView = lazy(() =>
  import('./components/SubItemRecapView').then((m) => ({ default: m.SubItemRecapView }))
);
const AddProposalForm = lazy(() =>
  import('./components/AddProposalForm').then((m) => ({ default: m.AddProposalForm }))
);
const ProposalForm = lazy(() =>
  import('./components/ProposalForm').then((m) => ({ default: m.ProposalForm }))
);
const ProposalDetailView = lazy(() =>
  import('./components/ProposalDetailView').then((m) => ({ default: m.ProposalDetailView }))
);
const ProposalPhotoGalleryView = lazy(() =>
  import('./components/ProposalPhotoGalleryView').then((m) => ({ default: m.ProposalPhotoGalleryView }))
);
const DocumentLightbox = lazy(() =>
  import('./components/DocumentLightbox').then((m) => ({ default: m.DocumentLightbox }))
);
import { OfflineIndicator } from './components/PWAInstallButton';
import { PhotoUploadQueueBar } from './components/PhotoUploadQueueBar';
import {
  bindFormDraftJobsToKpm,
  buildLocalPendingDocumentFile,
  cancelPendingPhotoUploadJob,
  enqueuePhotoUploadJob,
  extractPendingJobId,
  getCompletedUploadForJob,
  getExistingDriveFallbackDoc,
  getPendingPhotoUploadJobs,
  initPhotoUploadManager,
  isLocalPendingDocument,
  PhotoCaptureSource,
  PhotoDocCategory,
  PhotoUploadJobSummary,
  subscribePhotoUploadCompleted,
  swapPendingPhotoJobOwners,
} from './utils/photoUploadManager';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { OfflineProvider } from './contexts/OfflineContext';
import { BottomNavBar, MainTab, QuickAddSheet } from './components/BottomNavBar';
import { DashboardView } from './components/DashboardView';
import type { AdminDataActionType, MenuSection } from './components/MenuHubView';
const KpmListView = lazy(() =>
  import('./components/KpmListView').then((m) => ({ default: m.KpmListView }))
);
const ProposalListView = lazy(() =>
  import('./components/ProposalListView').then((m) => ({ default: m.ProposalListView }))
);
const MenuHubView = lazy(() =>
  import('./components/MenuHubView').then((m) => ({ default: m.MenuHubView }))
);
const HistoryDetailView = lazy(() =>
  import('./components/HistoryDetailView').then((m) => ({ default: m.HistoryDetailView }))
);
import { ScrollToTopButton } from './components/ScrollToTopButton';
import { AuthView } from './components/AuthView';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
const ChatView = lazy(() =>
  import('./components/ChatView').then((m) => ({ default: m.ChatView }))
);
const UserProfileView = lazy(() =>
  import('./components/UserProfileView').then((m) => ({ default: m.UserProfileView }))
);
const AppUpdateModal = lazy(() =>
  import('./components/AppUpdateModal').then((m) => ({ default: m.AppUpdateModal }))
);
import { PullToRefresh } from './components/PullToRefresh';
import {
  AppUpdateInfo,
  checkForAppUpdate,
  fetchGithubReleasesChangelog,
  getCachedGithubReleasesChangelog,
  getCachedMandatoryUpdate,
  resolveEffectiveAppVersion,
} from './services/appUpdater';
import type { ChangelogRelease } from './data/changelogData';
import {
  clearNativeChatNotifier,
  consumePendingNotificationSender,
  markNativeNotifiedIds,
  setNativeAppForeground,
  setNativeNotifierEnabled,
  syncNativeChatNotifierConfig,
} from './services/nativeChatNotifier';
import { APP_VERSION } from './config/appVersion';
import { DesktopSidebar } from './components/DesktopSidebar';
const NotificationPageView = lazy(() =>
  import('./components/NotificationPageView').then((m) => ({ default: m.NotificationPageView }))
);
import { isNativeAppPlatform, useIsDesktopWeb } from './utils/platform';
import { withEffectiveUserPresence } from './utils/presence';
import {
  consumeUrlChatPeerId,
  ensureBrowserPushSubscription,
  listenSwOpenChat,
} from './utils/pwaPush';

const SINGLE_DOC_KEYS: SingleDocumentKey[] = ['ktp', 'kk', 'penerima', 'survey'];

function isSinglePhotoDocCategory(cat: PhotoDocCategory): cat is SingleDocumentKey {
  return cat === 'ktp' || cat === 'kk' || cat === 'penerima' || cat === 'survey';
}

function attachPendingJobToDocuments(
  docs: KpmDocuments,
  category: PhotoDocCategory,
  pendingDoc: KpmDocumentFile
): KpmDocuments {
  const next: KpmDocuments = { ...docs };
  if (isSinglePhotoDocCategory(category)) {
    next[category] = pendingDoc;
    return next;
  }
  const existingArr = next[category] || [];
  if (existingArr.some((item) => item.id === pendingDoc.id)) {
    return next;
  }
  next[category] = [...existingArr, pendingDoc];
  return next;
}

function replacePendingJobWithUploadedDoc(
  docs: KpmDocuments,
  job: PhotoUploadJobSummary,
  uploadedDoc: KpmDocumentFile
): KpmDocuments {
  const next: KpmDocuments = { ...docs };
  if (isSinglePhotoDocCategory(job.category)) {
    const current = next[job.category];
    if (
      !current ||
      !isLocalPendingDocument(current) ||
      extractPendingJobId(current) === job.id
    ) {
      next[job.category] = uploadedDoc;
    }
    return next;
  }
  const currentArr = next[job.category] || [];
  let replaced = false;
  const updatedArr = currentArr.map((item) => {
    if (isLocalPendingDocument(item) && extractPendingJobId(item) === job.id) {
      replaced = true;
      return uploadedDoc;
    }
    return item;
  });
  if (!replaced && !updatedArr.some((item) => item.id === uploadedDoc.id)) {
    updatedArr.push(uploadedDoc);
  }
  next[job.category] = updatedArr;
  return next;
}

function removePendingJobFromDocuments(
  docs: KpmDocuments,
  jobId: string,
  category: PhotoDocCategory,
  restoreDoc?: KpmDocumentFile
): KpmDocuments {
  const next: KpmDocuments = { ...docs };
  if (isSinglePhotoDocCategory(category)) {
    const current = next[category];
    if (current && isLocalPendingDocument(current) && extractPendingJobId(current) === jobId) {
      if (restoreDoc && !isLocalPendingDocument(restoreDoc)) {
        next[category] = restoreDoc;
      } else {
        delete next[category];
      }
    }
    return next;
  }
  const currentArr = next[category] || [];
  next[category] = currentArr.filter(
    (item) => !(isLocalPendingDocument(item) && extractPendingJobId(item) === jobId)
  );
  return next;
}

function sanitizeDocumentsForRemoteSync(
  kpmId: string | undefined,
  docs: KpmDocuments
): KpmDocuments {
  const next: KpmDocuments = {
    rumah: Array.isArray(docs.rumah)
      ? docs.rumah.filter((d) => !isLocalPendingDocument(d))
      : [],
    lainnya: Array.isArray(docs.lainnya)
      ? docs.lainnya.filter((d) => !isLocalPendingDocument(d))
      : [],
  };
  for (const key of SINGLE_DOC_KEYS) {
    const doc = docs[key];
    if (!doc) continue;
    if (isLocalPendingDocument(doc)) {
      const fallback = getExistingDriveFallbackDoc(kpmId, key);
      if (fallback && !isLocalPendingDocument(fallback)) {
        next[key] = fallback;
      }
    } else {
      next[key] = doc;
    }
  }
  return next;
}

function resolveCompletedLocalPendingDocs(
  docs: KpmDocuments,
  latestDocs?: KpmDocuments
): KpmDocuments {
  const next: KpmDocuments = {
    ...docs,
    rumah: Array.isArray(docs.rumah)
      ? docs.rumah.map((item) => {
          if (!isLocalPendingDocument(item)) return item;
          const done = getCompletedUploadForJob(extractPendingJobId(item));
          return done || item;
        })
      : [],
    lainnya: Array.isArray(docs.lainnya)
      ? docs.lainnya.map((item) => {
          if (!isLocalPendingDocument(item)) return item;
          const done = getCompletedUploadForJob(extractPendingJobId(item));
          return done || item;
        })
      : [],
  };
  for (const key of SINGLE_DOC_KEYS) {
    const cur = next[key];
    if (cur && isLocalPendingDocument(cur)) {
      const done = getCompletedUploadForJob(extractPendingJobId(cur));
      if (done) {
        next[key] = done;
      } else if (latestDocs?.[key] && !isLocalPendingDocument(latestDocs[key])) {
        next[key] = latestDocs[key];
      }
    }
  }
  return next;
}

function mergePendingVaultDocsIntoRecords(
  records: KpmRecord[],
  vaultJobs: PhotoUploadJobSummary[]
): KpmRecord[] {
  if (!vaultJobs || vaultJobs.length === 0) return records;
  const jobsByKpm = new Map<string, PhotoUploadJobSummary[]>();
  for (const job of vaultJobs) {
    if (!job.kpmId) continue;
    const arr = jobsByKpm.get(job.kpmId) ?? [];
    arr.push(job);
    jobsByKpm.set(job.kpmId, arr);
  }
  if (jobsByKpm.size === 0) return records;
  let anyChanged = false;
  const mapped = records.map((rec) => {
    const kpmJobs = jobsByKpm.get(rec.id);
    if (!kpmJobs || kpmJobs.length === 0) return rec;
    let nextDocs = rec.documents;
    let changed = false;
    for (const job of kpmJobs) {
      const pendingDoc = buildLocalPendingDocumentFile(job);
      if (isSinglePhotoDocCategory(job.category)) {
        const cur = nextDocs[job.category];
        if (!cur || !isLocalPendingDocument(cur) || extractPendingJobId(cur) !== job.id) {
          nextDocs = attachPendingJobToDocuments(nextDocs, job.category, pendingDoc);
          changed = true;
        }
      } else {
        const curArr = nextDocs[job.category] || [];
        if (!curArr.some((item) => extractPendingJobId(item) === job.id)) {
          nextDocs = attachPendingJobToDocuments(nextDocs, job.category, pendingDoc);
          changed = true;
        }
      }
    }
    if (!changed) return rec;
    anyChanged = true;
    return { ...rec, documents: nextDocs };
  });
  return anyChanged ? mapped : records;
}

type SubView =
  | 'none'
  | 'kpm-form'
  | 'kpm-detail'
  | 'kpm-history'
  | 'subitem-recap'
  | 'add-proposal'
  | 'edit-proposal'
  | 'proposal-detail'
  | 'proposal-history'
  | 'proposal-photo-gallery'
  | 'chat'
  | 'notifications'
  | 'profile';

interface FeedbackBanner {
  type: 'success' | 'error';
  message: string;
}

interface IncomingToastBanner {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  text: string;
}

interface OperationalDataPayload {
  initialized?: boolean;
  updatedAt?: string;
  records: KpmRecord[];
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  pengelolaList: PengelolaProfile[];
  pekerjaanList: string[];
  wilayahList: WilayahKabKota[];
  proposalHistory: ProposalKpmHistoryEntry[];
  kpmAuditLogs: KpmAuditLogEntry[];
}

const SESSION_STORAGE_KEY = 'masdeta_session_user_id_v1';
const SESSION_TOKEN_STORAGE_KEY = 'masdeta_session_token_v1';
const PUSH_ENABLED_STORAGE_KEY = 'masdeta_push_enabled_v1';
const APP_NOTIFICATIONS_STORAGE_KEY = 'masdeta_app_notifications_v1';
const CHAT_NOTIFIED_IDS_STORAGE_PREFIX = 'masdeta_notified_chat_ids_v1_';

function loadPersistedNotifiedChatIds(userId: string): Set<string> {
  if (!userId) return new Set();
  try {
    const raw = localStorage.getItem(`${CHAT_NOTIFIED_IDS_STORAGE_PREFIX}${userId}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.map((id) => String(id)).filter(Boolean));
  } catch {
    return new Set();
  }
}

function savePersistedNotifiedChatIds(userId: string, ids: Set<string>): void {
  if (!userId) return;
  try {
    const trimmed = Array.from(ids).slice(-400);
    localStorage.setItem(`${CHAT_NOTIFIED_IDS_STORAGE_PREFIX}${userId}`, JSON.stringify(trimmed));
  } catch {
    // Ignore storage write error
  }
}

function playMessageChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(784, now);
    osc.frequency.setValueAtTime(988, now + 0.09);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.29);
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 350);
  } catch {
    // Abaikan jika browser memblokir audio sebelum interaksi
  }
}

const ANDROID_CHAT_CHANNEL_ID = 'masdeta_chat_v2';
let androidNotifChannelCreated = false;

function hashNotificationId(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return Math.max(100, Math.abs(hash) % 2_000_000_000);
}

async function ensureAndroidNotificationChannel() {
  if (!Capacitor.isNativePlatform() || androidNotifChannelCreated) return;
  try {
    // Hapus channel lama yang sempat memakai sound:'default' (tidak ada di res/raw -> bisu di Android 8+)
    await LocalNotifications.deleteChannel({ id: 'masdeta_chat' }).catch(() => {});
    // Jangan isi properti sound agar Android otomatis memakai nada dering notifikasi bawaan sistem
    await LocalNotifications.createChannel({
      id: ANDROID_CHAT_CHANNEL_ID,
      name: 'Pesan Masuk MASDETA',
      description: 'Notifikasi pesan chat langsung dengan suara dan tampilan layar kunci',
      importance: 5,
      visibility: 1,
      vibration: true,
      lights: true,
      lightColor: '#0F766E',
    });
    androidNotifChannelCreated = true;
  } catch {
    // Abaikan jika channel sudah ada atau device tidak mendukung
  }
}

async function triggerPushNotification(
  title: string,
  body: string,
  options?: { senderId?: string; tag?: string }
) {
  if (typeof window === 'undefined') return;

  if (Capacitor.isNativePlatform()) {
    try {
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted') return;
      await ensureAndroidNotificationChannel();
      const notifId = options?.senderId
        ? hashNotificationId(`chat:${options.senderId}`)
        : Math.max(1000, Math.floor((Date.now() + Math.random() * 1000) % 2_147_483_000));
      // Sengaja tanpa `schedule` agar Capacitor langsung memanggil NotificationManager.notify()
      // tanpa tertahan pembatasan AlarmManager di Android 12-14.
      await LocalNotifications.schedule({
        notifications: [
          {
            id: notifId,
            title,
            body,
            channelId: ANDROID_CHAT_CHANNEL_ID,
            smallIcon: 'ic_stat_masdeta',
            iconColor: '#0F766E',
            autoCancel: true,
            extra: options?.senderId ? { senderId: options.senderId } : undefined,
          },
        ],
      });
    } catch {
      // Abaikan jika plugin notifikasi native sementara dibatasi OS
    }
    return;
  }

  if (!('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    const tag = options?.tag || `masdeta-chat-${Date.now()}`;
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag,
        });
        return;
      }
    }
    new Notification(title, { body, icon: '/pwa-192x192.png', tag });
  } catch {
    // Fallback diam-diam jika Notification API dibatasi
  }
}

export function MasdetaLogo() {
  return (
    <svg
      width="32"
      height="32"
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="h-9 w-9 shrink-0"
    >
      <rect width="36" height="36" rx="10" fill="#0F766E" />
      <path
        d="M9 24.5V12.5C9 11.6716 9.67157 11 10.5 11H12.05C12.5672 11 13.0478 11.2663 13.3219 11.7049L18 19.1899L22.6781 11.7049C22.9522 11.2663 23.4328 11 23.95 11H25.5C26.3284 11 27 11.6716 27 12.5V24.5"
        stroke="white"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M14.5 24.5L18 19.5L21.5 24.5"
        stroke="#99F6E4"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Menjaga state/scroll tab tetap hidup saat tersembunyi,
 * namun sepenuhnya melewatkan re-render React selama tab dalam keadaan hidden.
 */
const KeepAlivePane = memo(
  function KeepAlivePane({ active, children }: { active: boolean; children: ReactNode }) {
    return <div className={active ? '' : 'hidden'}>{children}</div>;
  },
  (prev, next) => !prev.active && !next.active
);

export default function App() {
  const isNativeApp = isNativeAppPlatform();
  const isDesktopWeb = useIsDesktopWeb();
  const [activeTab, setActiveTab] = useState<MainTab>('dashboard');
  const [mountedTabs, setMountedTabs] = useState<{
    kpm: boolean;
    proposal: boolean;
    menu: boolean;
  }>({ kpm: false, proposal: false, menu: false });
  useEffect(() => {
    if (activeTab === 'kpm' || activeTab === 'proposal' || activeTab === 'menu') {
      setMountedTabs((prev) => (prev[activeTab] ? prev : { ...prev, [activeTab]: true }));
    }
  }, [activeTab]);
  const [subView, setSubView] = useState<SubView>('none');
  const [returnToTab, setReturnToTab] = useState<MainTab>('dashboard');
  const [kpmFormReturnToDetail, setKpmFormReturnToDetail] = useState(false);
  const [kpmFormReturnToProposalDetail, setKpmFormReturnToProposalDetail] = useState(false);
  const [kpmDetailReturnToRecap, setKpmDetailReturnToRecap] = useState(false);
  const [kpmDetailReturnToProposalDetail, setKpmDetailReturnToProposalDetail] = useState(false);
  const [kpmDetailReturnToPhotoGallery, setKpmDetailReturnToPhotoGallery] = useState(false);
  const [kpmDetailReturnToChatPeerId, setKpmDetailReturnToChatPeerId] = useState<string | null>(null);
  const [photoGalleryProposalId, setPhotoGalleryProposalId] = useState<string | null>(null);
  const [photoGalleryReturnTarget, setPhotoGalleryReturnTarget] = useState<
    'proposal-list' | 'proposal-detail' | 'menu'
  >('proposal-list');
  const [addProposalFromKpmForm, setAddProposalFromKpmForm] = useState(false);
  const [menuSection, setMenuSection] = useState<MenuSection>('root');
  const [usersOpenedFromSuperAdmin, setUsersOpenedFromSuperAdmin] = useState(false);
  const [selectedPengelolaDrill, setSelectedPengelolaDrill] = useState<string | null>(null);
  const [selectedPekerjaanDrill, setSelectedPekerjaanDrill] = useState<string | null>(null);
  const [selectedDtsenDrill, setSelectedDtsenDrill] = useState<string | null>(null);
  const [menuOpenedFromDashboard, setMenuOpenedFromDashboard] = useState(false);
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);

  const [selectedYear, setSelectedYear] = useState<string>('2026');
  const [kpmStatusFilter, setKpmStatusFilter] = useState<'all' | ValidationStatus>('all');
  const [kpmItemFilter, setKpmItemFilter] = useState<string>('all');
  const [kpmProposalFilter, setKpmProposalFilter] = useState<string>('all');
  const [kpmOpenedFromProposalDetail, setKpmOpenedFromProposalDetail] = useState(false);

  const [records, setRecords] = useState<KpmRecord[]>(() => {
    clearSampleRecordsOnce();
    return loadKpmRecords(SAMPLE_KPM_RECORDS);
  });
  const [pengelolaList, setPengelolaList] = useState<PengelolaProfile[]>(() =>
    loadPengelolaList(INITIAL_PENGELOLA_LIST)
  );
  const [proposals, setProposals] = useState<ProposalRecord[]>(() =>
    loadProposals(INITIAL_PROPOSAL_LIST).filter((p) => !isLegacyDummyProposal(p))
  );
  const [proposalHistory, setProposalHistory] = useState<ProposalKpmHistoryEntry[]>(() =>
    loadProposalHistory(INITIAL_PROPOSAL_HISTORY)
  );
  const [kpmAuditLogs, setKpmAuditLogs] = useState<KpmAuditLogEntry[]>(() =>
    loadKpmAuditLogs(INITIAL_KPM_AUDIT_LOGS)
  );
  const [items, setItems] = useState<ItemBantuan[]>(() =>
    loadItemList(isSupabaseConfigured ? [] : INITIAL_ITEM_LIST)
  );
  const [pekerjaanList, setPekerjaanList] = useState<string[]>(() =>
    loadPekerjaanList(isSupabaseConfigured ? [] : PEKERJAAN_OPTIONS)
  );
  const [wilayahList, setWilayahList] = useState<WilayahKabKota[]>(() =>
    loadWilayahList(INITIAL_WILAYAH_LIST)
  );
  const [internalUsers, setInternalUsers] = useState<InternalUser[]>(() =>
    loadInternalUsers(INITIAL_INTERNAL_USERS)
  );
  const [customYears, setCustomYears] = useState<string[]>(() => loadCustomYears([]));
  const [idbHydrated, setIdbHydrated] = useState(false);

  const [editingKpmRecord, setEditingKpmRecord] = useState<KpmRecord | null>(null);
  const [activeKpmId, setActiveKpmId] = useState<string | null>(null);
  const [activeProposalId, setActiveProposalId] = useState<string | null>(null);
  const [addProposalInitialYear, setAddProposalInitialYear] = useState<string | undefined>(undefined);
  const [pendingSelectedProposal, setPendingSelectedProposal] = useState<{
    namaProposal: string;
    tahun: string;
  } | null>(null);
  const [lockedKpmProposalScope, setLockedKpmProposalScope] = useState<{
    namaProposal: string;
    tahun: string;
  } | null>(null);
  const [kpmFormInitialStandaloneStatus, setKpmFormInitialStandaloneStatus] = useState<
    'pending' | 'rejected' | null
  >(null);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);
  const [lightboxDoc, setLightboxDoc] = useState<{ file: KpmDocumentFile; title: string } | null>(
    null
  );
  const [pendingLogoutConfirmCount, setPendingLogoutConfirmCount] = useState<number | null>(null);
  const [photoQueueOpenSignal, setPhotoQueueOpenSignal] = useState(0);

  // Auth, 1-on-1 Direct Chat, Presence & Push Notification states
  const [sessionToken, setSessionToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(SESSION_TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [sessionUserId, setSessionUserId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(SESSION_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [authReady, setAuthReady] = useState(false);
  const [directMessages, setDirectMessages] = useState<DirectChatMessage[]>([]);
  const [chatDeliveryWatermarks, setChatDeliveryWatermarks] = useState<Record<string, string>>({});
  const [activeChatPeerId, setActiveChatPeerId] = useState<string | null>(null);
  const [pushEnabled, setPushEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(PUSH_ENABLED_STORAGE_KEY) !== 'false';
    } catch {
      return true;
    }
  });
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(
    () => {
      if (typeof window === 'undefined') return 'unsupported';
      if (Capacitor.isNativePlatform()) return 'default';
      if (!('Notification' in window)) {
        return 'unsupported';
      }
      return Notification.permission;
    }
  );
  const [incomingToast, setIncomingToast] = useState<IncomingToastBanner | null>(null);
  const [bellAckChatCount, setBellAckChatCount] = useState<number>(0);
  const [appNotifications, setAppNotifications] = useState<AppNotificationItem[]>(() => {
    try {
      const raw = localStorage.getItem(APP_NOTIFICATIONS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? (parsed as AppNotificationItem[]).slice(0, 25) : [];
    } catch {
      return [];
    }
  });
  const [appAlertToast, setAppAlertToast] = useState<AppNotificationItem | null>(null);
  const [supabaseReady, setSupabaseReady] = useState<boolean>(false);
  const [supabaseSchemaMissing, setSupabaseSchemaMissing] = useState<boolean>(false);
  const [dismissedSchemaNotice, setDismissedSchemaNotice] = useState<boolean>(false);
  const [appUpdateInfo, setAppUpdateInfo] = useState<AppUpdateInfo | null>(() =>
    Capacitor.isNativePlatform() ? getCachedMandatoryUpdate() : null
  );
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState<boolean>(() =>
    Capacitor.isNativePlatform() ? Boolean(getCachedMandatoryUpdate()) : false
  );
  const [dismissedUpdateVersion, setDismissedUpdateVersion] = useState<string | null>(null);
  const [checkingAppUpdate, setCheckingAppUpdate] = useState(false);
  const [githubReleases, setGithubReleases] = useState<ChangelogRelease[]>(() =>
    getCachedGithubReleasesChangelog()
  );
  const effectiveAppVersion = useMemo(
    () => resolveEffectiveAppVersion(githubReleases),
    [githubReleases]
  );
  const [recapDrillTarget, setRecapDrillTarget] = useState<RecapDrillTarget>(null);
  const [chatBaselineReady, setChatBaselineReady] = useState<boolean>(false);
  const [isOperationalLoading, setIsOperationalLoading] = useState<boolean>(true);
  const [offlineQueueCount, setOfflineQueueCount] = useState<number>(0);
  const [schedules, setSchedules] = useState<ScheduleEventItem[]>(() => {
    try {
      const raw = localStorage.getItem('masdeta_slice_masdeta_schedules_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed as ScheduleEventItem[];
      }
    } catch {
      // ignore
    }
    return [];
  });
  const [scheduleBooksState, setScheduleBooksState] = useState<ScheduleBooksState>(() => {
    try {
      const raw = localStorage.getItem('masdeta_slice_masdeta_schedule_books_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ScheduleBooksState>;
        const books =
          Array.isArray(parsed?.books) && parsed.books.length > 0
            ? parsed.books
            : DEFAULT_SCHEDULE_BOOKS;
        const scheduleBookMap =
          parsed?.scheduleBookMap &&
          typeof parsed.scheduleBookMap === 'object' &&
          !Array.isArray(parsed.scheduleBookMap)
            ? parsed.scheduleBookMap
            : {};
        return { books, scheduleBookMap };
      }
    } catch {
      // ignore
    }
    return { books: DEFAULT_SCHEDULE_BOOKS, scheduleBookMap: {} };
  });
  const schedulesWithBooks = useMemo(
    () =>
      schedules.map((ev) => ({
        ...ev,
        bookId: resolveScheduleBookId(
          ev,
          scheduleBooksState.scheduleBookMap,
          scheduleBooksState.books
        ),
      })),
    [schedules, scheduleBooksState]
  );
  const [trashBin, setTrashBin] = useState<TrashRecordItem[]>([]);
  const [reportTemplate, setReportTemplate] = useState<ReportTemplateConfig>(DEFAULT_REPORT_TEMPLATE);
  const [couponConfig, setCouponConfig] = useState<CouponPrintConfig>(DEFAULT_COUPON_CONFIG);
  const [bastTemplate, setBastTemplate] = useState<BastTemplateConfig>(DEFAULT_BAST_TEMPLATE);
  const [sptjmTemplate, setSptjmTemplate] = useState<SptjmTemplateConfig>(DEFAULT_SPTJM_TEMPLATE);
  const [pejabatList, setPejabatList] = useState<PejabatProfile[]>(DEFAULT_PEJABAT_LIST);
  const [proposalBastMap, setProposalBastMap] = useState<ProposalBastMap>({});
  const proposalBastMapRef = useRef<ProposalBastMap>({});
  const [proposalReportMetaMap, setProposalReportMetaMap] = useState<ProposalReportMetaMap>(() => {
    try {
      const raw = localStorage.getItem('masdeta_slice_masdeta_proposal_report_meta_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as ProposalReportMetaMap;
        }
      }
    } catch {
      // Abaikan kegagalan baca cache lokal
    }
    return {};
  });
  const proposalReportMetaMapRef = useRef<ProposalReportMetaMap>(proposalReportMetaMap);
  proposalReportMetaMapRef.current = proposalReportMetaMap;
  const [proposalRabMap, setProposalRabMap] = useState<ProposalRabMap>({});
  const [proposalStyleHistory, setProposalStyleHistory] = useState<ProposalStyleUsageRecord[]>([]);
  const [proposalSchemaMissingNotice, setProposalSchemaMissingNotice] = useState<boolean>(false);
  const [proposalBuilderInitialId, setProposalBuilderInitialId] = useState<string | null>(null);
  const [proposalBuilderReturnTarget, setProposalBuilderReturnTarget] = useState<
    'menu' | 'proposal-detail'
  >('menu');
  const [proposalBuilderPrevMenuSection, setProposalBuilderPrevMenuSection] =
    useState<MenuSection>('root');
  const [rabInitialProposalId, setRabInitialProposalId] = useState<string | null>(null);
  const [rabReturnToProposalBuilder, setRabReturnToProposalBuilder] = useState<boolean>(false);
  const [kpmBastMap, setKpmBastMap] = useState<Record<string, KpmBastInfo>>({});
  const [kpmAttendanceMap, setKpmAttendanceMap] = useState<Record<string, KpmAttendanceInfo>>({});
  const [proposalSlotMap, setProposalSlotMap] = useState<ProposalSlotMap>({});
  const [reconcileSnapshots, setReconcileSnapshots] = useState<
    Record<string, TroubleshootingReconcileSnapshot>
  >(() => {
    try {
      const raw = localStorage.getItem('masdeta_slice_masdeta_reconcile_snapshots_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, TroubleshootingReconcileSnapshot>;
        }
      }
    } catch {
      // ignore
    }
    return {};
  });
  const reconcileSnapshotsRef = useRef<Record<string, TroubleshootingReconcileSnapshot>>(
    reconcileSnapshots
  );
  reconcileSnapshotsRef.current = reconcileSnapshots;
  const [reconcileApplyDetails, setReconcileApplyDetails] = useState<
    Record<string, TroubleshootingApplyDetailRecord>
  >(() => {
    try {
      const raw = localStorage.getItem('masdeta_slice_masdeta_reconcile_apply_details_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, TroubleshootingApplyDetailRecord>;
        }
      }
    } catch {
      // ignore
    }
    return {};
  });
  const reconcileApplyDetailsRef = useRef<Record<string, TroubleshootingApplyDetailRecord>>(
    reconcileApplyDetails
  );
  reconcileApplyDetailsRef.current = reconcileApplyDetails;
  const [proposalChangeLogs, setProposalChangeLogs] = useState<ProposalChangeLogEntry[]>(() => {
    try {
      const raw = localStorage.getItem('masdeta_slice_masdeta_proposal_changes_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          return parsed as ProposalChangeLogEntry[];
        }
      }
    } catch {
      // ignore
    }
    return [];
  });
  const proposalChangeLogsRef = useRef<ProposalChangeLogEntry[]>(proposalChangeLogs);
  proposalChangeLogsRef.current = proposalChangeLogs;
  const [pengelolaBookings, setPengelolaBookings] = useState<PengelolaBookingItem[]>(() => {
    try {
      const raw = localStorage.getItem('masdeta_slice_pengelola_bookings_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          return parsed as PengelolaBookingItem[];
        }
      }
    } catch {
      // ignore
    }
    return [];
  });
  const [highlightEmptySlotsProposalId, setHighlightEmptySlotsProposalId] = useState<string | null>(
    null
  );
  const [targetKpmFormSlot, setTargetKpmFormSlot] = useState<{
    proposalId: string;
    proposalName: string;
    tahun: string;
    slotNumber: number;
    item?: string;
  } | null>(null);
  const [presenceTickNow] = useState<number>(() => Date.now());
  const [userAliasesByOwner, setUserAliasesByOwner] = useState<
    Record<string, Record<string, string>>
  >({});

  const {
    isOnline,
    onlineVerified,
    isChecking: checkingInternet,
    checkConnection,
  } = useOnlineStatus();

  const wsRef = useRef<WebSocket | null>(null);
  const subViewRef = useRef<SubView>(subView);
  const activeChatPeerIdRef = useRef<string | null>(activeChatPeerId);
  const pushEnabledRef = useRef<boolean>(pushEnabled);
  const sessionTokenRef = useRef<string | null>(sessionToken);
  const currentUserIdRef = useRef<string | null>(sessionUserId);
  const currentUserRoleRef = useRef<InternalUserRole | null>(null);
  const currentUserPresenceRef = useRef<UserPresenceStatus>('offline');
  const supabaseReadyRef = useRef<boolean>(supabaseReady);
  const isOnlineRef = useRef<boolean>(isOnline);
  const lastLocalSyncAtRef = useRef<number>(0);
  const activeLocalSyncCountRef = useRef<number>(0);
  const syncQueueRef = useRef<Promise<void>>(Promise.resolve());
  const desiredAutoPresenceRef = useRef<UserPresenceStatus>('online');
  const isManualRefreshingRef = useRef<boolean>(false);
  const [isManualRefreshing, setIsManualRefreshing] = useState<boolean>(false);
  const [remoteUnreadChatCount, setRemoteUnreadChatCount] = useState<number | null>(null);
  const bootstrappedSessionKeyRef = useRef<string | null>(null);
  const hydratedKpmDocsIdsRef = useRef<Set<string>>(new Set());
  const hydratedProposalExtraDocsRef = useRef<Set<string>>(new Set());
  const hydratedLogsRef = useRef<boolean>(false);
  const hydratedLazySlicesRef = useRef<{
    trash?: boolean;
    reconcile?: boolean;
    rab?: boolean;
    styleHistory?: boolean;
    proposalChanges?: boolean;
    bookings?: boolean;
  }>({});
  const chatLoadedOnceRef = useRef<boolean>(false);
  const hasAppliedRemoteRef = useRef<boolean>(false);
  const hasSyncedTendaKursiFixRef = useRef<boolean>(false);
  const lastUpdateCheckAtRef = useRef<number>(0);
  const lastWebChangelogSyncAtRef = useRef<number>(0);
  const internalUsersRef = useRef<InternalUser[]>(internalUsers);
  const proposalsRef = useRef<ProposalRecord[]>(proposals);
  const proposalHistoryRef = useRef<ProposalKpmHistoryEntry[]>(proposalHistory);
  const knownPendingUserIdsRef = useRef<Set<string> | null>(null);
  const seenNotificationIdsRef = useRef<Set<string>>(new Set());
  const notifiedDeletedProposalIdsRef = useRef<Set<string>>(new Set());
  const appAlertToastTimerRef = useRef<number | undefined>(undefined);
  const nativePushRequestedRef = useRef<boolean>(false);
  const kpmBastMapRef = useRef<Record<string, KpmBastInfo>>(kpmBastMap);
  const kpmAttendanceMapRef = useRef<Record<string, KpmAttendanceInfo>>(kpmAttendanceMap);
  const proposalSlotMapRef = useRef<ProposalSlotMap>(proposalSlotMap);
  const lastSlotMapWriteAtRef = useRef<number>(0);
  const rawProposalSlotMapRef = useRef<ProposalSlotMap>(proposalSlotMap);
  const loadAppStateSlicesRef = useRef<(options?: { forceRefresh?: boolean }) => Promise<void>>(async () => {});
  const currentUserAliasesRef = useRef<Record<string, string>>({});
  const isFlushingQueueRef = useRef<boolean>(false);
  const notifiedChatMsgIdsRef = useRef<Set<string>>(new Set());
  const initialMessagesHydratedRef = useRef<boolean>(false);
  const directMessagesRef = useRef<DirectChatMessage[]>(directMessages);
  const dismissedUpdateVersionRef = useRef<string | null>(dismissedUpdateVersion);
  const syncIncomingMessagesRef = useRef<() => Promise<void>>(async () => {});
  const openChatViewRef = useRef<(peerId?: string) => void>(() => {});
  const scrollMemoryRef = useRef<Record<string, number>>({});
  const activeScrollKeyRef = useRef<string>('tab:dashboard');
  const prevScrollKeyRef = useRef<string>('tab:dashboard');
  const pendingScrollModeRef = useRef<'top' | 'top-smooth' | 'restore' | null>(null);
  const isRestoringScrollRef = useRef<boolean>(false);
  const prevAuthenticatedRef = useRef<boolean>(false);

  kpmBastMapRef.current = kpmBastMap;
  kpmAttendanceMapRef.current = kpmAttendanceMap;
  proposalSlotMapRef.current = proposalSlotMap;
  directMessagesRef.current = directMessages;
  dismissedUpdateVersionRef.current = dismissedUpdateVersion;

  useEffect(() => {
    isOnlineRef.current = isOnline;
    if (isOnline) {
      window.dispatchEvent(new CustomEvent('masdeta-network-online'));
    } else {
      setIsQuickAddOpen(false);
    }
  }, [isOnline]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) {
      return;
    }

    let cancelled = false;

    const runBackgroundUpdateCheck = async (force = false) => {
      const now = Date.now();
      if (!force && now - lastUpdateCheckAtRef.current < 60_000) return;
      lastUpdateCheckAtRef.current = now;
      try {
        const info = await checkForAppUpdate();
        if (!cancelled && info.hasUpdate) {
          setAppUpdateInfo(info);
          if (info.isMandatory || dismissedUpdateVersionRef.current !== info.latestVersion) {
            setIsUpdateModalOpen(true);
          }
        }
      } catch {
        // Abaikan error jaringan diam-diam; versi lama tetap terkunci jika cache update wajib sudah tercatat
      }
    };

    void runBackgroundUpdateCheck(true);

    const handleOnline = () => {
      void runBackgroundUpdateCheck(true);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runBackgroundUpdateCheck(false);
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      return;
    }

    let cancelled = false;

    const syncWebReleases = async (force = false) => {
      const now = Date.now();
      if (!force && now - lastWebChangelogSyncAtRef.current < 120_000) return;
      lastWebChangelogSyncAtRef.current = now;
      try {
        const latest = await fetchGithubReleasesChangelog();
        if (!cancelled && latest.length > 0) {
          setGithubReleases(latest);
        }
      } catch {
        // Gunakan cache lokal / fallback changelog bawaan jika offline
      }
    };

    void syncWebReleases(true);

    const handleOnline = () => {
      void syncWebReleases(true);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncWebReleases(false);
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const handleManualCheckAppUpdate = async () => {
    if (!Capacitor.isNativePlatform()) {
      setFeedback({
        type: 'success',
        message: `Versi Web MASDETA otomatis mengikuti rilis terbaru (v${effectiveAppVersion}).`,
      });
      return;
    }
    if (checkingAppUpdate) return;
    setCheckingAppUpdate(true);
    setDismissedUpdateVersion(null);
    dismissedUpdateVersionRef.current = null;
    try {
      const info = await checkForAppUpdate();
      if (info.hasUpdate) {
        setAppUpdateInfo(info);
        setIsUpdateModalOpen(true);
      } else {
        setFeedback({
          type: 'success',
          message: `Aplikasi MASDETA sudah versi terbaru (v${APP_VERSION}).`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Gagal memeriksa pembaruan aplikasi. Periksa koneksi internet Anda.',
      });
    } finally {
      setCheckingAppUpdate(false);
    }
  };
  const prevMessageIdsRef = useRef<Set<string>>(new Set());
  subViewRef.current = subView;
  activeChatPeerIdRef.current = activeChatPeerId;
  pushEnabledRef.current = pushEnabled;
  sessionTokenRef.current = sessionToken;
  supabaseReadyRef.current = supabaseReady;
  internalUsersRef.current = internalUsers;
  proposalsRef.current = proposals;
  proposalHistoryRef.current = proposalHistory;

  const currentUser = useMemo(() => {
    if (!sessionUserId) return null;
    return internalUsers.find((u) => u.id === sessionUserId && u.status === 'active') ?? null;
  }, [internalUsers, sessionUserId]);
  const effectiveInternalUsers = useMemo(
    () => withEffectiveUserPresence(internalUsers, currentUser?.id, presenceTickNow),
    [internalUsers, currentUser?.id, presenceTickNow]
  );
  currentUserIdRef.current = currentUser?.id ?? null;
  currentUserRoleRef.current = currentUser?.role ?? null;
  currentUserPresenceRef.current = currentUser?.presenceStatus ?? 'offline';

  const messagesWithDelivery = useMemo(() => {
    if (!chatDeliveryWatermarks || Object.keys(chatDeliveryWatermarks).length === 0) {
      return directMessages.map((m) =>
        m.readAt && !m.deliveredAt ? { ...m, deliveredAt: m.readAt } : m
      );
    }
    return directMessages.map((m) => {
      if (m.deliveredAt) return m;
      if (m.readAt) return { ...m, deliveredAt: m.readAt };
      const wm = chatDeliveryWatermarks[m.recipientId];
      if (!wm) return m;
      const wmTs = new Date(wm).getTime();
      const createdTs = new Date(m.createdAt).getTime();
      if (Number.isFinite(wmTs) && Number.isFinite(createdTs) && createdTs <= wmTs) {
        return { ...m, deliveredAt: wm };
      }
      return m;
    });
  }, [directMessages, chatDeliveryWatermarks]);

  const mergeFetchedInternalUsers = useCallback((fetchedUsers: InternalUser[]): InternalUser[] => {
    if (fetchedUsers.length === 0) return fetchedUsers;
    const uid = currentUserIdRef.current;
    if (!uid) return fetchedUsers;
    const targetPresence = desiredAutoPresenceRef.current;
    const nowIso = new Date().toISOString();
    let shouldHealRemoteOnline = false;

    const merged = fetchedUsers.map((u) => {
      if (u.id !== uid || u.presenceManual) return u;
      if (targetPresence === 'online' && u.presenceStatus !== 'online') {
        shouldHealRemoteOnline = true;
        return {
          ...u,
          presenceStatus: 'online' as UserPresenceStatus,
          lastActiveAt: nowIso,
        };
      }
      if (targetPresence === 'idle' && u.presenceStatus !== 'idle') {
        return {
          ...u,
          presenceStatus: 'idle' as UserPresenceStatus,
        };
      }
      return u;
    });

    if (shouldHealRemoteOnline && supabaseReadyRef.current && isOnlineRef.current) {
      void supabaseSetUserPresence(uid, 'online', false);
    }
    return merged;
  }, []);

  const pushAppNotification = useCallback(
    (
      notif: AppNotificationItem,
      options?: { showToast?: boolean; playSound?: boolean; push?: boolean }
    ) => {
      // Notifikasi pendaftaran user baru HANYA untuk SuperAdmin
      if (notif.type === 'user_registered' && currentUserRoleRef.current !== 'SuperAdmin') {
        return;
      }
      if (seenNotificationIdsRef.current.has(notif.id)) return;
      seenNotificationIdsRef.current.add(notif.id);

      setAppNotifications((prev) => {
        if (prev.some((n) => n.id === notif.id)) return prev;
        return [notif, ...prev].slice(0, 25);
      });

      if (options?.showToast !== false) {
        setAppAlertToast(notif);
        if (appAlertToastTimerRef.current) {
          window.clearTimeout(appAlertToastTimerRef.current);
        }
        appAlertToastTimerRef.current = window.setTimeout(() => {
          setAppAlertToast((curr) => (curr?.id === notif.id ? null : curr));
        }, 6500);
      }

      if (options?.playSound !== false) {
        playMessageChime();
      }

      if (options?.push !== false && pushEnabledRef.current) {
        void triggerPushNotification(notif.title, notif.message);
      }
    },
    []
  );

  const latestDataRef = useRef<OperationalDataPayload>({
    records,
    proposals,
    items,
    pengelolaList,
    pekerjaanList,
    wilayahList,
    proposalHistory,
    kpmAuditLogs,
  });
  latestDataRef.current = {
    records,
    proposals,
    items,
    pengelolaList,
    pekerjaanList,
    wilayahList,
    proposalHistory,
    kpmAuditLogs,
  };

  const activeProposal = useMemo(
    () => (activeProposalId ? proposals.find((p) => p.id === activeProposalId) ?? null : null),
    [activeProposalId, proposals]
  );

  const activeKpmRecord = useMemo(
    () => (activeKpmId ? records.find((r) => r.id === activeKpmId) ?? null : null),
    [activeKpmId, records]
  );

  const photoSyncMutexRef = useRef<Map<string, Promise<void>>>(new Map());

  const enqueueKpmPhotoSyncTask = useCallback(
    (kpmId: string, task: () => Promise<void>): Promise<void> => {
      const prev = photoSyncMutexRef.current.get(kpmId) ?? Promise.resolve();
      const next = prev
        .catch(() => undefined)
        .then(task)
        .finally(() => {
          if (photoSyncMutexRef.current.get(kpmId) === next) {
            photoSyncMutexRef.current.delete(kpmId);
          }
        });
      photoSyncMutexRef.current.set(kpmId, next);
      return next;
    },
    []
  );

  const currentActor = useMemo(() => {
    return {
      nama: currentUser?.nama ?? 'Petugas Internal',
      email: currentUser?.email,
    };
  }, [currentUser]);

  const currentUserAliases = useMemo(() => {
    if (!currentUser) return {};
    return userAliasesByOwner[currentUser.id] || {};
  }, [userAliasesByOwner, currentUser]);

  currentUserAliasesRef.current = currentUserAliases;

  const [seenScheduleFingerprints, setSeenScheduleFingerprints] = useState<
    Record<string, string>
  >(() => {
    try {
      const raw = localStorage.getItem('masdeta_seen_schedules_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, string>;
        }
      }
    } catch {
      // ignore storage errors
    }
    return {};
  });

  const getScheduleSeenFingerprint = useCallback(
    (s: ScheduleEventItem) =>
      `${(s.targetDate || '').trim()}|${(s.targetTime || '').trim()}|${s.completed ? '1' : '0'}`,
    []
  );

  useEffect(() => {
    if (activeTab !== 'menu' || menuSection !== 'jadwal' || subView !== 'none') return;
    if (schedules.length === 0) return;

    setSeenScheduleFingerprints((prev) => {
      let changed = false;
      const next: Record<string, string> = { ...prev };
      schedules.forEach((s) => {
        const fp = getScheduleSeenFingerprint(s);
        if (next[s.id] !== fp) {
          next[s.id] = fp;
          changed = true;
        }
      });
      if (!changed) return prev;
      try {
        localStorage.setItem('masdeta_seen_schedules_v1', JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  }, [activeTab, menuSection, subView, schedules, getScheduleSeenFingerprint]);

  const unseenSchedulesCount = useMemo(
    () =>
      schedules.filter(
        (s) => !s.completed && seenScheduleFingerprints[s.id] !== getScheduleSeenFingerprint(s)
      ).length,
    [schedules, seenScheduleFingerprints, getScheduleSeenFingerprint]
  );

  const unseenUrgentSchedulesCount = useMemo(() => {
    const limitDate = getTodayLocalIsoDate(3);
    return schedules.filter(
      (s) =>
        !s.completed &&
        s.targetDate <= limitDate &&
        seenScheduleFingerprints[s.id] !== getScheduleSeenFingerprint(s)
    ).length;
  }, [schedules, seenScheduleFingerprints, getScheduleSeenFingerprint]);

  const unreadChatCount = useMemo(() => {
    if (!currentUser) return 0;
    if (!chatLoadedOnceRef.current && remoteUnreadChatCount !== null) {
      return remoteUnreadChatCount;
    }
    return directMessages.filter((m) => m.recipientId === currentUser.id && !m.readAt).length;
  }, [directMessages, currentUser, remoteUnreadChatCount]);

  useEffect(() => {
    setBellAckChatCount((prev) => (unreadChatCount < prev ? unreadChatCount : prev));
  }, [unreadChatCount]);

  const visibleUnreadAppNotifCount = useMemo(() => {
    if (!currentUser) return 0;
    return appNotifications.filter(
      (n) => !n.read && (n.type !== 'user_registered' || currentUser.role === 'SuperAdmin')
    ).length;
  }, [appNotifications, currentUser]);

  const bellHasUnread =
    visibleUnreadAppNotifCount > 0 || unreadChatCount > bellAckChatCount;

  const createActivityHistoryEntry = useCallback(
    (
      eventKey: string,
      params: {
        proposalName: string;
        detail: string;
        tahun?: string;
        action?: ProposalKpmHistoryEntry['action'];
        actorName?: string;
        toProposalOverride?: string;
      }
    ): ProposalKpmHistoryEntry => ({
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      tahun: params.tahun || selectedYear || '2026',
      proposalName: params.proposalName,
      kpmId: '',
      kpmName: params.detail,
      registerCode: `ACTLOG::${eventKey}`,
      action: params.action || 'entered',
      fromProposal: currentUser?.role || 'Admin',
      toProposal: params.toProposalOverride || eventKey,
      actorName: params.actorName || currentActor.nama,
      timestamp: new Date().toISOString(),
    }),
    [currentActor.nama, currentUser?.role, selectedYear]
  );

  // Sinkronkan izin notifikasi native Android (Capacitor APK) & listener klik notifikasi
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let cancelled = false;
    let actionHandle: PluginListenerHandle | null = null;

    void LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
      const senderId = event.notification?.extra?.senderId;
      if (senderId && currentUserIdRef.current) {
        openChatViewRef.current(String(senderId));
      } else if (currentUserIdRef.current) {
        openChatViewRef.current();
      }
    })
      .then((handle) => {
        if (cancelled) {
          void handle.remove();
        } else {
          actionHandle = handle;
        }
      })
      .catch(() => {});

    void LocalNotifications.checkPermissions()
      .then(async (perm) => {
        if (cancelled) return;
        const mapped: NotificationPermission =
          perm.display === 'granted'
            ? 'granted'
            : perm.display === 'denied'
              ? 'denied'
              : 'default';
        setPushPermission(mapped);
        if (mapped === 'granted') {
          await ensureAndroidNotificationChannel();
        } else if (
          currentUser &&
          pushEnabledRef.current &&
          perm.display !== 'denied' &&
          !nativePushRequestedRef.current
        ) {
          nativePushRequestedRef.current = true;
          const req = await LocalNotifications.requestPermissions();
          if (cancelled) return;
          const nextMapped: NotificationPermission =
            req.display === 'granted'
              ? 'granted'
              : req.display === 'denied'
                ? 'denied'
                : 'default';
          setPushPermission(nextMapped);
          if (nextMapped === 'granted') {
            await ensureAndroidNotificationChannel();
          }
        }
      })
      .catch(() => {});

    if (currentUser) {
      void consumePendingNotificationSender().then((senderId) => {
        if (!cancelled && senderId) {
          openChatViewRef.current(senderId);
        }
      });
    }

    return () => {
      cancelled = true;
      if (actionHandle) {
        void actionHandle.remove();
      }
    };
  }, [currentUser]);

  const pendingUsersCount = useMemo(
    () => internalUsers.filter((u) => u.status === 'pending').length,
    [internalUsers]
  );

  const hasPermission = useCallback(
    (perm: keyof UserPermissions): boolean => {
      if (!currentUser) return false;
      if (currentUser.role === 'SuperAdmin') return true;
      return Boolean(currentUser.permissions?.[perm]);
    },
    [currentUser]
  );

  const requirePermission = useCallback(
    (
      perm: keyof UserPermissions,
      actionLabel: string,
      options?: { allowOffline?: boolean }
    ): boolean => {
      if (
        !options?.allowOffline &&
        ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current)
      ) {
        setFeedback({
          type: 'error',
          message: 'Mode Offline (Read-Only): Perubahan data dinonaktifkan sampai koneksi kembali aktif.',
        });
        return false;
      }
      if (hasPermission(perm)) return true;
      const permLabel = perm === 'add' ? 'ADD' : perm === 'update' ? 'UPDATE' : 'DELETE';
      setFeedback({
        type: 'error',
        message: `Izin ${permLabel} (${actionLabel}) dinonaktifkan oleh SuperAdmin untuk akun ${currentUser?.nama || 'Anda'}.`,
      });
      return false;
    },
    [hasPermission, currentUser]
  );

  const duplicateNikCount = useMemo(() => {
    const ktpGroups = new Map<string, KpmRecord[]>();
    const kkGroups = new Map<string, KpmRecord[]>();
    for (const r of records) {
      const ktp = (r.nikKtp || '').trim();
      const kk = (r.nikKk || '').trim();
      if (ktp) {
        const arr = ktpGroups.get(ktp) ?? [];
        arr.push(r);
        ktpGroups.set(ktp, arr);
      }
      if (kk) {
        const arr = kkGroups.get(kk) ?? [];
        arr.push(r);
        kkGroups.set(kk, arr);
      }
    }
    const involvesSelectedYear = (recs: KpmRecord[]) =>
      selectedYear === 'all' || recs.some((r) => (r.tahun || '').trim() === selectedYear);

    let dupes = 0;
    ktpGroups.forEach((recs) => {
      if (recs.length > 1 && involvesSelectedYear(recs)) dupes += 1;
    });
    kkGroups.forEach((recs) => {
      if (recs.length > 1 && involvesSelectedYear(recs)) dupes += 1;
    });
    return dupes;
  }, [records, selectedYear]);

  // Hydrate last known operational state from IndexedDB for reliable offline startup
  useEffect(() => {
    let cancelled = false;
    void loadIdbSnapshot()
      .then((snapshot) => {
        if (cancelled || hasAppliedRemoteRef.current) return;
        if (snapshot.customYears && snapshot.customYears.length > 0) {
          setCustomYears((prev) => Array.from(new Set([...prev, ...snapshot.customYears!])));
        }
        if (snapshot.proposals && (snapshot.proposals.length > 0 || latestDataRef.current.proposals.length === 0)) {
          setProposals(
            snapshot.proposals.map((prop) => {
              const docs = prop.documents || {};
              return {
                ...prop,
                checklist: normalizeProposalChecklist(prop.checklist, docs),
              };
            })
          );
        }
        if (snapshot.items && snapshot.items.length > 0) {
          setItems(upgradeCatalogTendaKursi(snapshot.items).nextItems);
        }
        if (snapshot.pengelolaList && snapshot.pengelolaList.length > 0) {
          setPengelolaList(snapshot.pengelolaList);
        }
        if (snapshot.pekerjaanList && snapshot.pekerjaanList.length > 0) {
          setPekerjaanList(snapshot.pekerjaanList);
        }
        if (snapshot.wilayahList && snapshot.wilayahList.length > 0) {
          setWilayahList(snapshot.wilayahList);
        }
        if (snapshot.proposalHistory && snapshot.proposalHistory.length > 0) {
          setProposalHistory(snapshot.proposalHistory);
        }
        if (snapshot.kpmAuditLogs && snapshot.kpmAuditLogs.length > 0) {
          setKpmAuditLogs(snapshot.kpmAuditLogs);
        }
        if (snapshot.records && (snapshot.records.length > 0 || latestDataRef.current.records.length === 0)) {
          const hydratedWithBast = snapshot.records.map((r) => {
            const bast = kpmBastMapRef.current[r.id];
            const explicitAttendance = kpmAttendanceMapRef.current[r.id];
            const attendance: KpmAttendanceInfo | undefined =
              explicitAttendance !== undefined
                ? explicitAttendance
                : hasRenderableMedia(r.documents?.penerima)
                  ? {
                      present: true,
                      updatedAt: r.documents?.penerima?.uploadedAt || r.updatedAt,
                      updatedBy: 'Otomatis (Foto Penerima)',
                      source: 'auto_photo',
                    }
                  : undefined;
            if (!bast && !attendance) return r;
            return {
              ...r,
              ...(bast ? { bast } : {}),
              ...(attendance ? { attendance } : {}),
            };
          });
          setRecords(mergePendingVaultDocsIntoRecords(hydratedWithBast, getPendingPhotoUploadJobs()));
        }
        if (snapshot.internalUsers && snapshot.internalUsers.length > 0) {
          setInternalUsers(mergeFetchedInternalUsers(snapshot.internalUsers));
        }
        if (snapshot.directMessages && snapshot.directMessages.length > 0) {
          setDirectMessages((prev) => (prev.length === 0 ? snapshot.directMessages! : prev));
        }
      })
      .finally(() => {
        if (!cancelled) setIdbHydrated(true);
      });
    void getOfflineQueue().then((q) => {
      if (!cancelled) setOfflineQueueCount(q.length);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (idbHydrated) {
        void saveIdbValue('records', records).then((savedIdb) => {
          // Hindari JSON.stringify sinkron ber-megabyte ke localStorage saat IndexedDB aktif dan data besar
          if (!savedIdb || records.length <= 500) {
            const savedLocal = saveKpmRecords(records);
            if (!savedLocal && !savedIdb) {
              setFeedback({
                type: 'error',
                message: 'Penyimpanan lokal penuh. Hapus beberapa data lama untuk menyimpan berkas baru.',
              });
            }
          }
        });
      } else {
        const savedLocal = records.length <= 500 ? saveKpmRecords(records) : true;
        if (!savedLocal && typeof window !== 'undefined' && !('indexedDB' in window)) {
          setFeedback({
            type: 'error',
            message: 'Penyimpanan lokal penuh. Hapus beberapa data lama untuk menyimpan berkas baru.',
          });
        }
      }
    }, 650);
    return () => window.clearTimeout(timer);
  }, [records, idbHydrated]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      savePengelolaList(pengelolaList);
      if (idbHydrated) void saveIdbValue('pengelolaList', pengelolaList);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [pengelolaList, idbHydrated]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const savedLocal = saveProposals(proposals);
      if (idbHydrated) {
        void saveIdbValue('proposals', proposals).then((savedIdb) => {
          if (!savedLocal && !savedIdb) {
            setFeedback({
              type: 'error',
              message:
                'Penyimpanan lokal penuh saat menyimpan data proposal. Gunakan file berukuran lebih ringkas.',
            });
          }
        });
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [proposals, idbHydrated]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (idbHydrated) {
        void saveIdbValue('proposalHistory', proposalHistory).then((savedIdb) => {
          if (!savedIdb || proposalHistory.length <= 500) {
            saveProposalHistory(proposalHistory);
          }
        });
      } else if (proposalHistory.length <= 500) {
        saveProposalHistory(proposalHistory);
      }
    }, 650);
    return () => window.clearTimeout(timer);
  }, [proposalHistory, idbHydrated]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (idbHydrated) {
        void saveIdbValue('kpmAuditLogs', kpmAuditLogs).then((savedIdb) => {
          if (!savedIdb || kpmAuditLogs.length <= 500) {
            saveKpmAuditLogs(kpmAuditLogs);
          }
        });
      } else if (kpmAuditLogs.length <= 500) {
        saveKpmAuditLogs(kpmAuditLogs);
      }
    }, 650);
    return () => window.clearTimeout(timer);
  }, [kpmAuditLogs, idbHydrated]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveItemList(items);
      if (idbHydrated) void saveIdbValue('items', items);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [items, idbHydrated]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      savePekerjaanList(pekerjaanList);
      if (idbHydrated) void saveIdbValue('pekerjaanList', pekerjaanList);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [pekerjaanList, idbHydrated]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveWilayahList(wilayahList);
      if (idbHydrated) void saveIdbValue('wilayahList', wilayahList);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [wilayahList, idbHydrated]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveInternalUsers(internalUsers);
      if (idbHydrated) void saveIdbValue('internalUsers', internalUsers);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [internalUsers, idbHydrated]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveCustomYears(customYears);
      if (idbHydrated) void saveIdbValue('customYears', customYears);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [customYears, idbHydrated]);

  useEffect(() => {
    if (!idbHydrated || directMessages.length === 0) return;
    const timer = window.setTimeout(() => {
      void saveIdbValue('directMessages', directMessages);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [directMessages, idbHydrated]);

  useEffect(() => {
    if (!feedback) return;
    const delay = feedback.type === 'success' ? 3000 : 5000;
    const timer = window.setTimeout(() => setFeedback(null), delay);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  useEffect(() => {
    try {
      localStorage.setItem(APP_NOTIFICATIONS_STORAGE_KEY, JSON.stringify(appNotifications));
    } catch {
      // Ignore storage write error
    }
  }, [appNotifications]);

  // Deteksi pendaftar user baru secara real-time -> HANYA SuperAdmin yang mendapat notifikasi
  useEffect(() => {
    if (!currentUser || !authReady) {
      knownPendingUserIdsRef.current = null;
      return;
    }

    // Pastikan Admin/Viewer tidak menyimpan sisa notifikasi atau toast pendaftaran user baru
    if (currentUser.role !== 'SuperAdmin') {
      setAppNotifications((prev) => {
        const filtered = prev.filter((n) => n.type !== 'user_registered');
        return filtered.length === prev.length ? prev : filtered;
      });
      setAppAlertToast((curr) => (curr?.type === 'user_registered' ? null : curr));
    }

    const pendingUsers = internalUsers.filter((u) => u.status === 'pending');
    if (knownPendingUserIdsRef.current === null) {
      knownPendingUserIdsRef.current = new Set(pendingUsers.map((u) => u.id));
      return;
    }

    const newlyPending = pendingUsers.filter((u) => !knownPendingUserIdsRef.current!.has(u.id));
    knownPendingUserIdsRef.current = new Set(pendingUsers.map((u) => u.id));

    if (newlyPending.length > 0 && currentUser.role === 'SuperAdmin') {
      for (const nu of newlyPending) {
        pushAppNotification({
          id: `notif-reg-${nu.id}`,
          type: 'user_registered',
          title: 'Pendaftar User Baru',
          message: `${nu.nama} (${nu.email}) mendaftar dan menunggu persetujuan SuperAdmin.`,
          createdAt: nu.registeredAt || new Date().toISOString(),
          read: false,
          targetAction: 'users',
        });
      }
    }
  }, [internalUsers, currentUser, authReady, pushAppNotification]);

  const markMessagesAsNotified = useCallback((uid: string, msgIds: string[]) => {
    if (!uid || msgIds.length === 0) return;
    let changed = false;
    for (const id of msgIds) {
      if (id && !notifiedChatMsgIdsRef.current.has(id)) {
        notifiedChatMsgIdsRef.current.add(id);
        changed = true;
      }
    }
    if (changed) {
      savePersistedNotifiedChatIds(uid, notifiedChatMsgIdsRef.current);
    }
  }, []);

  const seedChatNotificationBaseline = useCallback(
    (uid: string, userMsgs: DirectChatMessage[]) => {
      const persisted = loadPersistedNotifiedChatIds(uid);
      notifiedChatMsgIdsRef.current = persisted;
      const alreadyHandledIds = userMsgs
        .filter((m) => Boolean(m.readAt) || m.senderId === uid)
        .map((m) => m.id);
      markMessagesAsNotified(uid, alreadyHandledIds);
      prevMessageIdsRef.current = new Set(userMsgs.map((m) => m.id));
      initialMessagesHydratedRef.current = true;
      setChatBaselineReady(true);
    },
    [markMessagesAsNotified]
  );

  const clearSessionState = useCallback(() => {
    bootstrappedSessionKeyRef.current = null;
    hydratedKpmDocsIdsRef.current.clear();
    hydratedProposalExtraDocsRef.current.clear();
    hydratedLogsRef.current = false;
    hydratedLazySlicesRef.current = {};
    chatLoadedOnceRef.current = false;
    setRemoteUnreadChatCount(null);
    setSessionToken(null);
    setSessionUserId(null);
    setDirectMessages([]);
    setChatDeliveryWatermarks({});
    setActiveChatPeerId(null);
    setBellAckChatCount(0);
    notifiedChatMsgIdsRef.current.clear();
    prevMessageIdsRef.current.clear();
    initialMessagesHydratedRef.current = false;
    setChatBaselineReady(false);
    void clearNativeChatNotifier();
    try {
      localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage error
    }
  }, []);

  const authFetch = useCallback(
    async (
      url: string,
      options: RequestInit = {},
      overrideToken?: string,
      preserveSessionOn401 = false
    ) => {
      const token = overrideToken ?? sessionTokenRef.current;
      const headers = new Headers(options.headers || undefined);
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      const res = await fetch(url, { ...options, headers });
      if (res.status === 401 && !preserveSessionOn401) {
        clearSessionState();
      }
      return res;
    },
    [clearSessionState]
  );

  const mergeBastIntoRecords = useCallback(
    (
      list: KpmRecord[],
      bastMap: Record<string, KpmBastInfo>,
      attendanceMap: Record<string, KpmAttendanceInfo> = kpmAttendanceMapRef.current
    ): KpmRecord[] =>
      list.map((r) => {
        const bast = bastMap[r.id];
        const explicitAttendance = attendanceMap[r.id];
        const attendance: KpmAttendanceInfo | undefined =
          explicitAttendance !== undefined
            ? explicitAttendance
            : hasRenderableMedia(r.documents?.penerima)
              ? {
                  present: true,
                  updatedAt: r.documents?.penerima?.uploadedAt || r.updatedAt,
                  updatedBy: 'Otomatis (Foto Penerima)',
                  source: 'auto_photo',
                }
              : undefined;
        if (!bast && !attendance) return r;
        return {
          ...r,
          ...(bast ? { bast } : {}),
          ...(attendance ? { attendance } : {}),
        };
      }),
    []
  );

  const persistProposalSlotMap = useCallback(
    (
      nextSlotMap: ProposalSlotMap,
      recordsOverride?: KpmRecord[],
      proposalsOverride?: ProposalRecord[]
    ): Promise<boolean> => {
      const refRecords = recordsOverride ?? latestDataRef.current.records;
      const refProposals = proposalsOverride ?? proposalsRef.current;
      const cleanSlotMap =
        refRecords.length > 0
          ? sanitizeProposalSlotMap(nextSlotMap, refRecords, refProposals)
          : nextSlotMap;
      const nowMs = Date.now();
      lastLocalSyncAtRef.current = nowMs;
      lastSlotMapWriteAtRef.current = nowMs;
      rawProposalSlotMapRef.current = cleanSlotMap;
      proposalSlotMapRef.current = cleanSlotMap;
      setProposalSlotMap(cleanSlotMap);
      return saveAppStateSlice('masdeta_proposal_slots_v1', cleanSlotMap)
        .then(() => {
          lastSlotMapWriteAtRef.current = Date.now();
          return true;
        })
        .catch(() => false);
    },
    []
  );

  const loadAppStateSlices = useCallback(
    async (options?: { forceRefresh?: boolean }) => {
      const forceRefresh = Boolean(options?.forceRefresh);
      try {
        // Konsolidasi 18 HTTP request menjadi hanya 3 request batch yang ringan (+ cache sessionStorage 15 menit untuk template)
        const [fetchedSchedules, stateBatch, templatesBatch] = await Promise.all([
          fetchSchedulesFromSupabase(),
          fetchAppStateSlicesBatch([
            'masdeta_schedule_books_v1',
            'masdeta_kpm_bast_v1',
            'masdeta_kpm_attendance_v1',
            'chat_delivery_watermarks',
            'masdeta_user_aliases_v1',
            'masdeta_proposal_slots_v1',
            'masdeta_proposal_report_meta_v1',
          ]),
          fetchDocumentTemplatesBatch(
            [
              { templateKey: 'report', legacyStateKey: 'masdeta_report_template_v1', fallback: DEFAULT_REPORT_TEMPLATE },
              { templateKey: 'kupon', legacyStateKey: 'masdeta_coupon_config_v1', fallback: DEFAULT_COUPON_CONFIG },
              { templateKey: 'bast', legacyStateKey: 'masdeta_bast_template_v1', fallback: DEFAULT_BAST_TEMPLATE },
              { templateKey: 'sptjm', legacyStateKey: 'masdeta_sptjm_template_v1', fallback: DEFAULT_SPTJM_TEMPLATE },
              { templateKey: 'proposal_bast', legacyStateKey: 'masdeta_proposal_bast_v1', fallback: {} },
              { templateKey: 'pejabat', legacyStateKey: 'masdeta_pejabat_master_v1', fallback: DEFAULT_PEJABAT_LIST },
            ],
            forceRefresh
          ),
        ]);

        const fetchedScheduleBooksState = stateBatch['masdeta_schedule_books_v1'] as ScheduleBooksState | undefined;
        const fetchedBastMap = stateBatch['masdeta_kpm_bast_v1'] as Record<string, KpmBastInfo> | undefined;
        const fetchedAttendanceMap = stateBatch['masdeta_kpm_attendance_v1'] as
          | Record<string, KpmAttendanceInfo>
          | undefined;
        const fetchedWatermarks = stateBatch['chat_delivery_watermarks'] as Record<string, string> | undefined;
        const fetchedAliases = stateBatch['masdeta_user_aliases_v1'] as
          | Record<string, Record<string, string>>
          | undefined;
        const fetchedSlotMap = stateBatch['masdeta_proposal_slots_v1'] as ProposalSlotMap | undefined;
        const fetchedReportMetaMap = stateBatch['masdeta_proposal_report_meta_v1'] as
          | ProposalReportMetaMap
          | undefined;

        const fetchedTemplate = templatesBatch.report as ReportTemplateConfig | undefined;
        const fetchedCouponConfig = templatesBatch.kupon as CouponPrintConfig | undefined;
        const fetchedBastTemplate = templatesBatch.bast as BastTemplateConfig | undefined;
        const fetchedSptjmTemplate = templatesBatch.sptjm as SptjmTemplateConfig | undefined;
        const fetchedProposalBastMap = templatesBatch.proposal_bast as ProposalBastMap | undefined;
        const fetchedPejabatList = templatesBatch.pejabat as PejabatProfile[] | undefined;

        const safeBastMap =
          fetchedBastMap && typeof fetchedBastMap === 'object' ? fetchedBastMap : {};
        const safeAttendanceMap =
          fetchedAttendanceMap &&
          typeof fetchedAttendanceMap === 'object' &&
          !Array.isArray(fetchedAttendanceMap)
            ? fetchedAttendanceMap
            : {};
        const isRecentLocalSlotWrite =
          !forceRefresh && Date.now() - lastSlotMapWriteAtRef.current < 8000;
        const rawSlotMap: ProposalSlotMap = isRecentLocalSlotWrite
          ? rawProposalSlotMapRef.current
          : fetchedSlotMap && typeof fetchedSlotMap === 'object' && !Array.isArray(fetchedSlotMap)
            ? fetchedSlotMap
            : {};
        if (!isRecentLocalSlotWrite) {
          rawProposalSlotMapRef.current = rawSlotMap;
        }
        const safeSlotMap: ProposalSlotMap = isRecentLocalSlotWrite
          ? proposalSlotMapRef.current
          : hasAppliedRemoteRef.current &&
              !isManualRefreshingRef.current &&
              latestDataRef.current.records.length > 0
            ? sanitizeProposalSlotMap(rawSlotMap, latestDataRef.current.records, proposalsRef.current)
            : rawSlotMap;
        kpmBastMapRef.current = safeBastMap;
        kpmAttendanceMapRef.current = safeAttendanceMap;
        if (!isRecentLocalSlotWrite) {
          proposalSlotMapRef.current = safeSlotMap;
        }
        setSchedules(Array.isArray(fetchedSchedules) ? fetchedSchedules : []);
        if (fetchedScheduleBooksState && typeof fetchedScheduleBooksState === 'object') {
          const nextBooks =
            Array.isArray(fetchedScheduleBooksState.books) &&
            fetchedScheduleBooksState.books.length > 0
              ? fetchedScheduleBooksState.books
              : DEFAULT_SCHEDULE_BOOKS;
          const nextBookMap =
            fetchedScheduleBooksState.scheduleBookMap &&
            typeof fetchedScheduleBooksState.scheduleBookMap === 'object' &&
            !Array.isArray(fetchedScheduleBooksState.scheduleBookMap)
              ? fetchedScheduleBooksState.scheduleBookMap
              : {};
          setScheduleBooksState({ books: nextBooks, scheduleBookMap: nextBookMap });
        }
        setReportTemplate(
          fetchedTemplate && typeof fetchedTemplate === 'object'
            ? { ...DEFAULT_REPORT_TEMPLATE, ...fetchedTemplate }
            : DEFAULT_REPORT_TEMPLATE
        );
        setCouponConfig(
          fetchedCouponConfig && typeof fetchedCouponConfig === 'object'
            ? { ...DEFAULT_COUPON_CONFIG, ...fetchedCouponConfig }
            : DEFAULT_COUPON_CONFIG
        );
        const rawBastTemplate: BastTemplateConfig =
          fetchedBastTemplate && typeof fetchedBastTemplate === 'object'
            ? {
                ...DEFAULT_BAST_TEMPLATE,
                ...fetchedBastTemplate,
                pejabatNip: normalizePejabatNipNumber(
                  fetchedBastTemplate.pejabatNip ?? DEFAULT_BAST_TEMPLATE.pejabatNip
                ).trim(),
              }
            : DEFAULT_BAST_TEMPLATE;
        const upgradedBast = upgradeLegacyBastConfigTo2026(rawBastTemplate, {
          isGlobalDefault: true,
        });
        setBastTemplate(upgradedBast.config);
        if (upgradedBast.upgraded && isOnlineRef.current) {
          void saveDocumentTemplateInSupabase(
            'bast',
            'masdeta_bast_template_v1',
            upgradedBast.config
          );
        }

        const upgradedSptjm = upgradeLegacySptjmConfigTo2026(
          fetchedSptjmTemplate && typeof fetchedSptjmTemplate === 'object'
            ? fetchedSptjmTemplate
            : DEFAULT_SPTJM_TEMPLATE
        );
        setSptjmTemplate(upgradedSptjm.config);
        if (upgradedSptjm.upgraded && isOnlineRef.current) {
          void saveDocumentTemplateInSupabase(
            'sptjm',
            'masdeta_sptjm_template_v1',
            upgradedSptjm.config
          );
        }

        setPejabatList(
          Array.isArray(fetchedPejabatList) && fetchedPejabatList.length > 0
            ? fetchedPejabatList
                .filter((p) => p && typeof p.nama === 'string' && p.nama.trim())
                .map((p) => ({
                  ...p,
                  nama: p.nama.trim(),
                  kelas: (p.kelas || '').trim(),
                  jabatan: (p.jabatan || '').trim(),
                  nip: normalizePejabatNipNumber(p.nip).trim(),
                }))
            : DEFAULT_PEJABAT_LIST
        );
        setKpmBastMap(safeBastMap);
        setKpmAttendanceMap(safeAttendanceMap);
        if (!isRecentLocalSlotWrite) {
          setProposalSlotMap(safeSlotMap);
        }

        const normalizedProposalBastMap: ProposalBastMap = {};
        let anyProposalBastUpgraded = false;
        const proposalYearById = new Map<string, string>(
          proposalsRef.current.map((p) => [p.id, p.tahun])
        );
        if (
          fetchedProposalBastMap &&
          typeof fetchedProposalBastMap === 'object' &&
          !Array.isArray(fetchedProposalBastMap)
        ) {
          Object.entries(fetchedProposalBastMap).forEach(([k, v]) => {
            if (v && typeof v === 'object') {
              const cleaned: Partial<BastTemplateConfig> = {
                ...v,
                ...(v.pejabatNip !== undefined
                  ? { pejabatNip: normalizePejabatNipNumber(v.pejabatNip).trim() }
                  : {}),
              };
              const upgradedEntry = upgradeLegacyBastConfigTo2026(cleaned, {
                proposalYear: proposalYearById.get(k),
              });
              if (upgradedEntry.upgraded) {
                anyProposalBastUpgraded = true;
              }
              normalizedProposalBastMap[k] = upgradedEntry.config;
            }
          });
        }
        proposalBastMapRef.current = normalizedProposalBastMap;
        setProposalBastMap(normalizedProposalBastMap);
        if (anyProposalBastUpgraded && isOnlineRef.current) {
          void saveDocumentTemplateInSupabase(
            'proposal_bast',
            'masdeta_proposal_bast_v1',
            normalizedProposalBastMap
          );
        }

        if (fetchedWatermarks && typeof fetchedWatermarks === 'object') {
          setChatDeliveryWatermarks(fetchedWatermarks);
        }
        if (fetchedAliases && typeof fetchedAliases === 'object' && !Array.isArray(fetchedAliases)) {
          setUserAliasesByOwner(fetchedAliases);
        }
        if (
          fetchedReportMetaMap &&
          typeof fetchedReportMetaMap === 'object' &&
          !Array.isArray(fetchedReportMetaMap)
        ) {
          proposalReportMetaMapRef.current = fetchedReportMetaMap;
          setProposalReportMetaMap(fetchedReportMetaMap);
          try {
            localStorage.setItem(
              'masdeta_slice_masdeta_proposal_report_meta_v1',
              JSON.stringify(fetchedReportMetaMap)
            );
          } catch {
            // Abaikan error kuota cache lokal
          }
        }
        if (!isManualRefreshingRef.current) {
          setRecords((prev) =>
            mergeBastIntoRecords(
              recalculateProposalRegisterCodes(
                prev,
                proposalsRef.current,
                latestDataRef.current.items,
                latestDataRef.current.wilayahList,
                safeSlotMap
              ),
              safeBastMap,
              safeAttendanceMap
            )
          );
        }
      } catch {
        // Abaikan gangguan sementara saat memuat slice tambahan
      }
    },
    [mergeBastIntoRecords]
  );

  loadAppStateSlicesRef.current = loadAppStateSlices;

  // Lazy loaders untuk data berat yang hanya dibutuhkan saat halaman/fitur terkait dibuka
  const ensureLazySliceLoaded = useCallback(
    async (
      slice: 'trash' | 'reconcile' | 'rab' | 'styleHistory' | 'proposalChanges' | 'bookings',
      force = false
    ) => {
      if (!supabaseReadyRef.current) return;
      if (!force && hydratedLazySlicesRef.current[slice]) return;
      hydratedLazySlicesRef.current[slice] = true;
      try {
        if (slice === 'trash') {
          const fetchedTrash = await fetchAppStateSlice<TrashRecordItem[]>('masdeta_trash_bin_v1', []);
          const nowMs = Date.now();
          const rawTrash = Array.isArray(fetchedTrash) ? fetchedTrash : [];
          const expiredTrash = rawTrash.filter((t) => new Date(t.expiresAt).getTime() <= nowMs);
          const activeTrash = rawTrash.filter((t) => new Date(t.expiresAt).getTime() > nowMs);
          if (expiredTrash.length > 0) {
            const docsToRemove: KpmDocumentFile[] = [];
            for (const item of expiredTrash) {
              if (item.kpmRecord) {
                const d = item.kpmRecord.documents;
                if (d.ktp) docsToRemove.push(d.ktp);
                if (d.kk) docsToRemove.push(d.kk);
                if (d.penerima) docsToRemove.push(d.penerima);
                if (d.survey) docsToRemove.push(d.survey);
                (d.rumah || []).forEach((x) => docsToRemove.push(x));
                (d.lainnya || []).forEach((x) => docsToRemove.push(x));
                if (item.kpmRecord.bast?.signatureDoc) docsToRemove.push(item.kpmRecord.bast.signatureDoc);
              }
              if (item.proposalRecord) {
                Object.values(item.proposalRecord.documents || {}).forEach((doc) => {
                  if (doc) docsToRemove.push(doc);
                });
              }
            }
            if (docsToRemove.length > 0) {
              void Promise.allSettled(docsToRemove.map((doc) => removeDocumentFromDrive(doc)));
            }
            void saveAppStateSlice('masdeta_trash_bin_v1', activeTrash);
          }
          setTrashBin(activeTrash);
        } else if (slice === 'reconcile') {
          const [fetchedSnapshots, fetchedDetails] = await Promise.all([
            fetchAppStateSlice<Record<string, TroubleshootingReconcileSnapshot>>(
              'masdeta_reconcile_snapshots_v1',
              {}
            ),
            fetchAppStateSlice<Record<string, TroubleshootingApplyDetailRecord>>(
              'masdeta_reconcile_apply_details_v1',
              {}
            ),
          ]);
          const safeSnapshots =
            fetchedSnapshots && typeof fetchedSnapshots === 'object' && !Array.isArray(fetchedSnapshots)
              ? fetchedSnapshots
              : {};
          reconcileSnapshotsRef.current = safeSnapshots;
          setReconcileSnapshots(safeSnapshots);
          const safeDetails =
            fetchedDetails && typeof fetchedDetails === 'object' && !Array.isArray(fetchedDetails)
              ? fetchedDetails
              : {};
          reconcileApplyDetailsRef.current = safeDetails;
          setReconcileApplyDetails(safeDetails);
        } else if (slice === 'rab') {
          const res = await fetchProposalRabConfigsFromSupabase();
          if (res?.map && typeof res.map === 'object') setProposalRabMap(res.map);
          if (res?.schemaMissing) setProposalSchemaMissingNotice(true);
        } else if (slice === 'styleHistory') {
          const res = await fetchProposalStyleHistoryFromSupabase();
          if (Array.isArray(res?.items)) setProposalStyleHistory(res.items);
          if (res?.schemaMissing) setProposalSchemaMissingNotice(true);
        } else if (slice === 'proposalChanges') {
          const fetched = await fetchAppStateSlice<ProposalChangeLogEntry[]>(
            'masdeta_proposal_changes_v1',
            []
          );
          if (Array.isArray(fetched)) {
            proposalChangeLogsRef.current = fetched;
            setProposalChangeLogs(fetched);
          }
        } else if (slice === 'bookings') {
          const fetched = await fetchAppStateSlice<PengelolaBookingItem[]>(
            'pengelola_bookings_v1',
            []
          );
          if (Array.isArray(fetched)) {
            setPengelolaBookings(fetched);
            try {
              localStorage.setItem('masdeta_slice_pengelola_bookings_v1', JSON.stringify(fetched));
            } catch {
              // ignore storage quota
            }
          }
        }
      } catch {
        hydratedLazySlicesRef.current[slice] = false;
      }
    },
    []
  );

  const ensureOperationalLogsLoaded = useCallback(async (force = false) => {
    if (!supabaseReadyRef.current) return;
    if (!force && hydratedLogsRef.current) return;
    hydratedLogsRef.current = true;
    const logFetchStartedAt = Date.now();
    try {
      const logs = await fetchOperationalLogsFromSupabase();
      const fetchedHistIds = new Set(logs.proposalHistory.map((h) => h.id));
      const fetchedAuditIds = new Set(logs.kpmAuditLogs.map((a) => a.id));
      setProposalHistory((prev) => {
        const localNew = prev.filter(
          (h) => !fetchedHistIds.has(h.id) && new Date(h.timestamp).getTime() >= logFetchStartedAt
        );
        return localNew.length > 0 ? [...localNew, ...logs.proposalHistory] : logs.proposalHistory;
      });
      setKpmAuditLogs((prev) => {
        const localNew = prev.filter(
          (a) => !fetchedAuditIds.has(a.id) && new Date(a.timestamp).getTime() >= logFetchStartedAt
        );
        return localNew.length > 0 ? [...localNew, ...logs.kpmAuditLogs] : logs.kpmAuditLogs;
      });
    } catch {
      hydratedLogsRef.current = false;
    }
  }, []);

  const hydrateKpmDetailOnDemand = useCallback(async (kpmId: string) => {
    if (!supabaseReadyRef.current || !kpmId) return;
    if (hydratedKpmDocsIdsRef.current.has(kpmId)) return;
    hydratedKpmDocsIdsRef.current.add(kpmId);
    try {
      const [fullDocs, fullDeliveries, kpmLogs] = await Promise.all([
        fetchKpmDocumentsByKpmId(kpmId),
        fetchKpmSubItemDeliveriesByKpmId(kpmId),
        fetchKpmAuditLogsForKpm(kpmId, 50),
      ]);
      setRecords((prev) =>
        prev.map((r) => {
          if (r.id !== kpmId) return r;
          const mergedDocs: KpmDocuments = {
            ktp: fullDocs.ktp || r.documents.ktp,
            kk: fullDocs.kk || r.documents.kk,
            penerima: fullDocs.penerima || r.documents.penerima,
            survey: fullDocs.survey || r.documents.survey,
            rumah: fullDocs.rumah.length > 0 ? fullDocs.rumah : r.documents.rumah,
            lainnya: fullDocs.lainnya.length > 0 ? fullDocs.lainnya : r.documents.lainnya,
          };
          const mergedDeliveries =
            Object.keys(fullDeliveries).length > 0
              ? { ...(r.subItemDeliveries || {}), ...fullDeliveries }
              : r.subItemDeliveries;
          return {
            ...r,
            documents: mergedDocs,
            subItemDeliveries: mergedDeliveries,
          };
        })
      );
      if (kpmLogs.length > 0) {
        setKpmAuditLogs((prev) => {
          const existingIds = new Set(prev.map((a) => a.id));
          const toAdd = kpmLogs.filter((a) => !existingIds.has(a.id));
          return toAdd.length > 0 ? [...toAdd, ...prev] : prev;
        });
      }
    } catch {
      hydratedKpmDocsIdsRef.current.delete(kpmId);
    }
  }, []);

  const hydrateProposalExtraDocsOnDemand = useCallback(async (proposalId?: string | null) => {
    if (!supabaseReadyRef.current) return;
    const key = proposalId || '__all_gallery__';
    if (hydratedProposalExtraDocsRef.current.has(key)) return;
    const targetRecords = proposalId
      ? latestDataRef.current.records.filter(
          (r) =>
            r.validasi === 'accepted' &&
            (r.proposalId === proposalId ||
              proposalsRef.current.find((p) => p.id === proposalId)?.namaProposal === r.proposal)
        )
      : latestDataRef.current.records.filter((r) => r.validasi === 'accepted').slice(0, 200);
    const kpmIds = targetRecords
      .map((r) => r.id)
      .filter((id) => !hydratedKpmDocsIdsRef.current.has(id));
    if (kpmIds.length === 0) return;
    hydratedProposalExtraDocsRef.current.add(key);
    try {
      const extraMap = await fetchKpmExtraDocumentsForKpmIds(kpmIds);
      if (extraMap.size === 0) return;
      setRecords((prev) =>
        prev.map((r) => {
          const extra = extraMap.get(r.id);
          if (!extra) return r;
          return {
            ...r,
            documents: {
              ...r.documents,
              rumah: extra.rumah.length > 0 ? extra.rumah : r.documents.rumah,
              lainnya: extra.lainnya.length > 0 ? extra.lainnya : r.documents.lainnya,
            },
          };
        })
      );
    } catch {
      hydratedProposalExtraDocsRef.current.delete(key);
    }
  }, []);

  const applyRemoteOperationalState = useCallback(
    (state: Partial<OperationalDataPayload>) => {
      hasAppliedRemoteRef.current = true;
      const rawProposals = Array.isArray(state.proposals)
        ? state.proposals
        : latestDataRef.current.proposals;
      const nextProposals = rawProposals.filter((p) => !isLegacyDummyProposal(p));
      const nextItems = upgradeCatalogTendaKursi(
        Array.isArray(state.items) ? state.items : latestDataRef.current.items
      ).nextItems;
      const nextWilayah = Array.isArray(state.wilayahList)
        ? state.wilayahList
        : latestDataRef.current.wilayahList;
      const rawRecords = (Array.isArray(state.records)
        ? state.records
        : latestDataRef.current.records
      ).map((r) => normalizeKpmRouting(r, nextProposals, nextWilayah));

      const sourceSlotMap =
        Object.keys(rawProposalSlotMapRef.current).length > 0
          ? rawProposalSlotMapRef.current
          : proposalSlotMapRef.current;
      const effectiveSlotMap =
        rawRecords.length > 0
          ? sanitizeProposalSlotMap(sourceSlotMap, rawRecords, nextProposals)
          : sourceSlotMap;
      if (effectiveSlotMap !== proposalSlotMapRef.current) {
        proposalSlotMapRef.current = effectiveSlotMap;
        setProposalSlotMap(effectiveSlotMap);
      }

      proposalsRef.current = nextProposals;
      setProposals(nextProposals);
      setItems(nextItems);
      setWilayahList(nextWilayah);
      const recalculated = recalculateProposalRegisterCodes(
        rawRecords,
        nextProposals,
        nextItems,
        nextWilayah,
        effectiveSlotMap
      );
      const mergedWithBast = mergeBastIntoRecords(recalculated, kpmBastMapRef.current);
      setRecords(mergePendingVaultDocsIntoRecords(mergedWithBast, getPendingPhotoUploadJobs()));
      if (Array.isArray(state.pengelolaList)) setPengelolaList(state.pengelolaList);
      if (Array.isArray(state.pekerjaanList)) setPekerjaanList(state.pekerjaanList);
      if (Array.isArray(state.proposalHistory)) setProposalHistory(state.proposalHistory);
      if (Array.isArray(state.kpmAuditLogs)) setKpmAuditLogs(state.kpmAuditLogs);
    },
    [mergeBastIntoRecords]
  );

  const loadOrBootstrapOperationalData = useCallback(
    async (
      token: string,
      actor?: { nama: string; email?: string },
      useSupabaseOverride?: boolean
    ) => {
      const useSupabase = useSupabaseOverride ?? supabaseReadyRef.current;
      setIsOperationalLoading(true);
      void loadAppStateSlices();

      try {
        if (useSupabase) {
          try {
            // Hemat Egress: jangan tarik kpm_documents & tabel log/history pada boot awal (muat on-demand)
            const snapshot = await fetchOperationalDataFromSupabase({
              includeLogs: false,
              includeKpmDocuments: false,
              forceRefreshMaster: false,
            });
            const upgradedCatalog = upgradeCatalogTendaKursi(snapshot.items);
            applyRemoteOperationalState({
              records: snapshot.records,
              proposals: snapshot.proposals,
              items: upgradedCatalog.nextItems,
              pekerjaanList: snapshot.pekerjaanList,
              wilayahList:
                snapshot.wilayahList.length > 0
                  ? snapshot.wilayahList
                  : latestDataRef.current.wilayahList,
              pengelolaList: snapshot.pengelolaList,
            });
            const canAutoPersist =
              currentUserRoleRef.current === 'SuperAdmin' ||
              Boolean(
                internalUsersRef.current.find((u) => u.id === currentUserIdRef.current)?.permissions
                  ?.update
              );
            if (upgradedCatalog.changed && canAutoPersist && !hasSyncedTendaKursiFixRef.current) {
              hasSyncedTendaKursiFixRef.current = true;
              const changedYears = Array.from(
                new Set(upgradedCatalog.changedItems.map((c) => c.tahun))
              );
              changedYears.forEach((yr) => {
                void upsertCatalogItemsInSupabase({
                  itemsToSync: upgradedCatalog.nextItems.filter((it) => it.tahun === yr),
                  proposals: snapshot.proposals,
                  pengelolaList: snapshot.pengelolaList,
                }).catch(() => {});
              });
            }
            return;
          } catch (err) {
            if (isSchemaMissingError(err)) {
              setSupabaseSchemaMissing(true);
              setSupabaseReady(false);
            } else {
              console.error('Supabase operational load error:', err);
            }
          }
        }

        try {
          const res = await authFetch('/api/data/state', {}, token);
          if (!res.ok) return;
          const remote = (await res.json()) as OperationalDataPayload;
          if (remote.initialized) {
            applyRemoteOperationalState(remote);
            return;
          }

          let seedPayload: OperationalDataPayload = { ...latestDataRef.current };
          const SEED_FLAG_KEY = 'masdeta_csv_seed_ptk_kota_2026_v1';
          let seedDone = false;
          try {
            seedDone = localStorage.getItem(SEED_FLAG_KEY) === 'done';
          } catch {
            seedDone = false;
          }

          if (seedPayload.records.length === 0 && !seedDone) {
            try {
              const csvRes = await fetch('/assets/aistudio/Kecamatan_Pontianak_Kota_2026_ab18452d.csv');
              if (csvRes.ok) {
                const csvText = await csvRes.text();
                if (csvText) {
                  const imported = importProposalKpmFromCsv({
                    csvText,
                    existingRecords: seedPayload.records,
                    existingProposals: seedPayload.proposals,
                    existingPengelolaList: seedPayload.pengelolaList,
                    existingPekerjaanList: seedPayload.pekerjaanList,
                    items: seedPayload.items,
                    wilayahList: seedPayload.wilayahList,
                    actorName: actor?.nama ?? 'SuperAdmin',
                    actorEmail: actor?.email,
                  });
                  if (imported.importedRecordsCount > 0) {
                    seedPayload = {
                      ...seedPayload,
                      records: imported.nextRecords,
                      proposals: imported.nextProposals,
                      pengelolaList: imported.nextPengelolaList,
                      pekerjaanList: imported.nextPekerjaanList,
                      kpmAuditLogs: [...imported.newAuditLogs, ...seedPayload.kpmAuditLogs],
                      proposalHistory: [...imported.newProposalHistory, ...seedPayload.proposalHistory],
                    };
                    try {
                      localStorage.setItem(SEED_FLAG_KEY, 'done');
                    } catch {
                      // Ignore storage write error
                    }
                  }
                }
              }
            } catch {
              // Ignore CSV seed error
            }
          }

          const bootRes = await authFetch(
            '/api/data/bootstrap',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(seedPayload),
            },
            token
          );
          if (bootRes.ok) {
            const bootData = (await bootRes.json()) as { state?: OperationalDataPayload };
            if (bootData.state) {
              applyRemoteOperationalState(bootData.state);
            }
          }
        } catch {
          // Fallback ke state lokal jika server data sementara tidak terjangkau
        }
      } finally {
        setIsOperationalLoading(false);
      }
    },
    [authFetch, applyRemoteOperationalState, loadAppStateSlices]
  );

  const enqueueOperationalSync = useCallback((task: () => Promise<boolean>): Promise<boolean> => {
    activeLocalSyncCountRef.current += 1;
    lastLocalSyncAtRef.current = Date.now();
    const run = syncQueueRef.current.then(async () => {
      lastLocalSyncAtRef.current = Date.now();
      try {
        return await task();
      } finally {
        lastLocalSyncAtRef.current = Date.now();
        activeLocalSyncCountRef.current = Math.max(0, activeLocalSyncCountRef.current - 1);
      }
    });
    syncQueueRef.current = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }, []);

  const runSupabaseMutation = useCallback(
    async (task: () => Promise<unknown>, errorPrefix: string): Promise<boolean> => {
      if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
        setFeedback({
          type: 'error',
          message: 'Aksi ditolak: Aplikasi MASDETA wajib terhubung ke internet aktif.',
        });
        return false;
      }
      return enqueueOperationalSync(async () => {
        try {
          await task();
          return true;
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.message
              : err && typeof err === 'object' && 'message' in err
                ? String((err as { message: unknown }).message)
                : 'Gagal menyimpan perubahan ke Supabase.';
          setFeedback({
            type: 'error',
            message: `${errorPrefix}: ${msg}`,
          });
          return false;
        }
      });
    },
    [enqueueOperationalSync]
  );

  const syncOperationalData = useCallback(
    async (
      patch: Partial<OperationalDataPayload>,
      requiredPermission: keyof UserPermissions
    ): Promise<boolean> => {
      if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
        setFeedback({
          type: 'error',
          message: 'Aksi ditolak: Aplikasi MASDETA wajib terhubung ke internet aktif.',
        });
        return false;
      }
      if (!sessionTokenRef.current && !supabaseReadyRef.current) return false;

      return enqueueOperationalSync(async () => {
        const merged: OperationalDataPayload = {
          ...latestDataRef.current,
          ...patch,
        };

        if (!sessionTokenRef.current) return false;
        try {
          const res = await authFetch('/api/data/sync', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...merged,
              requiredPermission,
            }),
          });
          if (!res.ok) {
            const errData = (await res.json().catch(() => ({}))) as { error?: string };
            setFeedback({
              type: 'error',
              message: errData.error || 'Gagal menyimpan perubahan ke server.',
            });
            return false;
          }
          return true;
        } catch {
          setFeedback({
            type: 'error',
            message: 'Koneksi ke server terputus. Perubahan belum tersinkron ke pengguna lain.',
          });
          return false;
        }
      });
    },
    [authFetch, enqueueOperationalSync]
  );

  // Sinkronisasi awal Supabase / Server — dibatasi 1x per sesi user (mencegah double-fetch & loop reconnect)
  useEffect(() => {
    let cancelled = false;
    const targetSessionKey = sessionUserId || '__guest__';

    async function bootstrapSession() {
      if (!isOnlineRef.current || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        setIsOperationalLoading(false);
        setAuthReady(true);
        return;
      }

      if (bootstrappedSessionKeyRef.current === targetSessionKey) {
        setAuthReady(true);
        return;
      }

      let useSupabase = false;
      if (isSupabaseConfigured) {
        const check = await checkSupabaseSchemaReady();
        if (cancelled) return;
        if (check.ready) {
          useSupabase = true;
          setSupabaseReady(true);
          setSupabaseSchemaMissing(false);
        } else {
          setSupabaseReady(false);
          setSupabaseSchemaMissing(check.schemaMissing);
        }
      }

      if (useSupabase) {
        try {
          const users = await supabaseFetchInternalUsers();
          if (cancelled) return;
          if (users.length > 0) {
            const activeTarget = users.find((u) => u.id === sessionUserId && u.status === 'active');
            const nowIso = new Date().toISOString();
            setInternalUsers(
              activeTarget && !activeTarget.presenceManual
                ? users.map((u) =>
                    u.id === activeTarget.id
                      ? { ...u, presenceStatus: 'online', lastActiveAt: nowIso }
                      : u
                  )
                : users
            );
          }

          if (!sessionUserId) {
            bootstrappedSessionKeyRef.current = targetSessionKey;
            setIsOperationalLoading(false);
            setAuthReady(true);
            return;
          }

          const activeUser = users.find((u) => u.id === sessionUserId && u.status === 'active');
          if (!activeUser) {
            clearSessionState();
            setIsOperationalLoading(false);
            setAuthReady(true);
            return;
          }

          // Tandai sudah dibootstrap SEBELUM setSessionToken agar useEffect tidak terpanggil 2x
          bootstrappedSessionKeyRef.current = activeUser.id;

          if (!activeUser.presenceManual) {
            desiredAutoPresenceRef.current = 'online';
            void supabaseSetUserPresence(activeUser.id, 'online', false);
          }

          // Hemat Egress: di boot awal cukup hitung jumlah pesan belum dibaca (head: true, 0 byte)
          void supabaseFetchUnreadChatCount(activeUser.id)
            .then((unreadCnt) => {
              if (!cancelled) setRemoteUnreadChatCount(unreadCnt);
            })
            .catch(() => {});

          const currentTok = sessionTokenRef.current;
          if (!currentTok) {
            const supaTok = `supabase-session-${activeUser.id}`;
            sessionTokenRef.current = supaTok;
            setSessionToken(supaTok);
            try {
              localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, supaTok);
            } catch {
              // Ignore
            }
          }

          await loadOrBootstrapOperationalData(
            currentTok || `supabase-session-${activeUser.id}`,
            activeUser,
            true
          );
        } catch (err) {
          bootstrappedSessionKeyRef.current = null;
          console.error('Supabase initial sync error:', err);
          setIsOperationalLoading(false);
        } finally {
          if (!cancelled) setAuthReady(true);
        }
        return;
      }

      const fallbackTok = sessionTokenRef.current;
      if (!fallbackTok) {
        if (sessionUserId && isOnlineRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
          clearSessionState();
        }
        setIsOperationalLoading(false);
        setAuthReady(true);
        return;
      }

      bootstrappedSessionKeyRef.current = targetSessionKey;
      authFetch('/api/collab/state', {}, fallbackTok)
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Sync gagal'))))
        .then(
          async (data: {
            user?: InternalUser | null;
            users?: InternalUser[];
            messages?: DirectChatMessage[];
          }) => {
            if (cancelled) return;
            if (!data.user || data.user.status !== 'active') {
              clearSessionState();
              return;
            }
            if (Array.isArray(data.users) && data.users.length > 0) {
              setInternalUsers(mergeFetchedInternalUsers(data.users));
            }
            if (Array.isArray(data.messages)) {
              chatLoadedOnceRef.current = true;
              seedChatNotificationBaseline(data.user.id, data.messages);
              setDirectMessages(data.messages);
            }
            bootstrappedSessionKeyRef.current = data.user.id;
            setSessionUserId(data.user.id);
            try {
              localStorage.setItem(SESSION_STORAGE_KEY, data.user.id);
            } catch {
              // Ignore
            }
            await loadOrBootstrapOperationalData(fallbackTok, data.user, false);
          }
        )
        .catch(() => {
          bootstrappedSessionKeyRef.current = null;
        })
        .finally(() => {
          if (!cancelled) setAuthReady(true);
        });
    }

    void bootstrapSession();

    return () => {
      cancelled = true;
    };
  }, [
    authFetch,
    clearSessionState,
    loadOrBootstrapOperationalData,
    sessionUserId,
    seedChatNotificationBaseline,
  ]);

  const handleMarkChatRead = useCallback(
    async (peerId: string) => {
      if (!currentUser || !peerId) return;
      const incomingFromPeer = directMessagesRef.current.filter(
        (m) => m.senderId === peerId && m.recipientId === currentUser.id
      );
      const incomingIds = incomingFromPeer.map((m) => m.id);
      if (incomingIds.length > 0) {
        markMessagesAsNotified(currentUser.id, incomingIds);
        const latestIncoming = incomingFromPeer[incomingFromPeer.length - 1];
        void markNativeNotifiedIds(incomingIds, latestIncoming?.createdAt);
      }

      const hasUnread = incomingFromPeer.some((m) => !m.readAt);
      if (!hasUnread && initialMessagesHydratedRef.current) return;

      const now = new Date().toISOString();
      if (hasUnread) {
        setDirectMessages((prev) =>
          prev.map((m) =>
            m.senderId === peerId && m.recipientId === currentUser.id && !m.readAt
              ? { ...m, deliveredAt: m.deliveredAt || now, readAt: now }
              : m
          )
        );
      }

      if (supabaseReadyRef.current) {
        try {
          const sorted = [currentUser.id, peerId].sort();
          await supabaseMarkDirectMessagesRead(`${sorted[0]}::${sorted[1]}`, currentUser.id);
        } catch {
          // Abaikan jika offline sementara
        }
        return;
      }

      try {
        await authFetch('/api/chat/read', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ peerId }),
        });
      } catch {
        // Abaikan jika offline sementara
      }
    },
    [currentUser, authFetch, markMessagesAsNotified]
  );

  const handleManualRefresh = useCallback(async () => {
    if (isManualRefreshingRef.current) return;
    isManualRefreshingRef.current = true;
    setIsManualRefreshing(true);
    try {
      const uid = currentUserIdRef.current;
      if (supabaseReadyRef.current) {
        invalidateMasterReferenceCache();
        hydratedKpmDocsIdsRef.current.clear();
        hydratedProposalExtraDocsRef.current.clear();
        const shouldRefreshChat = chatLoadedOnceRef.current || subViewRef.current === 'chat';

        const [snapshot, users, chatRes] = await Promise.all([
          fetchOperationalDataFromSupabase({
            includeLogs: hydratedLogsRef.current,
            includeKpmDocuments: false,
            forceRefreshMaster: true,
          }),
          supabaseFetchInternalUsers(),
          shouldRefreshChat && uid
            ? supabaseFetchDirectMessages(uid, 150)
            : uid
              ? supabaseFetchUnreadChatCount(uid)
              : Promise.resolve(0),
          loadAppStateSlices({ forceRefresh: true }),
        ]);

        applyRemoteOperationalState({
          records: snapshot.records,
          proposals: snapshot.proposals,
          items: snapshot.items,
          pekerjaanList: snapshot.pekerjaanList,
          wilayahList:
            snapshot.wilayahList.length > 0
              ? snapshot.wilayahList
              : latestDataRef.current.wilayahList,
          pengelolaList: snapshot.pengelolaList,
          ...(hydratedLogsRef.current
            ? {
                proposalHistory: snapshot.proposalHistory,
                kpmAuditLogs: snapshot.kpmAuditLogs,
              }
            : {}),
        });

        if (users.length > 0) {
          setInternalUsers(mergeFetchedInternalUsers(users));
          if (uid) {
            const refreshedUser = users.find((u) => u.id === uid);
            if (!refreshedUser || refreshedUser.status !== 'active') {
              clearSessionState();
              return;
            }
          }
        }

        if (uid) {
          if (Array.isArray(chatRes)) {
            chatLoadedOnceRef.current = true;
            seedChatNotificationBaseline(uid, chatRes);
            setDirectMessages(chatRes);
            setRemoteUnreadChatCount(null);
          } else if (typeof chatRes === 'number') {
            setRemoteUnreadChatCount(chatRes);
          }
        }

        setFeedback({
          type: 'success',
          message: 'Data terbaru berhasil dimuat ulang.',
        });
        return;
      }

      if (sessionTokenRef.current) {
        const [stateRes, collabRes] = await Promise.all([
          authFetch('/api/data/state'),
          authFetch('/api/collab/state'),
        ]);
        if (stateRes.ok) {
          const remote = (await stateRes.json()) as OperationalDataPayload;
          if (remote.initialized) {
            applyRemoteOperationalState(remote);
          }
        }
        if (collabRes.ok) {
          const collab = (await collabRes.json()) as {
            user?: InternalUser | null;
            users?: InternalUser[];
            messages?: DirectChatMessage[];
          };
          if (Array.isArray(collab.users) && collab.users.length > 0) {
            setInternalUsers(mergeFetchedInternalUsers(collab.users));
          }
          if (Array.isArray(collab.messages)) {
            chatLoadedOnceRef.current = true;
            setDirectMessages(collab.messages);
          }
        }
        setFeedback({
          type: 'success',
          message: 'Data berhasil disegarkan.',
        });
      }
    } catch {
      setFeedback({
        type: 'error',
        message: 'Gagal memuat ulang data. Periksa koneksi internet Anda.',
      });
    } finally {
      isManualRefreshingRef.current = false;
      setIsManualRefreshing(false);
    }
  }, [applyRemoteOperationalState, authFetch, clearSessionState, loadAppStateSlices, seedChatNotificationBaseline]);

  // Sinkronisasi Chat On-Demand (Hemat Egress & Log Ingestion: TANPA 16-table Realtime postgres_changes & TANPA polling 45 detik)
  useEffect(() => {
    const uid = currentUser?.id;
    if (!uid || !supabaseReady) return;

    let disposed = false;

    const syncMessagesFromSupabase = async () => {
      try {
        const [mine, watermarks] = await Promise.all([
          supabaseFetchDirectMessages(uid, 150),
          fetchChatDeliveryWatermarks(),
        ]);
        if (disposed) return;

        chatLoadedOnceRef.current = true;
        setRemoteUnreadChatCount(null);

        const wasHydrated = initialMessagesHydratedRef.current;
        if (!wasHydrated) {
          seedChatNotificationBaseline(uid, mine);
        }
        prevMessageIdsRef.current = new Set(mine.map((m) => m.id));
        setChatDeliveryWatermarks(watermarks);
        setDirectMessages(mine);

        const incomingForMe = mine.filter((m) => m.recipientId === uid);
        if (incomingForMe.length > 0) {
          const latestIncoming = incomingForMe[incomingForMe.length - 1];
          const prevWmTs = watermarks[uid] ? new Date(watermarks[uid]).getTime() : 0;
          const latestTs = new Date(latestIncoming.createdAt).getTime();
          const undeliveredIds = incomingForMe.filter((m) => !m.deliveredAt).map((m) => m.id);
          if (undeliveredIds.length > 0 || latestTs > prevWmTs) {
            void supabaseMarkDirectMessagesDelivered(uid, latestIncoming.createdAt, undeliveredIds)
              .then((nextWm) => {
                if (!disposed) setChatDeliveryWatermarks(nextWm);
              })
              .catch(() => {});
          }
        }
      } catch {
        // Ignore transient network errors
      }
    };

    syncIncomingMessagesRef.current = syncMessagesFromSupabase;

    return () => {
      disposed = true;
      syncIncomingMessagesRef.current = async () => {};
    };
  }, [currentUser?.id, supabaseReady, seedChatNotificationBaseline]);

  // Koneksi WebSocket Real-time (Fallback saat schema Supabase belum dijalankan)
  useEffect(() => {
    const uid = currentUser?.id;
    const token = sessionToken;
    if (supabaseReady || !uid || !token) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      return;
    }

    let closedByCleanup = false;
    let reconnectTimer: number | undefined;
    let toastTimer: number | undefined;

    const connect = () => {
      if (closedByCleanup) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = socket;

      socket.onopen = () => {
        socket.send(JSON.stringify({ type: 'auth', token: sessionTokenRef.current || token }));
        window.dispatchEvent(new CustomEvent('masdeta-ws-open'));
      };

      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(String(event.data)) as Record<string, unknown>;
          if (data.type === 'users:updated' && Array.isArray(data.users)) {
            setInternalUsers(mergeFetchedInternalUsers(data.users as InternalUser[]));
            return;
          }

          if (data.type === 'user:registered' && data.user) {
            if (currentUserRoleRef.current !== 'SuperAdmin') return;
            const nu = data.user as InternalUser;
            pushAppNotification({
              id: `notif-reg-${nu.id}`,
              type: 'user_registered',
              title: 'Pendaftar User Baru',
              message: `${nu.nama} (${nu.email}) mendaftar dan menunggu persetujuan SuperAdmin.`,
              createdAt: nu.registeredAt || new Date().toISOString(),
              read: false,
              targetAction: 'users',
            });
            return;
          }

          if (data.type === 'app:notification' && data.notification) {
            const notif = data.notification as AppNotificationItem;
            if (notif.type === 'user_registered' && currentUserRoleRef.current !== 'SuperAdmin') {
              return;
            }
            if (data.actorId && String(data.actorId) === currentUserIdRef.current) {
              return;
            }
            const propId = data.proposalId ? String(data.proposalId) : '';
            if (propId) {
              if (notifiedDeletedProposalIdsRef.current.has(propId)) return;
              notifiedDeletedProposalIdsRef.current.add(propId);
            }
            pushAppNotification({
              ...notif,
              read: false,
            });
            return;
          }

          if (data.type === 'data:updated' && data.state) {
            if (data.updatedBy && data.updatedBy === currentUserIdRef.current) {
              return;
            }
            applyRemoteOperationalState(data.state as Partial<OperationalDataPayload>);
            return;
          }

          if (data.type === 'chat:message' && data.message) {
            const msg = data.message as DirectChatMessage;
            const displayMsgText =
              msg.text ||
              (msg.sharedKpm
                ? `Kartu KPM: ${msg.sharedKpm.nama} (${msg.sharedKpm.proposal})`
                : 'Pesan baru');

            prevMessageIdsRef.current.add(msg.id);
            let nextUnreadFromSender = 1;
            setDirectMessages((prev) => {
              const updated = prev.some((m) => m.id === msg.id) ? prev : [...prev, msg];
              nextUnreadFromSender = Math.max(
                1,
                updated.filter(
                  (m) => m.senderId === msg.senderId && m.recipientId === uid && !m.readAt
                ).length
              );
              return updated;
            });

            if (msg.recipientId === uid) {
              const isViewingThread =
                subViewRef.current === 'chat' &&
                activeChatPeerIdRef.current === msg.senderId &&
                document.visibilityState === 'visible';

              void markNativeNotifiedIds([msg.id], msg.createdAt);

              if (isViewingThread) {
                markMessagesAsNotified(uid, [msg.id]);
                authFetch('/api/chat/read', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ peerId: msg.senderId }),
                }).catch(() => {});
              } else {
                authFetch('/api/chat/delivered', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ messageIds: [msg.id] }),
                }).catch(() => {});

                if (!notifiedChatMsgIdsRef.current.has(msg.id)) {
                  markMessagesAsNotified(uid, [msg.id]);
                  const senderName =
                    (currentUserAliasesRef.current[msg.senderId] || '').trim() ||
                    String(data.senderName || 'Pengguna Internal');
                  const senderRole = String(data.senderRole || 'Admin');
                  playMessageChime();
                  setIncomingToast({
                    id: msg.id,
                    senderId: msg.senderId,
                    senderName,
                    senderRole,
                    text: displayMsgText,
                  });
                  if (toastTimer) window.clearTimeout(toastTimer);
                  toastTimer = window.setTimeout(() => {
                    setIncomingToast((curr) => (curr?.id === msg.id ? null : curr));
                  }, 6500);

                  if (pushEnabledRef.current) {
                    void triggerPushNotification(
                      `${nextUnreadFromSender} pesan masuk dari ${senderName}`,
                      displayMsgText,
                      {
                        senderId: msg.senderId,
                        tag: `masdeta-chat-${msg.senderId}`,
                      }
                    );
                  }
                }
              }
            }
            return;
          }

          if (data.type === 'chat:delivered' && Array.isArray(data.messageIds)) {
            const ids = new Set(data.messageIds as string[]);
            const deliveredAt = String(data.deliveredAt || new Date().toISOString());
            setDirectMessages((prev) =>
              prev.map((m) => (ids.has(m.id) && !m.deliveredAt ? { ...m, deliveredAt } : m))
            );
            return;
          }

          if (data.type === 'chat:read' && Array.isArray(data.messageIds)) {
            const ids = new Set(data.messageIds as string[]);
            const readAt = String(data.readAt || new Date().toISOString());
            setDirectMessages((prev) =>
              prev.map((m) =>
                ids.has(m.id) ? { ...m, deliveredAt: m.deliveredAt || readAt, readAt } : m
              )
            );
            return;
          }

          if (data.type === 'chat:reset') {
            setDirectMessages([]);
          }
        } catch {
          // Abaikan payload tidak valid
        }
      };

      socket.onclose = () => {
        if (wsRef.current === socket) {
          wsRef.current = null;
        }
        if (!closedByCleanup) {
          reconnectTimer = window.setTimeout(connect, 3000);
        }
      };
    };

    const syncCollabFromBackend = async () => {
      try {
        const res = await authFetch('/api/collab/state');
        if (!res.ok) return;
        const data = (await res.json()) as {
          users?: InternalUser[];
          messages?: DirectChatMessage[];
        };
        if (Array.isArray(data.users) && data.users.length > 0) {
          setInternalUsers(mergeFetchedInternalUsers(data.users));
        }
        if (Array.isArray(data.messages)) {
          const wasHydrated = initialMessagesHydratedRef.current;
          if (!wasHydrated) {
            seedChatNotificationBaseline(uid, data.messages);
          }
          const incomingNew = wasHydrated
            ? data.messages.filter(
                (m) => m.recipientId === uid && !m.readAt && !prevMessageIdsRef.current.has(m.id)
              )
            : [];
          prevMessageIdsRef.current = new Set(data.messages.map((m) => m.id));
          setDirectMessages(data.messages);

          const latestNew = incomingNew[incomingNew.length - 1];
          if (latestNew) {
            const incomingIds = incomingNew.map((m) => m.id);
            const alreadyNotifiedAll = incomingNew.every((m) =>
              notifiedChatMsgIdsRef.current.has(m.id)
            );
            markMessagesAsNotified(uid, incomingIds);
            void markNativeNotifiedIds(incomingIds, latestNew.createdAt);
            const isViewingThread =
              subViewRef.current === 'chat' &&
              activeChatPeerIdRef.current === latestNew.senderId &&
              document.visibilityState === 'visible';
            if (isViewingThread) {
              void authFetch('/api/chat/read', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ peerId: latestNew.senderId }),
              }).catch(() => {});
            } else if (!alreadyNotifiedAll && pushEnabledRef.current) {
              const sender = internalUsersRef.current.find((u) => u.id === latestNew.senderId);
              const senderName =
                (currentUserAliasesRef.current[latestNew.senderId] || '').trim() ||
                sender?.nama ||
                'Pengguna Internal';
              const displayMsgText =
                latestNew.text ||
                (latestNew.sharedKpm
                  ? `Kartu KPM: ${latestNew.sharedKpm.nama} (${latestNew.sharedKpm.proposal})`
                  : 'Pesan baru');
              const unreadFromSender = Math.max(
                1,
                data.messages.filter(
                  (m) => m.senderId === latestNew.senderId && m.recipientId === uid && !m.readAt
                ).length
              );
              playMessageChime();
              void triggerPushNotification(
                `${unreadFromSender} pesan masuk dari ${senderName}`,
                displayMsgText,
                {
                  senderId: latestNew.senderId,
                  tag: `masdeta-chat-${latestNew.senderId}`,
                }
              );
            }
          }
        }
      } catch {
        // Ignore transient network error
      }
    };

    syncIncomingMessagesRef.current = syncCollabFromBackend;
    connect();

    return () => {
      closedByCleanup = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (toastTimer) window.clearTimeout(toastTimer);
      syncIncomingMessagesRef.current = async () => {};
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [
    currentUser?.id,
    sessionToken,
    supabaseReady,
    authFetch,
    applyRemoteOperationalState,
    pushAppNotification,
    markMessagesAsNotified,
    seedChatNotificationBaseline,
  ]);

  // Sinkronisasi native Android background notifier (saat layar terkunci / app ditutup) + wake-up resync
  useEffect(() => {
    const uid = currentUser?.id;
    if (!uid || !chatBaselineReady || !initialMessagesHydratedRef.current) return;

    const senderNames: Record<string, string> = {};
    internalUsers.forEach((u) => {
      if (u.id !== uid && u.status === 'active') {
        senderNames[u.id] = (currentUserAliases[u.id] || '').trim() || u.nama;
      }
    });

    let maxMsgIso = directMessages.length === 0 ? new Date().toISOString() : '';
    let maxMsgTs = 0;
    directMessages.forEach((m) => {
      const ts = new Date(m.createdAt).getTime();
      if (Number.isFinite(ts) && ts > maxMsgTs) {
        maxMsgTs = ts;
        maxMsgIso = m.createdAt;
      }
    });
    if (!maxMsgIso) {
      maxMsgIso = new Date().toISOString();
    }

    void syncNativeChatNotifierConfig({
      userId: uid,
      senderNames,
      lastSeenAt: maxMsgIso,
      notifiedIds: Array.from(notifiedChatMsgIdsRef.current),
      enabled: pushEnabled,
      sessionToken: supabaseReady ? '' : sessionToken,
    });
  }, [
    currentUser?.id,
    chatBaselineReady,
    internalUsers,
    currentUserAliases,
    pushEnabled,
    directMessages,
    supabaseReady,
    sessionToken,
  ]);

  useEffect(() => {
    const uid = currentUser?.id;
    if (!uid) return;

    const handleVisibility = () => {
      const visible = document.visibilityState === 'visible';
      void setNativeAppForeground(visible);
    };

    void setNativeAppForeground(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', handleVisibility);

    let appStateHandle: PluginListenerHandle | null = null;
    let disposed = false;
    if (Capacitor.isNativePlatform()) {
      CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (disposed) return;
        void setNativeAppForeground(isActive);
        if (isActive) {
          void consumePendingNotificationSender().then((senderId) => {
            if (!disposed && senderId) {
              openChatViewRef.current(senderId);
            }
          });
        }
      })
        .then((handle) => {
          if (disposed) {
            void handle.remove();
          } else {
            appStateHandle = handle;
          }
        })
        .catch(() => {});
    }

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (appStateHandle) {
        void appStateHandle.remove();
      }
    };
  }, [currentUser?.id]);

  // Presence Hemat Kuota: HANYA sinkronisasi saat tab unload/close atau perubahan visibilitas (>= 5 menit cooldown).
  // TANPA listener klik/scroll/keydown dan TANPA setInterval heartbeat/polling pengguna!
  useEffect(() => {
    const uid = currentUser?.id;
    const isManual = currentUser?.presenceManual;
    if (!uid || isManual) return;

    const MIN_NETWORK_PRESENCE_COOLDOWN_MS = 5 * 60 * 1000;
    let lastNetworkSyncAt = Date.now();
    let committedStatus: UserPresenceStatus = 'online';

    const syncPresenceIfAllowed = (status: UserPresenceStatus) => {
      desiredAutoPresenceRef.current = status;
      const now = Date.now();
      if (committedStatus === status) return;
      if (now - lastNetworkSyncAt < MIN_NETWORK_PRESENCE_COOLDOWN_MS) return;
      committedStatus = status;
      lastNetworkSyncAt = now;
      if (supabaseReadyRef.current) {
        void supabaseSetUserPresence(uid, status, false);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden' || document.hidden) {
        syncPresenceIfAllowed('idle');
      } else {
        syncPresenceIfAllowed('online');
      }
    };

    const handleUnload = () => {
      if (supabaseReadyRef.current) {
        supabaseMarkOfflineKeepalive(uid);
      } else if (
        sessionTokenRef.current &&
        typeof navigator !== 'undefined' &&
        typeof navigator.sendBeacon === 'function'
      ) {
        try {
          const payload = new Blob([JSON.stringify({ token: sessionTokenRef.current })], {
            type: 'application/json',
          });
          navigator.sendBeacon('/api/presence/offline', payload);
        } catch {
          // Ignore beacon failure on window close
        }
      }
    };

    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [currentUser?.id, currentUser?.presenceManual, supabaseReady]);

  // Web Push registration & deep-link notifikasi Service Worker (?chatPeer=...)
  useEffect(() => {
    if (!currentUser?.id || Capacitor.isNativePlatform()) return;
    const initialPeer = consumeUrlChatPeerId();
    if (initialPeer) {
      openChatViewRef.current(initialPeer);
    }
    const stopListenSw = listenSwOpenChat((peerId) => {
      openChatViewRef.current(peerId);
    });
    if (pushPermission === 'granted') {
      void ensureBrowserPushSubscription();
    }
    return () => {
      stopListenSw();
    };
  }, [currentUser?.id, pushPermission]);

  // Kunci pinch-in / pinch-out zoom aplikasi secara global (kecuali di pratinjau foto lightbox)
  useEffect(() => {
    const isInsideAllowedZoomStage = (target: EventTarget | null) =>
      target instanceof Element && Boolean(target.closest('[data-allow-pinch-zoom="true"]'));

    const handleTouchGuard = (e: TouchEvent) => {
      if (e.touches.length > 1 && !isInsideAllowedZoomStage(e.target)) {
        e.preventDefault();
      }
    };

    const handleGestureGuard = (e: Event) => {
      if (!isInsideAllowedZoomStage(e.target)) {
        e.preventDefault();
      }
    };

    const handleWheelGuard = (e: WheelEvent) => {
      if ((e.ctrlKey || e.metaKey) && !isInsideAllowedZoomStage(e.target)) {
        e.preventDefault();
      }
    };

    document.addEventListener('touchstart', handleTouchGuard, { passive: false });
    document.addEventListener('touchmove', handleTouchGuard, { passive: false });
    document.addEventListener('gesturestart', handleGestureGuard, { passive: false });
    document.addEventListener('gesturechange', handleGestureGuard, { passive: false });
    document.addEventListener('gestureend', handleGestureGuard, { passive: false });
    document.addEventListener('wheel', handleWheelGuard, { passive: false });

    return () => {
      document.removeEventListener('touchstart', handleTouchGuard);
      document.removeEventListener('touchmove', handleTouchGuard);
      document.removeEventListener('gesturestart', handleGestureGuard);
      document.removeEventListener('gesturechange', handleGestureGuard);
      document.removeEventListener('gestureend', handleGestureGuard);
      document.removeEventListener('wheel', handleWheelGuard);
    };
  }, []);

  const currentScrollKey = (() => {
    switch (subView) {
      case 'none':
        if (activeTab === 'menu') {
          if (menuSection === 'pengelola' && selectedPengelolaDrill) {
            return `menu:pengelola:drill:${selectedPengelolaDrill}`;
          }
          if (menuSection === 'pekerjaan' && selectedPekerjaanDrill) {
            return `menu:pekerjaan:drill:${selectedPekerjaanDrill}`;
          }
          if (menuSection === 'dtsen' && selectedDtsenDrill) {
            return `menu:dtsen:drill:${selectedDtsenDrill}`;
          }
          return `menu:${menuSection}`;
        }
        return `tab:${activeTab}`;
      case 'kpm-detail':
        return `sub:kpm-detail:${activeKpmId ?? ''}`;
      case 'proposal-detail':
        return `sub:proposal-detail:${activeProposalId ?? ''}`;
      case 'subitem-recap':
        if (recapDrillTarget?.kind === 'item') return `sub:subitem-recap:item:${recapDrillTarget.code}`;
        if (recapDrillTarget?.kind === 'subitem') return `sub:subitem-recap:sub:${recapDrillTarget.key}`;
        if (recapDrillTarget?.kind === 'pending_all') return 'sub:subitem-recap:pending_all';
        return 'sub:subitem-recap';
      case 'chat':
        return `sub:chat:${activeChatPeerId ?? '__list__'}`;
      default:
        return `sub:${subView}`;
    }
  })();

  const captureCurrentScroll = () => {
    const key = activeScrollKeyRef.current;
    if (key && !pendingScrollModeRef.current && !isRestoringScrollRef.current) {
      scrollMemoryRef.current[key] =
        window.scrollY || document.documentElement.scrollTop || 0;
    }
  };

  const navigateForwardScroll = (behavior: 'auto' | 'smooth' = 'auto') => {
    captureCurrentScroll();
    pendingScrollModeRef.current = behavior === 'smooth' ? 'top-smooth' : 'top';
  };

  const navigateRestoreScroll = () => {
    captureCurrentScroll();
    pendingScrollModeRef.current = 'restore';
  };

  useEffect(() => {
    const handleWindowScroll = () => {
      if (isRestoringScrollRef.current || pendingScrollModeRef.current) return;
      const key = activeScrollKeyRef.current;
      if (!key) return;
      scrollMemoryRef.current[key] =
        window.scrollY || document.documentElement.scrollTop || 0;
    };
    window.addEventListener('scroll', handleWindowScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleWindowScroll);
  }, []);

  const isUserAuthenticated = Boolean(currentUserIdRef.current || sessionUserId);

  useLayoutEffect(() => {
    const wasAuth = prevAuthenticatedRef.current;
    prevAuthenticatedRef.current = isUserAuthenticated;

    if (!isUserAuthenticated) {
      activeScrollKeyRef.current = currentScrollKey;
      prevScrollKeyRef.current = currentScrollKey;
      pendingScrollModeRef.current = null;
      return;
    }

    if (!wasAuth) {
      activeScrollKeyRef.current = currentScrollKey;
      prevScrollKeyRef.current = currentScrollKey;
      pendingScrollModeRef.current = null;
      window.scrollTo({ top: 0, behavior: 'auto' });
      window.dispatchEvent(new Event('masdeta-scroll-sync'));
      return;
    }

    const prevKey = prevScrollKeyRef.current;
    if (prevKey === currentScrollKey) return;
    prevScrollKeyRef.current = currentScrollKey;

    const mode = pendingScrollModeRef.current ?? 'restore';
    pendingScrollModeRef.current = null;
    activeScrollKeyRef.current = currentScrollKey;

    let targetY = 0;
    let behavior: ScrollBehavior = 'auto';

    if (mode === 'top') {
      targetY = 0;
      scrollMemoryRef.current[currentScrollKey] = 0;
    } else if (mode === 'top-smooth') {
      targetY = 0;
      behavior = 'smooth';
      scrollMemoryRef.current[currentScrollKey] = 0;
    } else {
      targetY = scrollMemoryRef.current[currentScrollKey] ?? 0;
    }

    isRestoringScrollRef.current = true;
    window.scrollTo({ top: targetY, behavior });

    let raf1 = 0;
    let raf2 = 0;
    let timer = 0;

    if (behavior === 'auto') {
      raf1 = window.requestAnimationFrame(() => {
        if (targetY > 0 && Math.abs((window.scrollY || 0) - targetY) > 2) {
          window.scrollTo({ top: targetY, behavior: 'auto' });
        }
        window.dispatchEvent(new Event('masdeta-scroll-sync'));
        raf2 = window.requestAnimationFrame(() => {
          isRestoringScrollRef.current = false;
          window.dispatchEvent(new Event('masdeta-scroll-sync'));
        });
      });
    } else {
      timer = window.setTimeout(() => {
        isRestoringScrollRef.current = false;
        window.dispatchEvent(new Event('masdeta-scroll-sync'));
      }, 450);
    }

    return () => {
      if (raf1) window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
      if (timer) window.clearTimeout(timer);
      isRestoringScrollRef.current = false;
    };
  }, [currentScrollKey, isUserAuthenticated]);

  // Tombol Back Android: TERKUNCI saat BottomNav (botnavig) tampil di layar,
  // dan HANYA berfungsi melakukan navigasi kembali jika tidak ada BottomNav di layar.
  const handleAndroidBackRef = useRef<() => void>(() => {});
  handleAndroidBackRef.current = () => {
    if (isUpdateModalOpen) {
      if (appUpdateInfo && !appUpdateInfo.isMandatory) {
        setDismissedUpdateVersion(appUpdateInfo.latestVersion);
        dismissedUpdateVersionRef.current = appUpdateInfo.latestVersion;
        setIsUpdateModalOpen(false);
      }
      // Update wajib: tombol Back tidak boleh menutup popup
      return;
    }

    const bottomNavVisible =
      subView === 'none' && !(activeTab === 'menu' && menuSection !== 'root');

    // JIKA ADA BOTNAVIG DI LAYAR (atau belum login), tombol back Android dikunci total
    if (!currentUser || bottomNavVisible) {
      return;
    }

    if (lightboxDoc) {
      setLightboxDoc(null);
      return;
    }

    if (subView === 'kpm-history') {
      navigateRestoreScroll();
      setSubView('kpm-detail');
      return;
    }

    if (subView === 'proposal-history') {
      navigateRestoreScroll();
      setSubView('proposal-detail');
      return;
    }

    if (subView === 'edit-proposal') {
      navigateRestoreScroll();
      setFeedback(null);
      setSubView('proposal-detail');
      return;
    }

    if (subView === 'add-proposal') {
      navigateRestoreScroll();
      setFeedback(null);
      if (addProposalFromKpmForm) {
        setAddProposalFromKpmForm(false);
        setSubView('kpm-form');
      } else {
        setSubView('none');
        setActiveTab(returnToTab);
      }
      return;
    }

    if (subView === 'kpm-form') {
      navigateRestoreScroll();
      setFeedback(null);
      setEditingKpmRecord(null);
      setLockedKpmProposalScope(null);
      if (kpmFormReturnToDetail && activeKpmId) {
        setKpmFormReturnToDetail(false);
        setSubView('kpm-detail');
      } else if (kpmFormReturnToProposalDetail && activeProposal) {
        setKpmFormReturnToProposalDetail(false);
        setSubView('proposal-detail');
      } else {
        setSubView('none');
        setActiveTab(returnToTab);
      }
      return;
    }

    if (subView === 'kpm-detail') {
      navigateRestoreScroll();
      setFeedback(null);
      setActiveKpmId(null);
      if (kpmDetailReturnToChatPeerId) {
        const peer =
          kpmDetailReturnToChatPeerId === '__list__' ? null : kpmDetailReturnToChatPeerId;
        setKpmDetailReturnToChatPeerId(null);
        setActiveChatPeerId(peer);
        setSubView('chat');
        if (peer) void handleMarkChatRead(peer);
      } else if (kpmDetailReturnToPhotoGallery) {
        setKpmDetailReturnToPhotoGallery(false);
        setSubView('proposal-photo-gallery');
      } else if (kpmDetailReturnToProposalDetail && activeProposal) {
        setKpmDetailReturnToProposalDetail(false);
        setSubView('proposal-detail');
      } else if (kpmDetailReturnToRecap) {
        setKpmDetailReturnToRecap(false);
        setSubView('subitem-recap');
      } else {
        setSubView('none');
        setActiveTab(returnToTab);
      }
      return;
    }

    if (subView === 'proposal-photo-gallery') {
      navigateRestoreScroll();
      setFeedback(null);
      if (photoGalleryReturnTarget === 'proposal-detail' && activeProposal) {
        setSubView('proposal-detail');
      } else if (photoGalleryReturnTarget === 'menu') {
        setSubView('none');
        setActiveTab('menu');
      } else {
        setSubView('none');
        setActiveTab('proposal');
      }
      return;
    }

    if (subView === 'subitem-recap') {
      navigateRestoreScroll();
      if (recapDrillTarget) {
        setRecapDrillTarget(null);
      } else {
        setFeedback(null);
        setSubView('none');
        setActiveTab(returnToTab);
      }
      return;
    }

    if (subView === 'proposal-detail') {
      navigateRestoreScroll();
      setFeedback(null);
      setSubView('none');
      setActiveTab(returnToTab);
      return;
    }

    if (subView === 'chat') {
      navigateRestoreScroll();
      if (activeChatPeerId) {
        setActiveChatPeerId(null);
      } else {
        setActiveChatPeerId(null);
        setSubView('none');
        setActiveTab(returnToTab);
      }
      return;
    }

    if (subView === 'profile' || subView === 'notifications') {
      navigateRestoreScroll();
      setSubView('none');
      setActiveTab(returnToTab);
      return;
    }

    if (subView === 'none' && activeTab === 'menu' && menuSection !== 'root') {
      if (menuSection === 'pengelola' && selectedPengelolaDrill) {
        navigateRestoreScroll();
        setSelectedPengelolaDrill(null);
        return;
      }
      if (menuSection === 'pekerjaan' && selectedPekerjaanDrill) {
        navigateRestoreScroll();
        setSelectedPekerjaanDrill(null);
        return;
      }
      if (menuSection === 'dtsen' && selectedDtsenDrill) {
        navigateRestoreScroll();
        setSelectedDtsenDrill(null);
        return;
      }
      if (menuSection === 'users' && usersOpenedFromSuperAdmin) {
        navigateRestoreScroll();
        setUsersOpenedFromSuperAdmin(false);
        setMenuSection('superadmin');
        return;
      }
      if (menuSection === 'administrasi' || menuSection === 'sampah') {
        navigateRestoreScroll();
        setMenuSection('superadmin');
        return;
      }
      if (menuOpenedFromDashboard) {
        navigateRestoreScroll();
        setMenuOpenedFromDashboard(false);
        setMenuSection('root');
        setActiveTab('dashboard');
        return;
      }
      if (menuSection === 'buat-proposal' && proposalBuilderReturnTarget === 'proposal-detail' && activeProposal) {
        navigateRestoreScroll();
        setProposalBuilderReturnTarget('menu');
        setMenuSection(proposalBuilderPrevMenuSection);
        setSubView('proposal-detail');
        return;
      }
      navigateRestoreScroll();
      setSelectedPengelolaDrill(null);
      setSelectedPekerjaanDrill(null);
      setSelectedDtsenDrill(null);
      setUsersOpenedFromSuperAdmin(false);
      setMenuSection('root');
    }
  };

  useEffect(() => {
    try {
      window.history.pushState({ masdetaLocked: true }, '', window.location.href);
    } catch {
      // Abaikan jika environment membatasi history API
    }

    const handlePopState = () => {
      try {
        window.history.pushState({ masdetaLocked: true }, '', window.location.href);
      } catch {
        // Abaikan
      }
      handleAndroidBackRef.current();
    };

    const handleCordovaBack = (ev: Event) => {
      ev.preventDefault();
      ev.stopPropagation();
      handleAndroidBackRef.current();
    };

    const handleIonBack = (ev: Event) => {
      const customEv = ev as CustomEvent<{
        register?: (priority: number, handler: () => void) => void;
      }>;
      if (customEv.detail?.register) {
        customEv.detail.register(999, () => {
          handleAndroidBackRef.current();
        });
      } else {
        ev.preventDefault();
        handleAndroidBackRef.current();
      }
    };

    window.addEventListener('popstate', handlePopState);
    document.addEventListener('backbutton', handleCordovaBack, false);
    document.addEventListener('ionBackButton', handleIonBack);

    let disposed = false;
    let capListenerHandle: PluginListenerHandle | undefined;

    if (Capacitor.isNativePlatform()) {
      CapacitorApp.addListener('backButton', () => {
        handleAndroidBackRef.current();
      })
        .then((handle) => {
          if (disposed) {
            void handle.remove();
          } else {
            capListenerHandle = handle;
          }
        })
        .catch(() => {
          // Abaikan jika plugin native tidak tersedia
        });
    }

    return () => {
      disposed = true;
      window.removeEventListener('popstate', handlePopState);
      document.removeEventListener('backbutton', handleCordovaBack, false);
      document.removeEventListener('ionBackButton', handleIonBack);
      if (capListenerHandle) {
        void capListenerHandle.remove();
      }
    };
  }, []);

  // Fallback navigasi jika data KPM atau Proposal target terhapus saat sedang dilihat
  useEffect(() => {
    if ((subView === 'kpm-detail' || subView === 'kpm-history') && !activeKpmRecord) {
      navigateRestoreScroll();
      setActiveKpmId(null);
      setSubView('none');
      setActiveTab(returnToTab);
    } else if (
      (subView === 'proposal-detail' ||
        subView === 'proposal-history' ||
        subView === 'edit-proposal') &&
      !activeProposal
    ) {
      navigateRestoreScroll();
      setActiveProposalId(null);
      setSubView('none');
      setActiveTab(returnToTab);
    }
  }, [subView, activeKpmRecord, activeProposal, returnToTab]);

  useEffect(() => {
    setRecords((prev) =>
      recalculateProposalRegisterCodes(
        prev,
        proposals,
        items,
        wilayahList,
        proposalSlotMapRef.current
      )
    );
  }, [proposals, items, wilayahList]);

  useEffect(() => {
    if (!authReady || !sessionUserId || !supabaseReady) return;
    if (
      subView === 'kpm-history' ||
      subView === 'proposal-detail' ||
      subView === 'proposal-history' ||
      (activeTab === 'menu' &&
        (menuSection === 'activity' || menuSection === 'superadmin'))
    ) {
      void ensureOperationalLogsLoaded();
    }
    if (activeTab === 'menu' && menuSection === 'sampah') {
      void ensureLazySliceLoaded('trash');
    }
    if (
      subView === 'proposal-detail' ||
      subView === 'proposal-history' ||
      (activeTab === 'menu' && (menuSection === 'troubleshooting' || menuSection === 'activity'))
    ) {
      void ensureLazySliceLoaded('reconcile');
    }
    if (
      subView === 'proposal-detail' ||
      (activeTab === 'menu' && menuSection === 'rab')
    ) {
      void ensureLazySliceLoaded('rab');
    }
    if (
      subView === 'proposal-detail' ||
      (activeTab === 'menu' && menuSection === 'buat-proposal')
    ) {
      void ensureLazySliceLoaded('styleHistory');
      void ensureLazySliceLoaded('proposalChanges');
    }
    if (
      activeTab === 'menu' &&
      (menuSection === 'pengelola' || menuSection === 'download')
    ) {
      void ensureLazySliceLoaded('bookings');
    }
  }, [
    authReady,
    sessionUserId,
    supabaseReady,
    activeTab,
    menuSection,
    subView,
    ensureOperationalLogsLoaded,
    ensureLazySliceLoaded,
  ]);

  const openKpmDetail = (
    record: KpmRecord,
    fromTab: MainTab = activeTab,
    fromRecap = false,
    fromChatPeerId: string | null = null,
    fromProposalDetail = false,
    fromPhotoGallery = false
  ) => {
    navigateForwardScroll();
    setFeedback(null);
    setReturnToTab(fromTab);
    setKpmDetailReturnToRecap(fromRecap);
    setKpmDetailReturnToProposalDetail(fromProposalDetail);
    setKpmDetailReturnToPhotoGallery(fromPhotoGallery);
    setKpmDetailReturnToChatPeerId(fromChatPeerId);
    setActiveKpmId(record.id);
    setSubView('kpm-detail');
    void hydrateKpmDetailOnDemand(record.id);
  };

  const openPhotoGallery = (
    proposalId?: string,
    fromTarget: 'proposal-list' | 'proposal-detail' | 'menu' = 'proposal-list'
  ) => {
    navigateForwardScroll();
    setFeedback(null);
    setPhotoGalleryProposalId(proposalId ?? null);
    setPhotoGalleryReturnTarget(fromTarget);
    setSubView('proposal-photo-gallery');
    void hydrateProposalExtraDocsOnDemand(proposalId);
  };

  const openSubItemRecap = (fromTab: MainTab = activeTab) => {
    navigateForwardScroll();
    setFeedback(null);
    setRecapDrillTarget(null);
    setReturnToTab(fromTab);
    setSubView('subitem-recap');
  };

  const openKpmForm = (
    record: KpmRecord | null,
    fromTab: MainTab = activeTab,
    returnToDetail = false,
    returnToProposalDetail = false,
    lockedScope: { namaProposal: string; tahun: string } | null = null,
    standaloneStatus: 'pending' | 'rejected' | null = null,
    targetSlot: {
      proposalId: string;
      proposalName: string;
      tahun: string;
      slotNumber: number;
      item?: string;
    } | null = null
  ) => {
    if (record) {
      if (!requirePermission('update', 'mengubah data KPM', { allowOffline: true })) return;
    } else {
      if (!requirePermission('add', 'mendaftarkan KPM baru', { allowOffline: true })) return;
    }
    navigateForwardScroll();
    setFeedback(null);
    setReturnToTab(fromTab);
    setKpmFormReturnToDetail(returnToDetail);
    setKpmFormReturnToProposalDetail(returnToProposalDetail);
    setLockedKpmProposalScope(lockedScope);
    setKpmFormInitialStandaloneStatus(record ? null : standaloneStatus);
    setTargetKpmFormSlot(record ? null : targetSlot);
    setEditingKpmRecord(record);
    setSubView('kpm-form');
    if (record) {
      void hydrateKpmDetailOnDemand(record.id);
    }
  };

  const openAddProposalForm = (
    fromTab: MainTab = activeTab,
    fromKpmForm = false,
    initialTahun?: string
  ) => {
    if (!requirePermission('add', 'menambah proposal baru')) return;
    navigateForwardScroll();
    setFeedback(null);
    setReturnToTab(fromTab);
    setAddProposalFromKpmForm(fromKpmForm);
    setAddProposalInitialYear(initialTahun);
    setSubView('add-proposal');
  };

  const openProposalDetailById = (proposalId: string, fromTab: MainTab = activeTab) => {
    navigateForwardScroll();
    setFeedback(null);
    setReturnToTab(fromTab);
    setActiveProposalId(proposalId);
    setSubView('proposal-detail');
  };

  const openEditProposalById = (proposalId: string, fromTab: MainTab = returnToTab) => {
    if (!requirePermission('update', 'mengubah data proposal')) return;
    navigateForwardScroll();
    setFeedback(null);
    setReturnToTab(fromTab);
    setActiveProposalId(proposalId);
    setSubView('edit-proposal');
  };

  const handleOpenProposalDetailByName = (proposalName: string, tahun: string) => {
    const existing =
      proposals.find((p) => p.namaProposal === proposalName && p.tahun === tahun) ??
      proposals.find((p) => p.namaProposal === proposalName);

    if (existing) {
      openProposalDetailById(existing.id, returnToTab);
    } else {
      if (!requirePermission('add', 'membuat proposal baru')) return;
      const now = new Date().toISOString();
      const created: ProposalRecord = {
        id: `prop-${Date.now()}`,
        tahun: tahun || '2026',
        tipe: 'Murni',
        namaProposal: proposalName,
        jumlahKpm: 66,
        status: 'unlocked',
        checklist: createEmptyProposalChecklist(),
        catatan: '',
        documents: {},
        createdAt: now,
        updatedAt: now,
      };
      const nextProposals = [created, ...proposals];
      const actEntry = createActivityHistoryEntry('proposal_created', {
        proposalName: created.namaProposal,
        detail: `Proposal baru "${created.namaProposal}" (${created.tahun}) dibuat otomatis dari detail KPM.`,
        tahun: created.tahun,
        action: 'entered',
      });
      const nextHistory = [actEntry, ...proposalHistory];
      setProposals(nextProposals);
      setProposalHistory(nextHistory);
      if (supabaseReadyRef.current) {
        void runSupabaseMutation(
          () =>
            upsertProposalsBatchInSupabase({
              proposals: [created],
              historyEntries: [actEntry],
            }),
          'Gagal menyimpan proposal ke Supabase'
        );
      } else {
        void syncOperationalData({ proposals: nextProposals, proposalHistory: nextHistory }, 'add');
      }
      openProposalDetailById(created.id, returnToTab);
    }
  };

  const handleCreatePengelola = (profile: PengelolaProfile) => {
    if (!requirePermission('add', 'menambah pengelola lapangan')) return;
    const nextPengelola = [profile, ...pengelolaList];
    const actEntry = createActivityHistoryEntry('pengelola_added', {
      proposalName: profile.displayName,
      detail: `Menambahkan pengelola lapangan "${profile.displayName}"${profile.kecamatan ? ` · Kec. ${profile.kecamatan}` : ''}.`,
      action: 'entered',
    });
    const nextHistory = [actEntry, ...proposalHistory];
    setPengelolaList(nextPengelola);
    setProposalHistory(nextHistory);
    if (supabaseReadyRef.current) {
      void runSupabaseMutation(
        () =>
          upsertPengelolaInSupabase({
            profile,
            historyEntries: [actEntry],
          }),
        'Gagal menyimpan pengelola ke Supabase'
      );
    } else {
      void syncOperationalData({ pengelolaList: nextPengelola, proposalHistory: nextHistory }, 'add');
    }
  };

  const handleUpdatePengelola = (profile: PengelolaProfile, previousDisplayName: string) => {
    if (!requirePermission('update', 'mengubah data pengelola lapangan')) return;
    const duplicate = pengelolaList.some(
      (p) =>
        p.id !== profile.id &&
        p.displayName.trim().toLowerCase() === profile.displayName.trim().toLowerCase()
    );
    if (duplicate) {
      setFeedback({
        type: 'error',
        message: `Pengelola "${profile.displayName}" sudah terdaftar.`,
      });
      return;
    }

    const nextPengelola = pengelolaList.map((p) => (p.id === profile.id ? profile : p));
    setPengelolaList(nextPengelola);

    const oldKey = previousDisplayName.trim().toLowerCase();
    const nameChanged = oldKey !== profile.displayName.trim().toLowerCase();
    const now = new Date().toISOString();
    let nextRecords = records;
    if (nameChanged) {
      let anyRecordChanged = false;
      nextRecords = records.map((rec) => {
        if ((rec.pengelola || '').trim().toLowerCase() !== oldKey) return rec;
        const prop =
          proposals.find((p) => p.namaProposal === rec.proposal && p.tahun === rec.tahun) ??
          proposals.find((p) => p.namaProposal === rec.proposal);
        if (prop?.status === 'locked') return rec;
        anyRecordChanged = true;
        return { ...rec, pengelola: profile.displayName, updatedAt: now };
      });
      if (anyRecordChanged) {
        setRecords(nextRecords);
      }
      if (selectedPengelolaDrill?.trim().toLowerCase() === oldKey) {
        setSelectedPengelolaDrill(profile.displayName);
      }
    }

    const actEntry = createActivityHistoryEntry('pengelola_updated', {
      proposalName: profile.displayName,
      detail: nameChanged
        ? `Memperbarui pengelola "${previousDisplayName}" menjadi "${profile.displayName}".`
        : `Memperbarui profil pengelola "${profile.displayName}".`,
      action: 'entered',
    });
    const nextHistory = [actEntry, ...proposalHistory];
    setProposalHistory(nextHistory);

    const changedRecords = nameChanged
      ? nextRecords.filter((rec, idx) => rec !== records[idx])
      : [];
    if (supabaseReadyRef.current) {
      void runSupabaseMutation(
        () =>
          upsertPengelolaInSupabase({
            profile,
            updatedRecords: changedRecords,
            proposals,
            pengelolaList: nextPengelola,
            historyEntries: [actEntry],
          }),
        'Gagal memperbarui pengelola di Supabase'
      );
    } else {
      void syncOperationalData(
        nameChanged
          ? { pengelolaList: nextPengelola, records: nextRecords, proposalHistory: nextHistory }
          : { pengelolaList: nextPengelola, proposalHistory: nextHistory },
        'update'
      );
    }
    setFeedback({
      type: 'success',
      message: `Data pengelola "${profile.displayName}" berhasil diperbarui.`,
    });
  };

  const handleDeletePengelola = (pengelolaId: string) => {
    if (!requirePermission('delete', 'menghapus pengelola lapangan')) return;
    const target = pengelolaList.find((p) => p.id === pengelolaId);
    if (!target) return;

    if (target.foto) {
      void removeDocumentFromDrive(target.foto);
    }
    const nextPengelola = pengelolaList.filter((p) => p.id !== pengelolaId);
    setPengelolaList(nextPengelola);
    if (
      selectedPengelolaDrill &&
      selectedPengelolaDrill.trim().toLowerCase() === target.displayName.trim().toLowerCase()
    ) {
      setSelectedPengelolaDrill(null);
    }
    const actEntry = createActivityHistoryEntry('pengelola_deleted', {
      proposalName: target.displayName,
      detail: `Menghapus pengelola lapangan "${target.displayName}".`,
      action: 'removed',
    });
    const nextHistory = [actEntry, ...proposalHistory];
    setProposalHistory(nextHistory);
    if (supabaseReadyRef.current) {
      void runSupabaseMutation(
        () =>
          deletePengelolaInSupabase({
            pengelolaId,
            historyEntries: [actEntry],
          }),
        'Gagal menghapus pengelola dari Supabase'
      );
    } else {
      void syncOperationalData({ pengelolaList: nextPengelola, proposalHistory: nextHistory }, 'delete');
    }
    setFeedback({
      type: 'success',
      message: `Pengelola "${target.displayName}" berhasil dihapus.`,
    });
  };

  const handleSaveKpm = async (
    values: KpmFormValues,
    editingId?: string,
    targetSlotNumber?: number | null,
    oldSlotHandling: SlotRemovalMode = 'vacate',
    formDraftId?: string
  ): Promise<boolean> => {
    if (editingId) {
      if (!requirePermission('update', 'memperbarui data KPM', { allowOffline: true })) return false;
    } else {
      if (!requirePermission('add', 'menyimpan KPM baru', { allowOffline: true })) return false;
    }

    const targetStatus: ValidationStatus = values.validasi || 'pending';
    const isAcceptedTarget = targetStatus === 'accepted';

    const matchingProposal = isAcceptedTarget
      ? (values.proposalId
          ? proposals.find((p) => !isLegacyDummyProposal(p) && p.id === values.proposalId)
          : undefined) ??
        proposals.find(
          (p) =>
            !isLegacyDummyProposal(p) &&
            p.namaProposal === values.proposal &&
            (!values.tahun || p.tahun === values.tahun)
        ) ??
        proposals.find(
          (p) => !isLegacyDummyProposal(p) && p.namaProposal === values.proposal
        )
      : undefined;

    if (isAcceptedTarget && !matchingProposal && !values.proposal?.trim()) {
      setFeedback({
        type: 'error',
        message: 'KPM berstatus Diterima wajib memilih Proposal tujuan (Murni / Perubahan).',
      });
      return false;
    }

    if (matchingProposal?.status === 'locked') {
      setFeedback({
        type: 'error',
        message: `Proposal "${matchingProposal.namaProposal}" berstatus Terkunci. Data KPM tidak dapat ditambahkan atau diubah.`,
      });
      return false;
    }

    const resolvedDom = resolveKpmDomicile(
      {
        ...values,
        proposal: matchingProposal?.namaProposal ?? values.proposal,
        proposalId: matchingProposal?.id ?? values.proposalId,
      },
      proposals,
      wilayahList
    );

    const rawInputTahun = (values.tahun || '').trim();
    const cleanInputTahun =
      rawInputTahun.toLowerCase() === 'tanpa tahun' ? '' : rawInputTahun.slice(0, 10);
    const normalizedValues: KpmFormValues & { validasi: ValidationStatus } = {
      ...values,
      validasi: targetStatus,
      tahun: isAcceptedTarget
        ? cleanInputTahun || matchingProposal?.tahun || ''
        : '',
      proposalId: isAcceptedTarget ? (matchingProposal?.id ?? values.proposalId ?? null) : null,
      proposal: isAcceptedTarget ? (matchingProposal?.namaProposal ?? values.proposal.trim()) : '',
      kabKota: resolvedDom.kabKota,
      kecamatan: resolvedDom.kecamatan,
      kelurahan: resolvedDom.kelurahan,
    };

    const now = new Date().toISOString();

    if (editingId) {
      const previousRecord = records.find((r) => r.id === editingId);
      let nextAuditLogs = kpmAuditLogs;
      let nextProposalHistory = proposalHistory;

      if (previousRecord) {
        const prevProp = previousRecord.proposal?.trim()
          ? (previousRecord.proposalId
              ? proposals.find((p) => p.id === previousRecord.proposalId)
              : undefined) ??
            proposals.find(
              (p) => p.namaProposal === previousRecord.proposal && p.tahun === previousRecord.tahun
            ) ??
            proposals.find((p) => p.namaProposal === previousRecord.proposal)
          : undefined;

        if (prevProp?.status === 'locked') {
          setFeedback({
            type: 'error',
            message: `Proposal "${prevProp.namaProposal}" berstatus Terkunci. Data KPM tidak dapat dipindahkan atau diubah.`,
          });
          return false;
        }

        const fieldChanges = diffKpmRecordChanges(previousRecord, normalizedValues);
        if (fieldChanges.length > 0) {
          const auditEntry: KpmAuditLogEntry = {
            id: `audit-upd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            kpmId: previousRecord.id,
            action: 'updated',
            actorName: currentActor.nama,
            actorEmail: currentActor.email,
            timestamp: now,
            proposal:
              normalizedValues.proposal ||
              (normalizedValues.validasi === 'rejected' ? 'Arsip Berkas Ditolak' : 'Database KPM'),
            tahun: normalizedValues.tahun || '',
            changes: fieldChanges,
          };
          nextAuditLogs = [auditEntry, ...kpmAuditLogs];
        }

        if (
          previousRecord.proposal !== normalizedValues.proposal ||
          (normalizedValues.proposal && previousRecord.tahun !== normalizedValues.tahun)
        ) {
          const addedHist: ProposalKpmHistoryEntry[] = [];
          const prevLabel =
            previousRecord.proposal ||
            (previousRecord.validasi === 'rejected' ? 'Arsip Berkas Ditolak' : 'Database KPM');
          const nextLabel =
            normalizedValues.proposal ||
            (normalizedValues.validasi === 'rejected' ? 'Arsip Berkas Ditolak' : 'Database KPM');

          if (previousRecord.proposal?.trim()) {
            addedHist.push({
              id: `hist-out-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              tahun: previousRecord.tahun,
              proposalName: previousRecord.proposal,
              kpmId: previousRecord.id,
              kpmName: normalizedValues.nama,
              registerCode: previousRecord.registerCode,
              action: 'moved_out',
              fromProposal: previousRecord.proposal,
              toProposal: nextLabel,
              actorName: currentActor.nama,
              timestamp: now,
            });
          }
          if (normalizedValues.proposal?.trim()) {
            addedHist.push({
              id: `hist-in-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              tahun: normalizedValues.tahun,
              proposalName: normalizedValues.proposal,
              kpmId: previousRecord.id,
              kpmName: normalizedValues.nama,
              registerCode: previousRecord.registerCode,
              action: 'moved_in',
              fromProposal: prevLabel,
              toProposal: normalizedValues.proposal,
              actorName: currentActor.nama,
              timestamp: now,
            });
          }
          if (addedHist.length > 0) {
            nextProposalHistory = [...addedHist, ...proposalHistory];
          }
        }
      }

      const addedPenerimaInEdit =
        hasRenderableMedia(normalizedValues.documents.penerima) &&
        normalizedValues.documents.penerima?.id !== previousRecord?.documents?.penerima?.id;
      const autoAttEdit = addedPenerimaInEdit
        ? markAttendanceFromPenerimaPhoto(editingId, {
            proposalName: normalizedValues.proposal,
            tahun: normalizedValues.tahun,
            syncRemoteAudit: false,
          })
        : null;
      if (autoAttEdit?.auditEntry) {
        nextAuditLogs = [autoAttEdit.auditEntry, ...nextAuditLogs];
      }

      const mapped = records.map((rec) =>
        rec.id === editingId
          ? {
              ...rec,
              ...normalizedValues,
              ...(autoAttEdit ? { attendance: autoAttEdit.attendance } : {}),
              documents: resolveCompletedLocalPendingDocs(
                normalizedValues.documents,
                latestDataRef.current.records.find((r) => r.id === editingId)?.documents
              ),
              updatedAt: now,
            }
          : rec
      );

      let nextSlotMap = proposalSlotMapRef.current;
      const leftPreviousProposal =
        previousRecord &&
        previousRecord.validasi === 'accepted' &&
        Boolean(previousRecord.proposal?.trim()) &&
        (normalizedValues.validasi !== 'accepted' ||
          previousRecord.proposal !== normalizedValues.proposal ||
          previousRecord.tahun !== normalizedValues.tahun);
      if (leftPreviousProposal && previousRecord) {
        nextSlotMap =
          oldSlotHandling === 'collapse'
            ? collapseKpmSlotsInMap(
                nextSlotMap,
                [previousRecord],
                records,
                proposals,
                items,
                wilayahList
              )
            : vacateKpmSlotsInMap(
                nextSlotMap,
                [previousRecord],
                records,
                proposals,
                items,
                wilayahList
              );
      }

      const isSameProposalSlotSwap = Boolean(
        !leftPreviousProposal &&
          previousRecord &&
          previousRecord.validasi === 'accepted' &&
          normalizedValues.validasi === 'accepted' &&
          Boolean(previousRecord.proposal?.trim()) &&
          targetSlotNumber &&
          targetSlotNumber >= 1
      );

      let samePropSwapResult:
        | {
            oldSlotNumber: number | null;
            newSlotNumber: number;
            replacedEmptySlot?: ProposalEmptySlot;
          }
        | null = null;

      if (isSameProposalSlotSwap && previousRecord && targetSlotNumber) {
        const swapRes = swapKpmToEmptyProposalSlot(
          nextSlotMap,
          normalizedValues.proposalId,
          normalizedValues.proposal,
          normalizedValues.tahun,
          previousRecord,
          targetSlotNumber,
          records,
          proposals,
          items,
          wilayahList
        );
        nextSlotMap = swapRes.slotMap;
        samePropSwapResult = {
          oldSlotNumber: swapRes.oldSlotNumber,
          newSlotNumber: swapRes.newSlotNumber,
          replacedEmptySlot: swapRes.replacedEmptySlot,
        };
      } else {
        const enteredOrTargetedProposal =
          normalizedValues.validasi === 'accepted' &&
          Boolean(normalizedValues.proposal?.trim()) &&
          (leftPreviousProposal ||
            !previousRecord ||
            previousRecord.validasi !== 'accepted' ||
            Boolean(targetSlotNumber));
        if (enteredOrTargetedProposal) {
          nextSlotMap = assignKpmToProposalSlot(
            nextSlotMap,
            normalizedValues.proposalId,
            normalizedValues.proposal,
            normalizedValues.tahun,
            editingId,
            targetSlotNumber ?? null,
            mapped,
            proposals,
            items,
            wilayahList
          );
        }
      }

      const enteredOrTargetedProposal =
        !isSameProposalSlotSwap &&
        normalizedValues.validasi === 'accepted' &&
        Boolean(normalizedValues.proposal?.trim()) &&
        (leftPreviousProposal ||
          !previousRecord ||
          previousRecord.validasi !== 'accepted' ||
          Boolean(targetSlotNumber));

      const prevEditedSlotNum =
        previousRecord &&
        previousRecord.validasi === 'accepted' &&
        Boolean(previousRecord.proposal?.trim())
          ? getKpmSlotNumberInProposal(
              previousRecord,
              records,
              proposals,
              items,
              wilayahList,
              proposalSlotMapRef.current
            )
          : null;
      const beforeCollapsePrevPropMerged =
        leftPreviousProposal && previousRecord && oldSlotHandling === 'collapse'
          ? buildMergedProposalSlots({
              groupRecords: records.filter(
                (r) =>
                  r.validasi === 'accepted' &&
                  getProposalSlotKey(r.proposalId, r.proposal, r.tahun, proposals) ===
                    getProposalSlotKey(
                      previousRecord.proposalId,
                      previousRecord.proposal,
                      previousRecord.tahun,
                      proposals
                    )
              ),
              slotState: resolveProposalSlotStateForGroup(
                proposalSlotMapRef.current,
                previousRecord.proposalId,
                previousRecord.proposal,
                previousRecord.tahun,
                proposals
              ).state,
              proposals,
              catalog: items,
              wilayahList,
            })
          : [];

      const nextRecords = recalculateProposalRegisterCodes(
        mapped,
        proposals,
        items,
        wilayahList,
        nextSlotMap
      );

      const editedUpdatedRec = nextRecords.find((r) => r.id === editingId);
      const nextEditedSlotNum =
        editedUpdatedRec &&
        editedUpdatedRec.validasi === 'accepted' &&
        Boolean(editedUpdatedRec.proposal?.trim())
          ? getKpmSlotNumberInProposal(
              editedUpdatedRec,
              nextRecords,
              proposals,
              items,
              wilayahList,
              nextSlotMap
            )
          : null;

      if (previousRecord) {
        const slotShiftedOnEdit =
          (prevEditedSlotNum !== null &&
            nextEditedSlotNum !== null &&
            prevEditedSlotNum !== nextEditedSlotNum) ||
          (prevEditedSlotNum === null && nextEditedSlotNum !== null) ||
          (prevEditedSlotNum !== null && nextEditedSlotNum === null);
        if (slotShiftedOnEdit) {
          const pad2 = (n: number) => String(n).padStart(2, '0');
          const beforeSlotDesc =
            prevEditedSlotNum !== null
              ? `${previousRecord.proposal || 'Proposal'} · No. ${pad2(prevEditedSlotNum)} · Item ${previousRecord.item || '-'}`
              : previousRecord.validasi === 'rejected'
                ? 'Arsip Berkas Ditolak'
                : 'Database KPM';
          const afterSlotDesc =
            nextEditedSlotNum !== null
              ? `${normalizedValues.proposal || 'Proposal'} · No. ${pad2(nextEditedSlotNum)} · Item ${normalizedValues.item || '-'}`
              : normalizedValues.validasi === 'rejected'
                ? 'Arsip Berkas Ditolak'
                : 'Database KPM';
          const slotChangeItem = {
            field: 'Nomor Urut di Proposal',
            before: beforeSlotDesc,
            after: afterSlotDesc,
          };
          const existingEditLogIdx = nextAuditLogs.findIndex(
            (l) => l.kpmId === editingId && l.timestamp === now && l.action === 'updated'
          );
          if (existingEditLogIdx >= 0) {
            nextAuditLogs = nextAuditLogs.map((l, idx) =>
              idx === existingEditLogIdx
                ? { ...l, changes: [...l.changes, slotChangeItem] }
                : l
            );
          } else {
            nextAuditLogs = [
              {
                id: `audit-upd-slot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                kpmId: editingId,
                action: 'updated',
                actorName: currentActor.nama,
                actorEmail: currentActor.email,
                timestamp: now,
                proposal:
                  normalizedValues.proposal ||
                  (normalizedValues.validasi === 'rejected'
                    ? 'Arsip Berkas Ditolak'
                    : 'Database KPM'),
                tahun: normalizedValues.tahun || '',
                changes: [slotChangeItem],
              },
              ...nextAuditLogs,
            ];
          }
        }
      }

      const collapseSiblingShiftIds = new Set<string>();
      if (
        leftPreviousProposal &&
        previousRecord &&
        oldSlotHandling === 'collapse' &&
        beforeCollapsePrevPropMerged.length > 0
      ) {
        const prevPropKey = getProposalSlotKey(
          previousRecord.proposalId,
          previousRecord.proposal,
          previousRecord.tahun,
          proposals
        );
        const afterPrevPropMerged = buildMergedProposalSlots({
          groupRecords: nextRecords.filter(
            (r) =>
              r.validasi === 'accepted' &&
              getProposalSlotKey(r.proposalId, r.proposal, r.tahun, proposals) === prevPropKey
          ),
          slotState: nextSlotMap[prevPropKey],
          proposals,
          catalog: items,
          wilayahList,
        });
        const { auditLogs: siblingShiftLogs, shiftedKpmIds } = buildSlotShiftAuditLogs({
          proposalName: previousRecord.proposal,
          tahun: previousRecord.tahun || '',
          beforeMerged: beforeCollapsePrevPropMerged,
          afterMerged: afterPrevPropMerged,
          fieldLabel: 'Nomor Urut di Proposal',
          reasonSuffix: `Pergeseran setelah ${previousRecord.nama} dipindahkan`,
          actorName: currentActor.nama,
          actorEmail: currentActor.email,
          timestamp: now,
          excludeKpmIds: new Set([editingId]),
        });
        if (siblingShiftLogs.length > 0) {
          nextAuditLogs = [...siblingShiftLogs, ...nextAuditLogs];
          shiftedKpmIds.forEach((sid) => collapseSiblingShiftIds.add(sid));
        }
      }

      const editChangeLogs: ProposalChangeLogEntry[] = [];
      if (leftPreviousProposal && previousRecord && oldSlotHandling !== 'collapse') {
        const oldSlotNum = getKpmSlotNumberInProposal(
          previousRecord,
          records,
          proposals,
          items,
          wilayahList,
          proposalSlotMapRef.current
        );
        const oldPropObj =
          (previousRecord.proposalId
            ? proposals.find((p) => p.id === previousRecord.proposalId)
            : undefined) ??
          proposals.find(
            (p) =>
              p.namaProposal === previousRecord.proposal && p.tahun === previousRecord.tahun
          ) ??
          proposals.find((p) => p.namaProposal === previousRecord.proposal);
        editChangeLogs.push({
          id: `pchg-edit-vac-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          proposalId: oldPropObj?.id || previousRecord.proposalId || '',
          proposalName: previousRecord.proposal,
          tahun: previousRecord.tahun || '',
          slotNumber: oldSlotNum ?? null,
          kind: 'kpm_vacated',
          oldKpmId: previousRecord.id,
          oldKpmName: previousRecord.nama,
          oldNik: previousRecord.nikKtp,
          oldItem: previousRecord.item,
          oldKelurahan: previousRecord.kelurahan,
          reason:
            normalizedValues.validasi === 'rejected'
              ? 'Dipindahkan ke Arsip Berkas Ditolak'
              : normalizedValues.proposal
                ? `Dipindahkan ke proposal ${normalizedValues.proposal}`
                : 'Dikembalikan ke Database KPM',
          source: 'auto',
          actorName: currentActor.nama,
          timestamp: now,
        });
      }

      if (
        !leftPreviousProposal &&
        previousRecord &&
        previousRecord.validasi === 'accepted' &&
        normalizedValues.validasi === 'accepted' &&
        Boolean(previousRecord.proposal?.trim()) &&
        (previousRecord.item || '').trim().toUpperCase() !==
          (normalizedValues.item || '').trim().toUpperCase()
      ) {
        const currentRecUpdated = nextRecords.find((r) => r.id === editingId) ?? {
          ...previousRecord,
          ...normalizedValues,
        };
        const currentSlotNum =
          samePropSwapResult?.newSlotNumber ??
          getKpmSlotNumberInProposal(
            currentRecUpdated,
            nextRecords,
            proposals,
            items,
            wilayahList,
            nextSlotMap
          );
        const oldSlotTag =
          samePropSwapResult?.oldSlotNumber &&
          samePropSwapResult.oldSlotNumber !== currentSlotNum
            ? ` (dari slot #${String(samePropSwapResult.oldSlotNumber).padStart(2, '0')} → baris kosong #${String(currentSlotNum).padStart(2, '0')})`
            : '';
        editChangeLogs.push({
          id: `pchg-edit-itm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          proposalId: matchingProposal?.id || previousRecord.proposalId || '',
          proposalName: normalizedValues.proposal || previousRecord.proposal,
          tahun: normalizedValues.tahun || previousRecord.tahun || '',
          slotNumber: currentSlotNum ?? null,
          kind: 'item_changed',
          oldKpmId: previousRecord.id,
          oldKpmName: previousRecord.nama,
          oldNik: previousRecord.nikKtp,
          oldItem: previousRecord.item,
          oldKelurahan: previousRecord.kelurahan,
          newKpmId: editingId,
          newKpmName: normalizedValues.nama,
          newNik: normalizedValues.nikKtp,
          newItem: normalizedValues.item,
          newKelurahan: normalizedValues.kelurahan,
          reason: `Perubahan item bantuan pada edit data KPM${oldSlotTag}`,
          source: 'auto',
          actorName: currentActor.nama,
          timestamp: now,
        });
      }

      if (
        samePropSwapResult &&
        previousRecord &&
        samePropSwapResult.oldSlotNumber &&
        samePropSwapResult.oldSlotNumber !== samePropSwapResult.newSlotNumber
      ) {
        editChangeLogs.push({
          id: `pchg-swap-vac-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          proposalId: matchingProposal?.id || previousRecord.proposalId || '',
          proposalName: normalizedValues.proposal || previousRecord.proposal,
          tahun: normalizedValues.tahun || previousRecord.tahun || '',
          slotNumber: samePropSwapResult.oldSlotNumber,
          kind: 'kpm_vacated',
          oldKpmId: previousRecord.id,
          oldKpmName: previousRecord.nama,
          oldNik: previousRecord.nikKtp,
          oldItem: previousRecord.item,
          oldKelurahan: previousRecord.kelurahan,
          reason: `Pindah item ke baris kosong #${String(samePropSwapResult.newSlotNumber).padStart(2, '0')} (${normalizedValues.item}) — slot #${String(samePropSwapResult.oldSlotNumber).padStart(2, '0')} (${previousRecord.item}) dikosongkan`,
          source: 'auto',
          actorName: currentActor.nama,
          timestamp: now,
        });
        if (samePropSwapResult.replacedEmptySlot?.previousKpmName) {
          const oldTargetRec = samePropSwapResult.replacedEmptySlot.previousKpmId
            ? records.find((r) => r.id === samePropSwapResult.replacedEmptySlot?.previousKpmId)
            : undefined;
          editChangeLogs.push({
            id: `pchg-swap-rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            proposalId: matchingProposal?.id || previousRecord.proposalId || '',
            proposalName: normalizedValues.proposal || previousRecord.proposal,
            tahun: normalizedValues.tahun || previousRecord.tahun || '',
            slotNumber: samePropSwapResult.newSlotNumber,
            kind: 'kpm_replaced',
            oldKpmId: samePropSwapResult.replacedEmptySlot.previousKpmId,
            oldKpmName: samePropSwapResult.replacedEmptySlot.previousKpmName,
            oldNik: oldTargetRec?.nikKtp,
            oldItem: samePropSwapResult.replacedEmptySlot.item || oldTargetRec?.item,
            oldKelurahan: oldTargetRec?.kelurahan,
            newKpmId: editingId,
            newKpmName: normalizedValues.nama,
            newNik: normalizedValues.nikKtp,
            newItem: normalizedValues.item,
            newKelurahan: normalizedValues.kelurahan,
            reason: `Mengisi baris kosong #${String(samePropSwapResult.newSlotNumber).padStart(2, '0')} dari pergantian item`,
            source: 'auto',
            actorName: currentActor.nama,
            timestamp: now,
          });
        }
      }

      if (enteredOrTargetedProposal && targetSlotNumber && matchingProposal) {
        const { state: prevTargetSlotState } = resolveProposalSlotStateForGroup(
          proposalSlotMapRef.current,
          matchingProposal.id,
          matchingProposal.namaProposal,
          matchingProposal.tahun,
          proposals
        );
        const replacedEmpty = prevTargetSlotState?.emptySlots.find(
          (es) => es.slotNumber === targetSlotNumber
        );
        if (replacedEmpty?.previousKpmName) {
          const oldRecObj = replacedEmpty.previousKpmId
            ? records.find((r) => r.id === replacedEmpty.previousKpmId)
            : undefined;
          editChangeLogs.push({
            id: `pchg-edit-rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            proposalId: matchingProposal.id,
            proposalName: matchingProposal.namaProposal,
            tahun: matchingProposal.tahun,
            slotNumber: targetSlotNumber,
            kind: 'kpm_replaced',
            oldKpmId: replacedEmpty.previousKpmId,
            oldKpmName: replacedEmpty.previousKpmName,
            oldNik: oldRecObj?.nikKtp,
            oldItem: replacedEmpty.item || oldRecObj?.item,
            oldKelurahan: oldRecObj?.kelurahan,
            newKpmId: editingId,
            newKpmName: normalizedValues.nama,
            newNik: normalizedValues.nikKtp,
            newItem: normalizedValues.item,
            newKelurahan: normalizedValues.kelurahan,
            reason: `Mengisi baris kosong #${String(targetSlotNumber).padStart(2, '0')} dari edit KPM`,
            source: 'auto',
            actorName: currentActor.nama,
            timestamp: now,
          });
        }
      }

      if (!isOnlineRef.current || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        const offlineSafeValues: KpmFormValues & { validasi: ValidationStatus } = {
          ...normalizedValues,
          documents: sanitizeDocumentsForRemoteSync(editingId, normalizedValues.documents),
        };
        await enqueueOfflineAction({
          id: `off-save-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          createdAt: now,
          kind: 'save_kpm',
          label: `Edit KPM: ${normalizedValues.nama}`,
          editingRecordId: editingId,
          values: offlineSafeValues,
        });
        if (formDraftId) {
          await bindFormDraftJobsToKpm(formDraftId, editingId, normalizedValues.nama);
        }
        const queue = await getOfflineQueue();
        setOfflineQueueCount(queue.length);
        if (nextSlotMap !== proposalSlotMapRef.current) {
          persistProposalSlotMap(nextSlotMap, nextRecords);
        }
        if (editChangeLogs.length > 0) {
          appendProposalChangeLogs(editChangeLogs);
        }
        setKpmAuditLogs(nextAuditLogs);
        setProposalHistory(nextProposalHistory);
        setRecords(nextRecords);
        setEditingKpmRecord(null);
        setKpmFormInitialStandaloneStatus(null);
        setTargetKpmFormSlot(null);
        if (kpmFormReturnToDetail && activeKpmId) {
          setKpmFormReturnToDetail(false);
          navigateRestoreScroll();
          setSubView('kpm-detail');
        } else if (kpmFormReturnToProposalDetail && activeProposal) {
          setKpmFormReturnToProposalDetail(false);
          navigateRestoreScroll();
          setSubView('proposal-detail');
        } else {
          navigateRestoreScroll();
          setSubView('none');
          setActiveTab(returnToTab);
        }
        setFeedback({
          type: 'success',
          message: `Mode Offline: Perubahan "${normalizedValues.nama}" disimpan ke antrean & akan disinkronkan saat internet kembali.`,
        });
        return true;
      }

      const prevById = new Map(records.map((r) => [r.id, r]));
      const affectedRecords = nextRecords.filter(
        (r) =>
          r.id === editingId ||
          collapseSiblingShiftIds.has(r.id) ||
          prevById.get(r.id)?.registerCode !== r.registerCode
      );
      const affectedRecordsForRemote = affectedRecords.map((r) =>
        r.id === editingId
          ? { ...r, documents: sanitizeDocumentsForRemoteSync(r.id, r.documents) }
          : r
      );
      const nextRecordsForRemote = nextRecords.map((r) =>
        r.id === editingId
          ? { ...r, documents: sanitizeDocumentsForRemoteSync(r.id, r.documents) }
          : r
      );
      const addedLogs = nextAuditLogs.slice(
        0,
        Math.max(0, nextAuditLogs.length - kpmAuditLogs.length)
      );
      const addedHistory = nextProposalHistory.slice(
        0,
        Math.max(0, nextProposalHistory.length - proposalHistory.length)
      );

      const ok = supabaseReadyRef.current
        ? await runSupabaseMutation(
            () =>
              upsertKpmRecordsBatchInSupabase({
                records: affectedRecordsForRemote,
                proposals,
                pengelolaList,
                auditLogs: addedLogs,
                historyEntries: addedHistory,
                includeDeliveries: false,
              }),
            'Gagal menyimpan perubahan KPM ke Supabase'
          )
        : await syncOperationalData(
            {
              records: nextRecordsForRemote,
              kpmAuditLogs: nextAuditLogs,
              proposalHistory: nextProposalHistory,
            },
            'update'
          );
      if (!ok) return false;
      if (formDraftId) {
        await bindFormDraftJobsToKpm(formDraftId, editingId, normalizedValues.nama);
      }

      const latestEditedRec = latestDataRef.current.records.find((r) => r.id === editingId);
      const finalEditedRecords = nextRecords.map((r) =>
        r.id === editingId
          ? {
              ...r,
              documents: resolveCompletedLocalPendingDocs(r.documents, latestEditedRec?.documents),
            }
          : r
      );

      latestDataRef.current.records = finalEditedRecords;
      if (nextSlotMap !== proposalSlotMapRef.current) {
        await persistProposalSlotMap(nextSlotMap, finalEditedRecords);
      }
      if (editChangeLogs.length > 0) {
        appendProposalChangeLogs(editChangeLogs);
      }
      setKpmAuditLogs(nextAuditLogs);
      setProposalHistory(nextProposalHistory);
      setRecords(finalEditedRecords);
      setEditingKpmRecord(null);
      setKpmFormInitialStandaloneStatus(null);
      setTargetKpmFormSlot(null);
      navigateRestoreScroll();
      if (kpmFormReturnToDetail && activeKpmId) {
        setKpmFormReturnToDetail(false);
        setSubView('kpm-detail');
      } else if (kpmFormReturnToProposalDetail && activeProposal) {
        setKpmFormReturnToProposalDetail(false);
        setSubView('proposal-detail');
      } else {
        setSubView('none');
        setActiveTab(returnToTab);
      }
      setFeedback({
        type: 'success',
        message: `Data KPM "${normalizedValues.nama}" berhasil diperbarui.`,
      });
      return true;
    }

    const rawNewRecord: KpmRecord = {
      id: `kpm-${Date.now()}`,
      registerCode:
        isAcceptedTarget && normalizedValues.proposal
          ? generateRegisterCode(
              normalizedValues.tahun,
              normalizedValues.item,
              records.filter(
                (r) =>
                  r.validasi === 'accepted' &&
                  r.proposal === normalizedValues.proposal &&
                  r.tahun === normalizedValues.tahun
              ).length
            )
          : '',
      ...normalizedValues,
      createdAt: now,
      updatedAt: now,
    };

    let effectiveTargetSlot = targetSlotNumber ?? targetKpmFormSlot?.slotNumber ?? null;
    if (
      !effectiveTargetSlot &&
      normalizedValues.validasi === 'accepted' &&
      normalizedValues.proposal?.trim()
    ) {
      const { state: existingPropSlotState } = resolveProposalSlotStateForGroup(
        proposalSlotMapRef.current,
        normalizedValues.proposalId,
        normalizedValues.proposal,
        normalizedValues.tahun,
        proposals
      );
      if (existingPropSlotState && existingPropSlotState.emptySlots.length > 0) {
        const sortedEmpty = [...existingPropSlotState.emptySlots].sort(
          (a, b) => a.slotNumber - b.slotNumber
        );
        const itemUpper = (normalizedValues.item || '').trim().toUpperCase();
        const matchingItemEmpty = itemUpper
          ? sortedEmpty.find((es) => (es.item || '').trim().toUpperCase() === itemUpper)
          : undefined;
        const untypedEmpty = sortedEmpty.find((es) => !(es.item || '').trim());
        effectiveTargetSlot = matchingItemEmpty?.slotNumber ?? untypedEmpty?.slotNumber ?? null;
      }
    }
    const baseNewList = [rawNewRecord, ...records];
    const nextSlotMap =
      normalizedValues.validasi === 'accepted' && normalizedValues.proposal?.trim()
        ? assignKpmToProposalSlot(
            proposalSlotMapRef.current,
            normalizedValues.proposalId,
            normalizedValues.proposal,
            normalizedValues.tahun,
            rawNewRecord.id,
            effectiveTargetSlot,
            baseNewList,
            proposals,
            items,
            wilayahList
          )
        : proposalSlotMapRef.current;

    const nextRecordsList = recalculateProposalRegisterCodes(
      baseNewList,
      proposals,
      items,
      wilayahList,
      nextSlotMap
    );
    const savedNewRecord =
      nextRecordsList.find((r) => r.id === rawNewRecord.id) ?? rawNewRecord;

    const itemMatch = resolvePackageForKpm(items, savedNewRecord.tahun, savedNewRecord.item);
    const itemDisplay =
      itemMatch && itemMatch.name !== itemMatch.code
        ? `${itemMatch.code} — ${itemMatch.name}`
        : savedNewRecord.item || '-';

    const containerLabel =
      savedNewRecord.proposal ||
      (savedNewRecord.validasi === 'rejected' ? 'Arsip Berkas Ditolak' : 'Database KPM');

    const createdAuditEntry: KpmAuditLogEntry = {
      id: `audit-create-${Date.now()}`,
      kpmId: savedNewRecord.id,
      action: 'created',
      actorName: currentActor.nama,
      actorEmail: currentActor.email,
      timestamp: now,
      proposal: containerLabel,
      tahun: savedNewRecord.tahun || '',
      changes: [
        {
          field: 'Penempatan Awal',
          before: '-',
          after: savedNewRecord.tahun ? `${containerLabel} (${savedNewRecord.tahun})` : containerLabel,
        },
        { field: 'Item Bantuan', before: '-', after: itemDisplay },
        {
          field: 'Status Validasi',
          before: '-',
          after: formatValidationLabel(savedNewRecord.validasi),
        },
      ],
    };

    const enteredHistory: ProposalKpmHistoryEntry | null = savedNewRecord.proposal
      ? {
          id: `hist-enter-${Date.now()}`,
          tahun: savedNewRecord.tahun,
          proposalName: savedNewRecord.proposal,
          kpmId: savedNewRecord.id,
          kpmName: savedNewRecord.nama,
          registerCode: savedNewRecord.registerCode,
          action: 'entered',
          toProposal: savedNewRecord.proposal,
          actorName: currentActor.nama,
          timestamp: now,
        }
      : null;

    const nextAuditLogs = [createdAuditEntry, ...kpmAuditLogs];
    const nextProposalHistory = enteredHistory
      ? [enteredHistory, ...proposalHistory]
      : proposalHistory;

    if (!isOnlineRef.current || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      const offlineSafeValues: KpmFormValues & { validasi: ValidationStatus } = {
        ...normalizedValues,
        documents: sanitizeDocumentsForRemoteSync(rawNewRecord.id, normalizedValues.documents),
      };
      await enqueueOfflineAction({
        id: `off-add-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: now,
        kind: 'save_kpm',
        label: `Tambah KPM: ${normalizedValues.nama}`,
        clientRecordId: rawNewRecord.id,
        values: offlineSafeValues,
      });
      let finalOfflineNewRecords = nextRecordsList.map((r) =>
        r.id === savedNewRecord.id
          ? { ...r, documents: resolveCompletedLocalPendingDocs(r.documents) }
          : r
      );
      if (formDraftId) {
        const earlyCompleted = await bindFormDraftJobsToKpm(
          formDraftId,
          savedNewRecord.id,
          savedNewRecord.nama
        );
        if (earlyCompleted.length > 0) {
          let patchedDocs =
            finalOfflineNewRecords.find((r) => r.id === savedNewRecord.id)?.documents ||
            savedNewRecord.documents;
          for (const ev of earlyCompleted) {
            patchedDocs = replacePendingJobWithUploadedDoc(patchedDocs, ev.job, ev.uploadedDoc);
          }
          finalOfflineNewRecords = finalOfflineNewRecords.map((r) =>
            r.id === savedNewRecord.id ? { ...r, documents: patchedDocs } : r
          );
        }
      }
      const createdOfflineRec = finalOfflineNewRecords.find((r) => r.id === savedNewRecord.id);
      if (hasRenderableMedia(createdOfflineRec?.documents?.penerima)) {
        const autoAttCreate = markAttendanceFromPenerimaPhoto(savedNewRecord.id, {
          proposalName: savedNewRecord.proposal,
          tahun: savedNewRecord.tahun,
          appendAuditLog: false,
        });
        if (autoAttCreate) {
          finalOfflineNewRecords = finalOfflineNewRecords.map((r) =>
            r.id === savedNewRecord.id ? { ...r, attendance: autoAttCreate.attendance } : r
          );
        }
      }
      const queue = await getOfflineQueue();
      setOfflineQueueCount(queue.length);
      if (nextSlotMap !== proposalSlotMapRef.current) {
        persistProposalSlotMap(nextSlotMap, finalOfflineNewRecords, proposals);
      }
      latestDataRef.current.records = finalOfflineNewRecords;
      setRecords(finalOfflineNewRecords);
      setKpmAuditLogs(nextAuditLogs);
      setProposalHistory(nextProposalHistory);
      setPendingSelectedProposal(null);
      setLockedKpmProposalScope(null);
      setKpmFormInitialStandaloneStatus(null);
      setTargetKpmFormSlot(null);
      if (savedNewRecord.tahun) setSelectedYear(savedNewRecord.tahun);
      setActiveKpmId(savedNewRecord.id);
      setKpmDetailReturnToRecap(false);
      setKpmDetailReturnToChatPeerId(null);
      if (kpmFormReturnToProposalDetail && activeProposal) {
        setKpmFormReturnToProposalDetail(false);
        setKpmDetailReturnToProposalDetail(true);
      } else {
        setKpmDetailReturnToProposalDetail(false);
        setReturnToTab(returnToTab);
      }
      navigateForwardScroll('smooth');
      setSubView('kpm-detail');
      setFeedback({
        type: 'success',
        message: `Mode Offline: "${savedNewRecord.nama}" disimpan ke antrean & akan dikirim saat internet kembali.`,
      });
      return true;
    }

    const prevCreateById = new Map(records.map((r) => [r.id, r]));
    const affectedCreatedRecords = nextRecordsList.filter(
      (r) =>
        r.id === savedNewRecord.id || prevCreateById.get(r.id)?.registerCode !== r.registerCode
    );
    const affectedCreatedForRemote = affectedCreatedRecords.map((r) =>
      r.id === savedNewRecord.id
        ? { ...r, documents: sanitizeDocumentsForRemoteSync(r.id, r.documents) }
        : r
    );
    const nextCreatedForRemote = nextRecordsList.map((r) =>
      r.id === savedNewRecord.id
        ? { ...r, documents: sanitizeDocumentsForRemoteSync(r.id, r.documents) }
        : r
    );

    if (nextSlotMap !== proposalSlotMapRef.current) {
      lastLocalSyncAtRef.current = Date.now();
      lastSlotMapWriteAtRef.current = Date.now();
    }
    const ok = supabaseReadyRef.current
      ? await runSupabaseMutation(
          () =>
            upsertKpmRecordsBatchInSupabase({
              records: affectedCreatedForRemote,
              proposals,
              pengelolaList,
              auditLogs: [createdAuditEntry],
              historyEntries: enteredHistory ? [enteredHistory] : [],
              includeDeliveries: true,
            }),
          'Gagal menyimpan KPM ke Supabase'
        )
      : await syncOperationalData(
          {
            records: nextCreatedForRemote,
            kpmAuditLogs: nextAuditLogs,
            proposalHistory: nextProposalHistory,
          },
          'add'
        );
    if (!ok) return false;
    let finalNewRecordsList = nextRecordsList.map((r) =>
      r.id === savedNewRecord.id
        ? { ...r, documents: resolveCompletedLocalPendingDocs(r.documents) }
        : r
    );
    if (formDraftId) {
      const earlyCompleted = await bindFormDraftJobsToKpm(
        formDraftId,
        savedNewRecord.id,
        savedNewRecord.nama
      );
      if (earlyCompleted.length > 0) {
        let patchedDocs =
          finalNewRecordsList.find((r) => r.id === savedNewRecord.id)?.documents ||
          savedNewRecord.documents;
        for (const ev of earlyCompleted) {
          patchedDocs = replacePendingJobWithUploadedDoc(patchedDocs, ev.job, ev.uploadedDoc);
        }
        finalNewRecordsList = finalNewRecordsList.map((r) =>
          r.id === savedNewRecord.id ? { ...r, documents: patchedDocs } : r
        );
        const safeEarlyDocs = sanitizeDocumentsForRemoteSync(savedNewRecord.id, patchedDocs);
        if (supabaseReadyRef.current) {
          void updateKpmDocumentsInSupabase(
            { ...savedNewRecord, documents: safeEarlyDocs },
            proposals,
            pengelolaList
          ).catch(() => undefined);
        }
      }
    }
    const createdOnlineRec = finalNewRecordsList.find((r) => r.id === savedNewRecord.id);
    if (hasRenderableMedia(createdOnlineRec?.documents?.penerima)) {
      const autoAttOnline = markAttendanceFromPenerimaPhoto(savedNewRecord.id, {
        proposalName: savedNewRecord.proposal,
        tahun: savedNewRecord.tahun,
        appendAuditLog: false,
      });
      if (autoAttOnline) {
        finalNewRecordsList = finalNewRecordsList.map((r) =>
          r.id === savedNewRecord.id ? { ...r, attendance: autoAttOnline.attendance } : r
        );
      }
    }

    const slotMapBeforePersist = proposalSlotMapRef.current;
    latestDataRef.current.records = finalNewRecordsList;
    if (nextSlotMap !== slotMapBeforePersist) {
      await persistProposalSlotMap(nextSlotMap, finalNewRecordsList, proposals);
    }
    if (effectiveTargetSlot && matchingProposal) {
      const { state: prevTargetSlotState } = resolveProposalSlotStateForGroup(
        slotMapBeforePersist,
        matchingProposal.id,
        matchingProposal.namaProposal,
        matchingProposal.tahun,
        proposals
      );
      const replacedEmpty = prevTargetSlotState?.emptySlots.find(
        (es) => es.slotNumber === effectiveTargetSlot
      );
      if (replacedEmpty?.previousKpmName) {
        const oldRecObj = replacedEmpty.previousKpmId
          ? records.find((r) => r.id === replacedEmpty.previousKpmId)
          : undefined;
        appendProposalChangeLogs([
          {
            id: `pchg-rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            proposalId: matchingProposal.id,
            proposalName: matchingProposal.namaProposal,
            tahun: matchingProposal.tahun,
            slotNumber: effectiveTargetSlot,
            kind: 'kpm_replaced',
            oldKpmId: replacedEmpty.previousKpmId,
            oldKpmName: replacedEmpty.previousKpmName,
            oldNik: oldRecObj?.nikKtp,
            oldItem: replacedEmpty.item || oldRecObj?.item,
            oldKelurahan: oldRecObj?.kelurahan,
            newKpmId: savedNewRecord.id,
            newKpmName: savedNewRecord.nama,
            newNik: savedNewRecord.nikKtp,
            newItem: savedNewRecord.item,
            newKelurahan: savedNewRecord.kelurahan,
            reason: `Mengisi baris kosong #${String(effectiveTargetSlot).padStart(2, '0')} dengan KPM baru`,
            source: 'auto',
            actorName: currentActor.nama,
            timestamp: now,
          },
        ]);
      }
    }
    setRecords(finalNewRecordsList);
    setKpmAuditLogs(nextAuditLogs);
    setProposalHistory(nextProposalHistory);
    setPendingSelectedProposal(null);
    setLockedKpmProposalScope(null);
    setKpmFormInitialStandaloneStatus(null);
    setTargetKpmFormSlot(null);
    if (savedNewRecord.tahun) setSelectedYear(savedNewRecord.tahun);
    setActiveKpmId(savedNewRecord.id);
    setKpmDetailReturnToRecap(false);
    setKpmDetailReturnToChatPeerId(null);
    if (kpmFormReturnToProposalDetail && activeProposal) {
      setKpmFormReturnToProposalDetail(false);
      setKpmDetailReturnToProposalDetail(true);
    } else {
      setKpmDetailReturnToProposalDetail(false);
      setReturnToTab(returnToTab);
    }
    navigateForwardScroll('smooth');
    setSubView('kpm-detail');
    setFeedback({
      type: 'success',
      message: savedNewRecord.registerCode
        ? `KPM "${savedNewRecord.nama}" (${savedNewRecord.registerCode}) disimpan ke ${containerLabel}.`
        : `KPM "${savedNewRecord.nama}" disimpan ke ${containerLabel}.`,
    });
    return true;
  };

  const handleDeleteKpm = (
    id: string,
    slotHandling: SlotRemovalMode = 'vacate',
    deleteAction: KpmDeleteAction = 'permanent',
    reason?: string
  ) => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
      setFeedback({
        type: 'error',
        message: 'Mode Offline (Read-Only): Perubahan data dinonaktifkan sampai koneksi kembali aktif.',
      });
      return;
    }

    if (deleteAction === 'database' || deleteAction === 'rejected') {
      if (!hasPermission('update') && !hasPermission('delete')) {
        requirePermission('delete', 'memindahkan data KPM');
        return;
      }
      const nextStatus: ValidationStatus =
        deleteAction === 'rejected' ? 'rejected' : 'pending';
      handleUpdateKpmStatus(id, nextStatus, undefined, slotHandling, {
        skipPermissionCheck: true,
        reason,
      });
      return;
    }

    if (!requirePermission('delete', 'menghapus data KPM secara permanen')) return;
    const target = records.find((r) => r.id === id);
    if (!target) return;
    const prop =
      (target.proposalId ? proposals.find((p) => p.id === target.proposalId) : undefined) ??
      proposals.find((p) => p.namaProposal === target.proposal && p.tahun === target.tahun) ??
      proposals.find((p) => p.namaProposal === target.proposal);
    if (prop?.status === 'locked') {
      setFeedback({
        type: 'error',
        message: `Proposal "${prop.namaProposal}" sedang Terkunci. Data KPM tidak dapat dihapus.`,
      });
      return;
    }

    const docsToDelete: KpmDocumentFile[] = [];
    const docSet = target.documents;
    if (docSet.ktp) docsToDelete.push(docSet.ktp);
    if (docSet.kk) docsToDelete.push(docSet.kk);
    if (docSet.penerima) docsToDelete.push(docSet.penerima);
    if (docSet.survey) docsToDelete.push(docSet.survey);
    (docSet.rumah || []).forEach((x) => docsToDelete.push(x));
    (docSet.lainnya || []).forEach((x) => docsToDelete.push(x));
    if (target.bast?.signatureDoc) {
      docsToDelete.push(target.bast.signatureDoc);
    }
    if (docsToDelete.length > 0) {
      void Promise.allSettled(docsToDelete.map((doc) => removeDocumentFromDrive(doc)));
    }

    const now = new Date().toISOString();
    const cleanReason = reason?.trim() || '';
    const removedHistory: ProposalKpmHistoryEntry[] = target.proposal?.trim()
      ? [
          {
            id: `hist-pdel-${Date.now()}`,
            tahun: target.tahun,
            proposalName: target.proposal,
            kpmId: target.id,
            kpmName: target.nama,
            registerCode: target.registerCode,
            action: 'removed',
            fromProposal: target.proposal,
            toProposal: cleanReason || undefined,
            actorName: currentActor.nama,
            timestamp: now,
          },
        ]
      : [];

    const wasInAcceptedProposal =
      target.validasi === 'accepted' && Boolean(target.proposal?.trim());
    const targetPropKey = wasInAcceptedProposal
      ? getProposalSlotKey(target.proposalId, target.proposal, target.tahun, proposals)
      : '';
    const beforeCollapseMerged =
      wasInAcceptedProposal && slotHandling === 'collapse' && targetPropKey
        ? buildMergedProposalSlots({
            groupRecords: records.filter(
              (r) =>
                r.validasi === 'accepted' &&
                getProposalSlotKey(r.proposalId, r.proposal, r.tahun, proposals) === targetPropKey
            ),
            slotState: resolveProposalSlotStateForGroup(
              proposalSlotMapRef.current,
              target.proposalId,
              target.proposal,
              target.tahun,
              proposals
            ).state,
            proposals,
            catalog: items,
            wilayahList,
          })
        : [];
    const nextSlotMap = wasInAcceptedProposal
      ? slotHandling === 'collapse'
        ? collapseKpmSlotsInMap(
            proposalSlotMapRef.current,
            [target],
            records,
            proposals,
            items,
            wilayahList
          )
        : vacateKpmSlotsInMap(
            proposalSlotMapRef.current,
            [target],
            records,
            proposals,
            items,
            wilayahList
          )
      : proposalSlotMapRef.current;

    const nextHistory =
      removedHistory.length > 0 ? [...removedHistory, ...proposalHistory] : proposalHistory;
    let nextLogs = kpmAuditLogs.filter((l) => l.kpmId !== id);
    const remainingRecords = records.filter((r) => r.id !== id);
    const nextRecords = mergeBastIntoRecords(
      recalculateProposalRegisterCodes(
        remainingRecords,
        proposals,
        items,
        wilayahList,
        nextSlotMap
      ),
      kpmBastMapRef.current
    );

    const siblingShiftLogsResult =
      beforeCollapseMerged.length > 0 && targetPropKey
        ? buildSlotShiftAuditLogs({
            proposalName: target.proposal,
            tahun: target.tahun || prop?.tahun || '',
            beforeMerged: beforeCollapseMerged,
            afterMerged: buildMergedProposalSlots({
              groupRecords: nextRecords.filter(
                (r) =>
                  r.validasi === 'accepted' &&
                  getProposalSlotKey(r.proposalId, r.proposal, r.tahun, proposals) ===
                    targetPropKey
              ),
              slotState: nextSlotMap[targetPropKey],
              proposals,
              catalog: items,
              wilayahList,
            }),
            fieldLabel: 'Nomor Urut di Proposal',
            reasonSuffix: `Pergeseran setelah penghapusan ${target.nama}`,
            actorName: currentActor.nama,
            actorEmail: currentActor.email,
            timestamp: now,
            excludeKpmIds: new Set([id]),
          })
        : { auditLogs: [] as KpmAuditLogEntry[], shiftedKpmIds: new Set<string>() };
    if (siblingShiftLogsResult.auditLogs.length > 0) {
      nextLogs = [...siblingShiftLogsResult.auditLogs, ...nextLogs];
    }

    const vacatedSlotNumber = wasInAcceptedProposal
      ? getKpmSlotNumberInProposal(
          target,
          records,
          proposals,
          items,
          wilayahList,
          proposalSlotMapRef.current
        )
      : null;

    if (nextSlotMap !== proposalSlotMapRef.current) {
      persistProposalSlotMap(nextSlotMap, nextRecords);
    }
    if (wasInAcceptedProposal && (slotHandling === 'vacate' || Boolean(cleanReason))) {
      appendProposalChangeLogs([
        {
          id: `pchg-del-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          proposalId: prop?.id || target.proposalId || '',
          proposalName: target.proposal,
          tahun: target.tahun || prop?.tahun || '',
          slotNumber: vacatedSlotNumber,
          kind: 'kpm_vacated',
          oldKpmId: target.id,
          oldKpmName: target.nama,
          oldNik: target.nikKtp,
          oldItem: target.item,
          oldKelurahan: target.kelurahan,
          reason: cleanReason || 'Dihapus permanen dari daftar proposal',
          source: 'auto',
          actorName: currentActor.nama,
          timestamp: now,
        },
      ]);
    }
    setKpmAuditLogs(nextLogs);
    setProposalHistory(nextHistory);
    setRecords(nextRecords);

    const prevById = new Map(records.map((r) => [r.id, r]));
    const updatedRecordsInProposal = nextRecords.filter(
      (r) =>
        siblingShiftLogsResult.shiftedKpmIds.has(r.id) ||
        prevById.get(r.id)?.registerCode !== r.registerCode
    );

    if (supabaseReadyRef.current) {
      void runSupabaseMutation(
        () =>
          deleteKpmRecordWithSideEffectsInSupabase({
            kpmId: id,
            updatedRecordsInProposal,
            proposals,
            pengelolaList,
            auditLogs: siblingShiftLogsResult.auditLogs,
            historyEntries: removedHistory,
          }),
        'Gagal menghapus KPM permanen dari Supabase'
      );
    } else {
      void syncOperationalData(
        { records: nextRecords, kpmAuditLogs: nextLogs, proposalHistory: nextHistory },
        'delete'
      );
    }

    if (activeKpmId === id) {
      setActiveKpmId(null);
      setSubView('none');
      setActiveTab('kpm');
    }
    setFeedback({
      type: 'success',
      message: `Data KPM "${target.nama}" berhasil dihapus permanen beserta dokumen dan riwayat terkait.`,
    });
  };

  const markAttendanceFromPenerimaPhoto = useCallback(
    (
      kpmId: string,
      options?: {
        actorName?: string;
        actorEmail?: string;
        proposalName?: string;
        tahun?: string;
        syncRemoteAudit?: boolean;
        appendAuditLog?: boolean;
      }
    ): { attendance: KpmAttendanceInfo; auditEntry?: KpmAuditLogEntry } | null => {
      const existingMapEntry = kpmAttendanceMapRef.current[kpmId];
      const targetRec = latestDataRef.current.records.find((r) => r.id === kpmId);
      const prevPresent = Boolean(existingMapEntry?.present ?? targetRec?.attendance?.present);
      if (existingMapEntry?.present === true && targetRec?.attendance?.present === true) {
        return { attendance: existingMapEntry };
      }

      const now = new Date().toISOString();
      const actorName = options?.actorName || currentUser?.nama || 'Petugas Internal';
      const actorEmail = options?.actorEmail ?? currentUser?.email;
      const nextAttendance: KpmAttendanceInfo = {
        present: true,
        updatedAt: now,
        updatedBy: actorName,
        source: 'auto_photo',
      };

      const nextAttendanceMap: Record<string, KpmAttendanceInfo> = {
        ...kpmAttendanceMapRef.current,
        [kpmId]: nextAttendance,
      };
      kpmAttendanceMapRef.current = nextAttendanceMap;
      setKpmAttendanceMap(nextAttendanceMap);
      void saveAppStateSlice('masdeta_kpm_attendance_v1', nextAttendanceMap);

      let auditEntry: KpmAuditLogEntry | undefined;
      if (!prevPresent && options?.appendAuditLog !== false) {
        auditEntry = {
          id: `audit-att-photo-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          kpmId,
          action: 'updated',
          actorName,
          actorEmail,
          timestamp: now,
          proposal: options?.proposalName ?? targetRec?.proposal ?? '',
          tahun: options?.tahun ?? targetRec?.tahun ?? '',
          changes: [
            {
              field: 'Kehadiran (Absensi)',
              before: 'Belum hadir',
              after: 'Hadir (Otomatis dari Foto Penerima)',
            },
          ],
        };
        setKpmAuditLogs((prev) => [auditEntry!, ...prev]);
        if (
          options?.syncRemoteAudit !== false &&
          supabaseReadyRef.current &&
          isOnlineRef.current &&
          (typeof navigator === 'undefined' || navigator.onLine)
        ) {
          void appendKpmAuditLogsInSupabase([auditEntry], new Set([kpmId])).catch(() => undefined);
        }
      }

      return { attendance: nextAttendance, auditEntry };
    },
    [currentUser]
  );

  const handleUpdateKpmDocuments = async (
    kpmId: string,
    nextDocuments: KpmDocuments,
    auditChange: { field: string; before: string; after: string }
  ) => {
    if (!requirePermission('update', 'mengubah foto/dokumen KPM', { allowOffline: true })) return;
    const target = latestDataRef.current.records.find((r) => r.id === kpmId);
    if (!target) return;

    const now = new Date().toISOString();
    const addedPenerima =
      hasRenderableMedia(nextDocuments.penerima) &&
      nextDocuments.penerima?.id !== target.documents?.penerima?.id;
    const autoAtt = addedPenerima
      ? markAttendanceFromPenerimaPhoto(kpmId, { syncRemoteAudit: true })
      : null;

    const updatedRecord: KpmRecord = {
      ...target,
      documents: nextDocuments,
      ...(autoAtt ? { attendance: autoAtt.attendance } : {}),
      updatedAt: now,
    };

    const auditEntry: KpmAuditLogEntry = {
      id: `audit-doc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      kpmId: target.id,
      action: 'updated',
      actorName: currentActor.nama,
      actorEmail: currentActor.email,
      timestamp: now,
      proposal: target.proposal,
      tahun: target.tahun,
      changes: [auditChange],
    };

    const nextLogs = [auditEntry, ...kpmAuditLogs];
    const nextRecords = latestDataRef.current.records.map((r) =>
      r.id === kpmId ? updatedRecord : r
    );
    latestDataRef.current.records = nextRecords;
    setKpmAuditLogs(nextLogs);
    setRecords(nextRecords);
    void saveIdbValue('records', nextRecords);

    const safeDocsForSync = sanitizeDocumentsForRemoteSync(kpmId, nextDocuments);

    if (!isOnlineRef.current || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      await enqueueOfflineAction({
        id: `off-doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: now,
        kind: 'sync_kpm_docs',
        label: `${auditChange.field} (${target.nama})`,
        kpmId,
        documents: safeDocsForSync,
        auditEntry,
      });
      const q = await getOfflineQueue();
      setOfflineQueueCount(q.length);
      setFeedback({
        type: 'success',
        message: `Mode Offline: Perubahan ${auditChange.field} disimpan ke antrean lokal.`,
      });
      return;
    }

    if (supabaseReadyRef.current) {
      const ok = await runSupabaseMutation(async () => {
        await updateKpmDocumentsInSupabase(
          { ...updatedRecord, documents: safeDocsForSync },
          proposals,
          pengelolaList
        );
        await appendKpmAuditLogsInSupabase([auditEntry], new Set([kpmId]));
      }, 'Gagal memperbarui dokumen KPM di Supabase');
      if (ok) {
        setFeedback({
          type: 'success',
          message: `${auditChange.field} berhasil diperbarui di Google Drive & Supabase.`,
        });
      }
      return;
    }

    const nextRecordsSafe = nextRecords.map((r) =>
      r.id === kpmId ? { ...r, documents: safeDocsForSync } : r
    );
    await syncOperationalData({ records: nextRecordsSafe, kpmAuditLogs: nextLogs }, 'update');
    setFeedback({
      type: 'success',
      message: `${auditChange.field} berhasil diperbarui.`,
    });
  };

  const handleQuickSyncKpmDocuments = async (
    kpmId: string,
    nextDocuments: KpmDocuments
  ) => {
    const target = latestDataRef.current.records.find((r) => r.id === kpmId);
    if (!target) return;
    const now = new Date().toISOString();
    const addedPenerima =
      hasRenderableMedia(nextDocuments.penerima) &&
      nextDocuments.penerima?.id !== target.documents?.penerima?.id;
    const autoAtt = addedPenerima
      ? markAttendanceFromPenerimaPhoto(kpmId, { syncRemoteAudit: true })
      : null;

    const updatedRecord: KpmRecord = {
      ...target,
      documents: nextDocuments,
      ...(autoAtt ? { attendance: autoAtt.attendance } : {}),
      updatedAt: now,
    };
    const nextRecords = latestDataRef.current.records.map((r) =>
      r.id === kpmId ? updatedRecord : r
    );
    latestDataRef.current.records = nextRecords;
    setRecords(nextRecords);
    void saveIdbValue('records', nextRecords);

    const safeDocsForSync = sanitizeDocumentsForRemoteSync(kpmId, nextDocuments);
    if (!isOnlineRef.current || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      await enqueueOfflineAction({
        id: `off-qdoc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: now,
        kind: 'sync_kpm_docs',
        label: `Dokumen (${target.nama})`,
        kpmId,
        documents: safeDocsForSync,
      });
      const q = await getOfflineQueue();
      setOfflineQueueCount(q.length);
      return;
    }

    if (supabaseReadyRef.current) {
      try {
        lastLocalSyncAtRef.current = Date.now();
        await updateKpmDocumentsInSupabase(
          { ...updatedRecord, documents: safeDocsForSync },
          proposals,
          pengelolaList
        );
      } catch (err) {
        console.warn('[MASDETA] Gagal sinkron dokumen cepat ke Supabase:', err);
      }
      return;
    }
    const nextRecordsSafe = nextRecords.map((r) =>
      r.id === kpmId ? { ...r, documents: safeDocsForSync } : r
    );
    await syncOperationalData({ records: nextRecordsSafe }, 'update');
  };

  const handleEnqueueKpmDetailPhoto = useCallback(
    async (
      kpmId: string,
      params: {
        file: File;
        source: PhotoCaptureSource;
        category: PhotoDocCategory;
        label: string;
        existingDoc?: KpmDocumentFile;
      }
    ) => {
      if (!requirePermission('update', 'mengunggah foto KPM', { allowOffline: true })) {
        return;
      }
      const target = latestDataRef.current.records.find((r) => r.id === kpmId);
      const { job, pendingDoc } = await enqueuePhotoUploadJob({
        file: params.file,
        kpmId,
        kpmName: target?.nama || 'KPM',
        category: params.category,
        slotLabel: params.label,
        existingDoc: params.existingDoc,
        source: params.source,
      });

      const autoAtt =
        params.category === 'penerima' ? markAttendanceFromPenerimaPhoto(kpmId) : null;

      const now = new Date().toISOString();
      const nextRecords = latestDataRef.current.records.map((r) =>
        r.id === kpmId
          ? {
              ...r,
              documents: attachPendingJobToDocuments(r.documents, params.category, pendingDoc),
              ...(autoAtt ? { attendance: autoAtt.attendance } : {}),
              updatedAt: now,
            }
          : r
      );
      latestDataRef.current.records = nextRecords;
      setRecords(nextRecords);
      void saveIdbValue('records', nextRecords);
      setFeedback({
        type: 'success',
        message: `${params.label} diamankan di perangkat (${job.galleryStatusNote.toLowerCase()}).${
          params.category === 'penerima' ? ' Absensi KPM otomatis ditandai Hadir.' : ''
        } Anda bebas berpindah KPM tanpa menunggu unggahan selesai.`,
      });
    },
    [requirePermission, markAttendanceFromPenerimaPhoto]
  );

  const handleCancelPendingKpmDetailPhoto = useCallback(
    async (kpmId: string, jobId: string, category: PhotoDocCategory, label: string) => {
      const fallbackDoc = getExistingDriveFallbackDoc(kpmId, category);
      await cancelPendingPhotoUploadJob(jobId);

      let clearAutoAtt = false;
      if (category === 'penerima' && !fallbackDoc) {
        const currentRec = latestDataRef.current.records.find((r) => r.id === kpmId);
        const currentAtt = kpmAttendanceMapRef.current[kpmId] ?? currentRec?.attendance;
        if (currentAtt?.source === 'auto_photo') {
          clearAutoAtt = true;
          const nextAttendanceMap = { ...kpmAttendanceMapRef.current };
          delete nextAttendanceMap[kpmId];
          kpmAttendanceMapRef.current = nextAttendanceMap;
          setKpmAttendanceMap(nextAttendanceMap);
          void saveAppStateSlice('masdeta_kpm_attendance_v1', nextAttendanceMap);
        }
      }

      const nextRecords = latestDataRef.current.records.map((r) =>
        r.id === kpmId
          ? {
              ...r,
              documents: removePendingJobFromDocuments(r.documents, jobId, category, fallbackDoc),
              ...(clearAutoAtt ? { attendance: undefined } : {}),
            }
          : r
      );
      latestDataRef.current.records = nextRecords;
      setRecords(nextRecords);
      void saveIdbValue('records', nextRecords);
      setFeedback({
        type: 'success',
        message: `Antrean unggahan ${label} dibatalkan.`,
      });
    },
    []
  );

  const handleSwapPenerimaPhoto = useCallback(
    async (
      sourceKpmId: string,
      targetKpmId: string,
      category: SingleDocumentKey = 'penerima'
    ): Promise<boolean> => {
      const categoryLabelMap: Record<SingleDocumentKey, string> = {
        penerima: 'Foto Penerima',
        survey: 'Foto Survey',
        ktp: 'Foto KTP',
        kk: 'Foto KK',
      };
      const categoryLabel = categoryLabelMap[category] ?? 'Foto';

      if (!sourceKpmId || !targetKpmId || sourceKpmId === targetKpmId) return false;
      if (!requirePermission('update', `menukar ${categoryLabel.toLowerCase()}`, { allowOffline: true })) {
        return false;
      }

      const [lockFirstId, lockSecondId] = [sourceKpmId, targetKpmId].sort();
      let didSucceed = false;

      await enqueueKpmPhotoSyncTask(lockFirstId, () =>
        enqueueKpmPhotoSyncTask(lockSecondId, async () => {
          const source = latestDataRef.current.records.find((r) => r.id === sourceKpmId);
          const target = latestDataRef.current.records.find((r) => r.id === targetKpmId);
          if (!source || !target) return;

          const findProposalForRec = (rec: KpmRecord) =>
            (rec.proposalId
              ? proposalsRef.current.find((p) => p.id === rec.proposalId)
              : undefined) ??
            proposalsRef.current.find(
              (p) => p.namaProposal === rec.proposal && p.tahun === rec.tahun
            ) ??
            proposalsRef.current.find((p) => p.namaProposal === rec.proposal);

          const sourceProp = findProposalForRec(source);
          const targetProp = findProposalForRec(target);
          if (sourceProp?.status === 'locked' || targetProp?.status === 'locked') {
            setFeedback({
              type: 'error',
              message: `Proposal berstatus Terkunci. ${categoryLabel} tidak dapat ditukar.`,
            });
            return;
          }

          const rawDocA = source.documents[category];
          const rawDocB = target.documents[category];
          const hasA = hasRenderableMedia(rawDocA);
          const hasB = hasRenderableMedia(rawDocB);
          if (!hasA && !hasB) return;

          await swapPendingPhotoJobOwners({
            category,
            firstKpmId: source.id,
            firstKpmName: source.nama,
            secondKpmId: target.id,
            secondKpmName: target.nama,
          });

          const cloneDocForNewOwner = (
            doc: KpmDocumentFile | undefined,
            suffix: string
          ): KpmDocumentFile | undefined => {
            if (!doc || !hasRenderableMedia(doc)) return undefined;
            if (isLocalPendingDocument(doc)) return doc;
            return {
              ...doc,
              id: `doc-swap-${Date.now()}-${suffix}-${Math.random().toString(36).slice(2, 5)}`,
            };
          };

          const docForTarget = cloneDocForNewOwner(rawDocA, 't');
          const docForSource = cloneDocForNewOwner(rawDocB, 's');

          const nextSourceDocs: KpmDocuments = { ...source.documents };
          if (docForSource) {
            nextSourceDocs[category] = docForSource;
          } else {
            delete nextSourceDocs[category];
          }

          const nextTargetDocs: KpmDocuments = { ...target.documents };
          if (docForTarget) {
            nextTargetDocs[category] = docForTarget;
          } else {
            delete nextTargetDocs[category];
          }

          const now = new Date().toISOString();
          const actorName = currentUser?.nama ?? 'Petugas Internal';
          const actorEmail = currentUser?.email;

          const nextAttendanceMap: Record<string, KpmAttendanceInfo> = {
            ...kpmAttendanceMapRef.current,
          };
          let attendanceChanged = false;

          const resolveNextAttendance = (
            rec: KpmRecord,
            nowHasPhoto: boolean
          ): KpmAttendanceInfo | undefined => {
            if (category !== 'penerima') {
              return nextAttendanceMap[rec.id] ?? rec.attendance;
            }
            const explicitAtt = nextAttendanceMap[rec.id];
            const currentSource = explicitAtt?.source ?? rec.attendance?.source;
            if (nowHasPhoto) {
              if (explicitAtt?.present === true) return explicitAtt;
              const nextAtt: KpmAttendanceInfo = {
                present: true,
                updatedAt: now,
                updatedBy: actorName,
                source: 'auto_photo',
              };
              nextAttendanceMap[rec.id] = nextAtt;
              attendanceChanged = true;
              return nextAtt;
            }
            if (
              currentSource === 'auto_photo' ||
              (explicitAtt === undefined && rec.attendance?.present)
            ) {
              if (nextAttendanceMap[rec.id]) {
                delete nextAttendanceMap[rec.id];
                attendanceChanged = true;
              }
              return undefined;
            }
            return explicitAtt ?? rec.attendance;
          };

          const nextSourceAttendance = resolveNextAttendance(source, Boolean(docForSource));
          const nextTargetAttendance = resolveNextAttendance(target, Boolean(docForTarget));

          if (attendanceChanged) {
            kpmAttendanceMapRef.current = nextAttendanceMap;
            setKpmAttendanceMap(nextAttendanceMap);
            void saveAppStateSlice('masdeta_kpm_attendance_v1', nextAttendanceMap);
          }

          const updatedSource: KpmRecord = {
            ...source,
            documents: nextSourceDocs,
            attendance: nextSourceAttendance,
            updatedAt: now,
          };
          const updatedTarget: KpmRecord = {
            ...target,
            documents: nextTargetDocs,
            attendance: nextTargetAttendance,
            updatedAt: now,
          };

          const nextRecords = latestDataRef.current.records.map((r) => {
            if (r.id === source.id) return updatedSource;
            if (r.id === target.id) return updatedTarget;
            return r;
          });
          latestDataRef.current.records = nextRecords;
          setRecords(nextRecords);
          void saveIdbValue('records', nextRecords);

          const isTwoWay = hasA && hasB;
          const actionVerb = isTwoWay ? 'Ditukar dengan' : hasA ? 'Dipindahkan ke' : 'Diambil dari';
          const sourceAudit: KpmAuditLogEntry = {
            id: `audit-swap-a-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            kpmId: source.id,
            action: 'updated',
            actorName,
            actorEmail,
            timestamp: now,
            proposal: source.proposal,
            tahun: source.tahun,
            changes: [
              {
                field: categoryLabel,
                before: rawDocA?.fileName || 'Belum ada',
                after: docForSource
                  ? `${docForSource.fileName} (${actionVerb} ${target.nama})`
                  : `Kosong (${actionVerb} ${target.nama})`,
              },
            ],
          };
          const targetAudit: KpmAuditLogEntry = {
            id: `audit-swap-b-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            kpmId: target.id,
            action: 'updated',
            actorName,
            actorEmail,
            timestamp: now,
            proposal: target.proposal,
            tahun: target.tahun,
            changes: [
              {
                field: categoryLabel,
                before: rawDocB?.fileName || 'Belum ada',
                after: docForTarget
                  ? `${docForTarget.fileName} (${isTwoWay ? 'Ditukar dengan' : 'Dari'} ${source.nama})`
                  : `Kosong (${source.nama})`,
              },
            ],
          };
          const addedAudits = [sourceAudit, targetAudit];
          setKpmAuditLogs((prev) => [...addedAudits, ...prev]);

          const safeSourceForRemote = {
            ...updatedSource,
            documents: sanitizeDocumentsForRemoteSync(source.id, nextSourceDocs),
          };
          const safeTargetForRemote = {
            ...updatedTarget,
            documents: sanitizeDocumentsForRemoteSync(target.id, nextTargetDocs),
          };

          const enqueueSwapOffline = async () => {
            await enqueueOfflineAction({
              id: `off-swap-a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              createdAt: now,
              kind: 'sync_kpm_docs',
              label: `Tukar ${categoryLabel} (${source.nama})`,
              kpmId: source.id,
              documents: safeSourceForRemote.documents,
              auditEntry: sourceAudit,
            });
            await enqueueOfflineAction({
              id: `off-swap-b-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              createdAt: now,
              kind: 'sync_kpm_docs',
              label: `Tukar ${categoryLabel} (${target.nama})`,
              kpmId: target.id,
              documents: safeTargetForRemote.documents,
              auditEntry: targetAudit,
            });
            const q = await getOfflineQueue();
            setOfflineQueueCount(q.length);
          };

          if (!isOnlineRef.current || (typeof navigator !== 'undefined' && !navigator.onLine)) {
            await enqueueSwapOffline();
            setFeedback({
              type: 'success',
              message: isTwoWay
                ? `Mode Offline: ${categoryLabel} ${source.nama} ⇄ ${target.nama} berhasil ditukar & masuk antrean sinkronisasi.`
                : `Mode Offline: ${categoryLabel} berhasil dipindahkan & masuk antrean sinkronisasi.`,
            });
            didSucceed = true;
            return;
          }

          if (supabaseReadyRef.current) {
            try {
              lastLocalSyncAtRef.current = Date.now();
              await upsertKpmRecordsBatchInSupabase({
                records: [safeSourceForRemote, safeTargetForRemote],
                proposals: proposalsRef.current,
                pengelolaList: latestDataRef.current.pengelolaList,
                auditLogs: addedAudits,
                includeDeliveries: false,
              });
              setFeedback({
                type: 'success',
                message: isTwoWay
                  ? `${categoryLabel} ${source.nama} dan ${target.nama} berhasil ditukar.`
                  : hasA
                    ? `${categoryLabel} dari ${source.nama} berhasil dipindahkan ke ${target.nama}.`
                    : `${categoryLabel} dari ${target.nama} berhasil dipindahkan ke ${source.nama}.`,
              });
              didSucceed = true;
              return;
            } catch {
              await enqueueSwapOffline();
              setFeedback({
                type: 'success',
                message:
                  `${categoryLabel} berhasil ditukar di perangkat & diantrekan untuk sinkronisasi server.`,
              });
              didSucceed = true;
              return;
            }
          }

          const nextRecordsSafe = nextRecords.map((r) => {
            if (r.id === source.id) return safeSourceForRemote;
            if (r.id === target.id) return safeTargetForRemote;
            return r;
          });
          await syncOperationalData({ records: nextRecordsSafe }, 'update');
          setFeedback({
            type: 'success',
            message: isTwoWay
              ? `${categoryLabel} ${source.nama} dan ${target.nama} berhasil ditukar.`
              : `${categoryLabel} berhasil dipindahkan.`,
          });
          didSucceed = true;
        })
      );

      return didSucceed;
    },
    [
      currentUser?.email,
      currentUser?.nama,
      enqueueKpmPhotoSyncTask,
      requirePermission,
      syncOperationalData,
    ]
  );

  useEffect(() => {
    let cancelled = false;
    void initPhotoUploadManager().then((jobs) => {
      if (cancelled || jobs.length === 0) return;
      const merged = mergePendingVaultDocsIntoRecords(latestDataRef.current.records, jobs);
      if (merged !== latestDataRef.current.records) {
        latestDataRef.current.records = merged;
        setRecords(merged);
      }
    });

    const unsubscribe = subscribePhotoUploadCompleted(async ({ job, uploadedDoc }) => {
      if (!job.kpmId) return;
      await enqueueKpmPhotoSyncTask(job.kpmId, async () => {
        const target = latestDataRef.current.records.find((r) => r.id === job.kpmId);
        if (!target) return;

        const now = new Date().toISOString();
        const nextDocs = replacePendingJobWithUploadedDoc(target.documents, job, uploadedDoc);
        const autoAtt =
          job.category === 'penerima' ? markAttendanceFromPenerimaPhoto(target.id) : null;
        const updatedRecord: KpmRecord = {
          ...target,
          documents: nextDocs,
          ...(autoAtt ? { attendance: autoAtt.attendance } : {}),
          updatedAt: now,
        };
        const nextRecords = latestDataRef.current.records.map((r) =>
          r.id === target.id ? updatedRecord : r
        );
        latestDataRef.current.records = nextRecords;
        setRecords(nextRecords);
        void saveIdbValue('records', nextRecords);

        const auditEntry: KpmAuditLogEntry = {
          id: `audit-pvault-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          kpmId: target.id,
          action: 'updated',
          actorName: currentUser?.nama ?? 'Petugas Internal',
          actorEmail: currentUser?.email,
          timestamp: now,
          proposal: target.proposal,
          tahun: target.tahun,
          changes: [
            {
              field: job.slotLabel,
              before: job.existingDoc?.fileName || 'Belum ada',
              after: uploadedDoc.fileName,
            },
          ],
        };
        setKpmAuditLogs((prev) => [auditEntry, ...prev]);

        const safeDocsForSync = sanitizeDocumentsForRemoteSync(target.id, nextDocs);

        if (!isOnlineRef.current || (typeof navigator !== 'undefined' && !navigator.onLine)) {
          await enqueueOfflineAction({
            id: `off-pvault-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            createdAt: now,
            kind: 'sync_kpm_docs',
            label: `${job.slotLabel} (${target.nama})`,
            kpmId: target.id,
            documents: safeDocsForSync,
            auditEntry,
          });
          const q = await getOfflineQueue();
          setOfflineQueueCount(q.length);
          return;
        }

        if (supabaseReadyRef.current) {
          try {
            lastLocalSyncAtRef.current = Date.now();
            await updateKpmDocumentsInSupabase(
              { ...updatedRecord, documents: safeDocsForSync },
              proposalsRef.current,
              latestDataRef.current.pengelolaList
            );
            await appendKpmAuditLogsInSupabase([auditEntry], new Set([target.id]));
            return;
          } catch {
            // Simpan metadata Drive ke antrean offline agar pasti tersinkronisasi saat sinyal pulih
            await enqueueOfflineAction({
              id: `off-pvault-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              createdAt: now,
              kind: 'sync_kpm_docs',
              label: `${job.slotLabel} (${target.nama})`,
              kpmId: target.id,
              documents: safeDocsForSync,
              auditEntry,
            });
            const q = await getOfflineQueue();
            setOfflineQueueCount(q.length);
            return;
          }
        }

        const nextRecordsSafe = nextRecords.map((r) =>
          r.id === target.id ? { ...r, documents: safeDocsForSync } : r
        );
        await syncOperationalData({ records: nextRecordsSafe }, 'update');
      });
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [currentUser?.email, currentUser?.nama, enqueueKpmPhotoSyncTask, markAttendanceFromPenerimaPhoto, syncOperationalData]);

  const handleQuickSyncProposalDocuments = async (
    proposalId: string,
    documents: ProposalDocuments,
    checklist: ProposalChecklist
  ) => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) return;
    const target = proposals.find((p) => p.id === proposalId);
    if (!target) return;
    const updatedProposal: ProposalRecord = {
      ...target,
      documents,
      checklist,
      updatedAt: new Date().toISOString(),
    };
    const nextProposals = proposals.map((p) => (p.id === proposalId ? updatedProposal : p));
    setProposals(nextProposals);

    const prevDocs = target.documents || {};
    const nextDocs = documents || {};
    const docsChanged =
      prevDocs !== nextDocs &&
      JSON.stringify(prevDocs) !== JSON.stringify(nextDocs);

    if (supabaseReadyRef.current) {
      try {
        lastLocalSyncAtRef.current = Date.now();
        if (!docsChanged) {
          await updateProposalChecklistInSupabase(
            updatedProposal.id,
            updatedProposal.checklist,
            updatedProposal.documents,
            updatedProposal.updatedAt
          );
        } else {
          await upsertProposalInSupabase(updatedProposal);
        }
        return;
      } catch {
        // Fallback ke full sync
      }
    }
    await syncOperationalData({ proposals: nextProposals }, 'update');
  };

  const handleUpdateKpmStatus = (
    id: string,
    status: ValidationStatus,
    targetProposalId?: string,
    slotHandling: SlotRemovalMode = 'vacate',
    optionsOrReason?:
      | string
      | {
          skipPermissionCheck?: boolean;
          reason?: string;
          targetSlotNumber?: number | null;
          targetItem?: string;
        }
  ) => {
    const options =
      typeof optionsOrReason === 'string'
        ? { reason: optionsOrReason }
        : optionsOrReason;
    const cleanReason = options?.reason?.trim() || '';
    if (
      !options?.skipPermissionCheck &&
      !requirePermission('update', 'mengubah status validasi KPM', { allowOffline: true })
    ) {
      return;
    }
    const target = records.find((r) => r.id === id);
    if (!target) return;
    const sameContainer =
      status === 'accepted'
        ? !targetProposalId || target.proposalId === targetProposalId
        : !target.proposal?.trim();
    if (
      target.validasi === status &&
      sameContainer &&
      !options?.targetSlotNumber &&
      !options?.targetItem
    ) {
      return;
    }

    const currentProp = target.proposal?.trim()
      ? (target.proposalId ? proposals.find((p) => p.id === target.proposalId) : undefined) ??
        proposals.find((p) => p.namaProposal === target.proposal && p.tahun === target.tahun) ??
        proposals.find((p) => p.namaProposal === target.proposal)
      : undefined;
    if (currentProp?.status === 'locked') {
      setFeedback({
        type: 'error',
        message: `Proposal "${currentProp.namaProposal}" berstatus Terkunci.`,
      });
      return;
    }

    let nextProp: ProposalRecord | undefined;
    if (status === 'accepted') {
      nextProp =
        (targetProposalId
          ? proposals.find((p) => !isLegacyDummyProposal(p) && p.id === targetProposalId)
          : undefined) ??
        (target.proposal?.trim()
          ? proposals.find(
              (p) =>
                !isLegacyDummyProposal(p) &&
                p.namaProposal === target.proposal &&
                (!target.tahun || p.tahun === target.tahun)
            ) ??
            proposals.find(
              (p) => !isLegacyDummyProposal(p) && p.namaProposal === target.proposal
            )
          : undefined);
      if (!nextProp) {
        setFeedback({
          type: 'error',
          message: 'KPM berstatus Diterima wajib memilih Proposal aktif (Murni / Perubahan).',
        });
        return;
      }
      if (nextProp.status === 'locked') {
        setFeedback({
          type: 'error',
          message: `Proposal tujuan "${nextProp.namaProposal}" sedang Terkunci.`,
        });
        return;
      }
    }

    const now = new Date().toISOString();
    const dom = resolveKpmDomicile(target, proposals, wilayahList);
    const cleanTargetTahun =
      target.tahun?.trim() && target.tahun.trim().toLowerCase() !== 'tanpa tahun'
        ? target.tahun.trim().slice(0, 10)
        : '';
    const nextProposalId = status === 'accepted' && nextProp ? nextProp.id : null;
    const nextProposalName = status === 'accepted' && nextProp ? nextProp.namaProposal : '';
    const nextTahun =
      status === 'accepted' && nextProp
        ? cleanTargetTahun || nextProp.tahun
        : '';

    const prevSlotNumBeforeMove =
      target.validasi === 'accepted' && Boolean(target.proposal?.trim())
        ? getKpmSlotNumberInProposal(
            target,
            records,
            proposals,
            items,
            wilayahList,
            proposalSlotMapRef.current
          )
        : null;
    const prevPlaceLabel =
      target.proposal
        ? prevSlotNumBeforeMove !== null
          ? `${target.proposal} · No. ${String(prevSlotNumBeforeMove).padStart(2, '0')} · Item ${target.item || '-'}`
          : target.proposal
        : target.validasi === 'rejected'
          ? 'Arsip Berkas Ditolak'
          : 'Database KPM';
    const nextPlaceLabel =
      nextProposalName || (status === 'rejected' ? 'Arsip Berkas Ditolak' : 'Database KPM');

    const nextItemForAccepted =
      status === 'accepted' && options?.targetItem?.trim()
        ? options.targetItem.trim()
        : target.item;
    const isItemChangedOnAccept =
      status === 'accepted' &&
      Boolean(nextItemForAccepted) &&
      (nextItemForAccepted || '').trim().toUpperCase() !== (target.item || '').trim().toUpperCase();

    const auditChanges: KpmAuditLogEntry['changes'] = [
      {
        field: 'Status Validasi',
        before: formatValidationLabel(target.validasi),
        after: formatValidationLabel(status),
      },
    ];
    if (isItemChangedOnAccept) {
      auditChanges.push({
        field: 'Item Bantuan',
        before: target.item || '-',
        after: nextItemForAccepted,
      });
    }
    if (cleanReason) {
      auditChanges.push({
        field: 'Alasan Pengeluaran',
        before: '-',
        after: cleanReason,
      });
    }

    const baseStatusAudit: KpmAuditLogEntry = {
      id: `audit-st-${Date.now()}`,
      kpmId: target.id,
      action: 'status_changed',
      actorName: currentActor.nama,
      actorEmail: currentActor.email,
      timestamp: now,
      proposal: nextPlaceLabel,
      tahun: nextTahun || '',
      changes: auditChanges,
    };

    const addedHist: ProposalKpmHistoryEntry[] = [];
    if (target.proposal?.trim() && target.proposal !== nextProposalName) {
      addedHist.push({
        id: `hist-out-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        tahun: cleanTargetTahun,
        proposalName: target.proposal,
        kpmId: target.id,
        kpmName: target.nama,
        registerCode: target.registerCode,
        action: 'moved_out',
        fromProposal: target.proposal,
        toProposal: nextPlaceLabel,
        actorName: currentActor.nama,
        timestamp: now,
      });
    }
    if (nextProposalName && target.proposal !== nextProposalName) {
      addedHist.push({
        id: `hist-in-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        tahun: nextTahun,
        proposalName: nextProposalName,
        kpmId: target.id,
        kpmName: target.nama,
        registerCode: target.registerCode,
        action: 'moved_in',
        fromProposal: prevPlaceLabel,
        toProposal: nextProposalName,
        actorName: currentActor.nama,
        timestamp: now,
      });
    }

    const mapped = records.map((r) =>
      r.id === id
        ? {
            ...r,
            validasi: status,
            proposalId: nextProposalId,
            proposal: nextProposalName,
            tahun: nextTahun,
            ...(isItemChangedOnAccept
              ? { item: nextItemForAccepted, subItemDeliveries: {} }
              : {}),
            kabKota: dom.kabKota,
            kecamatan: dom.kecamatan,
            kelurahan: dom.kelurahan,
            updatedAt: now,
          }
        : r
    );
    let nextSlotMap = proposalSlotMapRef.current;
    const isLeavingPrevProp =
      target.validasi === 'accepted' &&
      Boolean(target.proposal?.trim()) &&
      (status !== 'accepted' || nextProposalName !== target.proposal || nextTahun !== target.tahun);
    const prevPropKeyForCollapse =
      isLeavingPrevProp && slotHandling === 'collapse'
        ? getProposalSlotKey(target.proposalId, target.proposal, target.tahun, proposals)
        : '';
    const beforeCollapsePrevMerged =
      prevPropKeyForCollapse
        ? buildMergedProposalSlots({
            groupRecords: records.filter(
              (r) =>
                r.validasi === 'accepted' &&
                getProposalSlotKey(r.proposalId, r.proposal, r.tahun, proposals) ===
                  prevPropKeyForCollapse
            ),
            slotState: resolveProposalSlotStateForGroup(
              proposalSlotMapRef.current,
              target.proposalId,
              target.proposal,
              target.tahun,
              proposals
            ).state,
            proposals,
            catalog: items,
            wilayahList,
          })
        : [];
    if (isLeavingPrevProp) {
      nextSlotMap =
        slotHandling === 'collapse'
          ? collapseKpmSlotsInMap(
              nextSlotMap,
              [target],
              records,
              proposals,
              items,
              wilayahList
            )
          : vacateKpmSlotsInMap(
              nextSlotMap,
              [target],
              records,
              proposals,
              items,
              wilayahList
            );
    }
    if (
      status === 'accepted' &&
      nextProp &&
      (target.validasi !== 'accepted' || isLeavingPrevProp || Boolean(options?.targetSlotNumber))
    ) {
      nextSlotMap = assignKpmToProposalSlot(
        nextSlotMap,
        nextProp.id,
        nextProp.namaProposal,
        nextTahun,
        id,
        options?.targetSlotNumber ?? null,
        mapped,
        proposals,
        items,
        wilayahList
      );
    }

    const nextRecords = mergeBastIntoRecords(
      recalculateProposalRegisterCodes(mapped, proposals, items, wilayahList, nextSlotMap),
      kpmBastMapRef.current
    );

    const updatedTargetAfterStatus = nextRecords.find((r) => r.id === id);
    const assignedSlotAfterStatus =
      status === 'accepted' && updatedTargetAfterStatus && nextProp
        ? getKpmSlotNumberInProposal(
            updatedTargetAfterStatus,
            nextRecords,
            proposals,
            items,
            wilayahList,
            nextSlotMap
          )
        : null;
    const resolvedNextPlaceWithSlot =
      status === 'accepted' && nextProposalName
        ? assignedSlotAfterStatus !== null
          ? `${nextProposalName} · No. ${String(assignedSlotAfterStatus).padStart(2, '0')} · Item ${nextItemForAccepted || '-'}`
          : nextProposalName
        : nextPlaceLabel;

    const statusAudit: KpmAuditLogEntry = {
      ...baseStatusAudit,
      changes: [
        baseStatusAudit.changes[0],
        ...(prevPlaceLabel !== resolvedNextPlaceWithSlot
          ? [
              {
                field: 'Penempatan',
                before: prevPlaceLabel,
                after: resolvedNextPlaceWithSlot,
              },
            ]
          : []),
        ...baseStatusAudit.changes.slice(1),
      ],
    };

    const collapseShiftResult =
      beforeCollapsePrevMerged.length > 0 && prevPropKeyForCollapse
        ? buildSlotShiftAuditLogs({
            proposalName: target.proposal,
            tahun: target.tahun || currentProp?.tahun || '',
            beforeMerged: beforeCollapsePrevMerged,
            afterMerged: buildMergedProposalSlots({
              groupRecords: nextRecords.filter(
                (r) =>
                  r.validasi === 'accepted' &&
                  getProposalSlotKey(r.proposalId, r.proposal, r.tahun, proposals) ===
                    prevPropKeyForCollapse
              ),
              slotState: nextSlotMap[prevPropKeyForCollapse],
              proposals,
              catalog: items,
              wilayahList,
            }),
            fieldLabel: 'Nomor Urut di Proposal',
            reasonSuffix: `Pergeseran setelah ${target.nama} dipindahkan`,
            actorName: currentActor.nama,
            actorEmail: currentActor.email,
            timestamp: now,
            excludeKpmIds: new Set([id]),
          })
        : { auditLogs: [] as KpmAuditLogEntry[], shiftedKpmIds: new Set<string>() };

    const addedStatusAuditLogs = [statusAudit, ...collapseShiftResult.auditLogs];
    const nextLogs = [...addedStatusAuditLogs, ...kpmAuditLogs];
    const nextHistory = addedHist.length > 0 ? [...addedHist, ...proposalHistory] : proposalHistory;

    const prevSlotNum = prevSlotNumBeforeMove;

    if (nextSlotMap !== proposalSlotMapRef.current) {
      persistProposalSlotMap(nextSlotMap, nextRecords);
    }
    if (isLeavingPrevProp && (slotHandling === 'vacate' || Boolean(cleanReason))) {
      appendProposalChangeLogs([
        {
          id: `pchg-st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          proposalId: currentProp?.id || target.proposalId || '',
          proposalName: target.proposal,
          tahun: target.tahun || currentProp?.tahun || '',
          slotNumber: prevSlotNum,
          kind: 'kpm_vacated',
          oldKpmId: target.id,
          oldKpmName: target.nama,
          oldNik: target.nikKtp,
          oldItem: target.item,
          oldKelurahan: target.kelurahan,
          reason:
            cleanReason ||
            (status === 'rejected'
              ? 'Dipindahkan ke Arsip Berkas Ditolak'
              : nextProposalName
                ? `Dipindahkan ke ${nextProposalName}`
                : 'Dikembalikan ke Database KPM'),
          source: 'auto',
          actorName: currentActor.nama,
          timestamp: now,
        },
      ]);
    }
    setKpmAuditLogs(nextLogs);
    setProposalHistory(nextHistory);
    setRecords(nextRecords);

    if (!isOnlineRef.current || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      void enqueueOfflineAction({
        id: `off-st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: now,
        kind: 'update_status',
        label: `Status ${target.nama} → ${formatValidationLabel(status)}`,
        kpmId: id,
        status,
        targetProposalId: nextProp?.id,
      }).then(() => getOfflineQueue().then((q) => setOfflineQueueCount(q.length)));
      setFeedback({
        type: 'success',
        message: `Mode Offline: Perubahan status "${target.nama}" masuk antrean sinkronisasi.`,
      });
      return;
    }

    const prevById = new Map(records.map((r) => [r.id, r]));
    const changedRecords = nextRecords.filter(
      (r) =>
        r.id === id ||
        collapseShiftResult.shiftedKpmIds.has(r.id) ||
        prevById.get(r.id)?.registerCode !== r.registerCode
    );

    if (supabaseReadyRef.current) {
      void runSupabaseMutation(
        () =>
          upsertKpmRecordsBatchInSupabase({
            records: changedRecords,
            proposals,
            pengelolaList,
            auditLogs: addedStatusAuditLogs,
            historyEntries: addedHist,
            includeDeliveries: false,
          }),
        'Gagal memperbarui status & penempatan KPM ke Supabase'
      );
    } else {
      void syncOperationalData(
        { records: nextRecords, kpmAuditLogs: nextLogs, proposalHistory: nextHistory },
        'update'
      );
    }
    setFeedback({
      type: 'success',
      message: `Status "${target.nama}" diperbarui ke ${formatValidationLabel(status)} (${resolvedNextPlaceWithSlot}).`,
    });
  };

  const handleToggleSubItem = (
    kpmId: string,
    subItemKey: string,
    subItemName: string,
    nextDelivered: boolean
  ) => {
    if (!requirePermission('update', 'mengubah checklist sub-item KPM', { allowOffline: true })) return;
    const target = records.find((r) => r.id === kpmId);
    if (!target) return;

    const prop =
      proposals.find((p) => p.namaProposal === target.proposal && p.tahun === target.tahun) ??
      proposals.find((p) => p.namaProposal === target.proposal);
    if (prop?.status === 'locked') return;

    const now = new Date().toISOString();
    const prevState = target.subItemDeliveries?.[subItemKey]?.delivered ?? false;
    if (prevState === nextDelivered) return;

    const auditEntry: KpmAuditLogEntry = {
      id: `audit-sub-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      kpmId: target.id,
      action: 'updated',
      actorName: currentActor.nama,
      actorEmail: currentActor.email,
      timestamp: now,
      proposal: target.proposal,
      tahun: target.tahun,
      changes: [
        {
          field: `Sub-Item: ${subItemName}`,
          before: prevState ? 'Sudah diterima' : 'Belum diterima',
          after: nextDelivered ? 'Sudah diterima' : 'Belum diterima',
        },
      ],
    };

    const nextDeliveriesMap = {
      ...(target.subItemDeliveries || {}),
      [subItemKey]: {
        delivered: nextDelivered,
        updatedAt: now,
        updatedBy: currentActor.nama,
      },
    };
    const nextLogs = [auditEntry, ...kpmAuditLogs];
    const nextRecords = records.map((r) =>
      r.id === kpmId
        ? {
            ...r,
            subItemDeliveries: nextDeliveriesMap,
            updatedAt: now,
          }
        : r
    );
    setKpmAuditLogs(nextLogs);
    setRecords(nextRecords);

    if (!isOnlineRef.current || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      void enqueueOfflineAction({
        id: `off-sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: now,
        kind: 'toggle_subitem',
        label: `Checklist ${subItemName} (${target.nama})`,
        kpmId,
        subItemKey,
        subItemName,
        delivered: nextDelivered,
      }).then(() => getOfflineQueue().then((q) => setOfflineQueueCount(q.length)));
      setFeedback({
        type: 'success',
        message: `Mode Offline: Checklist "${subItemName}" masuk antrean sinkronisasi.`,
      });
      return;
    }

    if (supabaseReadyRef.current) {
      void runSupabaseMutation(
        () =>
          upsertKpmSubItemDeliveriesInSupabase({
            kpmId,
            deliveries: nextDeliveriesMap,
            updatedAt: now,
            auditLogs: [auditEntry],
          }),
        'Gagal memperbarui checklist sub-item ke Supabase'
      );
    } else {
      void syncOperationalData({ records: nextRecords, kpmAuditLogs: nextLogs }, 'update');
    }
  };

  const handleToggleKpmAttendance = (kpmId: string, nextPresent: boolean) => {
    if (!requirePermission('update', 'memperbarui kehadiran KPM')) return;
    const target = records.find((r) => r.id === kpmId);
    if (!target) return;

    const prop =
      proposals.find((p) => p.namaProposal === target.proposal && p.tahun === target.tahun) ??
      proposals.find((p) => p.namaProposal === target.proposal);
    if (prop?.status === 'locked') {
      setFeedback({
        type: 'error',
        message: 'Proposal ini terkunci. Kehadiran KPM tidak dapat diubah.',
      });
      return;
    }

    const prevPresent = Boolean(target.attendance?.present);
    if (prevPresent === nextPresent) return;

    const now = new Date().toISOString();
    const nextAttendance: KpmAttendanceInfo = {
      present: nextPresent,
      updatedAt: now,
      updatedBy: currentActor.nama,
      source: 'manual',
    };

    const auditEntry: KpmAuditLogEntry = {
      id: `audit-att-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      kpmId: target.id,
      action: 'updated',
      actorName: currentActor.nama,
      actorEmail: currentActor.email,
      timestamp: now,
      proposal: target.proposal,
      tahun: target.tahun,
      changes: [
        {
          field: 'Kehadiran (Absensi)',
          before: prevPresent ? 'Hadir' : 'Belum hadir',
          after: nextPresent ? 'Hadir' : 'Belum hadir',
        },
      ],
    };

    const nextAttendanceMap: Record<string, KpmAttendanceInfo> = {
      ...kpmAttendanceMapRef.current,
      [kpmId]: nextAttendance,
    };
    kpmAttendanceMapRef.current = nextAttendanceMap;
    setKpmAttendanceMap(nextAttendanceMap);

    const nextLogs = [auditEntry, ...kpmAuditLogs];
    const nextRecords = latestDataRef.current.records.map((r) =>
      r.id === kpmId
        ? {
            ...r,
            attendance: nextAttendance,
            updatedAt: now,
          }
        : r
    );
    latestDataRef.current.records = nextRecords;
    setKpmAuditLogs(nextLogs);
    setRecords(nextRecords);
    void saveIdbValue('records', nextRecords);

    void saveAppStateSlice('masdeta_kpm_attendance_v1', nextAttendanceMap);

    if (supabaseReadyRef.current) {
      void runSupabaseMutation(
        () => appendKpmAuditLogsInSupabase([auditEntry]),
        'Gagal menyimpan log kehadiran KPM ke Supabase'
      );
    } else {
      void syncOperationalData({ records: nextRecords, kpmAuditLogs: nextLogs }, 'update');
    }
  };

  const handleUpdateAttendanceRepresentative = (
    kpmId: string,
    representativeName: string,
    representativeRelation: string
  ) => {
    if (!requirePermission('update', 'memperbarui catatan perwakilan KPM', { allowOffline: true })) return;
    const target = latestDataRef.current.records.find((r) => r.id === kpmId);
    if (!target) return;

    const prop =
      proposalsRef.current.find((p) => p.namaProposal === target.proposal && p.tahun === target.tahun) ??
      proposalsRef.current.find((p) => p.namaProposal === target.proposal);
    if (prop?.status === 'locked') {
      setFeedback({
        type: 'error',
        message: 'Proposal ini terkunci. Catatan perwakilan KPM tidak dapat diubah.',
      });
      return;
    }

    const cleanName = representativeName.trim();
    const cleanRelation = representativeRelation.trim();
    const prevAtt = kpmAttendanceMapRef.current[kpmId] ?? target.attendance;
    const prevSummary = prevAtt?.representativeName
      ? `${prevAtt.representativeName}${prevAtt.representativeRelation ? ` (${prevAtt.representativeRelation})` : ''}`
      : 'Tidak diwakilkan';
    const nextSummary = cleanName
      ? `${cleanName}${cleanRelation ? ` (${cleanRelation})` : ''}`
      : 'Tidak diwakilkan';

    const now = new Date().toISOString();
    const nextAttendance: KpmAttendanceInfo = {
      present: true,
      updatedAt: now,
      updatedBy: currentActor.nama,
      source: prevAtt?.source ?? 'manual',
      representativeName: cleanName || undefined,
      representativeRelation: cleanName && cleanRelation ? cleanRelation : undefined,
    };

    const auditEntry: KpmAuditLogEntry = {
      id: `audit-rep-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      kpmId: target.id,
      action: 'updated',
      actorName: currentActor.nama,
      actorEmail: currentActor.email,
      timestamp: now,
      proposal: target.proposal,
      tahun: target.tahun,
      changes: [
        {
          field: 'Perwakilan Pengambilan',
          before: prevSummary,
          after: nextSummary,
        },
      ],
    };

    const nextAttendanceMap: Record<string, KpmAttendanceInfo> = {
      ...kpmAttendanceMapRef.current,
      [kpmId]: nextAttendance,
    };
    kpmAttendanceMapRef.current = nextAttendanceMap;
    setKpmAttendanceMap(nextAttendanceMap);

    const nextLogs = [auditEntry, ...kpmAuditLogs];
    const nextRecords = latestDataRef.current.records.map((r) =>
      r.id === kpmId
        ? {
            ...r,
            attendance: nextAttendance,
            updatedAt: now,
          }
        : r
    );
    latestDataRef.current.records = nextRecords;
    setKpmAuditLogs(nextLogs);
    setRecords(nextRecords);
    void saveIdbValue('records', nextRecords);
    void saveAppStateSlice('masdeta_kpm_attendance_v1', nextAttendanceMap);

    if (supabaseReadyRef.current) {
      void runSupabaseMutation(
        () => appendKpmAuditLogsInSupabase([auditEntry]),
        'Gagal menyimpan catatan perwakilan KPM ke Supabase'
      );
    } else {
      void syncOperationalData({ records: nextRecords, kpmAuditLogs: nextLogs }, 'update');
    }

    setFeedback({
      type: 'success',
      message: cleanName
        ? `Perwakilan pengambilan dicatat: ${nextSummary}.`
        : 'Catatan perwakilan pengambilan dihapus.',
    });
  };

  const handleMarkAllSubItemsDelivered = (
    kpmId: string,
    subItems: { key: string; name: string }[]
  ) => {
    if (!requirePermission('update', 'menandai semua sub-item diterima')) return;
    const target = records.find((r) => r.id === kpmId);
    if (!target) return;

    const prop =
      proposals.find((p) => p.namaProposal === target.proposal && p.tahun === target.tahun) ??
      proposals.find((p) => p.namaProposal === target.proposal);
    if (prop?.status === 'locked') return;

    const now = new Date().toISOString();
    const existing = target.subItemDeliveries || {};
    const changedSubs = subItems.filter((s) => !(existing[s.key]?.delivered ?? false));
    if (changedSubs.length === 0) return;

    const nextDeliveries = { ...existing };
    for (const s of subItems) {
      nextDeliveries[s.key] = {
        delivered: true,
        updatedAt: now,
        updatedBy: currentActor.nama,
      };
    }

    const auditEntry: KpmAuditLogEntry = {
      id: `audit-suball-${Date.now()}`,
      kpmId: target.id,
      action: 'updated',
      actorName: currentActor.nama,
      actorEmail: currentActor.email,
      timestamp: now,
      proposal: target.proposal,
      tahun: target.tahun,
      changes: changedSubs.map((s) => ({
        field: `Sub-Item: ${s.name}`,
        before: 'Belum diterima',
        after: 'Sudah diterima',
      })),
    };

    const nextLogs = [auditEntry, ...kpmAuditLogs];
    const nextRecords = records.map((r) =>
      r.id === kpmId
        ? {
            ...r,
            subItemDeliveries: nextDeliveries,
            updatedAt: now,
          }
        : r
    );
    setKpmAuditLogs(nextLogs);
    setRecords(nextRecords);
    if (supabaseReadyRef.current) {
      void runSupabaseMutation(
        () =>
          upsertKpmSubItemDeliveriesInSupabase({
            kpmId,
            deliveries: nextDeliveries,
            updatedAt: now,
            auditLogs: [auditEntry],
          }),
        'Gagal memperbarui sub-item KPM ke Supabase'
      );
    } else {
      void syncOperationalData({ records: nextRecords, kpmAuditLogs: nextLogs }, 'update');
    }
  };

  const handleFlushOfflineQueue = useCallback(async () => {
    if (!isOnlineRef.current || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    if (isFlushingQueueRef.current) return;

    const queue = await getOfflineQueue();
    if (queue.length === 0) {
      setOfflineQueueCount(0);
      return;
    }

    isFlushingQueueRef.current = true;
    try {
      // Gunakan snapshot lokal terakhir tanpa refetch massal seluruh database sebelum flush
      const baseSnapshot = latestDataRef.current;

      const prevRecordById = new Map(baseSnapshot.records.map((r) => [r.id, r]));
      let workRecords = [...baseSnapshot.records];
      let workAuditLogs = [...baseSnapshot.kpmAuditLogs];
      const workHistory = [...baseSnapshot.proposalHistory];
      const workProposals = baseSnapshot.proposals;
      const workItems = baseSnapshot.items;
      const workWilayah = baseSnapshot.wilayahList;
      const workPengelola = baseSnapshot.pengelolaList;
      const actor = {
        nama: currentUser?.nama ?? 'Petugas Internal',
        email: currentUser?.email,
      };

      const touchedRecordIds = new Set<string>();
      const addedAuditLogs: KpmAuditLogEntry[] = [];
      let processedCount = 0;
      const processedIds: string[] = [];

      for (const act of queue) {
        try {
          if (act.kind === 'save_kpm') {
            if (act.editingRecordId) {
              const prev = workRecords.find((r) => r.id === act.editingRecordId);
              if (prev) {
                workRecords = workRecords.map((r) =>
                  r.id === act.editingRecordId
                    ? {
                        ...r,
                        ...act.values,
                        validasi: act.values.validasi || r.validasi,
                        updatedAt: act.createdAt,
                      }
                    : r
                );
                touchedRecordIds.add(act.editingRecordId);
              }
            } else {
              const targetId =
                act.clientRecordId ||
                `kpm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
              const dupById = workRecords.some((r) => r.id === targetId);
              const dupByNik =
                act.values.nikKtp &&
                workRecords.some((r) => r.nikKtp === act.values.nikKtp && r.nama === act.values.nama);
              if (!dupById && !dupByNik) {
                const isAcceptedOffline =
                  (act.values.validasi || 'pending') === 'accepted' &&
                  Boolean(act.values.proposal?.trim());
                const newRec: KpmRecord = {
                  id: targetId,
                  registerCode: isAcceptedOffline
                    ? generateRegisterCode(
                        act.values.tahun,
                        act.values.item,
                        workRecords.filter(
                          (r) =>
                            r.validasi === 'accepted' &&
                            r.proposal === act.values.proposal &&
                            r.tahun === act.values.tahun
                        ).length
                      )
                    : '',
                  ...act.values,
                  validasi: act.values.validasi || 'pending',
                  createdAt: act.createdAt,
                  updatedAt: act.createdAt,
                };
                workRecords = [newRec, ...workRecords];
                touchedRecordIds.add(targetId);
              } else if (dupById) {
                touchedRecordIds.add(targetId);
              }
            }
            processedIds.push(act.id);
            processedCount++;
          } else if (act.kind === 'update_status') {
            const target = workRecords.find((r) => r.id === act.kpmId);
            if (target && target.validasi !== act.status) {
              const targetProp =
                act.status === 'accepted'
                  ? (act.targetProposalId
                      ? workProposals.find((p) => !isLegacyDummyProposal(p) && p.id === act.targetProposalId)
                      : undefined) ??
                    (target.proposal
                      ? workProposals.find(
                          (p) => !isLegacyDummyProposal(p) && p.namaProposal === target.proposal
                        )
                      : undefined)
                  : undefined;
              const resolvedStatus: ValidationStatus =
                act.status === 'accepted' && !targetProp ? 'pending' : act.status;
              const dom = resolveKpmDomicile(target, workProposals, workWilayah);
              const nextPropName = resolvedStatus === 'accepted' && targetProp ? targetProp.namaProposal : '';
              const nextPropId = resolvedStatus === 'accepted' && targetProp ? targetProp.id : null;
              const nextTahun =
                resolvedStatus === 'accepted' && targetProp
                  ? target.tahun || targetProp.tahun || ''
                  : '';

              const auditEntry: KpmAuditLogEntry = {
                id: `audit-off-st-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                kpmId: target.id,
                action: 'status_changed',
                actorName: actor.nama,
                actorEmail: actor.email,
                timestamp: act.createdAt,
                proposal: nextPropName || (resolvedStatus === 'rejected' ? 'Arsip Berkas Ditolak' : 'Database KPM'),
                tahun: nextTahun,
                changes: [
                  {
                    field: 'Status Validasi',
                    before: formatValidationLabel(target.validasi),
                    after: formatValidationLabel(resolvedStatus),
                  },
                ],
              };
              workAuditLogs = [auditEntry, ...workAuditLogs];
              addedAuditLogs.push(auditEntry);
              workRecords = workRecords.map((r) =>
                r.id === act.kpmId
                  ? {
                      ...r,
                      validasi: resolvedStatus,
                      proposalId: nextPropId,
                      proposal: nextPropName,
                      tahun: nextTahun,
                      kabKota: dom.kabKota,
                      kecamatan: dom.kecamatan,
                      kelurahan: dom.kelurahan,
                      updatedAt: act.createdAt,
                    }
                  : r
              );
              touchedRecordIds.add(act.kpmId);
            }
            processedIds.push(act.id);
            processedCount++;
          } else if (act.kind === 'toggle_subitem') {
            const target = workRecords.find((r) => r.id === act.kpmId);
            if (target) {
              workRecords = workRecords.map((r) =>
                r.id === act.kpmId
                  ? {
                      ...r,
                      subItemDeliveries: {
                        ...(r.subItemDeliveries || {}),
                        [act.subItemKey]: {
                          delivered: act.delivered,
                          updatedAt: act.createdAt,
                          updatedBy: actor.nama,
                        },
                      },
                      updatedAt: act.createdAt,
                    }
                  : r
              );
              touchedRecordIds.add(act.kpmId);
            }
            processedIds.push(act.id);
            processedCount++;
          } else if (act.kind === 'upload_doc') {
            const target = workRecords.find((r) => r.id === act.kpmId);
            if (target) {
              const fileObj = new File([act.fileBlob], act.fileName, { type: act.mimeType });
              const uploaded = await uploadImageDocumentToDrive(fileObj);
              const docs = { ...target.documents };
              if (act.category === 'rumah') {
                docs.rumah = [...(docs.rumah || []), uploaded];
              } else if (act.category === 'lainnya') {
                docs.lainnya = [...(docs.lainnya || []), uploaded];
              } else {
                docs[act.category] = uploaded;
              }
              const autoAtt =
                act.category === 'penerima'
                  ? markAttendanceFromPenerimaPhoto(act.kpmId, {
                      proposalName: target.proposal,
                      tahun: target.tahun,
                      syncRemoteAudit: false,
                    })
                  : null;
              if (autoAtt?.auditEntry) {
                workAuditLogs = [autoAtt.auditEntry, ...workAuditLogs];
                addedAuditLogs.push(autoAtt.auditEntry);
              }
              workRecords = workRecords.map((r) =>
                r.id === act.kpmId
                  ? {
                      ...r,
                      documents: docs,
                      ...(autoAtt ? { attendance: autoAtt.attendance } : {}),
                      updatedAt: act.createdAt,
                    }
                  : r
              );
              touchedRecordIds.add(act.kpmId);
            }
            processedIds.push(act.id);
            processedCount++;
          } else if (act.kind === 'sync_kpm_docs') {
            const target = workRecords.find((r) => r.id === act.kpmId);
            if (target) {
              const safeDocs = sanitizeDocumentsForRemoteSync(act.kpmId, act.documents);
              const addedPenerima =
                hasRenderableMedia(safeDocs.penerima) &&
                safeDocs.penerima?.id !== target.documents?.penerima?.id;
              const autoAtt = addedPenerima
                ? markAttendanceFromPenerimaPhoto(act.kpmId, {
                    proposalName: target.proposal,
                    tahun: target.tahun,
                    syncRemoteAudit: false,
                  })
                : null;
              if (autoAtt?.auditEntry) {
                workAuditLogs = [autoAtt.auditEntry, ...workAuditLogs];
                addedAuditLogs.push(autoAtt.auditEntry);
              }
              workRecords = workRecords.map((r) =>
                r.id === act.kpmId
                  ? {
                      ...r,
                      documents: safeDocs,
                      ...(autoAtt ? { attendance: autoAtt.attendance } : {}),
                      updatedAt: act.createdAt,
                    }
                  : r
              );
              if (act.auditEntry) {
                workAuditLogs = [act.auditEntry, ...workAuditLogs];
                addedAuditLogs.push(act.auditEntry);
              }
              touchedRecordIds.add(act.kpmId);
            }
            processedIds.push(act.id);
            processedCount++;
          }
        } catch {
          // Biarkan aksi tetap di antrean jika satu langkah gagal
        }
      }

      workRecords = recalculateProposalRegisterCodes(
        workRecords,
        workProposals,
        workItems,
        workWilayah,
        proposalSlotMapRef.current
      );

      if (processedIds.length > 0) {
        const changedRecords = workRecords.filter(
          (r) =>
            touchedRecordIds.has(r.id) ||
            !prevRecordById.has(r.id) ||
            prevRecordById.get(r.id)?.registerCode !== r.registerCode
        );

        const ok = supabaseReadyRef.current
          ? await runSupabaseMutation(
              () =>
                upsertKpmRecordsBatchInSupabase({
                  records: changedRecords,
                  proposals: workProposals,
                  pengelolaList: workPengelola,
                  auditLogs: addedAuditLogs,
                  includeDeliveries: true,
                }),
              'Gagal menyinkronkan antrean offline ke Supabase'
            )
          : await syncOperationalData(
              {
                records: workRecords,
                kpmAuditLogs: workAuditLogs,
                proposalHistory: workHistory,
              },
              'update'
            );
        if (ok) {
          for (const id of processedIds) {
            await removeOfflineAction(id);
          }
          applyRemoteOperationalState({
            ...baseSnapshot,
            records: workRecords,
            kpmAuditLogs: workAuditLogs,
            proposalHistory: workHistory,
          });
          const remaining = await getOfflineQueue();
          setOfflineQueueCount(remaining.length);
          setFeedback({
            type: 'success',
            message: `Sinkronisasi offline selesai: ${processedCount} perubahan berhasil diunggah ke server.`,
          });
        }
      }
    } finally {
      isFlushingQueueRef.current = false;
    }
  }, [currentUser, applyRemoteOperationalState, runSupabaseMutation, syncOperationalData, markAttendanceFromPenerimaPhoto]);

  useEffect(() => {
    const onOnline = () => {
      void handleFlushOfflineQueue();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [handleFlushOfflineQueue]);

  useEffect(() => {
    if (isOnline && offlineQueueCount > 0 && authReady && currentUser) {
      void handleFlushOfflineQueue();
    }
  }, [isOnline, offlineQueueCount, authReady, currentUser, handleFlushOfflineQueue]);

  const handleBulkUpdateKpms = async (
    ids: string[],
    patch: {
      validasi?: ValidationStatus;
      targetProposalId?: string;
      targetSlotNumber?: number | null;
      dtsen?: string;
      item?: string;
      markAllSubItems?: boolean;
    }
  ) => {
    if (!requirePermission('update', 'mengubah data KPM secara massal')) return;
    if (ids.length === 0) return;

    const targetProposalForBulk = patch.targetProposalId
      ? proposals.find((p) => !isLegacyDummyProposal(p) && p.id === patch.targetProposalId)
      : undefined;

    if (targetProposalForBulk?.status === 'locked') {
      setFeedback({
        type: 'error',
        message: `Proposal tujuan "${targetProposalForBulk.namaProposal}" berstatus Terkunci.`,
      });
      return;
    }

    const idSet = new Set(ids);
    const now = new Date().toISOString();
    const newLogs: KpmAuditLogEntry[] = [];
    const newHistEntries: ProposalKpmHistoryEntry[] = [];
    let updatedCount = 0;

    const mapped = records.map((rec, idx) => {
      if (!idSet.has(rec.id)) return rec;
      const prop = rec.proposal?.trim()
        ? (rec.proposalId ? proposals.find((p) => p.id === rec.proposalId) : undefined) ??
          proposals.find((p) => p.namaProposal === rec.proposal && p.tahun === rec.tahun) ??
          proposals.find((p) => p.namaProposal === rec.proposal)
        : undefined;
      if (prop?.status === 'locked') return rec;

      const changes: KpmAuditLogEntry['changes'] = [];
      let nextRec = { ...rec };

      if (patch.validasi) {
        const dom = resolveKpmDomicile(rec, proposals, wilayahList);
        if (patch.validasi === 'accepted') {
          const resolvedProp =
            targetProposalForBulk ??
            (prop && !isLegacyDummyProposal(prop) ? prop : undefined);
          if (!resolvedProp) {
            return rec;
          }
          const statusChanged = rec.validasi !== 'accepted';
          const propChanged = rec.proposal !== resolvedProp.namaProposal || rec.proposalId !== resolvedProp.id;
          if (statusChanged) {
            changes.push({
              field: 'Status Validasi (Massal)',
              before: formatValidationLabel(rec.validasi),
              after: 'Diterima',
            });
          }
          if (propChanged) {
            const prevPlace =
              rec.proposal ||
              (rec.validasi === 'rejected' ? 'Arsip Berkas Ditolak' : 'Database KPM');
            changes.push({
              field: 'Penempatan (Massal)',
              before: prevPlace,
              after: resolvedProp.namaProposal,
            });
            if (rec.proposal?.trim()) {
              newHistEntries.push({
                id: `hist-bout-${Date.now()}-${idx}`,
                tahun: rec.tahun,
                proposalName: rec.proposal,
                kpmId: rec.id,
                kpmName: rec.nama,
                registerCode: rec.registerCode,
                action: 'moved_out',
                fromProposal: rec.proposal,
                toProposal: resolvedProp.namaProposal,
                actorName: currentActor.nama,
                timestamp: now,
              });
            }
            const cleanRecTahun =
              rec.tahun?.trim() && rec.tahun.trim().toLowerCase() !== 'tanpa tahun'
                ? rec.tahun.trim().slice(0, 10)
                : '';
            newHistEntries.push({
              id: `hist-bin-${Date.now()}-${idx}`,
              tahun: cleanRecTahun || resolvedProp.tahun,
              proposalName: resolvedProp.namaProposal,
              kpmId: rec.id,
              kpmName: rec.nama,
              registerCode: rec.registerCode,
              action: 'moved_in',
              fromProposal: prevPlace,
              toProposal: resolvedProp.namaProposal,
              actorName: currentActor.nama,
              timestamp: now,
            });
          }
          const cleanRecTahun =
            rec.tahun?.trim() && rec.tahun.trim().toLowerCase() !== 'tanpa tahun'
              ? rec.tahun.trim().slice(0, 10)
              : '';
          nextRec = {
            ...nextRec,
            validasi: 'accepted',
            proposalId: resolvedProp.id,
            proposal: resolvedProp.namaProposal,
            tahun: cleanRecTahun || resolvedProp.tahun,
            kabKota: dom.kabKota,
            kecamatan: dom.kecamatan,
            kelurahan: dom.kelurahan,
          };
        } else {
          const nextPlace =
            patch.validasi === 'rejected' ? 'Arsip Berkas Ditolak' : 'Database KPM';
          if (rec.validasi !== patch.validasi) {
            changes.push({
              field: 'Status Validasi (Massal)',
              before: formatValidationLabel(rec.validasi),
              after: formatValidationLabel(patch.validasi),
            });
          }
          if (rec.proposal?.trim()) {
            changes.push({
              field: 'Penempatan (Massal)',
              before: rec.proposal,
              after: nextPlace,
            });
            newHistEntries.push({
              id: `hist-bdetach-${Date.now()}-${idx}`,
              tahun: rec.tahun,
              proposalName: rec.proposal,
              kpmId: rec.id,
              kpmName: rec.nama,
              registerCode: rec.registerCode,
              action: 'moved_out',
              fromProposal: rec.proposal,
              toProposal: nextPlace,
              actorName: currentActor.nama,
              timestamp: now,
            });
          }
          nextRec = {
            ...nextRec,
            validasi: patch.validasi,
            tahun: '',
            proposalId: null,
            proposal: '',
            kabKota: dom.kabKota,
            kecamatan: dom.kecamatan,
            kelurahan: dom.kelurahan,
          };
        }
      }

      if (patch.dtsen !== undefined && patch.dtsen !== rec.dtsen) {
        changes.push({
          field: 'Klasifikasi DTSEN (Massal)',
          before: rec.dtsen || '-',
          after: patch.dtsen || '-',
        });
        nextRec.dtsen = patch.dtsen;
      }
      if (patch.item && patch.item !== rec.item) {
        changes.push({
          field: 'Item Bantuan (Massal)',
          before: rec.item || '-',
          after: patch.item,
        });
        nextRec.item = patch.item;
        nextRec.subItemDeliveries = {};
      }
      if (patch.markAllSubItems) {
        const pkg = resolvePackageForKpm(items, rec.tahun, patch.item || rec.item);
        const subNames = pkg?.subItems || [];
        if (subNames.length > 0) {
          const nextDeliveries = { ...(rec.subItemDeliveries || {}) };
          let subChanged = 0;
          for (const subName of subNames) {
            const key = normalizeSubItemKey(subName);
            if (!nextDeliveries[key]?.delivered) {
              nextDeliveries[key] = {
                delivered: true,
                updatedAt: now,
                updatedBy: currentActor.nama,
              };
              subChanged++;
            }
          }
          if (subChanged > 0) {
            changes.push({
              field: 'Sub-Item Diterima (Massal)',
              before: `${subNames.length - subChanged}/${subNames.length}`,
              after: `${subNames.length}/${subNames.length}`,
            });
            nextRec.subItemDeliveries = nextDeliveries;
          }
        }
      }

      if (changes.length === 0) return rec;
      updatedCount++;
      nextRec.updatedAt = now;
      newLogs.push({
        id: `audit-bulk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kpmId: rec.id,
        action: patch.validasi ? 'status_changed' : 'updated',
        actorName: currentActor.nama,
        actorEmail: currentActor.email,
        timestamp: now,
        proposal:
          nextRec.proposal ||
          (nextRec.validasi === 'rejected' ? 'Arsip Berkas Ditolak' : 'Database KPM'),
        tahun: nextRec.tahun || '',
        changes,
      });
      return nextRec;
    });

    if (updatedCount === 0) {
      setFeedback({
        type: 'error',
        message: 'Tidak ada KPM yang berubah (proposal terkunci atau nilai sudah sama).',
      });
      return;
    }

    let nextSlotMap = proposalSlotMapRef.current;
    if (patch.validasi) {
      const updatedIdSet = new Set(newLogs.map((l) => l.kpmId));
      const vacatedTargets = records.filter((oldRec) => {
        if (!updatedIdSet.has(oldRec.id)) return false;
        if (oldRec.validasi !== 'accepted' || !oldRec.proposal?.trim()) return false;
        const newRec = mapped.find((m) => m.id === oldRec.id);
        return (
          !newRec ||
          newRec.validasi !== 'accepted' ||
          newRec.proposal !== oldRec.proposal ||
          newRec.tahun !== oldRec.tahun
        );
      });
      if (vacatedTargets.length > 0) {
        nextSlotMap = vacateKpmSlotsInMap(
          nextSlotMap,
          vacatedTargets,
          records,
          proposals,
          items,
          wilayahList
        );
      }
      const enteredTargets = mapped.filter((newRec) => {
        if (!updatedIdSet.has(newRec.id)) return false;
        if (newRec.validasi !== 'accepted' || !newRec.proposal?.trim()) return false;
        const oldRec = records.find((r) => r.id === newRec.id);
        return (
          !oldRec ||
          oldRec.validasi !== 'accepted' ||
          oldRec.proposal !== newRec.proposal ||
          oldRec.tahun !== newRec.tahun
        );
      });
      for (const entered of enteredTargets) {
        const explicitSlot =
          enteredTargets.length === 1 && patch.targetSlotNumber ? patch.targetSlotNumber : null;
        nextSlotMap = assignKpmToProposalSlot(
          nextSlotMap,
          entered.proposalId,
          entered.proposal,
          entered.tahun,
          entered.id,
          explicitSlot,
          mapped,
          proposals,
          items,
          wilayahList
        );
      }
    }

    const nextRecords =
      patch.item || patch.validasi
        ? mergeBastIntoRecords(
            recalculateProposalRegisterCodes(mapped, proposals, items, wilayahList, nextSlotMap),
            kpmBastMapRef.current
          )
        : mapped;
    const nextLogs = [...newLogs, ...kpmAuditLogs];
    const nextHistory =
      newHistEntries.length > 0 ? [...newHistEntries, ...proposalHistory] : proposalHistory;

    const prevById = new Map(records.map((r) => [r.id, r]));
    const changedIdSet = new Set(newLogs.map((l) => l.kpmId));
    const changedRecords = nextRecords.filter(
      (r) => changedIdSet.has(r.id) || prevById.get(r.id)?.registerCode !== r.registerCode
    );

    if (nextSlotMap !== proposalSlotMapRef.current) {
      persistProposalSlotMap(nextSlotMap, nextRecords, proposals);
    }
    setRecords(nextRecords);
    setKpmAuditLogs(nextLogs);
    setProposalHistory(nextHistory);
    const ok = supabaseReadyRef.current
      ? await runSupabaseMutation(
          () =>
            upsertKpmRecordsBatchInSupabase({
              records: changedRecords,
              proposals,
              pengelolaList,
              auditLogs: newLogs,
              historyEntries: newHistEntries,
              includeDeliveries: Boolean(patch.markAllSubItems),
            }),
          'Gagal memperbarui data massal ke Supabase'
        )
      : await syncOperationalData(
          { records: nextRecords, kpmAuditLogs: nextLogs, proposalHistory: nextHistory },
          'update'
        );
    if (ok) {
      let successMsg = `${updatedCount} KPM berhasil diperbarui secara massal.`;
      if (ids.length === 1 && patch.validasi === 'accepted' && targetProposalForBulk) {
        const placedRec = nextRecords.find((r) => r.id === ids[0]);
        const placedSlot = placedRec
          ? getKpmSlotNumberInProposal(
              placedRec,
              nextRecords,
              proposals,
              items,
              wilayahList,
              nextSlotMap
            )
          : null;
        if (placedRec && placedSlot !== null) {
          successMsg = `${placedRec.nama} ditempatkan di No. ${String(placedSlot).padStart(2, '0')} · Item ${placedRec.item || '-'} (${targetProposalForBulk.namaProposal}).`;
        }
      }
      setFeedback({
        type: 'success',
        message: successMsg,
      });
    }
  };

  const handleBulkRecoverToDatabase = async (kpmIds: string[]) => {
    await handleBulkUpdateKpms(kpmIds, { validasi: 'pending' });
  };

  const handleBulkRejectToArsip = async (kpmIds: string[]) => {
    await handleBulkUpdateKpms(kpmIds, { validasi: 'rejected' });
  };

  const handleBulkAssignToProposal = async (
    kpmIds: string[],
    targetProposal: ProposalRecord,
    slotPlacement?: { targetSlotNumber?: number | null; targetItem?: string }
  ) => {
    await handleBulkUpdateKpms(kpmIds, {
      validasi: 'accepted',
      targetProposalId: targetProposal.id,
      ...(slotPlacement?.targetSlotNumber
        ? { targetSlotNumber: slotPlacement.targetSlotNumber }
        : {}),
      ...(slotPlacement?.targetItem ? { item: slotPlacement.targetItem } : {}),
    });
  };

  const handleBulkPermanentDeleteKpms = async (kpmIds: string[]) => {
    if (!requirePermission('delete', 'menghapus data KPM secara permanen')) return;
    if (kpmIds.length === 0) return;

    const idSet = new Set(kpmIds);
    const deletableTargets = records.filter((rec) => {
      if (!idSet.has(rec.id)) return false;
      if (rec.proposal?.trim()) {
        const prop =
          (rec.proposalId ? proposals.find((p) => p.id === rec.proposalId) : undefined) ??
          proposals.find((p) => p.namaProposal === rec.proposal && p.tahun === rec.tahun) ??
          proposals.find((p) => p.namaProposal === rec.proposal);
        if (prop?.status === 'locked') return false;
      }
      return true;
    });

    if (deletableTargets.length === 0) {
      setFeedback({
        type: 'error',
        message: 'Tidak ada KPM yang dapat dihapus permanen.',
      });
      return;
    }

    const deleteSet = new Set(deletableTargets.map((r) => r.id));
    const now = new Date().toISOString();
    const removedHistory: ProposalKpmHistoryEntry[] = deletableTargets
      .filter((t) => Boolean(t.proposal?.trim()))
      .map((t, idx) => ({
        id: `hist-pdel-${Date.now()}-${idx}`,
        tahun: t.tahun,
        proposalName: t.proposal,
        kpmId: t.id,
        kpmName: t.nama,
        registerCode: t.registerCode,
        action: 'removed',
        fromProposal: t.proposal,
        actorName: currentActor.nama,
        timestamp: now,
      }));

    const nextSlotMap = vacateKpmSlotsInMap(
      proposalSlotMapRef.current,
      deletableTargets,
      records,
      proposals,
      items,
      wilayahList
    );

    const remainingRecords = recalculateProposalRegisterCodes(
      records.filter((r) => !deleteSet.has(r.id)),
      proposals,
      items,
      wilayahList,
      nextSlotMap
    );
    const nextRecords = mergeBastIntoRecords(remainingRecords, kpmBastMapRef.current);
    const nextLogs = kpmAuditLogs.filter((l) => !deleteSet.has(l.kpmId));
    const nextHistory =
      removedHistory.length > 0 ? [...removedHistory, ...proposalHistory] : proposalHistory;

    const prevById = new Map(records.map((r) => [r.id, r]));
    const updatedShiftRecords = nextRecords.filter(
      (r) => prevById.get(r.id)?.registerCode !== r.registerCode
    );

    const ok = supabaseReadyRef.current
      ? await runSupabaseMutation(
          () =>
            deleteKpmsBatchInSupabase({
              kpmIds: deletableTargets.map((t) => t.id),
              updatedRecords: updatedShiftRecords,
              proposals,
              pengelolaList,
              historyEntries: removedHistory,
            }),
          'Gagal menghapus KPM permanen dari Supabase'
        )
      : await syncOperationalData(
          {
            records: nextRecords,
            kpmAuditLogs: nextLogs,
            proposalHistory: nextHistory,
          },
          'delete'
        );
    if (!ok) return;

    const docsToDelete: KpmDocumentFile[] = [];
    for (const target of deletableTargets) {
      const docSet = target.documents;
      if (docSet.ktp) docsToDelete.push(docSet.ktp);
      if (docSet.kk) docsToDelete.push(docSet.kk);
      if (docSet.penerima) docsToDelete.push(docSet.penerima);
      if (docSet.survey) docsToDelete.push(docSet.survey);
      (docSet.rumah || []).forEach((x) => docsToDelete.push(x));
      (docSet.lainnya || []).forEach((x) => docsToDelete.push(x));
      if (target.bast?.signatureDoc) {
        docsToDelete.push(target.bast.signatureDoc);
      }
    }
    if (docsToDelete.length > 0) {
      void Promise.allSettled(docsToDelete.map((doc) => removeDocumentFromDrive(doc)));
    }

    if (nextSlotMap !== proposalSlotMapRef.current) {
      persistProposalSlotMap(nextSlotMap, nextRecords, proposals);
    }
    setRecords(nextRecords);
    setKpmAuditLogs(nextLogs);
    setProposalHistory(nextHistory);
    if (activeKpmId && deleteSet.has(activeKpmId)) {
      setActiveKpmId(null);
      setSubView('none');
    }
    setFeedback({
      type: 'success',
      message: `${deletableTargets.length} data KPM berhasil dihapus permanen beserta dokumen dan riwayat terkait.`,
    });
  };

  const handleSaveKpmBast = async (
    kpmId: string,
    file: File,
    meta: { recipientName: string; lat?: number; lng?: number; accuracy?: number }
  ) => {
    if (!requirePermission('update', 'menyimpan tanda terima BAST digital')) return;
    const target = records.find((r) => r.id === kpmId);
    if (!target) return;

    const uploadedDoc = await uploadImageDocumentToDrive(file, target.bast?.signatureDoc);
    const now = new Date().toISOString();
    const bastInfo: KpmBastInfo = {
      signedAt: now,
      signedBy: currentActor.nama,
      recipientName: meta.recipientName,
      lat: meta.lat,
      lng: meta.lng,
      accuracy: meta.accuracy,
      signatureDoc: uploadedDoc,
    };

    const nextBastMap = { ...kpmBastMapRef.current, [kpmId]: bastInfo };
    kpmBastMapRef.current = nextBastMap;
    setKpmBastMap(nextBastMap);
    void saveAppStateSlice('masdeta_kpm_bast_v1', nextBastMap);

    const auditEntry: KpmAuditLogEntry = {
      id: `audit-bast-${Date.now()}`,
      kpmId: target.id,
      action: 'updated',
      actorName: currentActor.nama,
      actorEmail: currentActor.email,
      timestamp: now,
      proposal: target.proposal,
      tahun: target.tahun,
      changes: [
        {
          field: 'Tanda Terima Digital (BAST)',
          before: target.bast?.recipientName || 'Belum ditandatangani',
          after: `Ditandatangani oleh ${meta.recipientName}`,
        },
      ],
    };

    const nextLogs = [auditEntry, ...kpmAuditLogs];
    const nextRecords = records.map((r) =>
      r.id === kpmId ? { ...r, bast: bastInfo, updatedAt: now } : r
    );
    const updatedRec = nextRecords.find((r) => r.id === kpmId);
    setKpmAuditLogs(nextLogs);
    setRecords(nextRecords);
    if (supabaseReadyRef.current && updatedRec) {
      await runSupabaseMutation(
        () =>
          upsertKpmRecordsBatchInSupabase({
            records: [updatedRec],
            proposals,
            pengelolaList,
            auditLogs: [auditEntry],
            includeDeliveries: false,
          }),
        'Gagal menyimpan tanda terima BAST ke Supabase'
      );
    } else {
      await syncOperationalData({ records: nextRecords, kpmAuditLogs: nextLogs }, 'update');
    }
    setFeedback({
      type: 'success',
      message: `Tanda terima digital (BAST) "${target.nama}" berhasil disimpan ke Google Drive & Supabase.`,
    });
  };

  const handleRestoreTrashItem = (trashId: string) => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
      setFeedback({
        type: 'error',
        message: 'Mode Offline (Read-Only): Perubahan data dinonaktifkan sampai koneksi kembali aktif.',
      });
      return;
    }
    if (!currentUser || currentUser.role !== 'SuperAdmin') {
      setFeedback({
        type: 'error',
        message: 'Hanya SuperAdmin yang dapat memulihkan data dari Tempat Sampah.',
      });
      return;
    }
    const target = trashBin.find((t) => t.id === trashId);
    if (!target) return;

    const now = new Date().toISOString();
    const nextTrash = trashBin.filter((t) => t.id !== trashId);

    if (target.kind === 'kpm' && target.kpmRecord) {
      const kpm = target.kpmRecord;
      const alreadyExists = records.some((r) => r.id === kpm.id);
      const baseRecords = alreadyExists ? records : [{ ...kpm, updatedAt: now }, ...records];
      const nextSlotMap =
        !alreadyExists && kpm.validasi === 'accepted' && kpm.proposal?.trim()
          ? assignKpmToProposalSlot(
              proposalSlotMapRef.current,
              kpm.proposalId,
              kpm.proposal,
              kpm.tahun,
              kpm.id,
              null,
              baseRecords,
              proposals,
              items,
              wilayahList
            )
          : proposalSlotMapRef.current;
      const nextRecords = mergeBastIntoRecords(
        recalculateProposalRegisterCodes(baseRecords, proposals, items, wilayahList, nextSlotMap),
        kpmBastMapRef.current
      );
      const restoreHist: ProposalKpmHistoryEntry = {
        id: `hist-restore-kpm-${Date.now()}`,
        tahun: kpm.tahun,
        proposalName: kpm.proposal,
        kpmId: kpm.id,
        kpmName: kpm.nama,
        registerCode: kpm.registerCode,
        action: 'entered',
        toProposal: kpm.proposal,
        actorName: `${currentActor.nama} (Pulihkan Sampah)`,
        timestamp: now,
      };
      const nextHistory = [restoreHist, ...proposalHistory];

      const prevById = new Map(records.map((r) => [r.id, r]));
      const affectedRecords = nextRecords.filter(
        (r) => r.id === kpm.id || prevById.get(r.id)?.registerCode !== r.registerCode
      );

      if (nextSlotMap !== proposalSlotMapRef.current) {
        persistProposalSlotMap(nextSlotMap, nextRecords, proposals);
      }
      setTrashBin(nextTrash);
      setRecords(nextRecords);
      setProposalHistory(nextHistory);
      void saveAppStateSlice('masdeta_trash_bin_v1', nextTrash);
      if (supabaseReadyRef.current) {
        void runSupabaseMutation(
          () =>
            upsertKpmRecordsBatchInSupabase({
              records: affectedRecords,
              proposals,
              pengelolaList,
              historyEntries: [restoreHist],
              includeDeliveries: true,
            }),
          'Gagal memulihkan data KPM ke Supabase'
        );
      } else {
        void syncOperationalData(
          { records: nextRecords, proposalHistory: nextHistory },
          'add'
        );
      }
      setFeedback({
        type: 'success',
        message: `KPM "${kpm.nama}" berhasil dipulihkan beserta foto terkait.`,
      });
      return;
    }

    if (target.kind === 'proposal' && target.proposalRecord) {
      const prop = target.proposalRecord;
      const exists = proposals.some(
        (p) =>
          p.id === prop.id ||
          (p.namaProposal.toLowerCase() === prop.namaProposal.toLowerCase() &&
            p.tahun === prop.tahun)
      );
      const restoredProp: ProposalRecord = { ...prop, updatedAt: now };
      const nextProposals = exists ? proposals : [restoredProp, ...proposals];
      const restoreHist = createActivityHistoryEntry('proposal_restored', {
        proposalName: prop.namaProposal,
        detail: `Memulihkan proposal "${prop.namaProposal}" (${prop.tahun}) dari Tempat Sampah.`,
        tahun: prop.tahun,
        action: 'entered',
      });
      const nextHistory = [restoreHist, ...proposalHistory];

      setTrashBin(nextTrash);
      setProposals(nextProposals);
      setProposalHistory(nextHistory);
      void saveAppStateSlice('masdeta_trash_bin_v1', nextTrash);
      if (supabaseReadyRef.current) {
        void runSupabaseMutation(
          () =>
            upsertProposalsBatchInSupabase({
              proposals: exists ? [] : [restoredProp],
              historyEntries: [restoreHist],
            }),
          'Gagal memulihkan proposal ke Supabase'
        );
      } else {
        void syncOperationalData(
          { proposals: nextProposals, proposalHistory: nextHistory },
          'add'
        );
      }
      setFeedback({
        type: 'success',
        message: `Proposal "${prop.namaProposal}" berhasil dipulihkan dari Tempat Sampah.`,
      });
    }
  };

  const handlePermanentDeleteTrashItem = (trashId: string) => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
      setFeedback({
        type: 'error',
        message: 'Mode Offline (Read-Only): Perubahan data dinonaktifkan sampai koneksi kembali aktif.',
      });
      return;
    }
    if (!currentUser || currentUser.role !== 'SuperAdmin') {
      setFeedback({
        type: 'error',
        message: 'Hanya SuperAdmin yang dapat menghapus data secara permanen.',
      });
      return;
    }
    const target = trashBin.find((t) => t.id === trashId);
    if (!target) return;

    const docsToDelete: KpmDocumentFile[] = [];
    if (target.kpmRecord) {
      const d = target.kpmRecord.documents;
      if (d.ktp) docsToDelete.push(d.ktp);
      if (d.kk) docsToDelete.push(d.kk);
      if (d.penerima) docsToDelete.push(d.penerima);
      if (d.survey) docsToDelete.push(d.survey);
      (d.rumah || []).forEach((x) => docsToDelete.push(x));
      (d.lainnya || []).forEach((x) => docsToDelete.push(x));
      if (target.kpmRecord.bast?.signatureDoc) {
        docsToDelete.push(target.kpmRecord.bast.signatureDoc);
      }
    }
    if (target.proposalRecord) {
      Object.values(target.proposalRecord.documents || {}).forEach((doc) => {
        if (doc) docsToDelete.push(doc);
      });
    }
    if (docsToDelete.length > 0) {
      void Promise.allSettled(docsToDelete.map((doc) => removeDocumentFromDrive(doc)));
    }

    const nextTrash = trashBin.filter((t) => t.id !== trashId);
    setTrashBin(nextTrash);
    void saveAppStateSlice('masdeta_trash_bin_v1', nextTrash);
    setFeedback({
      type: 'success',
      message: `"${target.title}" beserta berkas Drive terkait dihapus permanen.`,
    });
  };

  const handleSaveScheduleBooks = (nextBooks: ScheduleBook[]) => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
      setFeedback({
        type: 'error',
        message: 'Mode Offline (Read-Only): Buku agenda tidak dapat diubah saat offline.',
      });
      return;
    }
    const cleanBooks = nextBooks.length > 0 ? nextBooks : DEFAULT_SCHEDULE_BOOKS;
    const validIds = new Set(cleanBooks.map((b) => b.id));
    const fallbackBookId = cleanBooks[0].id;
    const nextBookMap: Record<string, string> = {};
    Object.entries(scheduleBooksState.scheduleBookMap).forEach(([schedId, bId]) => {
      nextBookMap[schedId] = validIds.has(bId) ? bId : fallbackBookId;
    });
    const nextState: ScheduleBooksState = {
      books: cleanBooks,
      scheduleBookMap: nextBookMap,
    };
    setScheduleBooksState(nextState);
    void saveAppStateSlice('masdeta_schedule_books_v1', nextState);
    setFeedback({
      type: 'success',
      message: 'Daftar buku / bab agenda berhasil diperbarui.',
    });
  };

  const handleAddSchedule = (payload: {
    title: string;
    category: ScheduleCategory;
    bookId?: string;
    targetDay?: string;
    targetDate: string;
    targetTime?: string;
    tahun?: string;
    proposalName?: string;
    location?: string;
    notes?: string;
  }) => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
      setFeedback({
        type: 'error',
        message: 'Mode Offline (Read-Only): Perubahan jadwal dinonaktifkan sampai koneksi kembali aktif.',
      });
      return;
    }
    const resolvedTitle =
      payload.title.trim() || SCHEDULE_CATEGORY_LABELS[payload.category] || 'Agenda Lainnya';
    const newId = `sch-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const resolvedBookId =
      payload.bookId && scheduleBooksState.books.some((b) => b.id === payload.bookId)
        ? payload.bookId
        : resolveScheduleBookId(
            { id: newId, category: payload.category },
            scheduleBooksState.scheduleBookMap,
            scheduleBooksState.books
          );
    const newItem: ScheduleEventItem = {
      id: newId,
      title: resolvedTitle,
      category: payload.category,
      bookId: resolvedBookId,
      targetDay: payload.targetDay?.trim() || undefined,
      targetDate: payload.targetDate,
      targetTime: payload.targetTime?.trim() || undefined,
      tahun: payload.tahun?.trim() || selectedYear,
      proposalName: payload.proposalName,
      location: payload.location?.trim() || undefined,
      notes: payload.notes,
      completed: false,
      createdBy: currentActor.nama,
      createdAt: new Date().toISOString(),
    };
    const next = [newItem, ...schedules].sort((a, b) => {
      const dateCmp = a.targetDate.localeCompare(b.targetDate);
      if (dateCmp !== 0) return dateCmp;
      return (a.targetTime || '99:99').localeCompare(b.targetTime || '99:99');
    });
    const nextBooksState: ScheduleBooksState = {
      books: scheduleBooksState.books,
      scheduleBookMap: {
        ...scheduleBooksState.scheduleBookMap,
        [newId]: resolvedBookId,
      },
    };
    setSchedules(next);
    setScheduleBooksState(nextBooksState);
    void saveAppStateSlice('masdeta_schedule_books_v1', nextBooksState);
    void upsertScheduleInSupabase(newItem, next);
    setFeedback({
      type: 'success',
      message: `Agenda "${payload.proposalName?.trim() || resolvedTitle}" berhasil ditambahkan ke jadwal.`,
    });
  };

  const handleUpdateSchedule = (
    id: string,
    payload: {
      title: string;
      category: ScheduleCategory;
      bookId?: string;
      targetDay?: string;
      targetDate: string;
      targetTime?: string;
      tahun?: string;
      proposalName?: string;
      location?: string;
      notes?: string;
    }
  ) => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
      setFeedback({
        type: 'error',
        message: 'Mode Offline (Read-Only): Perubahan jadwal dinonaktifkan sampai koneksi kembali aktif.',
      });
      return;
    }
    const resolvedTitle =
      payload.title.trim() || SCHEDULE_CATEGORY_LABELS[payload.category] || 'Agenda Lainnya';
    const resolvedBookId =
      payload.bookId && scheduleBooksState.books.some((b) => b.id === payload.bookId)
        ? payload.bookId
        : resolveScheduleBookId(
            { id, category: payload.category },
            scheduleBooksState.scheduleBookMap,
            scheduleBooksState.books
          );
    let updatedItem: ScheduleEventItem | null = null;
    const next = schedules
      .map((s) => {
        if (s.id !== id) return s;
        updatedItem = {
          ...s,
          title: resolvedTitle,
          category: payload.category,
          bookId: resolvedBookId,
          targetDay: payload.targetDay?.trim() || undefined,
          targetDate: payload.targetDate,
          targetTime: payload.targetTime?.trim() || undefined,
          tahun: payload.tahun?.trim() || s.tahun,
          proposalName: payload.proposalName,
          location: payload.location?.trim() || undefined,
          notes: payload.notes,
        };
        return updatedItem;
      })
      .sort((a, b) => {
        const dateCmp = a.targetDate.localeCompare(b.targetDate);
        if (dateCmp !== 0) return dateCmp;
        return (a.targetTime || '99:99').localeCompare(b.targetTime || '99:99');
      });
    const nextBooksState: ScheduleBooksState = {
      books: scheduleBooksState.books,
      scheduleBookMap: {
        ...scheduleBooksState.scheduleBookMap,
        [id]: resolvedBookId,
      },
    };
    setSchedules(next);
    setScheduleBooksState(nextBooksState);
    void saveAppStateSlice('masdeta_schedule_books_v1', nextBooksState);
    if (updatedItem) {
      void upsertScheduleInSupabase(updatedItem, next);
    }
    setFeedback({
      type: 'success',
      message: `Agenda "${payload.proposalName?.trim() || resolvedTitle}" berhasil diperbarui.`,
    });
  };

  const handleToggleSchedule = (id: string) => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) return;
    const now = new Date().toISOString();
    let toggledItem: ScheduleEventItem | null = null;
    const next = schedules.map((s) => {
      if (s.id !== id) return s;
      toggledItem = {
        ...s,
        completed: !s.completed,
        completedAt: !s.completed ? now : undefined,
      };
      return toggledItem;
    });
    setSchedules(next);
    if (toggledItem) {
      void upsertScheduleInSupabase(toggledItem, next);
    }
  };

  const handleDeleteSchedule = (id: string) => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) return;
    const next = schedules.filter((s) => s.id !== id);
    setSchedules(next);
    if (scheduleBooksState.scheduleBookMap[id]) {
      const nextBookMap = { ...scheduleBooksState.scheduleBookMap };
      delete nextBookMap[id];
      const nextBooksState: ScheduleBooksState = {
        books: scheduleBooksState.books,
        scheduleBookMap: nextBookMap,
      };
      setScheduleBooksState(nextBooksState);
      void saveAppStateSlice('masdeta_schedule_books_v1', nextBooksState);
    }
    void deleteScheduleFromSupabase(id, next);
  };

  const handleSaveReportTemplate = (next: ReportTemplateConfig) => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
      setFeedback({
        type: 'error',
        message: 'Mode Offline (Read-Only): Template tidak dapat disimpan saat offline.',
      });
      return;
    }
    setReportTemplate(next);
    void saveDocumentTemplateInSupabase('report', 'masdeta_report_template_v1', next);
    setFeedback({
      type: 'success',
      message: 'Template Kop Surat & penandatangan resmi berhasil disimpan.',
    });
  };

  const handleSaveCouponConfig = (
    next: CouponPrintConfig,
    options?: { silent?: boolean }
  ) => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
      if (!options?.silent) {
        setFeedback({
          type: 'error',
          message: 'Mode Offline (Read-Only): Pengaturan tidak dapat disimpan saat offline.',
        });
      }
      return;
    }
    setCouponConfig(next);
    void saveDocumentTemplateInSupabase('kupon', 'masdeta_coupon_config_v1', next);
    if (!options?.silent) {
      setFeedback({
        type: 'success',
        message: 'Pengaturan cetak kupon pembagian berhasil disimpan.',
      });
    }
  };

  const handleSaveBastTemplate = (
    next: BastTemplateConfig,
    options?: { silent?: boolean }
  ) => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
      if (!options?.silent) {
        setFeedback({
          type: 'error',
          message: 'Mode Offline (Read-Only): Template tidak dapat disimpan saat offline.',
        });
      }
      return;
    }
    const normalized: BastTemplateConfig = {
      ...next,
      pejabatNip: normalizePejabatNipNumber(next.pejabatNip).trim(),
    };
    setBastTemplate(normalized);
    void saveDocumentTemplateInSupabase('bast', 'masdeta_bast_template_v1', normalized);
    if (!options?.silent) {
      setFeedback({
        type: 'success',
        message: 'Template BAST resmi Dinas Sosial berhasil disimpan.',
      });
    }
  };

  const handleSaveSptjmTemplate = (
    next: SptjmTemplateConfig,
    options?: { silent?: boolean }
  ) => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
      if (!options?.silent) {
        setFeedback({
          type: 'error',
          message: 'Mode Offline (Read-Only): Template tidak dapat disimpan saat offline.',
        });
      }
      return;
    }
    const normalized: SptjmTemplateConfig = {
      ...next,
      pejabatNip: normalizePejabatNipNumber(next.pejabatNip).trim(),
    };
    setSptjmTemplate(normalized);
    void saveDocumentTemplateInSupabase('sptjm', 'masdeta_sptjm_template_v1', normalized);
    if (!options?.silent) {
      setFeedback({
        type: 'success',
        message: 'Template SPTJM berhasil disimpan.',
      });
    }
  };

  const handleSavePejabatList = (next: PejabatProfile[]) => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
      setFeedback({
        type: 'error',
        message: 'Mode Offline (Read-Only): Daftar pejabat tidak dapat diubah saat offline.',
      });
      return;
    }
    const normalized = next.map((p) => ({
      ...p,
      nama: p.nama.trim(),
      kelas: (p.kelas || '').trim(),
      jabatan: (p.jabatan || '').trim(),
      nip: normalizePejabatNipNumber(p.nip).trim(),
    }));
    setPejabatList(normalized);
    void saveDocumentTemplateInSupabase('pejabat', 'masdeta_pejabat_master_v1', normalized);
    setFeedback({
      type: 'success',
      message: 'Daftar Pejabat Penandatangan berhasil disimpan.',
    });
  };

  const handleSaveProposalBastConfig = (
    proposalId: string,
    config: Partial<BastTemplateConfig> | null,
    options?: { silent?: boolean }
  ) => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
      if (!options?.silent) {
        setFeedback({
          type: 'error',
          message: 'Mode Offline (Read-Only): Pengaturan BAST proposal dinonaktifkan saat offline.',
        });
      }
      return;
    }
    const next: ProposalBastMap = { ...proposalBastMapRef.current };
    if (config === null) {
      delete next[proposalId];
    } else {
      next[proposalId] = {
        ...config,
        ...(config.pejabatNip !== undefined
          ? { pejabatNip: normalizePejabatNipNumber(config.pejabatNip).trim() }
          : {}),
      };
    }
    proposalBastMapRef.current = next;
    setProposalBastMap(next);
    void saveDocumentTemplateInSupabase('proposal_bast', 'masdeta_proposal_bast_v1', next);
    if (!options?.silent) {
      const propLabel =
        proposals.find((p) => p.id === proposalId)?.namaProposal || 'proposal';
      setFeedback({
        type: 'success',
        message:
          config === null
            ? `Pengaturan BAST ${propLabel} dikembalikan ke template default.`
            : `Pengaturan info BAST khusus "${propLabel}" berhasil disimpan.`,
      });
    }
  };

  const handleSaveProposalReportMeta = (
    proposalId: string,
    patch: Partial<ProposalReportMetaEntry>
  ) => {
    if (!proposalId) return;
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
      setFeedback({
        type: 'error',
        message: 'Mode Offline (Read-Only): Perubahan identitas program & album laporan dinonaktifkan saat offline.',
      });
      return;
    }
    const prevEntry = proposalReportMetaMapRef.current[proposalId] || {};
    const nextEntry: ProposalReportMetaEntry = {
      ...prevEntry,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    const nextMap: ProposalReportMetaMap = {
      ...proposalReportMetaMapRef.current,
      [proposalId]: nextEntry,
    };
    proposalReportMetaMapRef.current = nextMap;
    setProposalReportMetaMap(nextMap);
    try {
      localStorage.setItem(
        'masdeta_slice_masdeta_proposal_report_meta_v1',
        JSON.stringify(nextMap)
      );
    } catch {
      // Abaikan error kuota cache lokal
    }
    void saveAppStateSlice('masdeta_proposal_report_meta_v1', nextMap);
    if (patch.namaProgram !== undefined) {
      setProposals((prev) =>
        prev.map((p) => (p.id === proposalId ? { ...p, namaProgram: patch.namaProgram } : p))
      );
    }
  };

  const handleSaveProposalRab = async (config: SavedProposalRabConfig) => {
    if (!requirePermission('update', 'menyimpan konfigurasi RAB proposal')) {
      throw new Error('Anda tidak memiliki izin untuk menyimpan konfigurasi RAB proposal.');
    }
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
      const msg = 'Mode Offline (Read-Only): Penyimpanan RAB dinonaktifkan saat offline.';
      setFeedback({ type: 'error', message: msg });
      throw new Error(msg);
    }
    const enriched: SavedProposalRabConfig = {
      ...config,
      updatedBy: currentUser?.nama || config.updatedBy || 'Admin',
      updatedAt: new Date().toISOString(),
    };
    const prevMap = proposalRabMap;
    const nextMap: ProposalRabMap = {
      ...prevMap,
      [enriched.proposalId]: enriched,
    };
    setProposalRabMap(nextMap);
    try {
      const res = await saveProposalRabConfigInSupabase(enriched, prevMap);
      if (res.schemaMissing) {
        setProposalSchemaMissingNotice(true);
      }
      setFeedback({
        type: 'success',
        message: `RAB Proposal "${enriched.proposalName}" berhasil disimpan.`,
      });
    } catch (err) {
      setProposalRabMap(prevMap);
      const msg =
        err instanceof Error
          ? err.message
          : err && typeof err === 'object' && 'message' in err
            ? String((err as { message: unknown }).message)
            : 'Gagal menyimpan konfigurasi RAB ke Supabase.';
      setFeedback({
        type: 'error',
        message: `Gagal menyimpan RAB Proposal "${enriched.proposalName}": ${msg}`,
      });
      throw new Error(msg);
    }
  };

  const handleRecordProposalStyleUsage = async (params: {
    styleId: number;
    proposalId: string;
    namaProposal: string;
    tahun: string;
    jenisTujuan: ProposalDestinationType;
  }) => {
    if (!requirePermission('update', 'mencatat riwayat pemakaian style proposal')) return;
    const entry: ProposalStyleUsageRecord = {
      id: `style-use-${params.styleId}-${params.proposalId}-${params.jenisTujuan}-${Date.now()}`,
      styleId: params.styleId,
      proposalId: params.proposalId,
      namaProposal: params.namaProposal,
      tahun: params.tahun,
      jenisTujuan: params.jenisTujuan,
      createdAt: new Date().toISOString(),
      createdBy: currentUser?.nama || 'Admin',
    };
    const prevList = proposalStyleHistory;
    const deduped = prevList.filter(
      (item) =>
        !(
          item.styleId === entry.styleId &&
          item.proposalId === entry.proposalId &&
          item.jenisTujuan === entry.jenisTujuan
        )
    );
    const nextList = [entry, ...deduped];
    setProposalStyleHistory(nextList);
    try {
      const res = await recordProposalStyleUsageInSupabase(entry, prevList);
      if (res.schemaMissing) {
        setProposalSchemaMissingNotice(true);
      }
    } catch (err) {
      setProposalStyleHistory(prevList);
      const msg =
        err instanceof Error ? err.message : 'Gagal menyimpan riwayat pemakaian style proposal.';
      setFeedback({ type: 'error', message: msg });
    }
  };

  const handleDeleteProposalStyleUsage = async (id: string) => {
    if (!requirePermission('delete', 'menghapus riwayat pemakaian style proposal')) return;
    const prevList = proposalStyleHistory;
    const nextList = prevList.filter((item) => item.id !== id);
    setProposalStyleHistory(nextList);
    try {
      const res = await deleteProposalStyleUsageInSupabase(id, prevList);
      if (res.schemaMissing) {
        setProposalSchemaMissingNotice(true);
      }
    } catch (err) {
      setProposalStyleHistory(prevList);
      const msg =
        err instanceof Error ? err.message : 'Gagal menghapus riwayat pemakaian style proposal.';
      setFeedback({ type: 'error', message: msg });
    }
  };

  const openProposalBuilder = (
    proposalId: string | null,
    source: 'menu' | 'proposal-detail'
  ) => {
    navigateForwardScroll();
    setProposalBuilderInitialId(proposalId);
    setProposalBuilderReturnTarget(source);
    setProposalBuilderPrevMenuSection(source === 'proposal-detail' ? menuSection : 'root');
    setRabReturnToProposalBuilder(false);
    setSubView('none');
    setActiveTab('menu');
    setMenuSection('buat-proposal');
  };

  const openRabForProposal = (proposalId: string, returnToBuilder = true) => {
    navigateForwardScroll();
    setRabInitialProposalId(proposalId);
    setRabReturnToProposalBuilder(returnToBuilder);
    setSubView('none');
    setActiveTab('menu');
    setMenuSection('rab');
  };

  const handleSaveUserAlias = (targetUserId: string, alias: string) => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
      setFeedback({
        type: 'error',
        message: 'Mode Offline (Read-Only): Nama panggilan tidak dapat diubah saat offline.',
      });
      return;
    }
    if (!currentUser) return;
    const ownerId = currentUser.id;
    const trimmed = alias.trim();
    const targetUser = internalUsers.find((u) => u.id === targetUserId);
    const nextOwnerMap = { ...(userAliasesByOwner[ownerId] || {}) };
    if (trimmed) {
      nextOwnerMap[targetUserId] = trimmed;
    } else {
      delete nextOwnerMap[targetUserId];
    }
    const nextAll: Record<string, Record<string, string>> = {
      ...userAliasesByOwner,
      [ownerId]: nextOwnerMap,
    };
    setUserAliasesByOwner(nextAll);
    void saveAppStateSlice('masdeta_user_aliases_v1', nextAll);
    setFeedback({
      type: 'success',
      message: trimmed
        ? `Nama panggilan pribadi "${trimmed}" disimpan (khusus tampilan akun Anda).`
        : `Nama dikembalikan ke nama asli (${targetUser?.nama || 'Pengguna'}).`,
    });
  };

  const remapSubItemDeliveries = (
    prevDeliveries: KpmRecord['subItemDeliveries'],
    oldSubItems: string[],
    newSubItems: string[]
  ): KpmRecord['subItemDeliveries'] => {
    if (!prevDeliveries) return prevDeliveries;
    const next = { ...prevDeliveries };
    const oldKeys = oldSubItems.map((s) => normalizeSubItemKey(s));
    const newKeys = newSubItems.map((s) => normalizeSubItemKey(s));
    if (oldKeys.length === newKeys.length) {
      oldKeys.forEach((ok, idx) => {
        const nk = newKeys[idx];
        const state = prevDeliveries[ok] ?? prevDeliveries[oldSubItems[idx]];
        if (ok !== nk && state && !next[nk]) {
          next[nk] = state;
        }
      });
    }
    return next;
  };

  const handleSaveCatalogItem = (
    savedItem: ItemBantuan,
    orderIndex: number,
    originalCode?: string
  ) => {
    if (originalCode) {
      if (!requirePermission('update', 'mengubah master item')) return;
    } else {
      if (!requirePermission('add', 'menambah master item')) return;
    }
    const codeToRemove = originalCode || savedItem.code;
    const oldItem = items.find((i) => i.tahun === savedItem.tahun && i.code === codeToRemove);
    const remaining = items.filter(
      (i) => !(i.tahun === savedItem.tahun && i.code === codeToRemove)
    );
    const otherYears = remaining.filter((i) => i.tahun !== savedItem.tahun);
    const sameYear = remaining.filter((i) => i.tahun === savedItem.tahun);
    const clampedIndex = Math.max(0, Math.min(orderIndex, sameYear.length));
    const nextItems = [
      ...otherYears,
      ...sameYear.slice(0, clampedIndex),
      savedItem,
      ...sameYear.slice(clampedIndex),
    ];

    let nextRecords = records;
    if (originalCode) {
      const codeChanged = originalCode !== savedItem.code;
      const oldSubs = oldItem?.subItems ?? [];
      const mappedRecords = records.map((rec) => {
        if (rec.tahun !== savedItem.tahun || rec.item !== originalCode) return rec;
        return {
          ...rec,
          item: savedItem.code,
          subItemDeliveries: remapSubItemDeliveries(
            rec.subItemDeliveries,
            oldSubs,
            savedItem.subItems
          ),
        };
      });
      nextRecords = codeChanged
        ? recalculateProposalRegisterCodes(
            mappedRecords,
            proposals,
            nextItems,
            wilayahList,
            proposalSlotMapRef.current
          )
        : mappedRecords;
      setRecords(nextRecords);
    }

    const actEntry = createActivityHistoryEntry('item_saved', {
      proposalName: `${savedItem.code} — ${savedItem.name}`,
      detail: originalCode
        ? `Memperbarui master item "${savedItem.name}" (${savedItem.code}) dengan ${savedItem.subItems.length} sub-item.`
        : `Menambahkan master item baru "${savedItem.name}" (${savedItem.code}) dengan ${savedItem.subItems.length} sub-item.`,
      tahun: savedItem.tahun,
      action: 'entered',
    });
    const nextHistory = [actEntry, ...proposalHistory];

    const prevRecById = new Map(records.map((r) => [r.id, r]));
    const changedRecords = originalCode
      ? nextRecords.filter((r) => {
          const old = prevRecById.get(r.id);
          return (
            !old ||
            old.item !== r.item ||
            old.registerCode !== r.registerCode ||
            (r.tahun === savedItem.tahun && r.item === savedItem.code)
          );
        })
      : [];
    const codeChanged = Boolean(originalCode && originalCode !== savedItem.code);

    setItems(nextItems);
    setProposalHistory(nextHistory);
    if (supabaseReadyRef.current) {
      void runSupabaseMutation(
        () =>
          upsertCatalogItemsInSupabase({
            itemsToSync: nextItems.filter((i) => i.tahun === savedItem.tahun),
            renamedFrom: codeChanged
              ? { tahun: savedItem.tahun, oldCode: originalCode! }
              : undefined,
            updatedRecords: changedRecords,
            proposals,
            pengelolaList,
            historyEntries: [actEntry],
          }),
        'Gagal menyimpan master item ke Supabase'
      );
    } else {
      void syncOperationalData(
        { items: nextItems, records: nextRecords, proposalHistory: nextHistory },
        originalCode ? 'update' : 'add'
      );
    }
  };

  const handleDeleteCatalogItem = (tahun: string, code: string) => {
    if (!requirePermission('delete', 'menghapus master item')) return;
    const normalizedCode = code.trim().toUpperCase();
    const usedByKpmCount = records.filter(
      (r) => r.tahun === tahun && (r.item || '').trim().toUpperCase() === normalizedCode
    ).length;
    const usedInRabCount = Object.values(proposalRabMap).filter(
      (rab) =>
        rab.tahun === tahun &&
        (rab.packages || []).some(
          (pkg) => pkg.kode.trim().toUpperCase() === normalizedCode && pkg.jumlahPenerima > 0
        )
    ).length;
    if (usedByKpmCount > 0 || usedInRabCount > 0) {
      const parts: string[] = [];
      if (usedByKpmCount > 0) parts.push(`${usedByKpmCount} data KPM`);
      if (usedInRabCount > 0) parts.push(`${usedInRabCount} RAB Proposal`);
      setFeedback({
        type: 'error',
        message: `Master item "${code}" (${tahun}) tidak dapat dihapus karena masih digunakan oleh ${parts.join(' dan ')}. Ubah item KPM/RAB terkait terlebih dahulu.`,
      });
      return;
    }
    const removed = items.find((i) => i.tahun === tahun && i.code === code);
    const nextItems = items.filter((i) => !(i.tahun === tahun && i.code === code));
    const actEntry = createActivityHistoryEntry('item_deleted', {
      proposalName: removed ? `${removed.code} — ${removed.name}` : code,
      detail: `Menghapus master item "${removed?.name || code}" (${code}) tahun ${tahun}.`,
      tahun,
      action: 'removed',
    });
    const nextHistory = [actEntry, ...proposalHistory];
    setItems(nextItems);
    setProposalHistory(nextHistory);
    if (supabaseReadyRef.current) {
      void runSupabaseMutation(
        () =>
          upsertCatalogItemsInSupabase({
            itemsToSync: nextItems.filter((i) => i.tahun === tahun),
            deletedItem: { tahun, code },
            proposals,
            pengelolaList,
            historyEntries: [actEntry],
          }),
        'Gagal menghapus master item dari Supabase'
      );
    } else {
      void syncOperationalData({ items: nextItems, proposalHistory: nextHistory }, 'delete');
    }
  };

  const handleMoveItemOrder = (tahun: string, code: string, direction: 'up' | 'down') => {
    if (!requirePermission('update', 'mengubah urutan item')) return;
    const yearIndices: number[] = [];
    items.forEach((item, idx) => {
      if (item.tahun === tahun) yearIndices.push(idx);
    });
    const pos = yearIndices.findIndex((idx) => items[idx].code === code);
    if (pos < 0) return;
    const targetPos = direction === 'up' ? pos - 1 : pos + 1;
    if (targetPos < 0 || targetPos >= yearIndices.length) return;
    const nextItems = [...items];
    const idxA = yearIndices[pos];
    const idxB = yearIndices[targetPos];
    [nextItems[idxA], nextItems[idxB]] = [nextItems[idxB], nextItems[idxA]];
    setItems(nextItems);
    if (supabaseReadyRef.current) {
      void runSupabaseMutation(
        () =>
          upsertCatalogItemsInSupabase({
            itemsToSync: nextItems.filter((i) => i.tahun === tahun),
            proposals,
            pengelolaList,
          }),
        'Gagal memperbarui urutan item di Supabase'
      );
    } else {
      void syncOperationalData({ items: nextItems }, 'update');
    }
  };

  const handleUpdateItemSubItems = (tahun: string, code: string, subItems: string[]) => {
    if (!requirePermission('update', 'mengubah sub-item bantuan')) return;
    const oldItem = items.find((i) => i.tahun === tahun && i.code === code);
    const nextItems = items.map((i) =>
      i.tahun === tahun && i.code === code ? { ...i, subItems } : i
    );
    const nextRecords = oldItem
      ? records.map((rec) =>
          rec.tahun === tahun && rec.item === code
            ? {
                ...rec,
                subItemDeliveries: remapSubItemDeliveries(
                  rec.subItemDeliveries,
                  oldItem.subItems,
                  subItems
                ),
              }
            : rec
        )
      : records;

    const actEntry = createActivityHistoryEntry('item_subitems', {
      proposalName: oldItem ? `${oldItem.code} — ${oldItem.name}` : code,
      detail: `Memperbarui daftar sub-item (${subItems.length} item) pada "${oldItem?.name || code}".`,
      tahun,
      action: 'entered',
    });
    const nextHistory = [actEntry, ...proposalHistory];
    const affectedSubRecords = oldItem
      ? nextRecords.filter((r) => r.tahun === tahun && r.item === code)
      : [];

    setItems(nextItems);
    if (oldItem) setRecords(nextRecords);
    setProposalHistory(nextHistory);
    if (supabaseReadyRef.current) {
      void runSupabaseMutation(
        () =>
          upsertCatalogItemsInSupabase({
            itemsToSync: nextItems.filter((i) => i.tahun === tahun),
            updatedRecords: affectedSubRecords,
            proposals,
            pengelolaList,
            historyEntries: [actEntry],
          }),
        'Gagal memperbarui sub-item di Supabase'
      );
    } else {
      void syncOperationalData(
        { items: nextItems, records: nextRecords, proposalHistory: nextHistory },
        'update'
      );
    }
  };

  const handleCopyItemsFromYear = (fromYear: string, toYear: string) => {
    if (!requirePermission('add', 'menyalin item antar tahun')) return;
    const source = items.filter((i) => i.tahun === fromYear);
    const existingCodes = new Set(items.filter((i) => i.tahun === toYear).map((i) => i.code));
    const additions = source
      .filter((s) => !existingCodes.has(s.code))
      .map((s) => ({
        ...s,
        id: `${toYear}-${s.code}`,
        tahun: toYear,
        subItems: [...s.subItems],
      }));
    const nextItems = [...items, ...additions];
    const actEntry = createActivityHistoryEntry('item_copied', {
      proposalName: `Salin Katalog ${fromYear} → ${toYear}`,
      detail: `Menyalin ${additions.length} master item dari tahun ${fromYear} ke ${toYear}.`,
      tahun: toYear,
      action: 'entered',
    });
    const nextHistory = additions.length > 0 ? [actEntry, ...proposalHistory] : proposalHistory;
    setItems(nextItems);
    if (additions.length > 0) setProposalHistory(nextHistory);
    if (supabaseReadyRef.current) {
      void runSupabaseMutation(
        () =>
          upsertCatalogItemsInSupabase({
            itemsToSync: nextItems.filter((i) => i.tahun === toYear),
            proposals,
            pengelolaList,
            historyEntries: additions.length > 0 ? [actEntry] : [],
          }),
        'Gagal menyalin katalog item ke Supabase'
      );
    } else {
      void syncOperationalData({ items: nextItems, proposalHistory: nextHistory }, 'add');
    }
  };

  const handleCreateProposal = (values: ProposalFormValues) => {
    if (!requirePermission('add', 'membuat proposal baru')) return;
    const now = new Date().toISOString();
    if (!values.tipe) return;

    const newProposal: ProposalRecord = {
      id: `prop-${Date.now()}`,
      tahun: values.tahun,
      tipe: values.tipe,
      kabKota: values.kabKota,
      kecamatan: values.kecamatan,
      kelurahan: values.kelurahan,
      jalan: values.jalan,
      namaProposal: values.namaProposal,
      namaProgram: values.namaProgram,
      jumlahKpm: values.jumlahKpm ?? 66,
      status: values.status,
      checklist: values.checklist,
      catatan: values.catatan,
      documents: values.documents,
      createdAt: now,
      updatedAt: now,
    };

    const nextProposals = [newProposal, ...proposals];
    const actEntry = createActivityHistoryEntry('proposal_created', {
      proposalName: newProposal.namaProposal,
      detail: `Membuat proposal "${newProposal.namaProposal}" (${newProposal.tipe}, ${newProposal.tahun}) · Target ${newProposal.jumlahKpm} KPM.`,
      tahun: newProposal.tahun,
      action: 'entered',
    });
    const nextHistory = [actEntry, ...proposalHistory];

    setProposals(nextProposals);
    setProposalHistory(nextHistory);
    if (values.namaProgram?.trim()) {
      handleSaveProposalReportMeta(newProposal.id, {
        namaProgram: values.namaProgram.trim(),
      });
    }
    if (supabaseReadyRef.current) {
      void runSupabaseMutation(
        () =>
          upsertProposalsBatchInSupabase({
            proposals: [newProposal],
            historyEntries: [actEntry],
          }),
        'Gagal menyimpan proposal baru ke Supabase'
      );
    } else {
      void syncOperationalData({ proposals: nextProposals, proposalHistory: nextHistory }, 'add');
    }

    if (addProposalFromKpmForm && newProposal.status === 'unlocked') {
      setPendingSelectedProposal({
        namaProposal: newProposal.namaProposal,
        tahun: newProposal.tahun,
      });
    } else {
      setPendingSelectedProposal(null);
    }

    setSelectedYear(newProposal.tahun);
    navigateForwardScroll('smooth');
    if (addProposalFromKpmForm) {
      setAddProposalFromKpmForm(false);
      setSubView('kpm-form');
    } else {
      setSubView('none');
      setActiveTab(returnToTab === 'kpm' ? 'proposal' : returnToTab);
    }
    setFeedback({
      type: 'success',
      message:
        newProposal.status === 'locked'
          ? `Proposal "${newProposal.namaProposal}" (${newProposal.tahun}) disimpan dalam status Terkunci.`
          : `Proposal "${newProposal.namaProposal}" (${newProposal.tahun}) berhasil ditambahkan.`,
    });
  };

  const handleUpdateProposal = (proposalId: string, values: ProposalFormValues) => {
    if (!requirePermission('update', 'memperbarui proposal')) return;
    const existing = proposals.find((p) => p.id === proposalId);
    if (!existing || !values.tipe) return;

    if (existing.status === 'locked') {
      setFeedback({
        type: 'error',
        message: `Proposal "${existing.namaProposal}" sedang Terkunci dan tidak dapat diubah.`,
      });
      return;
    }

    const now = new Date().toISOString();
    const nextProposals = proposals.map((p) =>
      p.id === proposalId
        ? {
            ...p,
            tahun: values.tahun,
            tipe: values.tipe as ProposalRecord['tipe'],
            namaProgram: values.namaProgram ?? p.namaProgram,
            jumlahKpm: values.jumlahKpm ?? p.jumlahKpm ?? 66,
            status: values.status,
            checklist: values.checklist,
            catatan: values.catatan,
            documents: values.documents,
            updatedAt: now,
          }
        : p
    );
    if (values.namaProgram !== undefined) {
      handleSaveProposalReportMeta(proposalId, {
        namaProgram: values.namaProgram.trim(),
      });
    }

    let nextRecords = records;
    let nextProposalHistory = proposalHistory;
    let nextKpmAuditLogs = kpmAuditLogs;

    if (values.tahun !== existing.tahun) {
      const oldSlotKey = getProposalSlotKey(
        existing.id,
        existing.namaProposal,
        existing.tahun,
        proposals
      );
      const newSlotKey = getProposalSlotKey(
        existing.id,
        existing.namaProposal,
        values.tahun,
        nextProposals
      );
      let nextSlotMap = proposalSlotMapRef.current;
      let slotMapChanged = false;
      if (oldSlotKey !== newSlotKey && nextSlotMap[oldSlotKey]) {
        const cloned = { ...nextSlotMap };
        cloned[newSlotKey] = cloned[oldSlotKey];
        delete cloned[oldSlotKey];
        nextSlotMap = cloned;
        slotMapChanged = true;
      }

      const updatedRecords = records.map((rec) =>
        rec.proposal === existing.namaProposal && rec.tahun === existing.tahun
          ? { ...rec, tahun: values.tahun, updatedAt: now }
          : rec
      );
      nextRecords = recalculateProposalRegisterCodes(
        updatedRecords,
        nextProposals,
        items,
        wilayahList,
        nextSlotMap
      );
      if (slotMapChanged) {
        persistProposalSlotMap(nextSlotMap, nextRecords, nextProposals);
      }
      nextProposalHistory = proposalHistory.map((h) =>
        h.proposalName === existing.namaProposal && h.tahun === existing.tahun
          ? { ...h, tahun: values.tahun }
          : h
      );
      nextKpmAuditLogs = kpmAuditLogs.map((l) =>
        l.proposal === existing.namaProposal && l.tahun === existing.tahun
          ? { ...l, tahun: values.tahun }
          : l
      );
      setRecords(nextRecords);
      setKpmAuditLogs(nextKpmAuditLogs);
    }

    const actEntry = createActivityHistoryEntry('proposal_updated', {
      proposalName: existing.namaProposal,
      detail: `Memperbarui detail/berkas proposal "${existing.namaProposal}" (${values.tipe}, ${values.tahun}).`,
      tahun: values.tahun,
      action: 'entered',
    });
    nextProposalHistory = [actEntry, ...nextProposalHistory];

    const updatedProposal = nextProposals.find((p) => p.id === proposalId);
    const prevPropRecById = new Map(records.map((r) => [r.id, r]));
    const changedPropRecords =
      values.tahun !== existing.tahun
        ? nextRecords.filter((r) => {
            const old = prevPropRecById.get(r.id);
            return !old || old.tahun !== r.tahun || old.registerCode !== r.registerCode;
          })
        : [];

    setProposalHistory(nextProposalHistory);
    setProposals(nextProposals);
    if (supabaseReadyRef.current && updatedProposal) {
      void runSupabaseMutation(
        () =>
          upsertProposalsBatchInSupabase({
            proposals: [updatedProposal],
            updatedRecords: changedPropRecords,
            pengelolaList,
            historyEntries: [actEntry],
          }),
        'Gagal memperbarui proposal di Supabase'
      );
    } else {
      void syncOperationalData(
        {
          proposals: nextProposals,
          records: nextRecords,
          proposalHistory: nextProposalHistory,
          kpmAuditLogs: nextKpmAuditLogs,
        },
        'update'
      );
    }

    navigateRestoreScroll();
    setSubView('proposal-detail');
    setFeedback({
      type: 'success',
      message: `Proposal "${existing.namaProposal}" (${values.tahun}) berhasil diperbarui.`,
    });
  };

  const handleToggleProposalLock = (proposalId: string) => {
    if (!requirePermission('update', 'mengunci/membuka proposal')) return;
    const currentProposals = proposalsRef.current;
    const target = currentProposals.find((p) => p.id === proposalId);
    if (!target) return;

    const nowIso = new Date().toISOString();
    const nextStatus: ProposalLockStatus = target.status === 'locked' ? 'unlocked' : 'locked';
    const nextProposals: ProposalRecord[] = currentProposals.map((p) =>
      p.id === proposalId
        ? {
            ...p,
            status: nextStatus,
            updatedAt: nowIso,
          }
        : p
    );
    const actEntry = createActivityHistoryEntry(
      nextStatus === 'locked' ? 'proposal_locked' : 'proposal_unlocked',
      {
        proposalName: target.namaProposal,
        detail:
          nextStatus === 'locked'
            ? `Mengunci proposal "${target.namaProposal}" (${target.tahun}).`
            : `Membuka kunci proposal "${target.namaProposal}" (${target.tahun}).`,
        tahun: target.tahun,
        action: nextStatus === 'locked' ? 'removed' : 'entered',
      }
    );
    const prevProposalsSnapshot = currentProposals;
    const prevHistorySnapshot = proposalHistoryRef.current;
    const nextHistory = [actEntry, ...prevHistorySnapshot];

    proposalsRef.current = nextProposals;
    proposalHistoryRef.current = nextHistory;
    latestDataRef.current = {
      ...latestDataRef.current,
      proposals: nextProposals,
      proposalHistory: nextHistory,
    };

    setProposals((prev) =>
      prev.map((p) =>
        p.id === proposalId
          ? {
              ...p,
              status: nextStatus,
              updatedAt: nowIso,
            }
          : p
      )
    );
    setProposalHistory((prev) => [actEntry, ...prev]);

    if (supabaseReadyRef.current) {
      if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
        setFeedback({
          type: 'error',
          message: 'Aksi ditolak: Aplikasi MASDETA wajib terhubung ke internet aktif.',
        });
        return;
      }
      void enqueueOperationalSync(async () => {
        try {
          await supabaseUpdateProposalLockStatus(
            [
              {
                id: target.id,
                tahun: target.tahun,
                namaProposal: target.namaProposal,
                status: nextStatus,
                updatedAt: nowIso,
              },
            ],
            [actEntry]
          );
          return true;
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.message
              : err && typeof err === 'object' && 'message' in err
                ? String((err as { message: unknown }).message)
                : 'Gagal memperbarui status kunci proposal.';
          setFeedback({
            type: 'error',
            message: `Gagal menyimpan status kunci proposal ke Supabase: ${msg}`,
          });
          // Rollback state lokal langsung tanpa full refetch database
          proposalsRef.current = prevProposalsSnapshot;
          proposalHistoryRef.current = prevHistorySnapshot;
          latestDataRef.current = {
            ...latestDataRef.current,
            proposals: prevProposalsSnapshot,
            proposalHistory: prevHistorySnapshot,
          };
          setProposals(prevProposalsSnapshot);
          setProposalHistory(prevHistorySnapshot);
          return false;
        }
      });
    } else {
      void syncOperationalData(
        { proposals: nextProposals, proposalHistory: nextHistory },
        'update'
      );
    }

    setFeedback({
      type: 'success',
      message:
        nextStatus === 'locked'
          ? `Proposal "${target.namaProposal}" dikunci. Seluruh data proposal & KPM di dalamnya kini tidak dapat diedit.`
          : `Kunci proposal "${target.namaProposal}" dibuka. Data kembali dapat diedit.`,
    });
  };

  const handleBulkSetProposalLock = (proposalIds: string[], nextStatus: ProposalLockStatus) => {
    if (!requirePermission('update', 'mengunci/membuka semua proposal')) return;
    if (proposalIds.length === 0) return;

    const currentProposals = proposalsRef.current;
    const idSet = new Set(proposalIds);
    const affected = currentProposals.filter((p) => idSet.has(p.id) && p.status !== nextStatus);
    if (affected.length === 0) return;

    const nowIso = new Date().toISOString();
    const affectedIdSet = new Set(affected.map((p) => p.id));
    const nextProposals: ProposalRecord[] = currentProposals.map((p) =>
      affectedIdSet.has(p.id)
        ? {
            ...p,
            status: nextStatus,
            updatedAt: nowIso,
          }
        : p
    );

    const yearsInBatch = Array.from(new Set(affected.map((p) => p.tahun).filter(Boolean)));
    const scopeLabel =
      yearsInBatch.length === 1 ? `Tahun ${yearsInBatch[0]}` : 'Semua Tahun';
    const actEntry = createActivityHistoryEntry(
      nextStatus === 'locked' ? 'proposal_bulk_locked' : 'proposal_bulk_unlocked',
      {
        proposalName: affected.length === 1 ? affected[0].namaProposal : `Semua Proposal (${scopeLabel})`,
        detail:
          nextStatus === 'locked'
            ? `Mengunci sekaligus ${affected.length} proposal (${scopeLabel}).`
            : `Membuka kunci sekaligus ${affected.length} proposal (${scopeLabel}).`,
        tahun: yearsInBatch.length === 1 ? yearsInBatch[0] : selectedYear || '2026',
        action: nextStatus === 'locked' ? 'removed' : 'entered',
      }
    );
    const prevProposalsSnapshot = currentProposals;
    const prevHistorySnapshot = proposalHistoryRef.current;
    const nextHistory = [actEntry, ...prevHistorySnapshot];

    proposalsRef.current = nextProposals;
    proposalHistoryRef.current = nextHistory;
    latestDataRef.current = {
      ...latestDataRef.current,
      proposals: nextProposals,
      proposalHistory: nextHistory,
    };

    setProposals((prev) =>
      prev.map((p) =>
        affectedIdSet.has(p.id)
          ? {
              ...p,
              status: nextStatus,
              updatedAt: nowIso,
            }
          : p
      )
    );
    setProposalHistory((prev) => [actEntry, ...prev]);

    if (supabaseReadyRef.current) {
      if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
        setFeedback({
          type: 'error',
          message: 'Aksi ditolak: Aplikasi MASDETA wajib terhubung ke internet aktif.',
        });
        return;
      }
      void enqueueOperationalSync(async () => {
        try {
          await supabaseUpdateProposalLockStatus(
            affected.map((p) => ({
              id: p.id,
              tahun: p.tahun,
              namaProposal: p.namaProposal,
              status: nextStatus,
              updatedAt: nowIso,
            })),
            [actEntry]
          );
          return true;
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.message
              : err && typeof err === 'object' && 'message' in err
                ? String((err as { message: unknown }).message)
                : 'Gagal memperbarui status kunci massal.';
          setFeedback({
            type: 'error',
            message: `Gagal menyimpan status kunci massal ke Supabase: ${msg}`,
          });
          // Rollback state lokal langsung tanpa full refetch database
          proposalsRef.current = prevProposalsSnapshot;
          proposalHistoryRef.current = prevHistorySnapshot;
          latestDataRef.current = {
            ...latestDataRef.current,
            proposals: prevProposalsSnapshot,
            proposalHistory: prevHistorySnapshot,
          };
          setProposals(prevProposalsSnapshot);
          setProposalHistory(prevHistorySnapshot);
          return false;
        }
      });
    } else {
      void syncOperationalData(
        { proposals: nextProposals, proposalHistory: nextHistory },
        'update'
      );
    }

    setFeedback({
      type: 'success',
      message:
        nextStatus === 'locked'
          ? `${affected.length} proposal berhasil dikunci. Seluruh KPM di dalamnya ikut terkunci.`
          : `Kunci ${affected.length} proposal berhasil dibuka.`,
    });
  };

  const handleDeleteProposal = (proposalId: string) => {
    if (!requirePermission('delete', 'menghapus proposal')) return;
    const target = proposalsRef.current.find((p) => p.id === proposalId);
    if (!target) return;

    if (target.status === 'locked') {
      setFeedback({
        type: 'error',
        message: `Proposal "${target.namaProposal}" sedang Terkunci. Buka kunci terlebih dahulu untuk menghapusnya.`,
      });
      return;
    }

    // Pindahkan proposal ke Tempat Sampah 30 hari (berkas Drive tetap aman hingga dihapus permanen/kedaluwarsa)
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const actorName = currentUser?.nama || 'Petugas Internal';
    const trashEntry: TrashRecordItem = {
      id: `trash-prop-${target.id}-${Date.now()}`,
      kind: 'proposal',
      title: target.namaProposal,
      subtitle: `${target.tipe} · ${target.tahun} · Target ${target.jumlahKpm} KPM`,
      tahun: target.tahun,
      deletedAt: nowIso,
      expiresAt,
      deletedBy: actorName,
      proposalRecord: target,
    };
    const nextTrash = [trashEntry, ...trashBin];
    setTrashBin(nextTrash);
    void saveAppStateSlice('masdeta_trash_bin_v1', nextTrash);

    // Lepaskan KPM yang terikat pada proposal yang dihapus ke Database KPM agar tidak menjadi data yatim
    const targetNameLower = target.namaProposal.trim().toLowerCase();
    const detachedKpms: KpmRecord[] = [];
    const nextRecords = latestDataRef.current.records.map((rec) => {
      const belongsToProposal =
        rec.proposalId === proposalId ||
        (!rec.proposalId &&
          (rec.proposal || '').trim().toLowerCase() === targetNameLower &&
          String(rec.tahun) === String(target.tahun));
      if (!belongsToProposal) return rec;
      const updatedRec: KpmRecord = {
        ...rec,
        validasi: 'pending',
        proposal: '',
        proposalId: null,
        registerCode: '',
        updatedAt: nowIso,
      };
      detachedKpms.push(updatedRec);
      return updatedRec;
    });

    const nextProposals = proposalsRef.current.filter((p) => p.id !== proposalId);
    const deletedNotif: AppNotificationItem = {
      id: `notif-prop-del-${proposalId}-${Date.now()}`,
      type: 'proposal_deleted',
      title: 'Proposal Dihapus',
      message: `Proposal "${target.namaProposal}" (${target.tahun}) dipindahkan ke Tempat Sampah oleh ${actorName}.${
        detachedKpms.length > 0 ? ` ${detachedKpms.length} KPM dipindahkan ke Database KPM.` : ''
      }`,
      actorName,
      createdAt: nowIso,
      read: true,
      targetAction: 'proposals',
    };

    const actEntry = createActivityHistoryEntry('proposal_deleted', {
      proposalName: target.namaProposal,
      detail: `Memindahkan proposal "${target.namaProposal}" (${target.tipe}, ${target.tahun}) ke Tempat Sampah${
        detachedKpms.length > 0 ? ` (${detachedKpms.length} KPM dialihkan ke Database KPM)` : ''
      }.`,
      tahun: target.tahun,
      action: 'removed',
      actorName,
    });
    const nextHistory = [actEntry, ...proposalHistoryRef.current];

    notifiedDeletedProposalIdsRef.current.add(proposalId);
    seenNotificationIdsRef.current.add(deletedNotif.id);
    setAppNotifications((prev) => [deletedNotif, ...prev].slice(0, 25));

    proposalsRef.current = nextProposals;
    proposalHistoryRef.current = nextHistory;
    latestDataRef.current = {
      ...latestDataRef.current,
      records: nextRecords,
      proposals: nextProposals,
      proposalHistory: nextHistory,
    };

    if (detachedKpms.length > 0) {
      setRecords(nextRecords);
    }
    setProposals((prev) => prev.filter((p) => p.id !== proposalId));
    const deletedSlotKey = getProposalSlotKey(target.id, target.namaProposal, target.tahun, proposals);
    if (proposalSlotMapRef.current[deletedSlotKey]) {
      const nextSlotMap = { ...proposalSlotMapRef.current };
      delete nextSlotMap[deletedSlotKey];
      persistProposalSlotMap(nextSlotMap, nextRecords, nextProposals);
    }
    if (proposalRabMap[proposalId]) {
      const prevRabMap = proposalRabMap;
      const nextRabMap = { ...prevRabMap };
      delete nextRabMap[proposalId];
      setProposalRabMap(nextRabMap);
      void deleteProposalRabConfigFromSupabase(proposalId, prevRabMap);
    }
    if (proposalBastMapRef.current[proposalId]) {
      const nextBastMap = { ...proposalBastMapRef.current };
      delete nextBastMap[proposalId];
      proposalBastMapRef.current = nextBastMap;
      setProposalBastMap(nextBastMap);
      void saveDocumentTemplateInSupabase('proposal_bast', 'masdeta_proposal_bast_v1', nextBastMap);
    }
    if (proposalReportMetaMapRef.current[proposalId]) {
      const nextReportMetaMap = { ...proposalReportMetaMapRef.current };
      delete nextReportMetaMap[proposalId];
      proposalReportMetaMapRef.current = nextReportMetaMap;
      setProposalReportMetaMap(nextReportMetaMap);
      try {
        localStorage.setItem(
          'masdeta_slice_masdeta_proposal_report_meta_v1',
          JSON.stringify(nextReportMetaMap)
        );
      } catch {
        // Abaikan error cache lokal
      }
      void saveAppStateSlice('masdeta_proposal_report_meta_v1', nextReportMetaMap);
    }
    setProposalHistory((prev) => [actEntry, ...prev]);
    if (activeProposalId === proposalId) {
      setActiveProposalId(null);
      setSubView('none');
      setActiveTab('proposal');
    }

    if (supabaseReadyRef.current) {
      if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
        setFeedback({
          type: 'error',
          message: 'Aksi ditolak: Aplikasi MASDETA wajib terhubung ke internet aktif.',
        });
        return;
      }
      void enqueueOperationalSync(async () => {
        try {
          if (detachedKpms.length > 0) {
            await upsertKpmRecordsBatchInSupabase({
              records: detachedKpms,
              proposals: nextProposals,
              pengelolaList,
            });
          }
          await supabaseDeleteProposalDirect(target, [actEntry]);
          return true;
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.message
              : err && typeof err === 'object' && 'message' in err
                ? String((err as { message: unknown }).message)
                : 'Gagal menghapus proposal.';
          setFeedback({
            type: 'error',
            message: `Gagal menghapus proposal di Supabase: ${msg}`,
          });
          return false;
        }
      });
    } else {
      void syncOperationalData(
        { records: nextRecords, proposals: nextProposals, proposalHistory: nextHistory },
        'delete'
      );
    }

    setFeedback({
      type: 'success',
      message: `Proposal "${target.namaProposal}" (${target.tahun}) dipindahkan ke Tempat Sampah (tersimpan 30 hari)${
        detachedKpms.length > 0 ? `. ${detachedKpms.length} KPM dialihkan aman ke Database KPM.` : '.'
      }`,
    });
  };

  const handleLogin = async (
    identifier: string,
    password: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
      return {
        ok: false,
        error: 'Koneksi internet aktif wajib tersedia untuk masuk ke MASDETA.',
      };
    }
    if (supabaseReadyRef.current) {
      try {
        const res = await supabaseLogin(identifier, password);
        if (!res.ok || !res.user) {
          return {
            ok: false,
            error: res.error || 'Username/email atau kata sandi tidak sesuai.',
          };
        }
        const [users, unreadCount] = await Promise.all([
          supabaseFetchInternalUsers(),
          supabaseFetchUnreadChatCount(res.user.id).catch(() => 0),
        ]);
        if (users.length > 0) {
          const loggedInId = res.user.id;
          const nowIso = new Date().toISOString();
          if (!res.user.presenceManual) {
            desiredAutoPresenceRef.current = 'online';
          }
          setInternalUsers(
            users.map((u) =>
              u.id === loggedInId && !u.presenceManual
                ? { ...u, presenceStatus: 'online', lastActiveAt: nowIso }
                : u
            )
          );
        }
        chatLoadedOnceRef.current = false;
        setDirectMessages([]);
        setRemoteUnreadChatCount(unreadCount);

        const supaToken = `supabase-session-${res.user.id}`;
        // Tandai sesi sudah di-bootstrap agar useEffect bootstrapSession tidak double-fetch!
        bootstrappedSessionKeyRef.current = res.user.id;
        setSessionToken(supaToken);
        setSessionUserId(res.user.id);
        try {
          localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, supaToken);
          localStorage.setItem(SESSION_STORAGE_KEY, res.user.id);
        } catch {
          // Ignore
        }
        await loadOrBootstrapOperationalData(supaToken, res.user, true);
        setSubView('none');
        setActiveTab('dashboard');
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Gagal masuk ke Supabase.',
        };
      }
    }

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: identifier, identifier, password }),
      });
      const data = (await res.json()) as {
        error?: string;
        token?: string;
        user?: InternalUser;
        users?: InternalUser[];
        messages?: DirectChatMessage[];
      };
      if (!res.ok || !data.user || !data.token) {
        return {
          ok: false,
          error: data.error || 'Username/email atau kata sandi tidak sesuai.',
        };
      }

      if (Array.isArray(data.users)) {
        setInternalUsers(data.users);
      }
      if (Array.isArray(data.messages)) {
        seedChatNotificationBaseline(data.user.id, data.messages);
        setDirectMessages(data.messages);
      } else {
        seedChatNotificationBaseline(data.user.id, []);
      }
      setSessionToken(data.token);
      setSessionUserId(data.user.id);
      try {
        localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, data.token);
        localStorage.setItem(SESSION_STORAGE_KEY, data.user.id);
      } catch {
        // Ignore
      }
      await loadOrBootstrapOperationalData(data.token, data.user, false);
      setSubView('none');
      setActiveTab('dashboard');
      return { ok: true };
    } catch {
      return { ok: false, error: 'Gagal terhubung ke server autentikasi.' };
    }
  };

  const handleRegister = async (payload: {
    nama: string;
    username: string;
    email: string;
    kontak: string;
    password: string;
    fotoDataUrl?: string;
    fotoThumbnailUrl?: string;
    fotoFileId?: string;
  }): Promise<{ ok: boolean; error?: string; message?: string }> => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
      return {
        ok: false,
        error: 'Koneksi internet aktif wajib tersedia untuk mendaftarkan akun.',
      };
    }
    if (supabaseReadyRef.current) {
      try {
        const res = await supabaseRegisterInternalUser({
          ...payload,
          jabatan: 'Menunggu Penetapan SuperAdmin',
        });
        if (!res.ok || !res.user) {
          return { ok: false, error: res.error || 'Gagal mendaftar.' };
        }
        setInternalUsers((prev) => [
          res.user as InternalUser,
          ...prev.filter((u) => u.id !== res.user?.id),
        ]);
        return {
          ok: true,
          message:
            'Pendaftaran berhasil dikirim ke Supabase. Menunggu persetujuan & penetapan jabatan oleh SuperAdmin.',
        };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Gagal mendaftar.',
        };
      }
    }

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        error?: string;
        message?: string;
        user?: InternalUser;
      };
      if (!res.ok || !data.user) {
        return { ok: false, error: data.error || 'Gagal mendaftar.' };
      }
      setInternalUsers((prev) => [
        data.user as InternalUser,
        ...prev.filter((u) => u.id !== data.user?.id),
      ]);
      return {
        ok: true,
        message:
          data.message ||
          'Pendaftaran berhasil dikirim. Menunggu persetujuan & penetapan jabatan oleh SuperAdmin.',
      };
    } catch {
      return { ok: false, error: 'Gagal terhubung ke server.' };
    }
  };

  const handleVerifySuperAdminPassword = async (
    password: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
      return {
        ok: false,
        error: 'Mode Offline (Read-Only): Verifikasi SuperAdmin memerlukan koneksi internet aktif.',
      };
    }
    if (supabaseReadyRef.current && currentUser) {
      return supabaseVerifyUserPassword(currentUser.id, password);
    }

    try {
      const res = await authFetch(
        '/api/auth/verify-password',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password }),
        },
        undefined,
        true
      );
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        return { ok: false, error: data.error || 'Kata sandi salah.' };
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Gagal terhubung ke server autentikasi.' };
    }
  };

  const executeLogout = async () => {
    setPendingLogoutConfirmCount(null);
    if (supabaseReadyRef.current && currentUser && !currentUser.presenceManual) {
      await supabaseSetUserPresence(currentUser.id, 'offline', false).catch(() => {});
    }
    const token = sessionTokenRef.current;
    if (token && !supabaseReadyRef.current) {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    wsRef.current?.close();
    wsRef.current = null;
    clearSessionState();
    scrollMemoryRef.current = {};
    pendingScrollModeRef.current = null;
    setRecapDrillTarget(null);
    setSelectedPengelolaDrill(null);
    setSelectedPekerjaanDrill(null);
    setSelectedDtsenDrill(null);
    setMenuSection('root');
    setSubView('none');
    setActiveTab('dashboard');
  };

  const handleLogout = async () => {
    const pendingJobsCount = getPendingPhotoUploadJobs().filter((j) => !j.corrupted).length;
    if (pendingJobsCount > 0) {
      setPendingLogoutConfirmCount(pendingJobsCount);
      return;
    }
    await executeLogout();
  };

  const handleUpdateProfile = async (patch: {
    nama: string;
    jabatan: string;
    kontak: string;
    fotoDataUrl?: string | null;
    fotoThumbnailUrl?: string | null;
    fotoFileId?: string | null;
    newPassword?: string;
    presenceManual: boolean;
    presenceStatus: UserPresenceStatus;
  }): Promise<{ ok: boolean; error?: string }> => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
      return {
        ok: false,
        error: 'Mode Offline (Read-Only): Profil tidak dapat diubah saat offline.',
      };
    }
    if (!currentUser) return { ok: false, error: 'Sesi tidak ditemukan.' };

    if (supabaseReadyRef.current) {
      try {
        if (patch.newPassword?.trim()) {
          await supabaseAdminControlInternalUser(currentUser.id, {
            newPassword: patch.newPassword.trim(),
          });
        }
        const updated = await supabaseUpdateInternalUserProfile(currentUser.id, patch);
        desiredAutoPresenceRef.current = patch.presenceStatus;
        if (updated) {
          setInternalUsers((prev) =>
            prev.some((u) => u.id === updated.id)
              ? prev.map((u) => (u.id === updated.id ? updated : u))
              : [...prev, updated]
          );
        }
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Gagal memperbarui profil di Supabase.',
        };
      }
    }

    try {
      const res = await authFetch(`/api/users/${encodeURIComponent(currentUser.id)}/profile`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as { error?: string; user?: InternalUser };
      if (!res.ok || !data.user) {
        return { ok: false, error: data.error || 'Gagal memperbarui profil.' };
      }
      setInternalUsers((prev) =>
        prev.some((u) => u.id === data.user?.id)
          ? prev.map((u) => (u.id === data.user?.id ? (data.user as InternalUser) : u))
          : [...prev, data.user as InternalUser]
      );
      return { ok: true };
    } catch {
      return { ok: false, error: 'Gagal terhubung ke server.' };
    }
  };

  const handleAdminControlUser = async (
    userId: string,
    patch: {
      status?: InternalUserStatus;
      role?: InternalUserRole;
      permissions?: UserPermissions;
      nama?: string;
      jabatan?: string;
      kontak?: string;
      newPassword?: string;
    }
  ) => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
      setFeedback({
        type: 'error',
        message: 'Mode Offline (Read-Only): Perubahan akses user memerlukan koneksi internet aktif.',
      });
      return;
    }
    if (!currentUser || currentUser.role !== 'SuperAdmin') {
      setFeedback({
        type: 'error',
        message: 'Hanya SuperAdmin yang dapat mengatur status, peran, dan izin Admin.',
      });
      return;
    }

    if (supabaseReadyRef.current) {
      try {
        const updatedUser = await supabaseAdminControlInternalUser(userId, patch);
        if (updatedUser) {
          setInternalUsers((prev) =>
            prev.map((u) => (u.id === userId ? updatedUser : u))
          );
        }
      } catch (err) {
        setFeedback({
          type: 'error',
          message: err instanceof Error ? err.message : 'Gagal memperbarui akses user.',
        });
      }
      return;
    }

    try {
      const res = await authFetch(`/api/users/${encodeURIComponent(userId)}/admin-control`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as { error?: string; users?: InternalUser[] };
      if (!res.ok) {
        setFeedback({ type: 'error', message: data.error || 'Gagal memperbarui akses user.' });
        return;
      }
      if (Array.isArray(data.users)) {
        setInternalUsers(mergeFetchedInternalUsers(data.users));
      }
    } catch {
      setFeedback({ type: 'error', message: 'Gagal terhubung ke server saat mengubah akses user.' });
    }
  };

  const handleDeleteInternalUser = async (userId: string) => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
      setFeedback({
        type: 'error',
        message: 'Mode Offline (Read-Only): Penghapusan akun memerlukan koneksi internet aktif.',
      });
      return;
    }
    if (!currentUser || currentUser.role !== 'SuperAdmin') {
      setFeedback({
        type: 'error',
        message: 'Hanya SuperAdmin yang dapat menghapus akun pengguna.',
      });
      return;
    }

    if (supabaseReadyRef.current) {
      try {
        await supabaseDeleteInternalUser(userId);
        setInternalUsers((prev) => prev.filter((u) => u.id !== userId));
        setFeedback({ type: 'success', message: 'Akun pengguna berhasil dihapus dari Supabase.' });
      } catch (err) {
        setFeedback({
          type: 'error',
          message: err instanceof Error ? err.message : 'Gagal menghapus akun pengguna.',
        });
      }
      return;
    }

    try {
      const res = await authFetch(`/api/users/${encodeURIComponent(userId)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = (await res.json()) as { error?: string; users?: InternalUser[] };
      if (!res.ok) {
        setFeedback({ type: 'error', message: data.error || 'Gagal menghapus akun pengguna.' });
        return;
      }
      if (Array.isArray(data.users)) {
        setInternalUsers(mergeFetchedInternalUsers(data.users));
      }
      setFeedback({ type: 'success', message: 'Akun pengguna berhasil dihapus.' });
    } catch {
      setFeedback({ type: 'error', message: 'Gagal terhubung ke server saat menghapus akun.' });
    }
  };

  const handleAdminDataAction = async (action: AdminDataActionType) => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
      setFeedback({
        type: 'error',
        message: 'Mode Offline (Read-Only): Kontrol reset data memerlukan koneksi internet aktif.',
      });
      return;
    }
    if (!currentUser || currentUser.role !== 'SuperAdmin') {
      setFeedback({
        type: 'error',
        message: 'Hanya SuperAdmin yang berhak menjalankan kontrol reset data.',
      });
      return;
    }

    if (supabaseReadyRef.current) {
      try {
        lastLocalSyncAtRef.current = Date.now();
        await runAdminDataActionInSupabase(action);
        invalidateMasterReferenceCache();
        try {
          localStorage.setItem('masdeta_csv_seed_ptk_kota_2026_v1', 'done');
        } catch {
          // Ignore storage write error
        }
        // Perbarui state lokal langsung sesuai aksi tanpa menarik ulang seluruh database
        if (action === 'delete_all_kpm') {
          applyRemoteOperationalState({
            records: [],
            kpmAuditLogs: [],
          });
          persistProposalSlotMap({});
          setReconcileSnapshots({});
          setActiveKpmId(null);
          setFeedback({
            type: 'success',
            message: 'Seluruh data KPM dan log audit KPM telah dihapus.',
          });
        } else if (action === 'delete_all_proposal') {
          applyRemoteOperationalState({
            records: [],
            proposals: [],
            proposalHistory: [],
            kpmAuditLogs: [],
          });
          persistProposalSlotMap({});
          setProposalRabMap({});
          setProposalStyleHistory([]);
          setProposalBastMap({});
          setReconcileSnapshots({});
          setActiveProposalId(null);
          setActiveKpmId(null);
          setFeedback({
            type: 'success',
            message: 'Seluruh daftar proposal, KPM terkait, RAB, dan rekam jejak telah dihapus.',
          });
        } else if (action === 'delete_all_items') {
          applyRemoteOperationalState({ items: [] });
          setFeedback({
            type: 'success',
            message: 'Seluruh katalog item dan sub-item telah dikosongkan.',
          });
        } else if (action === 'delete_all_data') {
          applyRemoteOperationalState({
            records: [],
            proposals: [],
            proposalHistory: [],
            kpmAuditLogs: [],
            pengelolaList: [],
          });
          persistProposalSlotMap({});
          setProposalRabMap({});
          setProposalStyleHistory([]);
          setProposalBastMap({});
          setReconcileSnapshots({});
          setTrashBin([]);
          setSchedules([]);
          setActiveKpmId(null);
          setActiveProposalId(null);
          setFeedback({
            type: 'success',
            message: 'Seluruh data KPM, proposal, RAB, jadwal, pengelola, dan riwayat telah dihapus.',
          });
        } else if (action === 'reset_total') {
          applyRemoteOperationalState({
            records: [],
            proposals: [],
            proposalHistory: [],
            kpmAuditLogs: [],
            items: [],
            pengelolaList: [],
            pekerjaanList: [],
          });
          persistProposalSlotMap({});
          setProposalRabMap({});
          setProposalStyleHistory([]);
          setProposalBastMap({});
          setReconcileSnapshots({});
          setTrashBin([]);
          setSchedules([]);
          setDirectMessages([]);
          setRemoteUnreadChatCount(0);
          setActiveKpmId(null);
          setActiveProposalId(null);
          setFeedback({
            type: 'success',
            message:
              'Reset total selesai. Seluruh data proposal, KPM, RAB, jadwal, item, pengelola, pekerjaan, dan riwayat chat telah dikosongkan.',
          });
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : err && typeof err === 'object' && 'message' in err
              ? String((err as { message: unknown }).message)
              : 'Gagal menjalankan kontrol data Supabase.';
        setFeedback({
          type: 'error',
          message: msg,
        });
      }
      return;
    }

    try {
      const res = await authFetch('/api/admin/data-action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        state?: OperationalDataPayload;
      };
      if (!res.ok || !data.state) {
        setFeedback({
          type: 'error',
          message: data.error || 'Gagal menjalankan kontrol data pada server.',
        });
        return;
      }

      try {
        localStorage.setItem('masdeta_csv_seed_ptk_kota_2026_v1', 'done');
      } catch {
        // Ignore storage write error
      }

      applyRemoteOperationalState(data.state);

      if (action === 'delete_all_kpm') {
        persistProposalSlotMap({});
        setActiveKpmId(null);
        setFeedback({
          type: 'success',
          message: 'Seluruh data KPM dan log audit KPM telah dihapus.',
        });
      } else if (action === 'delete_all_proposal') {
        persistProposalSlotMap({});
        setActiveProposalId(null);
        setActiveKpmId(null);
        setFeedback({
          type: 'success',
          message: 'Seluruh daftar proposal, KPM terkait, dan rekam jejak telah dihapus.',
        });
      } else if (action === 'delete_all_items') {
        setFeedback({
          type: 'success',
          message: 'Seluruh katalog item dan sub-item telah dikosongkan.',
        });
      } else if (action === 'delete_all_data') {
        persistProposalSlotMap({});
        setActiveKpmId(null);
        setActiveProposalId(null);
        setFeedback({
          type: 'success',
          message: 'Seluruh data KPM, proposal, item, wilayah, pengelola, dan riwayat telah dihapus.',
        });
      } else if (action === 'reset_total') {
        persistProposalSlotMap({});
        setDirectMessages([]);
        setActiveKpmId(null);
        setActiveProposalId(null);
        setFeedback({
          type: 'success',
          message: 'Reset total selesai. Seluruh data aplikasi dan riwayat chat telah dikosongkan.',
        });
      }
    } catch {
      setFeedback({
        type: 'error',
        message: 'Gagal terhubung ke server saat menjalankan kontrol reset data.',
      });
    }
  };

  const handleRegisterInternalUser = async (user: {
    nama: string;
    username?: string;
    email: string;
    jabatan: string;
    kontak: string;
    role: InternalUserRole;
    password?: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
      return {
        ok: false,
        error: 'Mode Offline (Read-Only): Pendaftaran user memerlukan koneksi internet aktif.',
      };
    }
    const initialPassword = user.password?.trim() || 'masdeta123';

    if (supabaseReadyRef.current) {
      try {
        const res = await supabaseCreateInternalUserBySuperAdmin({
          ...user,
          password: initialPassword,
        });
        if (!res.ok || !res.user) {
          const errMsg = res.error || 'Gagal menambahkan user baru.';
          setFeedback({ type: 'error', message: errMsg });
          return { ok: false, error: errMsg };
        }
        setInternalUsers((prev) => {
          const exists = prev.some((u) => u.id === res.user!.id);
          return exists
            ? prev.map((u) => (u.id === res.user!.id ? res.user! : u))
            : [res.user!, ...prev];
        });
        setFeedback({
          type: 'success',
          message: `Akun "${user.nama}" (${user.email}) aktif ditambahkan di Supabase dengan kata sandi awal: ${initialPassword}`,
        });
        return { ok: true };
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Gagal terhubung ke Supabase.';
        setFeedback({ type: 'error', message: errMsg });
        return { ok: false, error: errMsg };
      }
    }

    try {
      const res = await authFetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...user,
          password: initialPassword,
          permissions:
            user.role === 'SuperAdmin'
              ? { add: true, update: true, delete: true }
              : user.role === 'Viewer'
                ? { add: false, update: false, delete: false }
                : { add: true, update: true, delete: false },
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        user?: InternalUser;
        users?: InternalUser[];
      };
      if (!res.ok || !data.user) {
        const errMsg = data.error || 'Gagal menambahkan user baru.';
        setFeedback({ type: 'error', message: errMsg });
        return { ok: false, error: errMsg };
      }

      if (Array.isArray(data.users)) {
        setInternalUsers(mergeFetchedInternalUsers(data.users));
      } else {
        setInternalUsers((prev) => [data.user as InternalUser, ...prev]);
      }

      setFeedback({
        type: 'success',
        message: `Akun "${user.nama}" (${user.email}) aktif ditambahkan dengan kata sandi awal: ${initialPassword}`,
      });
      return { ok: true };
    } catch {
      const errMsg = 'Gagal terhubung ke server.';
      setFeedback({ type: 'error', message: errMsg });
      return { ok: false, error: errMsg };
    }
  };

  const handleSendChatMessage = async (
    recipientId: string,
    text: string,
    sharedKpm?: SharedKpmCard
  ) => {
    if (!currentUser) return;
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) {
      setFeedback({
        type: 'error',
        message: 'Koneksi internet aktif diperlukan untuk mengirim pesan.',
      });
      throw new Error('Offline');
    }

    if (supabaseReadyRef.current) {
      const savedMsg = await supabaseSendDirectMessage({
        senderId: currentUser.id,
        recipientId,
        text,
        sharedKpm,
      });
      prevMessageIdsRef.current.add(savedMsg.id);
      setDirectMessages((prev) =>
        prev.some((m) => m.id === savedMsg.id) ? prev : [...prev, savedMsg]
      );
      return;
    }

    const clientMsgId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const res = await authFetch('/api/chat/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: clientMsgId,
        recipientId,
        text,
        sharedKpm,
      }),
    });
    const data = (await res.json()) as { message?: DirectChatMessage };
    if (res.ok && data.message) {
      const savedMsg = data.message;
      setDirectMessages((prev) =>
        prev.some((m) => m.id === savedMsg.id) ? prev : [...prev, savedMsg]
      );
    }
  };

  const handleShareKpmToChat = async (
    recipientId: string,
    card: SharedKpmCard,
    messageText: string
  ) => {
    await handleSendChatMessage(recipientId, messageText, card);
    openChatView(recipientId);
    setFeedback({
      type: 'success',
      message: `Kartu KPM "${card.nama}" berhasil dikirim ke chat.`,
    });
  };

  const handleRequestPushPermission = async () => {
    if (Capacitor.isNativePlatform()) {
      try {
        const res = await LocalNotifications.requestPermissions();
        const mapped: NotificationPermission =
          res.display === 'granted'
            ? 'granted'
            : res.display === 'denied'
              ? 'denied'
              : 'default';
        setPushPermission(mapped);
        if (mapped === 'granted') {
          await ensureAndroidNotificationChannel();
          setPushEnabled(true);
          try {
            localStorage.setItem(PUSH_ENABLED_STORAGE_KEY, 'true');
          } catch {
            // Ignore
          }
          void triggerPushNotification(
            'Notifikasi MASDETA Aktif',
            'Pesan masuk dan pemberitahuan penting akan muncul di notifikasi Android Anda.'
          );
        }
      } catch {
        // Ignore
      }
      return;
    }

    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPushPermission('unsupported');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setPushPermission(result);
      if (result === 'granted') {
        setPushEnabled(true);
        try {
          localStorage.setItem(PUSH_ENABLED_STORAGE_KEY, 'true');
        } catch {
          // Ignore
        }
        void triggerPushNotification(
          'Notifikasi MASDETA Aktif',
          'Pesan langsung antar Admin & SuperAdmin akan muncul sebagai notifikasi push.'
        );
      }
    } catch {
      // Ignore
    }
  };

  const handleTogglePushEnabled = (enabled: boolean) => {
    setPushEnabled(enabled);
    void setNativeNotifierEnabled(enabled);
    try {
      localStorage.setItem(PUSH_ENABLED_STORAGE_KEY, enabled ? 'true' : 'false');
    } catch {
      // Ignore
    }
  };

  const openChatView = (peerId?: string) => {
    navigateForwardScroll();
    setFeedback(null);
    setIncomingToast(null);
    setReturnToTab(activeTab);
    setActiveChatPeerId(peerId ?? null);
    setSubView('chat');
    void syncIncomingMessagesRef.current();
    if (peerId) {
      void handleMarkChatRead(peerId);
    }
  };
  openChatViewRef.current = openChatView;

  const openProfileView = () => {
    navigateForwardScroll();
    setFeedback(null);
    setReturnToTab(activeTab);
    setSubView('profile');
  };

  const openNotificationsView = () => {
    navigateForwardScroll();
    setFeedback(null);
    setReturnToTab(activeTab);
    setBellAckChatCount(unreadChatCount);
    setAppNotifications((prev) =>
      prev.some((n) => !n.read) ? prev.map((n) => ({ ...n, read: true })) : prev
    );
    setSubView('notifications');
  };

  const handleTransferProposalKpms = async (
    kpmIds: string[],
    targetProposalId: string
  ): Promise<boolean> => {
    if (!requirePermission('update', 'memindahkan KPM antar proposal')) return false;

    const targetProposal = proposals.find((p) => p.id === targetProposalId);
    if (!targetProposal) {
      setFeedback({
        type: 'error',
        message: 'Proposal tujuan transfer tidak ditemukan.',
      });
      return false;
    }

    if (targetProposal.status === 'locked') {
      setFeedback({
        type: 'error',
        message: `Proposal tujuan "${targetProposal.namaProposal}" sedang Terkunci.`,
      });
      return false;
    }

    const selectedIdSet = new Set(kpmIds);
    const eligibleTargets = records.filter((rec) => {
      if (!selectedIdSet.has(rec.id)) return false;
      if (
        rec.proposal === targetProposal.namaProposal &&
        rec.tahun === targetProposal.tahun
      ) {
        return false;
      }
      const sourceProposal =
        proposals.find(
          (p) => p.namaProposal === rec.proposal && p.tahun === rec.tahun
        ) ?? proposals.find((p) => p.namaProposal === rec.proposal);
      if (sourceProposal?.status === 'locked') {
        return false;
      }
      return true;
    });

    if (eligibleTargets.length === 0) {
      setFeedback({
        type: 'error',
        message:
          'Tidak ada KPM yang dapat ditransfer (pastikan proposal asal dan tujuan berstatus Terbuka).',
      });
      return false;
    }

    const now = new Date().toISOString();
    const eligibleIdSet = new Set(eligibleTargets.map((t) => t.id));
    const targetDomicile = resolveProposalDomicile(
      targetProposal.namaProposal,
      proposals,
      targetProposal.tahun,
      wilayahList
    );

    const addedAuditLogs: KpmAuditLogEntry[] = [];
    const addedHistoryEntries: ProposalKpmHistoryEntry[] = [];

    eligibleTargets.forEach((prev, idx) => {
      const changes: KpmAuditLogEntry['changes'] = [
        {
          field: 'Proposal',
          before: prev.proposal,
          after: targetProposal.namaProposal,
        },
      ];
      if (prev.tahun !== targetProposal.tahun) {
        changes.push({
          field: 'Tahun',
          before: prev.tahun,
          after: targetProposal.tahun,
        });
      }

      addedAuditLogs.push({
        id: `audit-transfer-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        kpmId: prev.id,
        action: 'updated',
        actorName: currentActor.nama,
        actorEmail: currentActor.email,
        timestamp: now,
        proposal: targetProposal.namaProposal,
        tahun: targetProposal.tahun,
        changes,
      });

      addedHistoryEntries.push(
        {
          id: `hist-in-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          tahun: targetProposal.tahun,
          proposalName: targetProposal.namaProposal,
          kpmId: prev.id,
          kpmName: prev.nama,
          registerCode: prev.registerCode,
          action: 'moved_in',
          fromProposal: prev.proposal,
          toProposal: targetProposal.namaProposal,
          actorName: currentActor.nama,
          timestamp: now,
        },
        {
          id: `hist-out-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          tahun: prev.tahun,
          proposalName: prev.proposal,
          kpmId: prev.id,
          kpmName: prev.nama,
          registerCode: prev.registerCode,
          action: 'moved_out',
          fromProposal: prev.proposal,
          toProposal: targetProposal.namaProposal,
          actorName: currentActor.nama,
          timestamp: now,
        }
      );
    });

    const mapped = records.map((rec) =>
      eligibleIdSet.has(rec.id)
        ? {
            ...rec,
            proposalId: targetProposal.id,
            proposal: targetProposal.namaProposal,
            tahun: targetProposal.tahun,
            kabKota: targetDomicile.kabKota || rec.kabKota,
            kecamatan: targetDomicile.kecamatan || rec.kecamatan,
            kelurahan: targetDomicile.kelurahan || rec.kelurahan,
            updatedAt: now,
          }
        : rec
    );

    let nextSlotMap = vacateKpmSlotsInMap(
      proposalSlotMapRef.current,
      eligibleTargets,
      records,
      proposals,
      items,
      wilayahList
    );
    for (const transferred of eligibleTargets) {
      nextSlotMap = assignKpmToProposalSlot(
        nextSlotMap,
        targetProposal.id,
        targetProposal.namaProposal,
        targetProposal.tahun,
        transferred.id,
        null,
        mapped,
        proposals,
        items,
        wilayahList
      );
    }

    const nextRecords = recalculateProposalRegisterCodes(
      mapped,
      proposals,
      items,
      wilayahList,
      nextSlotMap
    );
    const nextAuditLogs = [...addedAuditLogs, ...kpmAuditLogs];
    const nextProposalHistory = [...addedHistoryEntries, ...proposalHistory];

    const prevTransferById = new Map(records.map((r) => [r.id, r]));
    const changedTransferRecords = nextRecords.filter(
      (r) => eligibleIdSet.has(r.id) || prevTransferById.get(r.id)?.registerCode !== r.registerCode
    );
    const ok = supabaseReadyRef.current
      ? await runSupabaseMutation(
          () =>
            upsertKpmRecordsBatchInSupabase({
              records: changedTransferRecords,
              proposals,
              pengelolaList,
              auditLogs: addedAuditLogs,
              historyEntries: addedHistoryEntries,
              includeDeliveries: false,
            }),
          'Gagal mentransfer KPM ke Supabase'
        )
      : await syncOperationalData(
          {
            records: nextRecords,
            kpmAuditLogs: nextAuditLogs,
            proposalHistory: nextProposalHistory,
          },
          'update'
        );
    if (!ok) return false;

    const slotMapBeforePersist = proposalSlotMapRef.current;
    if (nextSlotMap !== slotMapBeforePersist) {
      persistProposalSlotMap(nextSlotMap, nextRecords, proposals);
    }
    const transferVacatedLogs: ProposalChangeLogEntry[] = eligibleTargets.map((prev, idx) => {
      const prevPropObj =
        (prev.proposalId ? proposals.find((p) => p.id === prev.proposalId) : undefined) ??
        proposals.find((p) => p.namaProposal === prev.proposal && p.tahun === prev.tahun) ??
        proposals.find((p) => p.namaProposal === prev.proposal);
      const slotNum = getKpmSlotNumberInProposal(
        prev,
        records,
        proposals,
        items,
        wilayahList,
        slotMapBeforePersist
      );
      return {
        id: `pchg-tr-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        proposalId: prevPropObj?.id || prev.proposalId || '',
        proposalName: prev.proposal,
        tahun: prev.tahun || prevPropObj?.tahun || '',
        slotNumber: slotNum,
        kind: 'kpm_vacated' as const,
        oldKpmId: prev.id,
        oldKpmName: prev.nama,
        oldNik: prev.nikKtp,
        oldItem: prev.item,
        oldKelurahan: prev.kelurahan,
        reason: `Ditransfer ke ${targetProposal.namaProposal} (${targetProposal.tahun})`,
        source: 'auto' as const,
        actorName: currentActor.nama,
        timestamp: now,
      };
    });
    if (transferVacatedLogs.length > 0) {
      appendProposalChangeLogs(transferVacatedLogs);
    }
    setKpmAuditLogs(nextAuditLogs);
    setProposalHistory(nextProposalHistory);
    setRecords(nextRecords);
    setFeedback({
      type: 'success',
      message: `${eligibleTargets.length} KPM berhasil ditransfer ke "${targetProposal.namaProposal}" (${targetProposal.tahun}).`,
    });
    return true;
  };

  const applyProposalSlotReorder = async (
    proposalName: string,
    tahun: string,
    target: { kind: 'kpm'; kpmId: string } | { kind: 'empty'; slotNumber: number },
    mode: { kind: 'direction'; direction: 'up' | 'down' } | { kind: 'index'; targetIndex: number }
  ) => {
    if (!requirePermission('update', 'mengubah urutan nomor slot KPM')) return;
    const prop =
      proposals.find((p) => p.namaProposal === proposalName && p.tahun === tahun) ??
      proposals.find((p) => p.namaProposal === proposalName);
    if (prop?.status === 'locked') {
      setFeedback({
        type: 'error',
        message: `Proposal "${prop.namaProposal}" berstatus Terkunci.`,
      });
      return;
    }

    const slotKey = getProposalSlotKey(prop?.id, proposalName, tahun, proposals);
    const beforeMerged = buildMergedProposalSlots({
      groupRecords: records.filter(
        (r) =>
          r.validasi === 'accepted' &&
          getProposalSlotKey(r.proposalId, r.proposal, r.tahun, proposals) === slotKey
      ),
      slotState: resolveProposalSlotStateForGroup(
        proposalSlotMapRef.current,
        prop?.id,
        proposalName,
        tahun,
        proposals
      ).state,
      proposals,
      catalog: items,
      wilayahList,
    });

    let resolvedTargetIndex = 0;
    if (mode.kind === 'direction') {
      const curIdx = beforeMerged.findIndex((item) =>
        target.kind === 'kpm'
          ? item.kind === 'kpm' && item.record.id === target.kpmId
          : item.kind === 'empty' && item.slotNumber === target.slotNumber
      );
      if (curIdx < 0) return;
      resolvedTargetIndex = mode.direction === 'up' ? curIdx - 1 : curIdx + 1;
      if (resolvedTargetIndex < 0 || resolvedTargetIndex >= beforeMerged.length) return;
    } else {
      resolvedTargetIndex = mode.targetIndex;
    }

    const reorderResult = moveProposalSlotToIndex(
      proposalSlotMapRef.current,
      prop?.id,
      proposalName,
      tahun,
      target,
      resolvedTargetIndex,
      records,
      proposals,
      items,
      wilayahList,
      proposalReportMetaMapRef.current
    );
    if (!reorderResult) return;

    const { slotMap: nextSlotMap, itemUpdatesByKpmId } = reorderResult;
    const now = new Date().toISOString();
    const itemUpdateIds = new Set(Object.keys(itemUpdatesByKpmId));
    const recordsWithZoneItems =
      itemUpdateIds.size > 0
        ? records.map((r) => {
            const upd = itemUpdatesByKpmId[r.id];
            if (!upd) return r;
            return {
              ...r,
              item: upd.newItem,
              subItemDeliveries: {},
              updatedAt: now,
            };
          })
        : records;

    const nextRecords = mergeBastIntoRecords(
      recalculateProposalRegisterCodes(
        recordsWithZoneItems,
        proposals,
        items,
        wilayahList,
        nextSlotMap
      ),
      kpmBastMapRef.current
    );
    const afterMerged = buildMergedProposalSlots({
      groupRecords: nextRecords.filter(
        (r) =>
          r.validasi === 'accepted' &&
          getProposalSlotKey(r.proposalId, r.proposal, r.tahun, proposals) === slotKey
      ),
      slotState: nextSlotMap[slotKey],
      proposals,
      catalog: items,
      wilayahList,
    });
    const reasonSuffix =
      mode.kind === 'direction'
        ? mode.direction === 'up'
          ? 'Penyesuaian urutan naik/tukar'
          : 'Penyesuaian urutan turun/tukar'
        : 'Pemindahan urutan baris (drag & drop)';

    const { auditLogs: rawShiftAuditLogs, shiftedKpmIds } = buildSlotShiftAuditLogs({
      proposalName,
      tahun,
      beforeMerged,
      afterMerged,
      fieldLabel: 'Perubahan Urutan Slot Proposal',
      reasonSuffix,
      actorName: currentActor.nama,
      actorEmail: currentActor.email,
      timestamp: now,
    });

    // Tambahkan detail perubahan item otomatis sesuai zona kuota/hirarki jika ada
    const mergedShiftLogsByKpmId = new Map<string, KpmAuditLogEntry>(
      rawShiftAuditLogs.map((l) => [l.kpmId, l])
    );
    for (const [kpmId, upd] of Object.entries(itemUpdatesByKpmId)) {
      const itemChange = {
        field: 'Item Bantuan (Otomatis Sesuai Kuota/Hirarki Slot)',
        before: upd.oldItem || '-',
        after: `${upd.newItem} (Slot #${String(upd.slotNumber).padStart(2, '0')})`,
      };
      const existingLog = mergedShiftLogsByKpmId.get(kpmId);
      if (existingLog) {
        mergedShiftLogsByKpmId.set(kpmId, {
          ...existingLog,
          changes: [...existingLog.changes, itemChange],
        });
      } else {
        mergedShiftLogsByKpmId.set(kpmId, {
          id: `audit-slot-item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kpmId,
          action: 'updated',
          actorName: currentActor.nama,
          actorEmail: currentActor.email,
          timestamp: now,
          proposal: proposalName,
          tahun,
          changes: [itemChange],
        });
      }
    }
    const shiftAuditLogs = Array.from(mergedShiftLogsByKpmId.values());

    const prevById = new Map(records.map((r) => [r.id, r]));
    const changedRecords = nextRecords.filter(
      (r) =>
        shiftedKpmIds.has(r.id) ||
        itemUpdateIds.has(r.id) ||
        prevById.get(r.id)?.registerCode !== r.registerCode
    );
    const nextAuditLogs =
      shiftAuditLogs.length > 0 ? [...shiftAuditLogs, ...kpmAuditLogs] : kpmAuditLogs;

    persistProposalSlotMap(nextSlotMap, nextRecords, proposals);
    if (shiftAuditLogs.length > 0) {
      setKpmAuditLogs(nextAuditLogs);
    }
    setRecords(nextRecords);

    if (itemUpdateIds.size > 0) {
      const summaries = Object.values(itemUpdatesByKpmId)
        .slice(0, 2)
        .map((u) => `#${String(u.slotNumber).padStart(2, '0')} (${u.oldItem} → ${u.newItem})`);
      const extraCount = itemUpdateIds.size - summaries.length;
      setFeedback({
        type: 'success',
        message: `Urutan diperbarui. Item otomatis menyesuaikan kuota proposal: ${summaries.join(', ')}${extraCount > 0 ? ` (+${extraCount} lainnya)` : ''}.`,
      });
    } else if (mode.kind === 'index') {
      setFeedback({
        type: 'success',
        message: `Urutan KPM berhasil dipindahkan ke Nomor Urut #${String(resolvedTargetIndex + 1).padStart(2, '0')}.`,
      });
    }

    if (changedRecords.length > 0 || shiftAuditLogs.length > 0) {
      if (supabaseReadyRef.current) {
        void runSupabaseMutation(
          () =>
            upsertKpmRecordsBatchInSupabase({
              records: changedRecords,
              proposals,
              pengelolaList,
              auditLogs: shiftAuditLogs,
              includeDeliveries: itemUpdateIds.size > 0,
            }),
          'Gagal menyinkronkan urutan nomor KPM ke Supabase'
        );
      } else {
        void syncOperationalData(
          {
            records: nextRecords,
            ...(shiftAuditLogs.length > 0 ? { kpmAuditLogs: nextAuditLogs } : {}),
          },
          'update'
        );
      }
    }
  };

  const handleMoveKpmSlot = async (
    proposalName: string,
    tahun: string,
    target: { kind: 'kpm'; kpmId: string } | { kind: 'empty'; slotNumber: number },
    direction: 'up' | 'down'
  ) => {
    await applyProposalSlotReorder(proposalName, tahun, target, {
      kind: 'direction',
      direction,
    });
  };

  const handleReorderKpmSlot = async (
    proposalName: string,
    tahun: string,
    target: { kind: 'kpm'; kpmId: string } | { kind: 'empty'; slotNumber: number },
    targetIndex: number
  ) => {
    await applyProposalSlotReorder(proposalName, tahun, target, {
      kind: 'index',
      targetIndex,
    });
  };

  const handleRemoveEmptySlot = async (
    proposalName: string,
    tahun: string,
    slotNumber: number
  ) => {
    if (!requirePermission('update', 'menghapus baris kosong slot KPM')) return;
    const prop =
      proposals.find((p) => p.namaProposal === proposalName && p.tahun === tahun) ??
      proposals.find((p) => p.namaProposal === proposalName);
    if (prop?.status === 'locked') {
      setFeedback({
        type: 'error',
        message: `Proposal "${prop.namaProposal}" berstatus Terkunci.`,
      });
      return;
    }

    const slotKey = getProposalSlotKey(prop?.id, proposalName, tahun, proposals);
    const beforeMerged = buildMergedProposalSlots({
      groupRecords: records.filter(
        (r) =>
          r.validasi === 'accepted' &&
          getProposalSlotKey(r.proposalId, r.proposal, r.tahun, proposals) === slotKey
      ),
      slotState: resolveProposalSlotStateForGroup(
        proposalSlotMapRef.current,
        prop?.id,
        proposalName,
        tahun,
        proposals
      ).state,
      proposals,
      catalog: items,
      wilayahList,
    });

    const nextSlotMap = removeEmptySlotFromMap(
      proposalSlotMapRef.current,
      prop?.id,
      proposalName,
      tahun,
      slotNumber,
      records,
      proposals,
      items,
      wilayahList
    );
    const now = new Date().toISOString();
    const nextRecords = mergeBastIntoRecords(
      recalculateProposalRegisterCodes(records, proposals, items, wilayahList, nextSlotMap),
      kpmBastMapRef.current
    );
    const afterMerged = buildMergedProposalSlots({
      groupRecords: nextRecords.filter(
        (r) =>
          r.validasi === 'accepted' &&
          getProposalSlotKey(r.proposalId, r.proposal, r.tahun, proposals) === slotKey
      ),
      slotState: nextSlotMap[slotKey],
      proposals,
      catalog: items,
      wilayahList,
    });
    const { auditLogs: shiftAuditLogs, shiftedKpmIds } = buildSlotShiftAuditLogs({
      proposalName,
      tahun,
      beforeMerged,
      afterMerged,
      fieldLabel: 'Nomor Urut di Proposal',
      reasonSuffix: `Penghapusan Baris Kosong #${String(slotNumber).padStart(2, '0')}`,
      actorName: currentActor.nama,
      actorEmail: currentActor.email,
      timestamp: now,
    });

    const prevById = new Map(records.map((r) => [r.id, r]));
    const changedRecords = nextRecords.filter(
      (r) => shiftedKpmIds.has(r.id) || prevById.get(r.id)?.registerCode !== r.registerCode
    );
    const nextAuditLogs =
      shiftAuditLogs.length > 0 ? [...shiftAuditLogs, ...kpmAuditLogs] : kpmAuditLogs;

    persistProposalSlotMap(nextSlotMap, nextRecords, proposals);
    if (shiftAuditLogs.length > 0) {
      setKpmAuditLogs(nextAuditLogs);
    }
    setRecords(nextRecords);

    if (changedRecords.length > 0 || shiftAuditLogs.length > 0) {
      if (supabaseReadyRef.current) {
        void runSupabaseMutation(
          () =>
            upsertKpmRecordsBatchInSupabase({
              records: changedRecords,
              proposals,
              pengelolaList,
              auditLogs: shiftAuditLogs,
              includeDeliveries: false,
            }),
          'Gagal menyinkronkan nomor urut setelah menghapus baris kosong'
        );
      } else {
        void syncOperationalData(
          {
            records: nextRecords,
            ...(shiftAuditLogs.length > 0 ? { kpmAuditLogs: nextAuditLogs } : {}),
          },
          'update'
        );
      }
    }

    setFeedback({
      type: 'success',
      message: `Baris kosong #${String(slotNumber).padStart(2, '0')} dihapus dan urutan KPM berikutnya dirapatkan.`,
    });
  };

  const handleFillEmptySlotFromDatabase = async (
    kpmId: string,
    proposalName: string,
    tahun: string,
    slotNumber: number,
    slotItemOverride?: string
  ) => {
    if (!requirePermission('update', 'mengisi baris kosong dari Database KPM')) return;
    const prop =
      proposals.find((p) => p.namaProposal === proposalName && p.tahun === tahun) ??
      proposals.find((p) => p.namaProposal === proposalName);
    if (!prop) {
      setFeedback({ type: 'error', message: 'Proposal tujuan tidak ditemukan.' });
      return;
    }
    if (prop.status === 'locked') {
      setFeedback({
        type: 'error',
        message: `Proposal "${prop.namaProposal}" berstatus Terkunci.`,
      });
      return;
    }

    const target = records.find((r) => r.id === kpmId);
    if (!target) return;

    const { state: existingSlotState } = resolveProposalSlotStateForGroup(
      proposalSlotMapRef.current,
      prop.id,
      prop.namaProposal,
      prop.tahun,
      proposals
    );
    const matchedEmptySlot = existingSlotState?.emptySlots.find(
      (es) => es.slotNumber === slotNumber
    );
    const rawSlotItem = (slotItemOverride ?? matchedEmptySlot?.item ?? '').trim().toUpperCase();
    const matchedCatalogItem = rawSlotItem
      ? items.find((it) => it.code.trim().toUpperCase() === rawSlotItem)
      : undefined;
    const resolvedSlotItem = matchedCatalogItem?.code || rawSlotItem;
    const nextItem = resolvedSlotItem || target.item;
    const itemChanged = Boolean(resolvedSlotItem && nextItem !== target.item);

    const now = new Date().toISOString();
    const dom = resolveKpmDomicile(
      { ...target, proposalId: prop.id, proposal: prop.namaProposal },
      proposals,
      wilayahList
    );
    const cleanExistingTahun =
      target.tahun?.trim() && target.tahun.trim().toLowerCase() !== 'tanpa tahun'
        ? target.tahun.trim().slice(0, 10)
        : '';
    const nextTahun = cleanExistingTahun || prop.tahun;

    const mapped = records.map((r) =>
      r.id === kpmId
        ? {
            ...r,
            validasi: 'accepted' as ValidationStatus,
            proposalId: prop.id,
            proposal: prop.namaProposal,
            tahun: nextTahun,
            item: nextItem,
            subItemDeliveries: itemChanged ? {} : r.subItemDeliveries,
            kabKota: dom.kabKota,
            kecamatan: dom.kecamatan,
            kelurahan: dom.kelurahan,
            updatedAt: now,
          }
        : r
    );

    const nextSlotMap = assignKpmToProposalSlot(
      proposalSlotMapRef.current,
      prop.id,
      prop.namaProposal,
      prop.tahun,
      kpmId,
      slotNumber,
      mapped,
      proposals,
      items,
      wilayahList
    );

    const nextRecords = mergeBastIntoRecords(
      recalculateProposalRegisterCodes(mapped, proposals, items, wilayahList, nextSlotMap),
      kpmBastMapRef.current
    );

    const auditEntry: KpmAuditLogEntry = {
      id: `audit-slot-${Date.now()}`,
      kpmId: target.id,
      action: 'status_changed',
      actorName: currentActor.nama,
      actorEmail: currentActor.email,
      timestamp: now,
      proposal: prop.namaProposal,
      tahun: nextTahun || '',
      changes: [
        {
          field: 'Pengisian Slot Tetap',
          before: target.proposal || 'Database KPM',
          after: `${prop.namaProposal} · No. ${String(slotNumber).padStart(2, '0')} · Item ${nextItem}`,
        },
        {
          field: 'Status Validasi',
          before: formatValidationLabel(target.validasi),
          after: 'Diterima',
        },
        ...(itemChanged
          ? [
              {
                field: 'Item Bantuan',
                before: target.item || '-',
                after: `${nextItem} (otomatis mengikuti slot #${String(slotNumber).padStart(2, '0')})`,
              },
            ]
          : []),
      ],
    };

    const histEntry: ProposalKpmHistoryEntry = {
      id: `hist-slot-${Date.now()}`,
      tahun: prop.tahun,
      proposalName: prop.namaProposal,
      kpmId: target.id,
      kpmName: target.nama,
      registerCode:
        nextRecords.find((r) => r.id === kpmId)?.registerCode || target.registerCode,
      action: 'moved_in',
      fromProposal: target.proposal || 'Database KPM',
      toProposal: prop.namaProposal,
      actorName: currentActor.nama,
      timestamp: now,
    };

    const prevById = new Map(records.map((r) => [r.id, r]));
    const changedRecords = nextRecords.filter(
      (r) => r.id === kpmId || prevById.get(r.id)?.registerCode !== r.registerCode
    );

    const ok = supabaseReadyRef.current
      ? await runSupabaseMutation(
          () =>
            upsertKpmRecordsBatchInSupabase({
              records: changedRecords,
              proposals,
              pengelolaList,
              auditLogs: [auditEntry],
              historyEntries: [histEntry],
              includeDeliveries: false,
            }),
          'Gagal mengisi baris kosong dari Database KPM ke Supabase'
        )
      : await syncOperationalData(
          {
            records: nextRecords,
            kpmAuditLogs: [auditEntry, ...kpmAuditLogs],
            proposalHistory: [histEntry, ...proposalHistory],
          },
          'update'
        );
    if (!ok) return;

    latestDataRef.current.records = nextRecords;
    await persistProposalSlotMap(nextSlotMap, nextRecords);
    const oldKpmRef = matchedEmptySlot?.previousKpmId
      ? records.find((r) => r.id === matchedEmptySlot.previousKpmId)
      : undefined;
    if (matchedEmptySlot?.previousKpmName || existingSlotState?.emptySlots.some((e) => e.slotNumber === slotNumber)) {
      appendProposalChangeLogs([
        {
          id: `pchg-fill-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          proposalId: prop.id,
          proposalName: prop.namaProposal,
          tahun: prop.tahun,
          slotNumber,
          kind: matchedEmptySlot?.previousKpmName ? 'kpm_replaced' : 'kpm_added',
          oldKpmId: matchedEmptySlot?.previousKpmId,
          oldKpmName: matchedEmptySlot?.previousKpmName || '(Baris Kosong BAST)',
          oldNik: oldKpmRef?.nikKtp,
          oldItem: matchedEmptySlot?.item || oldKpmRef?.item,
          oldKelurahan: oldKpmRef?.kelurahan,
          newKpmId: target.id,
          newKpmName: target.nama,
          newNik: target.nikKtp,
          newItem: nextItem,
          newKelurahan: dom.kelurahan || target.kelurahan,
          reason: itemChanged
            ? `Mengisi baris kosong #${String(slotNumber).padStart(2, '0')} (item ${target.item || '-'} → ${nextItem})`
            : `Mengisi baris kosong #${String(slotNumber).padStart(2, '0')}`,
          source: 'auto',
          actorName: currentActor.nama,
          timestamp: now,
        },
      ]);
    }
    setKpmAuditLogs([auditEntry, ...kpmAuditLogs]);
    setProposalHistory([histEntry, ...proposalHistory]);
    setRecords(nextRecords);

    // Catat ke snapshot rekonsiliasi aktif agar Undo juga mengembalikan KPM hasil Option 2 ke Database
    const activeSnap = reconcileSnapshotsRef.current[prop.id];
    if (activeSnap && !activeSnap.filledFromDatabaseKpmIds.includes(kpmId)) {
      const nextSnapshots: Record<string, TroubleshootingReconcileSnapshot> = {
        ...reconcileSnapshotsRef.current,
        [prop.id]: {
          ...activeSnap,
          filledFromDatabaseKpmIds: [...activeSnap.filledFromDatabaseKpmIds, kpmId],
          ...(itemChanged
            ? {
                filledFromDatabaseOriginalItems: {
                  ...(activeSnap.filledFromDatabaseOriginalItems || {}),
                  [kpmId]: target.item,
                },
              }
            : {}),
        },
      };
      reconcileSnapshotsRef.current = nextSnapshots;
      setReconcileSnapshots(nextSnapshots);
      void saveAppStateSlice('masdeta_reconcile_snapshots_v1', nextSnapshots);
    }

    setFeedback({
      type: 'success',
      message: itemChanged
        ? `"${target.nama}" ditempatkan ke nomor urut #${String(slotNumber).padStart(2, '0')} di ${prop.namaProposal} (item otomatis disesuaikan dari ${target.item || '-'} ke ${nextItem}).`
        : `"${target.nama}" ditempatkan ke nomor urut #${String(slotNumber).padStart(2, '0')} di ${prop.namaProposal}.`,
    });
  };

  const persistProposalChangeLogs = useCallback(
    (nextLogs: ProposalChangeLogEntry[]) => {
      proposalChangeLogsRef.current = nextLogs;
      setProposalChangeLogs(nextLogs);
      void saveAppStateSlice('masdeta_proposal_changes_v1', nextLogs);
    },
    []
  );

  const handleSavePengelolaBookings = useCallback(
    (nextBookings: PengelolaBookingItem[]) => {
      setPengelolaBookings(nextBookings);
      try {
        localStorage.setItem('masdeta_slice_pengelola_bookings_v1', JSON.stringify(nextBookings));
      } catch {
        // ignore storage quota
      }
      void saveAppStateSlice('pengelola_bookings_v1', nextBookings);
    },
    []
  );

  const appendProposalChangeLogs = useCallback(
    (incoming: ProposalChangeLogEntry[]) => {
      if (incoming.length === 0) return;
      let nextLogs = [...proposalChangeLogsRef.current];
      for (const item of incoming) {
        if (item.kind === 'kpm_replaced' && item.slotNumber && item.slotNumber > 0) {
          // Pasangkan dengan entri kpm_vacated yang terbuka di slot & proposal yang sama jika ada
          const openVacatedIdx = nextLogs.findIndex(
            (existing) =>
              existing.kind === 'kpm_vacated' &&
              existing.slotNumber === item.slotNumber &&
              ((existing.proposalId && item.proposalId && existing.proposalId === item.proposalId) ||
                (existing.proposalName === item.proposalName &&
                  (!existing.tahun || !item.tahun || existing.tahun === item.tahun)))
          );
          if (openVacatedIdx >= 0) {
            const openVac = nextLogs[openVacatedIdx];
            const mergedItem: ProposalChangeLogEntry = {
              ...item,
              oldKpmId: item.oldKpmId || openVac.oldKpmId,
              oldKpmName: item.oldKpmName || openVac.oldKpmName,
              oldNik: item.oldNik || openVac.oldNik,
              oldItem: item.oldItem || openVac.oldItem,
              oldKelurahan: item.oldKelurahan || openVac.oldKelurahan,
              reason: item.reason || openVac.reason,
            };
            nextLogs.splice(openVacatedIdx, 1);
            nextLogs = [mergedItem, ...nextLogs];
            continue;
          }
        }
        nextLogs = [item, ...nextLogs];
      }
      persistProposalChangeLogs(nextLogs);
    },
    [persistProposalChangeLogs]
  );

  const handleReplaceKpmInProposal = async (params: {
    proposalId: string;
    slotNumber: number;
    oldKpmId: string;
    newKpmId: string;
    oldKpmDestination: 'database' | 'rejected';
    followSlotItem: boolean;
    reason?: string;
  }): Promise<boolean> => {
    if (!requirePermission('update', 'mengganti KPM pada proposal')) return false;
    const prop = proposals.find((p) => p.id === params.proposalId);
    if (!prop) {
      setFeedback({ type: 'error', message: 'Proposal tidak ditemukan.' });
      return false;
    }
    if (prop.status === 'locked') {
      setFeedback({
        type: 'error',
        message: `Proposal "${prop.namaProposal}" berstatus Terkunci.`,
      });
      return false;
    }

    const oldRec = records.find((r) => r.id === params.oldKpmId);
    const newRec = records.find((r) => r.id === params.newKpmId);
    if (!oldRec || !newRec) {
      setFeedback({ type: 'error', message: 'Data KPM lama atau KPM pengganti tidak ditemukan.' });
      return false;
    }
    if (oldRec.id === newRec.id) {
      setFeedback({ type: 'error', message: 'KPM pengganti harus berbeda dengan KPM lama.' });
      return false;
    }

    const now = new Date().toISOString();
    const domNew = resolveKpmDomicile(
      { ...newRec, proposalId: prop.id, proposal: prop.namaProposal },
      proposals,
      wilayahList
    );
    const resolvedItem = params.followSlotItem
      ? (oldRec.item || newRec.item || '').trim()
      : (newRec.item || oldRec.item || '').trim();
    const itemChanged =
      Boolean(resolvedItem) &&
      resolvedItem.toUpperCase() !== (newRec.item || '').trim().toUpperCase();

    const mapped = records.map((r) => {
      if (r.id === oldRec.id) {
        return {
          ...r,
          validasi: (params.oldKpmDestination === 'rejected'
            ? 'rejected'
            : 'pending') as ValidationStatus,
          proposalId: null,
          proposal: '',
          tahun: '',
          registerCode: '',
          updatedAt: now,
        };
      }
      if (r.id === newRec.id) {
        return {
          ...r,
          validasi: 'accepted' as ValidationStatus,
          proposalId: prop.id,
          proposal: prop.namaProposal,
          tahun: prop.tahun,
          item: resolvedItem,
          subItemDeliveries: itemChanged ? {} : r.subItemDeliveries,
          kabKota: domNew.kabKota,
          kecamatan: domNew.kecamatan,
          kelurahan: domNew.kelurahan,
          updatedAt: now,
        };
      }
      return r;
    });

    const { slotMap: nextSlotMap, slotNumber: resolvedSlotNum } = replaceKpmInProposalSlotMap(
      proposalSlotMapRef.current,
      prop.id,
      prop.namaProposal,
      prop.tahun,
      oldRec.id,
      newRec.id,
      records,
      proposals,
      items,
      wilayahList
    );
    const finalSlotNumber = resolvedSlotNum ?? params.slotNumber;

    const nextRecords = mergeBastIntoRecords(
      recalculateProposalRegisterCodes(mapped, proposals, items, wilayahList, nextSlotMap),
      kpmBastMapRef.current
    );

    const cleanReason = (params.reason || '').trim();
    const slotLabel = `#${String(finalSlotNumber).padStart(2, '0')}`;
    const destLabel =
      params.oldKpmDestination === 'rejected' ? 'Arsip Berkas Ditolak' : 'Database KPM';

    const auditOld: KpmAuditLogEntry = {
      id: `audit-rep-old-${Date.now()}`,
      kpmId: oldRec.id,
      action: 'status_changed',
      actorName: currentActor.nama,
      actorEmail: currentActor.email,
      timestamp: now,
      proposal: destLabel,
      tahun: '',
      changes: [
        {
          field: `Pergantian KPM Slot ${slotLabel}`,
          before: `${prop.namaProposal} · No. ${String(finalSlotNumber).padStart(2, '0')} · Item ${oldRec.item || '-'} (${oldRec.nama})`,
          after: `Diganti oleh ${newRec.nama} · KPM lama dipindah ke ${destLabel}`,
        },
      ],
    };
    const auditNew: KpmAuditLogEntry = {
      id: `audit-rep-new-${Date.now() + 1}`,
      kpmId: newRec.id,
      action: 'status_changed',
      actorName: currentActor.nama,
      actorEmail: currentActor.email,
      timestamp: now,
      proposal: prop.namaProposal,
      tahun: prop.tahun,
      changes: [
        {
          field: `Pergantian KPM Slot ${slotLabel}`,
          before: newRec.proposal || 'Database KPM',
          after: `${prop.namaProposal} · No. ${String(finalSlotNumber).padStart(2, '0')} · Item ${resolvedItem || '-'} (Menggantikan ${oldRec.nama})`,
        },
        ...(itemChanged
          ? [
              {
                field: 'Item Bantuan',
                before: newRec.item || '-',
                after: `${resolvedItem} (mengikuti slot ${slotLabel})`,
              },
            ]
          : []),
      ],
    };

    const updatedNewRec = nextRecords.find((r) => r.id === newRec.id);
    const histOut: ProposalKpmHistoryEntry = {
      id: `hist-rep-out-${Date.now()}`,
      tahun: prop.tahun,
      proposalName: prop.namaProposal,
      kpmId: oldRec.id,
      kpmName: oldRec.nama,
      registerCode: oldRec.registerCode,
      action: 'moved_out',
      fromProposal: prop.namaProposal,
      toProposal: `${destLabel} (Diganti ${newRec.nama})`,
      actorName: currentActor.nama,
      timestamp: now,
    };
    const histIn: ProposalKpmHistoryEntry = {
      id: `hist-rep-in-${Date.now() + 1}`,
      tahun: prop.tahun,
      proposalName: prop.namaProposal,
      kpmId: newRec.id,
      kpmName: newRec.nama,
      registerCode: updatedNewRec?.registerCode || newRec.registerCode,
      action: 'moved_in',
      fromProposal: newRec.proposal || 'Database KPM',
      toProposal: `${prop.namaProposal} (Slot ${slotLabel})`,
      actorName: currentActor.nama,
      timestamp: now,
    };

    const changeEntry: ProposalChangeLogEntry = {
      id: `pchg-swap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      proposalId: prop.id,
      proposalName: prop.namaProposal,
      tahun: prop.tahun,
      slotNumber: finalSlotNumber,
      kind: 'kpm_replaced',
      oldKpmId: oldRec.id,
      oldKpmName: oldRec.nama,
      oldNik: oldRec.nikKtp,
      oldItem: oldRec.item,
      oldKelurahan: oldRec.kelurahan,
      newKpmId: newRec.id,
      newKpmName: newRec.nama,
      newNik: newRec.nikKtp,
      newItem: resolvedItem,
      newKelurahan: domNew.kelurahan || newRec.kelurahan,
      reason:
        cleanReason ||
        `Pergantian langsung KPM slot ${slotLabel} (KPM lama dipindah ke ${destLabel})`,
      source: 'auto',
      actorName: currentActor.nama,
      timestamp: now,
    };

    const prevById = new Map(records.map((r) => [r.id, r]));
    const changedRecords = nextRecords.filter(
      (r) =>
        r.id === oldRec.id ||
        r.id === newRec.id ||
        prevById.get(r.id)?.registerCode !== r.registerCode
    );

    const nextAuditLogs = [auditNew, auditOld, ...kpmAuditLogs];
    const nextHistory = [histIn, histOut, ...proposalHistory];

    const ok = supabaseReadyRef.current
      ? await runSupabaseMutation(
          () =>
            upsertKpmRecordsBatchInSupabase({
              records: changedRecords,
              proposals,
              pengelolaList,
              auditLogs: [auditNew, auditOld],
              historyEntries: [histIn, histOut],
              includeDeliveries: false,
            }),
          'Gagal mengganti KPM pada proposal ke Supabase'
        )
      : await syncOperationalData(
          {
            records: nextRecords,
            kpmAuditLogs: nextAuditLogs,
            proposalHistory: nextHistory,
          },
          'update'
        );
    if (!ok) return false;

    persistProposalSlotMap(nextSlotMap, nextRecords);
    appendProposalChangeLogs([changeEntry]);
    setKpmAuditLogs(nextAuditLogs);
    setProposalHistory(nextHistory);
    setRecords(nextRecords);

    setFeedback({
      type: 'success',
      message: `Slot ${slotLabel} berhasil diganti: "${oldRec.nama}" → "${newRec.nama}".`,
    });
    return true;
  };

  const handleAddManualProposalChange = (
    draft: Omit<ProposalChangeLogEntry, 'id' | 'actorName' | 'timestamp'>
  ) => {
    if (!requirePermission('update', 'mencatat rekap perubahan proposal')) return;
    const entry: ProposalChangeLogEntry = {
      ...draft,
      id: `pchg-man-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      source: 'manual',
      actorName: currentActor.nama,
      timestamp: new Date().toISOString(),
    };
    persistProposalChangeLogs([entry, ...proposalChangeLogsRef.current]);
  };

  const handleUpdateProposalChangeReason = (entryId: string, reason: string) => {
    if (!requirePermission('update', 'mengubah keterangan rekap perubahan')) return;
    const nextLogs = proposalChangeLogsRef.current.map((item) =>
      item.id === entryId ? { ...item, reason: reason.trim() } : item
    );
    persistProposalChangeLogs(nextLogs);
  };

  const handleDeleteProposalChange = (entryId: string) => {
    if (!requirePermission('update', 'menghapus catatan rekap perubahan')) return;
    const nextLogs = proposalChangeLogsRef.current.filter((item) => item.id !== entryId);
    persistProposalChangeLogs(nextLogs);
  };

  const persistReconcileSnapshots = (
    nextSnapshots: Record<string, TroubleshootingReconcileSnapshot>
  ) => {
    reconcileSnapshotsRef.current = nextSnapshots;
    setReconcileSnapshots(nextSnapshots);
    void saveAppStateSlice('masdeta_reconcile_snapshots_v1', nextSnapshots);
  };

  const persistReconcileApplyDetails = (
    nextDetails: Record<string, TroubleshootingApplyDetailRecord>
  ) => {
    reconcileApplyDetailsRef.current = nextDetails;
    setReconcileApplyDetails(nextDetails);
    try {
      localStorage.setItem(
        'masdeta_slice_masdeta_reconcile_apply_details_v1',
        JSON.stringify(nextDetails)
      );
    } catch {
      // ignore storage quota
    }
    void saveAppStateSlice('masdeta_reconcile_apply_details_v1', nextDetails);
  };

  const handleApplyTroubleshootingReconciliation = async (params: {
    proposalId: string;
    result: TroubleshootingReconcileResult;
    goToProposalDetail: boolean;
    syncItemQuotas?: boolean;
  }): Promise<{
    ok: boolean;
    snapshot?: TroubleshootingReconcileSnapshot;
    error?: string;
  }> => {
    if (!requirePermission('update', 'menerapkan hasil rekonsiliasi BAST ke proposal')) {
      return { ok: false, error: 'Akses ditolak atau aplikasi sedang dalam mode Offline.' };
    }

    const prop = proposals.find((p) => p.id === params.proposalId);
    if (!prop) {
      const msg = 'Proposal tujuan tidak ditemukan di database.';
      setFeedback({ type: 'error', message: msg });
      return { ok: false, error: msg };
    }
    if (prop.status === 'locked') {
      const msg = `Proposal "${prop.namaProposal}" berstatus Terkunci dan tidak dapat dimodifikasi.`;
      setFeedback({ type: 'error', message: msg });
      return { ok: false, error: msg };
    }
    if (params.result.proposalSourceType !== 'database') {
      const msg = 'Apply hanya dapat dijalankan pada mode sumber Database Proposal.';
      setFeedback({ type: 'error', message: msg });
      return { ok: false, error: msg };
    }
    if (params.result.matchMetrics.isMismatch) {
      const msg =
        'File BAST tidak cocok dengan Proposal yang dipilih! Periksa kembali dokumen BAST Anda.';
      setFeedback({ type: 'error', message: msg });
      return { ok: false, error: msg };
    }

    const effectiveExecution = resolveEffectiveProposalExecutionStatus({
      proposalName: prop.namaProposal,
      tahun: prop.tahun,
      reportMeta: proposalReportMetaMapRef.current[prop.id],
      schedules: schedulesWithBooks,
      scheduleBooks: scheduleBooksState.books,
      scheduleBookMap: scheduleBooksState.scheduleBookMap,
    });
    const isProposalTerlaksana = effectiveExecution.status === 'terlaksana';

    const bastItemQuotas: Record<string, number> = {};
    for (const ic of params.result.itemComparisons) {
      const code = (ic.kodeItem || '').trim().toUpperCase();
      if (code && code !== 'LAINNYA' && ic.kuotaBast > 0) {
        bastItemQuotas[code] = ic.kuotaBast;
      }
    }
    const prevMetaItemQuotas = proposalReportMetaMapRef.current[prop.id]?.itemQuotas;
    const hadPreviousItemQuotas = Boolean(
      prevMetaItemQuotas && Object.keys(prevMetaItemQuotas).length > 0
    );
    const previousItemQuotas = hadPreviousItemQuotas ? { ...prevMetaItemQuotas } : undefined;
    const shouldUpdateItemQuotas =
      !isProposalTerlaksana &&
      params.syncItemQuotas !== false &&
      Object.keys(bastItemQuotas).length > 0;

    const now = new Date().toISOString();
    const pad2 = (n: number) => String(n).padStart(2, '0');
    const proposalRecords = records.filter(
      (r) =>
        r.validasi === 'accepted' &&
        (r.proposalId
          ? r.proposalId === prop.id
          : r.proposal === prop.namaProposal && r.tahun === prop.tahun)
    );

    const slotKey = getProposalSlotKey(prop.id, prop.namaProposal, prop.tahun, proposals);
    const prevSlotEntry = proposalSlotMapRef.current[slotKey];
    const hadPreviousSlotState = Boolean(prevSlotEntry);
    const previousSlotState: ProposalSlotState | null = prevSlotEntry
      ? {
          pinnedOrder: [...prevSlotEntry.pinnedOrder],
          emptySlots: prevSlotEntry.emptySlots.map((es) => ({ ...es })),
          updatedAt: prevSlotEntry.updatedAt,
        }
      : null;

    const beforeMerged = buildMergedProposalSlots({
      groupRecords: proposalRecords,
      slotState: prevSlotEntry,
      proposals,
      catalog: items,
      wilayahList,
    });
    const beforeSlotNumByKpmId = new Map<string, number>();
    for (const entry of beforeMerged) {
      if (entry.kind === 'kpm') {
        beforeSlotNumByKpmId.set(entry.record.id, entry.slotNumber);
      }
    }

    const previousKpmStates: TroubleshootingKpmPreApplyState[] = proposalRecords.map((r) => ({
      id: r.id,
      validasi: r.validasi,
      proposalId: r.proposalId ?? null,
      proposal: r.proposal,
      tahun: r.tahun,
      registerCode: r.registerCode,
      alamat: r.alamat,
      rt: r.rt,
      rw: r.rw,
      catatan: r.catatan,
      kabKota: r.kabKota || '',
      kecamatan: r.kecamatan || '',
      kelurahan: r.kelurahan || '',
    }));

    const keptKpmIdsOrdered: string[] = [];
    const newEmptySlots: ProposalEmptySlot[] = [];
    const createdFromBastRecords: KpmRecord[] = [];
    const createdBastMeta: Array<{
      record: KpmRecord;
      newSlot: number;
      bastOriginalNo: number | null;
      oldItemCode?: string;
    }> = [];
    const createdFromBastKpmIds: string[] = [];
    const newAuditLogs: KpmAuditLogEntry[] = [];
    const propDomicile = resolveProposalDomicile(
      prop.namaProposal,
      proposals,
      prop.tahun,
      wilayahList
    );

    for (const row of params.result.mainRows) {
      if (row.isEmpty) {
        newEmptySlots.push({
          slotNumber: row.noUrut,
          item: row.kodeItem,
          vacatedAt: now,
        });
      } else if (row.isFilledFromBast) {
        const newKpmId = `kpm-bast-${Date.now()}-${row.noUrut}-${Math.random().toString(36).slice(2, 6)}`;
        const cleanNik = (row.nik || '').replace(/\D/g, '');
        const cleanAlamat = row.alamat && row.alamat !== '-' ? row.alamat : '';
        const bastNoText = String(row.filledFromBastNo ?? row.noUrut).padStart(2, '0');
        const createdRec: KpmRecord = {
          id: newKpmId,
          registerCode: '',
          tahun: prop.tahun,
          proposalId: prop.id,
          proposal: prop.namaProposal,
          kabKota: prop.kabKota?.trim() || propDomicile.kabKota || '',
          kecamatan: prop.kecamatan?.trim() || propDomicile.kecamatan || '',
          kelurahan: prop.kelurahan?.trim() || propDomicile.kelurahan || '',
          item: row.kodeItem,
          nama: (row.nama || '').trim(),
          alamat: cleanAlamat,
          rt: '',
          rw: '',
          nikKk: '',
          nikKtp: cleanNik,
          dtsen: '',
          validasi: 'accepted',
          kontak: '',
          pekerjaan: '',
          pengelola: '',
          catatan: `Input baru dari Nama BAST Tanpa Pasangan (BAST No. ${bastNoText} · ${row.bastOriginalItemCode || row.kodeItem}) saat Rekonsiliasi Troubleshooting.`,
          payment: 0,
          documents: { rumah: [], lainnya: [] },
          createdAt: now,
          updatedAt: now,
        };
        createdFromBastRecords.push(createdRec);
        createdBastMeta.push({
          record: createdRec,
          newSlot: row.noUrut,
          bastOriginalNo: row.filledFromBastNo ?? null,
          oldItemCode: row.bastOriginalItemCode || undefined,
        });
        createdFromBastKpmIds.push(newKpmId);
        keptKpmIdsOrdered.push(newKpmId);
        newAuditLogs.push({
          id: `audit-reconcile-bastin-${newKpmId}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          kpmId: newKpmId,
          action: 'created',
          actorName: currentActor.nama,
          actorEmail: currentActor.email,
          timestamp: now,
          proposal: prop.namaProposal,
          tahun: prop.tahun,
          changes: [
            {
              field: 'Input Baru dari BAST',
              before: `Baris Kosong No. ${row.noUrutText} (${row.kodeItem})`,
              after: `${createdRec.nama} · No. ${row.noUrutText} · Item ${row.kodeItem} (BAST No. ${bastNoText}) dimasukkan ke ${prop.namaProposal}`,
            },
          ],
        });
      } else if (row.sourceKpmId) {
        keptKpmIdsOrdered.push(row.sourceKpmId);
      }
    }

    const excludedByKpmId = new Map<
      string,
      (typeof params.result.excludedRows)[number]
    >();
    const movedOverQuotaKpmIds: string[] = [];
    for (const ex of params.result.excludedRows) {
      if (ex.sourceKpmId) {
        excludedByKpmId.set(ex.sourceKpmId, ex);
        movedOverQuotaKpmIds.push(ex.sourceKpmId);
      }
    }

    const reconcileOutHistoryEntries: ProposalKpmHistoryEntry[] = [];
    const mappedRecords = [
      ...records.map((rec) => {
        const excludedRow = excludedByKpmId.get(rec.id);
        if (excludedRow) {
          const oldSlot = beforeSlotNumByKpmId.get(rec.id);
          const oldSlotTxt = oldSlot !== undefined ? ` · No. ${pad2(oldSlot)}` : '';
          const tag = `Eks Proposal ${prop.namaProposal}${oldSlotTxt} — Over Kuota BAST ${excludedRow.kodeItem}`;
          const prevNote = (rec.catatan || '').trim();
          const nextCatatan = prevNote ? `${tag}\n${prevNote}` : tag;
          reconcileOutHistoryEntries.push({
            id: `hist-recon-out-${rec.id}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            tahun: prop.tahun,
            proposalName: prop.namaProposal,
            kpmId: rec.id,
            kpmName: rec.nama,
            registerCode: rec.registerCode,
            action: 'moved_out',
            fromProposal: prop.namaProposal,
            toProposal: `Database KPM (Over Kuota BAST ${excludedRow.kodeItem})`,
            actorName: currentActor.nama,
            timestamp: now,
          });
          newAuditLogs.push({
            id: `audit-reconcile-out-${rec.id}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            kpmId: rec.id,
            action: 'status_changed',
            actorName: currentActor.nama,
            actorEmail: currentActor.email,
            timestamp: now,
            proposal: prop.namaProposal,
            tahun: prop.tahun,
            changes: [
              {
                field: 'Rekonsiliasi BAST (Dikeluarkan)',
                before: `${prop.namaProposal}${oldSlotTxt} · Item ${rec.item || '-'}`,
                after: `Dipindahkan ke Database KPM (${excludedRow.keterangan || tag})`,
              },
            ],
          });
          return {
            ...rec,
            validasi: 'pending' as ValidationStatus,
            proposalId: null,
            proposal: '',
            tahun: '',
            registerCode: '',
            catatan: nextCatatan,
            updatedAt: now,
          };
        }

        return rec;
      }),
      ...createdFromBastRecords,
    ];

    const nextSlotMap: ProposalSlotMap = {
      ...proposalSlotMapRef.current,
      [slotKey]: {
        pinnedOrder: keptKpmIdsOrdered,
        emptySlots: newEmptySlots.sort((a, b) => a.slotNumber - b.slotNumber),
        updatedAt: now,
      },
    };

    const nextRecords = mergeBastIntoRecords(
      recalculateProposalRegisterCodes(mappedRecords, proposals, items, wilayahList, nextSlotMap),
      kpmBastMapRef.current
    );

    const afterPropRecords = nextRecords.filter(
      (r) =>
        r.validasi === 'accepted' &&
        (r.proposalId
          ? r.proposalId === prop.id
          : r.proposal === prop.namaProposal && r.tahun === prop.tahun)
    );
    const afterMerged = buildMergedProposalSlots({
      groupRecords: afterPropRecords,
      slotState: nextSlotMap[slotKey],
      proposals,
      catalog: items,
      wilayahList,
    });

    const quotaChanges: TroubleshootingApplyQuotaChangeItem[] = shouldUpdateItemQuotas
      ? params.result.itemComparisons
          .filter(
            (ic) =>
              ic.kodeItem &&
              ic.kodeItem !== 'LAINNYA' &&
              ic.kuotaBast > 0 &&
              ic.kuotaProposal !== ic.kuotaBast
          )
          .map((ic) => ({
            kodeItem: ic.kodeItem,
            namaItem: ic.namaItem,
            oldQuota: ic.kuotaProposal,
            newQuota: ic.kuotaBast,
          }))
      : [];
    const quotaProtectedReason = isProposalTerlaksana
      ? 'Proposal berstatus Sudah Terlaksana — kuota master item dilindungi dan tidak diubah.'
      : undefined;

    const snapshotId = `recon-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const { detail: applyDetailRecord, shiftedKpmIds } = buildTroubleshootingApplyDetail({
      snapshotId,
      proposalId: prop.id,
      proposalName: prop.namaProposal,
      tahun: prop.tahun,
      appliedAt: now,
      appliedBy: currentActor.nama,
      beforeMerged,
      afterMerged,
      result: params.result,
      createdFromBastRecords: createdBastMeta,
      quotaChanges,
      quotaProtectedReason,
    });

    const originReasonHint = applyDetailRecord.firstShiftOrigin?.reason;
    for (const sh of applyDetailRecord.shiftedKpms) {
      const deltaLabel =
        sh.delta === null
          ? 'Baru ditempatkan'
          : sh.delta > 0
            ? `geser +${sh.delta}`
            : sh.delta < 0
              ? `naik ${sh.delta}`
              : 'perubahan kode';
      const beforeSlotTxt =
        sh.oldSlot !== null
          ? `${prop.namaProposal} · No. ${pad2(sh.oldSlot)} · Item ${sh.kodeItem}`
          : `${prop.namaProposal} · Item ${sh.kodeItem}`;
      const afterSlotTxt = `${prop.namaProposal} · No. ${pad2(sh.newSlot)} · Item ${sh.kodeItem} (${deltaLabel})`;
      const changes: KpmAuditLogEntry['changes'] = [
        {
          field: 'Nomor Urut di Proposal (Apply BAST)',
          before: beforeSlotTxt,
          after: afterSlotTxt,
        },
      ];
      if (
        sh.oldRegisterCode !== sh.newRegisterCode &&
        (sh.oldRegisterCode || sh.newRegisterCode)
      ) {
        changes.push({
          field: 'Kode Register',
          before: sh.oldRegisterCode || '-',
          after: sh.newRegisterCode || '-',
        });
      }
      if (originReasonHint) {
        changes.push({
          field: 'Penyebab Pergeseran',
          before: '-',
          after: originReasonHint,
        });
      }
      newAuditLogs.push({
        id: `audit-reconcile-shift-${sh.kpmId}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        kpmId: sh.kpmId,
        action: 'updated',
        actorName: currentActor.nama,
        actorEmail: currentActor.email,
        timestamp: now,
        proposal: prop.namaProposal,
        tahun: prop.tahun,
        changes,
      });
    }

    const snapshot: TroubleshootingReconcileSnapshot = {
      id: snapshotId,
      proposalId: prop.id,
      proposalName: prop.namaProposal,
      tahun: prop.tahun,
      appliedAt: now,
      appliedBy: currentActor.nama,
      summary: {
        shiftedCount: applyDetailRecord.shiftedKpms.length || params.result.totals.shiftedCount,
        emptySlotsCount: newEmptySlots.length,
        movedToDatabaseCount: movedOverQuotaKpmIds.length,
        addressUpdatedCount: 0,
        createdFromBastCount: createdFromBastKpmIds.length,
      },
      slotKey,
      hadPreviousSlotState,
      previousSlotState,
      previousKpmStates,
      movedOverQuotaKpmIds,
      filledFromDatabaseKpmIds: [],
      createdFromBastKpmIds,
      hadPreviousItemQuotas,
      previousItemQuotas,
      updatedItemQuotas: shouldUpdateItemQuotas,
    };

    const actDetailParts = [
      `Penyesuaian BAST diterapkan pada ${prop.namaProposal} (${prop.tahun}):`,
      `${applyDetailRecord.shiftedKpms.length} KPM bergeser urutan`,
      `${newEmptySlots.length} baris kosong`,
      `${movedOverQuotaKpmIds.length} KPM over-kuota dipindah ke Database`,
      ...(createdFromBastKpmIds.length > 0
        ? [`${createdFromBastKpmIds.length} KPM baru ditambahkan dari Nama BAST`]
        : []),
      ...(shouldUpdateItemQuotas
        ? ['kuota master item disesuaikan ke BAST']
        : isProposalTerlaksana
          ? ['kuota item dilindungi (Terlaksana)']
          : []),
    ];

    const actEntry = createActivityHistoryEntry('reconcile_apply', {
      proposalName: prop.namaProposal,
      detail: `${actDetailParts[0]} ${actDetailParts.slice(1).join(', ')}.`,
      tahun: prop.tahun,
      action: 'entered',
      toProposalOverride: snapshotId,
    });

    const loggedAuditKpmIds = new Set(newAuditLogs.map((a) => a.kpmId));
    const prevById = new Map(records.map((r) => [r.id, r]));
    const changedRecords = nextRecords.filter((r) => {
      if (shiftedKpmIds.has(r.id) || loggedAuditKpmIds.has(r.id)) return true;
      const prev = prevById.get(r.id);
      if (!prev) return true;
      return (
        prev.validasi !== r.validasi ||
        (prev.proposalId ?? null) !== (r.proposalId ?? null) ||
        prev.proposal !== r.proposal ||
        prev.tahun !== r.tahun ||
        prev.registerCode !== r.registerCode ||
        prev.alamat !== r.alamat ||
        prev.rt !== r.rt ||
        prev.rw !== r.rw ||
        prev.catatan !== r.catatan
      );
    });

    const nextAuditLogs = [...newAuditLogs, ...kpmAuditLogs];
    const nextHistory = [actEntry, ...reconcileOutHistoryEntries, ...proposalHistory];

    const ok = supabaseReadyRef.current
      ? await runSupabaseMutation(
          () =>
            upsertKpmRecordsBatchInSupabase({
              records: changedRecords,
              proposals,
              pengelolaList,
              auditLogs: newAuditLogs,
              historyEntries: [actEntry, ...reconcileOutHistoryEntries],
              includeDeliveries: false,
            }),
          'Gagal menerapkan rekonsiliasi BAST ke Supabase'
        )
      : await syncOperationalData(
          {
            records: nextRecords,
            kpmAuditLogs: nextAuditLogs,
            proposalHistory: nextHistory,
          },
          'update'
        );

    if (!ok) {
      return { ok: false, error: 'Gagal menyimpan hasil penyesuaian ke server.' };
    }

    const nextSnapshots: Record<string, TroubleshootingReconcileSnapshot> = {
      ...reconcileSnapshotsRef.current,
      [prop.id]: snapshot,
    };
    const nextDetails: Record<string, TroubleshootingApplyDetailRecord> = {
      ...reconcileApplyDetailsRef.current,
      [snapshotId]: applyDetailRecord,
    };

    persistProposalSlotMap(nextSlotMap, nextRecords);
    persistReconcileSnapshots(nextSnapshots);
    persistReconcileApplyDetails(nextDetails);
    if (shouldUpdateItemQuotas) {
      handleSaveProposalReportMeta(prop.id, { itemQuotas: bastItemQuotas });
    }
    setKpmAuditLogs(nextAuditLogs);
    setProposalHistory(nextHistory);
    setRecords(nextRecords);

    if (params.goToProposalDetail) {
      setHighlightEmptySlotsProposalId(prop.id);
      openProposalDetailById(prop.id, 'menu');
    }

    setFeedback({
      type: 'success',
      message: `Hasil rekonsiliasi BAST berhasil diterapkan ke "${prop.namaProposal}" (${applyDetailRecord.shiftedKpms.length} KPM bergeser, ${movedOverQuotaKpmIds.length} ke Database, ${newEmptySlots.length} baris kosong${
        createdFromBastKpmIds.length > 0
          ? `, ${createdFromBastKpmIds.length} KPM baru dari BAST`
          : ''
      }${shouldUpdateItemQuotas ? ', kuota item disesuaikan' : ''}).`,
    });

    return { ok: true, snapshot };
  };

  const handleUndoTroubleshootingSnapshot = async (
    snapshotOrProposalId: string
  ): Promise<{ ok: boolean; message?: string; warning?: string }> => {
    if (!requirePermission('update', 'membatalkan hasil rekonsiliasi BAST (Undo)')) {
      return { ok: false, message: 'Akses ditolak atau aplikasi sedang dalam mode Offline.' };
    }

    const allSnapshots = Object.values(reconcileSnapshotsRef.current);
    const snapshot =
      reconcileSnapshotsRef.current[snapshotOrProposalId] ??
      allSnapshots.find((s) => s.id === snapshotOrProposalId);

    if (!snapshot) {
      const msg = 'Snapshot rekonsiliasi tidak ditemukan atau sudah dibatalkan.';
      setFeedback({ type: 'error', message: msg });
      return { ok: false, message: msg };
    }

    const prop = proposals.find((p) => p.id === snapshot.proposalId);
    if (prop && prop.status === 'locked') {
      const msg = `Proposal "${prop.namaProposal}" berstatus Terkunci. Undo dibatalkan.`;
      setFeedback({ type: 'error', message: msg });
      return { ok: false, message: msg };
    }

    const now = new Date().toISOString();
    const pad2 = (n: number) => String(n).padStart(2, '0');
    const currentPropRecords = records.filter(
      (r) =>
        r.validasi === 'accepted' &&
        (r.proposalId
          ? r.proposalId === snapshot.proposalId
          : r.proposal === snapshot.proposalName && r.tahun === snapshot.tahun)
    );
    const beforeUndoMerged = buildMergedProposalSlots({
      groupRecords: currentPropRecords,
      slotState: resolveProposalSlotStateForGroup(
        proposalSlotMapRef.current,
        snapshot.proposalId,
        snapshot.proposalName,
        snapshot.tahun,
        proposals
      ).state,
      proposals,
      catalog: items,
      wilayahList,
    });
    const beforeUndoSlotByKpmId = new Map<string, number>();
    for (const entry of beforeUndoMerged) {
      if (entry.kind === 'kpm') {
        beforeUndoSlotByKpmId.set(entry.record.id, entry.slotNumber);
      }
    }

    const prevStateById = new Map<string, TroubleshootingKpmPreApplyState>(
      snapshot.previousKpmStates.map((st) => [st.id, st])
    );
    const overQuotaSet = new Set(snapshot.movedOverQuotaKpmIds);
    const filledFromDbSet = new Set(snapshot.filledFromDatabaseKpmIds);
    const createdFromBastSet = new Set(snapshot.createdFromBastKpmIds || []);
    const conflictNames: string[] = [];
    const newAuditLogs: KpmAuditLogEntry[] = [];

    const mappedRecords = records
      .filter((rec) => !createdFromBastSet.has(rec.id))
      .map((rec) => {
      // 1. Cek KPM yang diisi melalui Option 2 ("Apply & Isi dari Database") -> kembalikan ke Database
      if (filledFromDbSet.has(rec.id)) {
        const stillInSameProp =
          rec.validasi === 'accepted' &&
          (rec.proposalId
            ? rec.proposalId === snapshot.proposalId
            : rec.proposal === snapshot.proposalName && rec.tahun === snapshot.tahun);
        if (stillInSameProp) {
          const curSlot = beforeUndoSlotByKpmId.get(rec.id);
          newAuditLogs.push({
            id: `audit-undo-fill-${rec.id}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            kpmId: rec.id,
            action: 'status_changed',
            actorName: currentActor.nama,
            actorEmail: currentActor.email,
            timestamp: now,
            proposal: snapshot.proposalName,
            tahun: snapshot.tahun,
            changes: [
              {
                field: 'Undo Rekonsiliasi BAST',
                before: `Terpasang di ${snapshot.proposalName}${curSlot !== undefined ? ` · No. ${pad2(curSlot)}` : ''} · Item ${rec.item || '-'}`,
                after: 'Dikembalikan ke Database KPM',
              },
            ],
          });
          const restoredItem = snapshot.filledFromDatabaseOriginalItems?.[rec.id];
          return {
            ...rec,
            validasi: 'pending' as ValidationStatus,
            proposalId: null,
            proposal: '',
            tahun: '',
            registerCode: '',
            item: restoredItem !== undefined ? restoredItem : rec.item,
            updatedAt: now,
          };
        }
        return rec;
      }

      // 2. Pulihkan KPM asal proposal dari snapshot
      const prevSt = prevStateById.get(rec.id);
      if (!prevSt) return rec;

      // Guard konflik: jika KPM over-kuota sudah diterima di proposal lain, jangan tarik paksa
      const isInOtherAcceptedProposal =
        overQuotaSet.has(rec.id) &&
        rec.validasi === 'accepted' &&
        (rec.proposalId
          ? rec.proposalId !== snapshot.proposalId
          : rec.proposal !== snapshot.proposalName);

      if (isInOtherAcceptedProposal) {
        conflictNames.push(`${rec.nama} (kini di ${rec.proposal || 'Proposal lain'})`);
        return rec;
      }

      const shouldRestoreAddress = (snapshot.summary.addressUpdatedCount || 0) > 0;
      return {
        ...rec,
        validasi: prevSt.validasi,
        proposalId: prevSt.proposalId,
        proposal: prevSt.proposal,
        tahun: prevSt.tahun,
        registerCode: prevSt.registerCode,
        alamat: shouldRestoreAddress ? prevSt.alamat : rec.alamat,
        rt: shouldRestoreAddress ? prevSt.rt : rec.rt,
        rw: shouldRestoreAddress ? prevSt.rw : rec.rw,
        catatan: prevSt.catatan,
        kabKota: shouldRestoreAddress ? prevSt.kabKota || rec.kabKota : rec.kabKota,
        kecamatan: shouldRestoreAddress ? prevSt.kecamatan || rec.kecamatan : rec.kecamatan,
        kelurahan: shouldRestoreAddress ? prevSt.kelurahan || rec.kelurahan : rec.kelurahan,
        updatedAt: now,
      };
    });

    const nextSlotMap: ProposalSlotMap = { ...proposalSlotMapRef.current };
    if (snapshot.hadPreviousSlotState && snapshot.previousSlotState) {
      nextSlotMap[snapshot.slotKey] = {
        pinnedOrder: [...snapshot.previousSlotState.pinnedOrder],
        emptySlots: snapshot.previousSlotState.emptySlots.map((es) => ({ ...es })),
        updatedAt: now,
      };
    } else {
      delete nextSlotMap[snapshot.slotKey];
      const legacyKey = `prop::${snapshot.proposalName.trim()}__${snapshot.tahun.trim() || 'NON'}`;
      if (legacyKey !== snapshot.slotKey) {
        delete nextSlotMap[legacyKey];
      }
    }

    const nextRecords = mergeBastIntoRecords(
      recalculateProposalRegisterCodes(mappedRecords, proposals, items, wilayahList, nextSlotMap),
      kpmBastMapRef.current
    );

    const afterUndoPropRecords = nextRecords.filter(
      (r) =>
        r.validasi === 'accepted' &&
        (r.proposalId
          ? r.proposalId === snapshot.proposalId
          : r.proposal === snapshot.proposalName && r.tahun === snapshot.tahun)
    );
    const afterUndoMerged = buildMergedProposalSlots({
      groupRecords: afterUndoPropRecords,
      slotState: nextSlotMap[snapshot.slotKey],
      proposals,
      catalog: items,
      wilayahList,
    });
    const afterUndoSlotByKpmId = new Map<string, number>();
    for (const entry of afterUndoMerged) {
      if (entry.kind === 'kpm') {
        afterUndoSlotByKpmId.set(entry.record.id, entry.slotNumber);
      }
    }

    const prevRecordById = new Map(records.map((r) => [r.id, r]));
    const nextRecordById = new Map(nextRecords.map((r) => [r.id, r]));
    for (const prevSt of snapshot.previousKpmStates) {
      const beforeRec = prevRecordById.get(prevSt.id);
      const afterRec = nextRecordById.get(prevSt.id);
      if (!beforeRec || !afterRec) continue;

      const isOverQuota = overQuotaSet.has(prevSt.id);
      if (
        isOverQuota &&
        beforeRec.validasi === 'accepted' &&
        (beforeRec.proposalId
          ? beforeRec.proposalId !== snapshot.proposalId
          : beforeRec.proposal !== snapshot.proposalName)
      ) {
        continue;
      }

      const oldSlot = beforeUndoSlotByKpmId.get(prevSt.id);
      const restoredSlot = afterUndoSlotByKpmId.get(prevSt.id);
      const slotChanged = oldSlot !== restoredSlot;
      const regChanged = beforeRec.registerCode !== afterRec.registerCode;
      const statusChanged = beforeRec.validasi !== afterRec.validasi;

      if (!isOverQuota && !slotChanged && !regChanged && !statusChanged) {
        continue;
      }

      const beforeTxt = isOverQuota
        ? 'Database KPM (Over Kuota)'
        : `${snapshot.proposalName}${oldSlot !== undefined ? ` · No. ${pad2(oldSlot)}` : ''} · Item ${beforeRec.item || '-'}`;
      const afterTxt = `${snapshot.proposalName}${restoredSlot !== undefined ? ` · No. ${pad2(restoredSlot)}` : ''} · Item ${afterRec.item || '-'}`;

      newAuditLogs.push({
        id: `audit-undo-restore-${prevSt.id}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        kpmId: prevSt.id,
        action: isOverQuota ? 'status_changed' : 'updated',
        actorName: currentActor.nama,
        actorEmail: currentActor.email,
        timestamp: now,
        proposal: snapshot.proposalName,
        tahun: snapshot.tahun,
        changes: [
          {
            field: isOverQuota
              ? 'Undo Rekonsiliasi BAST (Dipulihkan)'
              : 'Nomor Urut di Proposal (Undo Apply BAST)',
            before: beforeTxt,
            after: afterTxt,
          },
          ...(regChanged
            ? [
                {
                  field: 'Kode Register',
                  before: beforeRec.registerCode || '-',
                  after: afterRec.registerCode || '-',
                },
              ]
            : []),
        ],
      });
    }

    const conflictNote =
      conflictNames.length > 0
        ? ` Catatan: ${conflictNames.length} KPM sudah masuk ke proposal lain sehingga tetap dipertahankan di proposal barunya (${conflictNames.slice(0, 3).join(', ')}${conflictNames.length > 3 ? '...' : ''}).`
        : '';

    const actEntry = createActivityHistoryEntry('reconcile_undo', {
      proposalName: snapshot.proposalName,
      detail: `Undo Rekonsiliasi BAST pada ${snapshot.proposalName} (${snapshot.tahun}): susunan KPM, slot, dan Database dikembalikan ke kondisi sebelum Apply.${conflictNote}`,
      tahun: snapshot.tahun,
      action: 'entered',
      toProposalOverride: snapshot.id,
    });

    const loggedUndoIds = new Set(newAuditLogs.map((a) => a.kpmId));
    const prevById = new Map(records.map((r) => [r.id, r]));
    const changedRecords = nextRecords.filter((r) => {
      if (loggedUndoIds.has(r.id)) return true;
      const prev = prevById.get(r.id);
      if (!prev) return false;
      return (
        prev.validasi !== r.validasi ||
        (prev.proposalId ?? null) !== (r.proposalId ?? null) ||
        prev.proposal !== r.proposal ||
        prev.tahun !== r.tahun ||
        prev.registerCode !== r.registerCode ||
        prev.alamat !== r.alamat ||
        prev.rt !== r.rt ||
        prev.rw !== r.rw ||
        prev.catatan !== r.catatan
      );
    });

    const nextAuditLogs = [...newAuditLogs, ...kpmAuditLogs];
    const nextHistory = [actEntry, ...proposalHistory];

    const createdIdsToDelete = Array.from(createdFromBastSet);
    const ok = supabaseReadyRef.current
      ? await runSupabaseMutation(
          async () => {
            if (createdIdsToDelete.length > 0) {
              await deleteKpmsBatchInSupabase({
                kpmIds: createdIdsToDelete,
                proposals,
                pengelolaList,
              });
            }
            await upsertKpmRecordsBatchInSupabase({
              records: changedRecords,
              proposals,
              pengelolaList,
              auditLogs: newAuditLogs,
              historyEntries: [actEntry],
              includeDeliveries: false,
            });
          },
          'Gagal membatalkan rekonsiliasi BAST ke Supabase'
        )
      : await syncOperationalData(
          {
            records: nextRecords,
            kpmAuditLogs: nextAuditLogs,
            proposalHistory: nextHistory,
          },
          'update'
        );

    if (!ok) {
      return { ok: false, message: 'Gagal menyimpan pembatalan rekonsiliasi ke server.' };
    }

    const nextSnapshots = { ...reconcileSnapshotsRef.current };
    delete nextSnapshots[snapshot.proposalId];

    persistProposalSlotMap(nextSlotMap, nextRecords);
    persistReconcileSnapshots(nextSnapshots);
    const existingDetail = reconcileApplyDetailsRef.current[snapshot.id];
    if (existingDetail) {
      persistReconcileApplyDetails({
        ...reconcileApplyDetailsRef.current,
        [snapshot.id]: {
          ...existingDetail,
          undoneAt: now,
          undoneBy: currentActor.nama,
        },
      });
    }
    if (snapshot.updatedItemQuotas) {
      const currentExec = prop
        ? resolveEffectiveProposalExecutionStatus({
            proposalName: prop.namaProposal,
            tahun: prop.tahun,
            reportMeta: proposalReportMetaMapRef.current[prop.id],
            schedules: schedulesWithBooks,
            scheduleBooks: scheduleBooksState.books,
            scheduleBookMap: scheduleBooksState.scheduleBookMap,
          })
        : null;
      if (currentExec?.status !== 'terlaksana') {
        handleSaveProposalReportMeta(snapshot.proposalId, {
          itemQuotas: snapshot.hadPreviousItemQuotas
            ? snapshot.previousItemQuotas
            : undefined,
        });
      }
    }
    if (highlightEmptySlotsProposalId === snapshot.proposalId) {
      setHighlightEmptySlotsProposalId(null);
    }
    setKpmAuditLogs(nextAuditLogs);
    setProposalHistory(nextHistory);
    setRecords(nextRecords);

    const successMsg = `Apply terakhir pada "${snapshot.proposalName}" berhasil dibatalkan.${conflictNote}`;
    setFeedback({
      type: conflictNames.length > 0 ? 'error' : 'success',
      message: successMsg,
    });

    return {
      ok: true,
      message: successMsg,
      warning: conflictNames.length > 0 ? conflictNote.trim() : undefined,
    };
  };

  const handleSyncProposalItemQuotas = async (params: {
    proposalId: string;
    bastItemQuotas: Record<string, number>;
    proposalName: string;
    discrepancies: ProposalQuotaDiscrepancyItem[];
  }): Promise<{ ok: boolean; error?: string }> => {
    if (!requirePermission('update', 'menyesuaikan kuota master item proposal')) {
      return { ok: false, error: 'Akses ditolak atau aplikasi sedang dalam mode Offline.' };
    }
    const prop = proposals.find((p) => p.id === params.proposalId);
    if (!prop) {
      const msg = 'Proposal tujuan tidak ditemukan di database.';
      setFeedback({ type: 'error', message: msg });
      return { ok: false, error: msg };
    }
    if (prop.status === 'locked') {
      const msg = `Proposal "${prop.namaProposal}" berstatus Terkunci dan kuota itemnya tidak dapat diubah.`;
      setFeedback({ type: 'error', message: msg });
      return { ok: false, error: msg };
    }
    const effectiveExecution = resolveEffectiveProposalExecutionStatus({
      proposalName: prop.namaProposal,
      tahun: prop.tahun,
      reportMeta: proposalReportMetaMapRef.current[prop.id],
      schedules: schedulesWithBooks,
      scheduleBooks: scheduleBooksState.books,
      scheduleBookMap: scheduleBooksState.scheduleBookMap,
    });
    if (effectiveExecution.status === 'terlaksana') {
      const msg = `Proposal "${prop.namaProposal}" berstatus Terlaksana — kuota master item dilindungi dan tidak boleh diubah.`;
      setFeedback({ type: 'error', message: msg });
      return { ok: false, error: msg };
    }

    const cleanedQuotas: Record<string, number> = {};
    for (const [rawCode, rawVal] of Object.entries(params.bastItemQuotas || {})) {
      const code = rawCode.trim().toUpperCase();
      const num = Math.round(Number(rawVal));
      if (code && code !== 'LAINNYA' && Number.isFinite(num) && num > 0) {
        cleanedQuotas[code] = num;
      }
    }
    if (Object.keys(cleanedQuotas).length === 0) {
      const msg = 'Tidak ada kuota master item BAST yang valid untuk disinkronkan.';
      setFeedback({ type: 'error', message: msg });
      return { ok: false, error: msg };
    }

    handleSaveProposalReportMeta(prop.id, { itemQuotas: cleanedQuotas });

    const summaryText =
      params.discrepancies.length > 0
        ? params.discrepancies
            .map((d) => `${d.kodeItem}: ${d.kuotaProposal} → ${d.kuotaBast}`)
            .join(', ')
        : Object.entries(cleanedQuotas)
            .map(([k, v]) => `${k}: ${v}`)
            .join(', ');

    const actEntry = createActivityHistoryEntry('proposal_updated', {
      proposalName: prop.namaProposal,
      detail: `Menyesuaikan kuota master item Proposal ${prop.namaProposal} (${prop.tahun}) mengikuti BAST Dinas (${summaryText}).`,
      tahun: prop.tahun,
      action: 'entered',
    });
    const nextHistory = [actEntry, ...proposalHistory];
    setProposalHistory(nextHistory);
    if (supabaseReadyRef.current) {
      void runSupabaseMutation(
        () =>
          upsertProposalsBatchInSupabase({
            proposals: [],
            historyEntries: [actEntry],
          }),
        'Gagal mencatat riwayat penyesuaian kuota item proposal'
      );
    } else {
      void syncOperationalData({ proposalHistory: nextHistory }, 'update');
    }

    setFeedback({
      type: 'success',
      message: `Kuota master item Proposal "${prop.namaProposal}" berhasil disesuaikan mengikuti BAST Dinas.`,
    });
    return { ok: true };
  };

  const handleApplyExcludeToArsip = async (params: {
    targets: ExcludeApplyTarget[];
    goToProposalId?: string | null;
  }): Promise<ExcludeApplyResult> => {
    if (!requirePermission('update', 'memindahkan KPM terdeteksi exclude ke Arsip Berkas Ditolak')) {
      return {
        ok: false,
        movedCount: 0,
        affectedProposals: [],
        error: 'Akses ditolak atau aplikasi sedang dalam mode Offline.',
      };
    }

    if (params.targets.length === 0) {
      return {
        ok: false,
        movedCount: 0,
        affectedProposals: [],
        error: 'Tidak ada KPM terpilih untuk dipindahkan.',
      };
    }

    const targetMap = new Map(params.targets.map((t) => [t.kpmId, t]));
    const lockedNames = new Set<string>();
    const eligibleTargets: KpmRecord[] = [];

    for (const rec of records) {
      if (!targetMap.has(rec.id)) continue;
      const sourceProp = proposals.find((p) =>
        rec.proposalId
          ? p.id === rec.proposalId
          : p.namaProposal.trim().toLowerCase() === rec.proposal.trim().toLowerCase() &&
            p.tahun === rec.tahun
      );
      if (sourceProp?.status === 'locked') {
        lockedNames.add(sourceProp.namaProposal);
        continue;
      }
      if (rec.validasi !== 'rejected') {
        eligibleTargets.push(rec);
      }
    }

    if (eligibleTargets.length === 0) {
      const msg =
        lockedNames.size > 0
          ? `Proposal berstatus Terkunci (${Array.from(lockedNames).join(', ')}). Buka kunci terlebih dahulu.`
          : 'KPM terpilih sudah berada di Arsip Berkas Ditolak atau tidak ditemukan.';
      setFeedback({ type: 'error', message: msg });
      return { ok: false, movedCount: 0, affectedProposals: [], error: msg };
    }

    const now = new Date().toISOString();
    const eligibleIdSet = new Set(eligibleTargets.map((r) => r.id));

    // Hitung nomor slot yang dikosongkan sebelum status KPM diubah
    const affectedSlotMap = new Map<
      string,
      { proposalId: string; proposalName: string; vacatedSlots: number[] }
    >();
    const excludeSlotNumByKpmId = new Map<string, number>();
    for (const rec of eligibleTargets) {
      if (rec.validasi !== 'accepted' || !rec.proposal?.trim()) continue;
      const sourceProp = proposals.find((p) =>
        rec.proposalId
          ? p.id === rec.proposalId
          : p.namaProposal.trim().toLowerCase() === rec.proposal.trim().toLowerCase() &&
            p.tahun === rec.tahun
      );
      if (!sourceProp) continue;
      const slotNum = getKpmSlotNumberInProposal(
        rec,
        records,
        proposals,
        items,
        wilayahList,
        proposalSlotMapRef.current
      );
      if (slotNum !== null) {
        excludeSlotNumByKpmId.set(rec.id, slotNum);
      }
      const entry = affectedSlotMap.get(sourceProp.id) || {
        proposalId: sourceProp.id,
        proposalName: sourceProp.namaProposal,
        vacatedSlots: [],
      };
      if (slotNum !== null && !entry.vacatedSlots.includes(slotNum)) {
        entry.vacatedSlots.push(slotNum);
      }
      affectedSlotMap.set(sourceProp.id, entry);
    }

    const acceptedToVacate = eligibleTargets.filter(
      (r) => r.validasi === 'accepted' && Boolean(r.proposal?.trim())
    );
    const nextSlotMap =
      acceptedToVacate.length > 0
        ? vacateKpmSlotsInMap(
            proposalSlotMapRef.current,
            acceptedToVacate,
            records,
            proposals,
            items,
            wilayahList
          )
        : proposalSlotMapRef.current;

    const newAuditLogs: KpmAuditLogEntry[] = [];
    const newHistEntries: ProposalKpmHistoryEntry[] = [];

    const mappedRecords = records.map((rec, idx) => {
      if (!eligibleIdSet.has(rec.id)) return rec;
      const t = targetMap.get(rec.id)!;
      const dom = resolveKpmDomicile(rec, proposals, wilayahList);
      const baseNote =
        t.category === 'EXCLUDE_JUDOL'
          ? 'Terdeteksi Judi Online (Audit Exclude Dinas)'
          : `Terdeteksi Exclude Dinas (${t.excludeReason || 'Exclude'})`;
      const ketSuffix = t.rawKeterangan?.trim() ? ` — Ket: ${t.rawKeterangan.trim()}` : '';
      const autoLine = `${baseNote}${ketSuffix}`;
      const existingCatatan = (rec.catatan || '').trim();
      const nextCatatan = existingCatatan.includes(baseNote)
        ? existingCatatan
        : existingCatatan
          ? `${autoLine}\n${existingCatatan}`
          : autoLine;

      const excludeSlotNum = excludeSlotNumByKpmId.get(rec.id);
      const prevPlace = rec.proposal?.trim()
        ? excludeSlotNum !== undefined
          ? `${rec.proposal.trim()} · No. ${String(excludeSlotNum).padStart(2, '0')} · Item ${rec.item || '-'}`
          : rec.proposal.trim()
        : rec.validasi === 'pending'
          ? 'Database KPM'
          : 'Arsip Berkas Ditolak';

      newAuditLogs.push({
        id: `audit-exclude-${rec.id}-${Date.now()}-${idx}`,
        kpmId: rec.id,
        action: 'status_changed',
        actorName: currentActor.nama,
        actorEmail: currentActor.email,
        timestamp: now,
        proposal: 'Arsip Berkas Ditolak',
        tahun: '',
        changes: [
          {
            field: 'Status Validasi (Audit Exclude)',
            before: `${formatValidationLabel(rec.validasi)} (${prevPlace})`,
            after: 'Ditolak (Arsip Berkas Ditolak)',
          },
          {
            field: 'Catatan Otomatis',
            before: existingCatatan || '-',
            after: nextCatatan,
          },
        ],
      });

      if (rec.proposal?.trim()) {
        newHistEntries.push({
          id: `hist-exclude-out-${rec.id}-${Date.now()}-${idx}`,
          tahun: rec.tahun,
          proposalName: rec.proposal,
          kpmId: rec.id,
          kpmName: rec.nama,
          registerCode: rec.registerCode,
          action: 'moved_out',
          fromProposal: rec.proposal,
          toProposal: `Arsip Berkas Ditolak (${baseNote})`,
          actorName: currentActor.nama,
          timestamp: now,
        });
      }

      return {
        ...rec,
        validasi: 'rejected' as ValidationStatus,
        proposalId: null,
        proposal: '',
        tahun: '',
        registerCode: '',
        kabKota: dom.kabKota,
        kecamatan: dom.kecamatan,
        kelurahan: dom.kelurahan,
        catatan: nextCatatan,
        updatedAt: now,
      };
    });

    const affectedProposals = Array.from(affectedSlotMap.values()).map((ap) => ({
      ...ap,
      vacatedSlots: [...ap.vacatedSlots].sort((a, b) => a - b),
    }));

    const actEntry = createActivityHistoryEntry('exclude_apply', {
      proposalName:
        affectedProposals.length === 1
          ? affectedProposals[0].proposalName
          : `${affectedProposals.length} Proposal`,
      detail: `Audit Exclude: ${eligibleTargets.length} KPM dipindahkan ke Arsip Berkas Ditolak (${affectedProposals.map((a) => `${a.proposalName}${a.vacatedSlots.length ? ` [Baris Kosong No. ${a.vacatedSlots.join(', ')}]` : ''}`).join('; ') || 'Standalone'}).`,
      action: 'entered',
    });

    const nextRecords = mergeBastIntoRecords(
      recalculateProposalRegisterCodes(mappedRecords, proposals, items, wilayahList, nextSlotMap),
      kpmBastMapRef.current
    );

    const prevById = new Map(records.map((r) => [r.id, r]));
    const changedRecords = nextRecords.filter((r) => {
      const prev = prevById.get(r.id);
      if (!prev) return true;
      return (
        eligibleIdSet.has(r.id) ||
        prev.registerCode !== r.registerCode
      );
    });

    const nextAuditLogs = [...newAuditLogs, ...kpmAuditLogs];
    const nextHistory = [actEntry, ...newHistEntries, ...proposalHistory];

    const ok = supabaseReadyRef.current
      ? await runSupabaseMutation(
          () =>
            upsertKpmRecordsBatchInSupabase({
              records: changedRecords,
              proposals,
              pengelolaList,
              auditLogs: newAuditLogs,
              historyEntries: [actEntry, ...newHistEntries],
              includeDeliveries: false,
            }),
          'Gagal memindahkan KPM hasil Audit Exclude ke Supabase'
        )
      : await syncOperationalData(
          {
            records: nextRecords,
            kpmAuditLogs: nextAuditLogs,
            proposalHistory: nextHistory,
          },
          'update'
        );

    if (!ok) {
      return {
        ok: false,
        movedCount: 0,
        affectedProposals: [],
        error: 'Gagal menyimpan perubahan ke server.',
      };
    }

    if (nextSlotMap !== proposalSlotMapRef.current) {
      persistProposalSlotMap(nextSlotMap, nextRecords, proposals);
    }
    setKpmAuditLogs(nextAuditLogs);
    setProposalHistory(nextHistory);
    setRecords(nextRecords);

    if (params.goToProposalId) {
      setHighlightEmptySlotsProposalId(params.goToProposalId);
      openProposalDetailById(params.goToProposalId, 'menu');
    }

    setFeedback({
      type: 'success',
      message: `${eligibleTargets.length} KPM dipindahkan ke Arsip Berkas Ditolak dan slot proposal menjadi Baris Kosong.`,
    });

    return {
      ok: true,
      movedCount: eligibleTargets.length,
      affectedProposals,
    };
  };

  const handleToggleBerkasDikembalikan = (kpmId: string, nextValue: boolean) => {
    if (!requirePermission('update', 'mengubah status pengembalian berkas')) return;
    const target = records.find((r) => r.id === kpmId);
    if (!target) return;
    const prop =
      proposals.find((p) => p.namaProposal === target.proposal && p.tahun === target.tahun) ??
      proposals.find((p) => p.namaProposal === target.proposal);
    if (prop?.status === 'locked') {
      setFeedback({
        type: 'error',
        message: `Proposal "${prop.namaProposal}" sedang Terkunci. Status berkas KPM tidak dapat diubah.`,
      });
      return;
    }
    const now = new Date().toISOString();

    const auditEntry: KpmAuditLogEntry = {
      id: `audit-berkas-${Date.now()}`,
      kpmId: target.id,
      action: 'updated',
      actorName: currentActor.nama,
      actorEmail: currentActor.email,
      timestamp: now,
      proposal: target.proposal,
      tahun: target.tahun,
      changes: [
        {
          field: 'Pengembalian Berkas Fisik',
          before: target.berkasDikembalikan ? 'Sudah Dikembalikan' : 'Belum Dikembalikan',
          after: nextValue ? 'Sudah Dikembalikan' : 'Belum Dikembalikan',
        },
      ],
    };

    const nextLogs = [auditEntry, ...kpmAuditLogs];
    const nextRecords = records.map((r) =>
      r.id === kpmId
        ? {
            ...r,
            berkasDikembalikan: nextValue,
            berkasDikembalikanAt: nextValue ? now : undefined,
            berkasDikembalikanBy: nextValue ? currentActor.nama : undefined,
            updatedAt: now,
          }
        : r
    );
    setKpmAuditLogs(nextLogs);
    setRecords(nextRecords);
    if (supabaseReadyRef.current) {
      void runSupabaseMutation(
        () =>
          updateKpmBerkasDikembalikanInSupabase({
            kpmId,
            berkasDikembalikan: nextValue,
            berkasDikembalikanAt: nextValue ? now : null,
            berkasDikembalikanBy: nextValue ? currentActor.nama : null,
            updatedAt: now,
            auditLogs: [auditEntry],
          }),
        'Gagal memperbarui status pengembalian berkas ke Supabase'
      );
    } else {
      void syncOperationalData({ records: nextRecords, kpmAuditLogs: nextLogs }, 'update');
    }
  };

  const handleUpdatePekerjaan = (oldName: string, newName: string) => {
    if (!requirePermission('update', 'mengubah daftar pekerjaan')) return;
    const duplicate = pekerjaanList.some(
      (j) => j !== oldName && j.trim().toLowerCase() === newName.trim().toLowerCase()
    );
    if (duplicate) {
      setFeedback({
        type: 'error',
        message: `Pekerjaan "${newName}" sudah terdaftar.`,
      });
      return;
    }

    const nextPekerjaan = pekerjaanList.map((j) => (j === oldName ? newName : j));
    setPekerjaanList(nextPekerjaan);

    const oldKey = oldName.trim().toLowerCase();
    const now = new Date().toISOString();
    let anyRecordChanged = false;
    const nextRecords = records.map((rec) => {
      if ((rec.pekerjaan || '').trim().toLowerCase() !== oldKey) return rec;
      const prop =
        proposals.find((p) => p.namaProposal === rec.proposal && p.tahun === rec.tahun) ??
        proposals.find((p) => p.namaProposal === rec.proposal);
      if (prop?.status === 'locked') return rec;
      anyRecordChanged = true;
      return { ...rec, pekerjaan: newName, updatedAt: now };
    });
    if (anyRecordChanged) {
      setRecords(nextRecords);
    }
    if (selectedPekerjaanDrill?.trim().toLowerCase() === oldKey) {
      setSelectedPekerjaanDrill(newName);
    }

    const actEntry = createActivityHistoryEntry('pekerjaan_updated', {
      proposalName: newName,
      detail: `Mengubah nama pekerjaan "${oldName}" menjadi "${newName}".`,
      action: 'entered',
    });
    const nextHistory = [actEntry, ...proposalHistory];
    setProposalHistory(nextHistory);

    const changedJobRecords = anyRecordChanged
      ? nextRecords.filter((rec, idx) => rec !== records[idx])
      : [];
    if (supabaseReadyRef.current) {
      void runSupabaseMutation(
        () =>
          upsertPekerjaanListInSupabase({
            pekerjaanList: nextPekerjaan,
            deletedName: oldName,
            updatedRecords: changedJobRecords,
            proposals,
            pengelolaList,
            historyEntries: [actEntry],
          }),
        'Gagal memperbarui master pekerjaan di Supabase'
      );
    } else {
      void syncOperationalData(
        anyRecordChanged
          ? { pekerjaanList: nextPekerjaan, records: nextRecords, proposalHistory: nextHistory }
          : { pekerjaanList: nextPekerjaan, proposalHistory: nextHistory },
        'update'
      );
    }
    setFeedback({
      type: 'success',
      message: `Pekerjaan "${oldName}" berhasil diperbarui menjadi "${newName}".`,
    });
  };

  const handleDeletePekerjaan = (name: string) => {
    if (!requirePermission('delete', 'menghapus daftar pekerjaan')) return;
    const nextPekerjaan = pekerjaanList.filter((j) => j !== name);
    setPekerjaanList(nextPekerjaan);
    if (
      selectedPekerjaanDrill &&
      selectedPekerjaanDrill.trim().toLowerCase() === name.trim().toLowerCase()
    ) {
      setSelectedPekerjaanDrill(null);
    }
    const actEntry = createActivityHistoryEntry('pekerjaan_deleted', {
      proposalName: name,
      detail: `Menghapus master pekerjaan "${name}".`,
      action: 'removed',
    });
    const nextHistory = [actEntry, ...proposalHistory];
    setProposalHistory(nextHistory);
    if (supabaseReadyRef.current) {
      void runSupabaseMutation(
        () =>
          upsertPekerjaanListInSupabase({
            pekerjaanList: nextPekerjaan,
            deletedName: name,
            proposals,
            pengelolaList,
            historyEntries: [actEntry],
          }),
        'Gagal menghapus master pekerjaan di Supabase'
      );
    } else {
      void syncOperationalData({ pekerjaanList: nextPekerjaan, proposalHistory: nextHistory }, 'delete');
    }
    setFeedback({
      type: 'success',
      message: `Pekerjaan "${name}" berhasil dihapus.`,
    });
  };

  const handleAddPekerjaanFromForm = (job: string) => {
    if (!hasPermission('add') && !hasPermission('update')) {
      requirePermission('add', 'menambah daftar pekerjaan');
      return;
    }
    const clean = job.trim();
    if (!clean) return;
    if (pekerjaanList.some((p) => p.trim().toLowerCase() === clean.toLowerCase())) return;
    const nextPekerjaan = [...pekerjaanList, clean];
    setPekerjaanList(nextPekerjaan);
    if (supabaseReadyRef.current) {
      void runSupabaseMutation(
        () =>
          upsertPekerjaanListInSupabase({
            pekerjaanList: nextPekerjaan,
            proposals,
            pengelolaList,
          }),
        'Gagal menambahkan pekerjaan ke Supabase'
      );
    } else {
      void syncOperationalData({ pekerjaanList: nextPekerjaan }, hasPermission('add') ? 'add' : 'update');
    }
  };

  const handleAddCustomYear = (year: string) => {
    if ((typeof navigator !== 'undefined' && !navigator.onLine) || !isOnlineRef.current) return;
    const clean = year.trim();
    if (!/^\d{4}$/.test(clean)) return;
    setCustomYears((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
  };

  const allKnownYears = useMemo(() => {
    const set = new Set<string>(TAHUN_OPTIONS);
    customYears.forEach((y) => {
      if (y) set.add(y);
    });
    proposals.forEach((p) => {
      if (p.tahun) set.add(p.tahun);
    });
    items.forEach((i) => {
      if (i.tahun) set.add(i.tahun);
    });
    records.forEach((r) => {
      if (r.tahun) set.add(r.tahun);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [customYears, proposals, items, records]);

  const databaseKpmCount = useMemo(
    () => records.filter((r) => r.validasi === 'pending' && !(r.proposal || '').trim()).length,
    [records]
  );

  const archivedKpmCount = useMemo(
    () => records.filter((r) => r.validasi === 'rejected' && !(r.proposal || '').trim()).length,
    [records]
  );

  const sidebarKpmCount = useMemo(() => {
    const active = records.filter((r) => r.validasi === 'accepted');
    if (selectedYear === 'all') return active.length;
    return active.filter((r) => r.tahun === selectedYear).length;
  }, [records, selectedYear]);

  const sidebarProposalCount = useMemo(() => {
    if (selectedYear === 'all') return proposals.length;
    return proposals.filter((p) => p.tahun === selectedYear).length;
  }, [proposals, selectedYear]);

  const handleDismissUpdateLater = () => {
    if (appUpdateInfo && !appUpdateInfo.isMandatory) {
      setDismissedUpdateVersion(appUpdateInfo.latestVersion);
      dismissedUpdateVersionRef.current = appUpdateInfo.latestVersion;
      setIsUpdateModalOpen(false);
    }
  };

  const showBottomNav = subView === 'none' && !(activeTab === 'menu' && menuSection !== 'root');

  if (!onlineVerified || !idbHydrated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
        <div className="flex flex-col items-center gap-3 rounded-3xl border border-slate-200 bg-white px-8 py-6 shadow-xs">
          <MasdetaLogo />
          <p className="text-xs font-semibold text-slate-600">
            Memuat data &amp; sesi MASDETA...
          </p>
        </div>
        <OfflineIndicator
          isOnline={isOnline}
          isChecking={checkingInternet}
          onRetry={checkConnection}
          isNativeApp={isNativeApp}
        />
        <AppUpdateModal
          updateInfo={appUpdateInfo}
          open={isNativeApp && isUpdateModalOpen}
          onDismissLater={
            appUpdateInfo && !appUpdateInfo.isMandatory ? handleDismissUpdateLater : undefined
          }
        />
      </div>
    );
  }

  if (isOnline && (sessionToken || supabaseReady) && !authReady && !currentUser) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
        <div className="flex flex-col items-center gap-3 rounded-3xl border border-slate-200 bg-white px-8 py-6 shadow-xs">
          <MasdetaLogo />
          <p className="text-xs font-semibold text-slate-600">Memuat sesi MASDETA...</p>
        </div>
        <OfflineIndicator
          isOnline={isOnline}
          isChecking={checkingInternet}
          onRetry={checkConnection}
          isNativeApp={isNativeApp}
        />
        <AppUpdateModal
          updateInfo={appUpdateInfo}
          open={isNativeApp && isUpdateModalOpen}
          onDismissLater={
            appUpdateInfo && !appUpdateInfo.isMandatory ? handleDismissUpdateLater : undefined
          }
        />
      </div>
    );
  }

  if (!currentUser) {
    return (
      <OfflineProvider isOnline={isOnline} isChecking={checkingInternet} checkConnection={checkConnection}>
        <div className={isNativeApp ? 'min-h-screen bg-slate-200/70 sm:py-3' : 'min-h-screen bg-slate-100'}>
          <OfflineIndicator
            isOnline={isOnline}
            isChecking={checkingInternet}
            onRetry={checkConnection}
            isNativeApp={isNativeApp}
          />
          <div
            className={
              isNativeApp
                ? 'mx-auto min-h-screen w-full max-w-md overflow-x-clip bg-slate-50 sm:min-h-[calc(100vh-1.5rem)] sm:rounded-3xl sm:border sm:border-slate-200 sm:shadow-sm'
                : 'min-h-screen w-full bg-slate-100'
            }
          >
            {supabaseSchemaMissing && !dismissedSchemaNotice && (
              <div className={`mx-4 mt-3 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 ${!isNativeApp ? 'md:mx-auto md:max-w-5xl' : ''}`}>
                <Database className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div className="min-w-0 flex-1">
                  <p className="font-bold">Tabel Supabase belum dibuat</p>
                  <p className="mt-0.5 leading-snug text-amber-800">
                    Jalankan skrip <span className="font-mono font-semibold">supabase/schema.sql</span> pada Supabase SQL Editor agar seluruh data multi-admin tersimpan di PostgreSQL. Mode lokal sementara aktif.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDismissedSchemaNotice(true)}
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-amber-700 hover:bg-amber-100"
                  aria-label="Tutup pemberitahuan"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            <AuthView
              logo={<MasdetaLogo />}
              onLogin={handleLogin}
              onRegister={handleRegister}
            />
            <AppUpdateModal
              updateInfo={appUpdateInfo}
              open={isNativeApp && isUpdateModalOpen}
              onDismissLater={
                appUpdateInfo && !appUpdateInfo.isMandatory ? handleDismissUpdateLater : undefined
              }
            />
          </div>
        </div>
      </OfflineProvider>
    );
  }

  return (
    <OfflineProvider isOnline={isOnline} isChecking={checkingInternet} checkConnection={checkConnection}>
      <div className={isNativeApp ? 'min-h-screen bg-slate-200/70 sm:py-3 print:bg-white print:py-0' : 'min-h-screen bg-slate-100 print:bg-white'}>
        <OfflineIndicator
          isOnline={isOnline}
          isChecking={checkingInternet}
          onRetry={checkConnection}
          withSidebarOffset={!isNativeApp && isDesktopWeb}
          isNativeApp={isNativeApp}
        />

      {isDesktopWeb && (
        <DesktopSidebar
          logo={<MasdetaLogo />}
          appVersion={effectiveAppVersion}
          currentUser={currentUser}
          activeTab={activeTab}
          activeSubView={subView}
          activeMenuSection={menuSection}
          kpmCount={sidebarKpmCount}
          proposalCount={sidebarProposalCount}
          databaseKpmCount={databaseKpmCount}
          archivedKpmCount={archivedKpmCount}
          unreadChatCount={unreadChatCount}
          pendingUsersCount={currentUser.role === 'SuperAdmin' ? pendingUsersCount : 0}
          urgentSchedulesCount={unseenUrgentSchedulesCount}
          hasAppUpdate={isNativeApp && Boolean(appUpdateInfo?.hasUpdate)}
          canAdd={hasPermission('add')}
          appNotifications={appNotifications}
          bellHasUnread={bellHasUnread}
          onSelectTab={(tab) => {
            setFeedback(null);
            setMenuOpenedFromDashboard(false);
            const isSameActiveRootTab =
              subView === 'none' &&
              activeTab === tab &&
              !(tab === 'menu' && menuSection !== 'root');
            if (isSameActiveRootTab) {
              window.scrollTo({ top: 0, behavior: 'smooth' });
              return;
            }
            navigateForwardScroll();
            setSubView('none');
            if (tab === 'menu') {
              setMenuSection('root');
              setUsersOpenedFromSuperAdmin(false);
              setSelectedPengelolaDrill(null);
              setSelectedPekerjaanDrill(null);
              setSelectedDtsenDrill(null);
            }
            setActiveTab(tab);
          }}
          onOpenMenuSection={(section) => {
            navigateForwardScroll();
            setSubView('none');
            setMenuOpenedFromDashboard(false);
            setUsersOpenedFromSuperAdmin(false);
            setSelectedPengelolaDrill(null);
            setSelectedPekerjaanDrill(null);
            setSelectedDtsenDrill(null);
            setMenuSection(section);
            setActiveTab('menu');
          }}
          onOpenQuickAdd={() => {
            if (!requirePermission('add', 'menambah data KPM atau proposal baru', { allowOffline: true })) return;
            setIsQuickAddOpen(true);
          }}
          onRefresh={() => void handleManualRefresh()}
          isRefreshing={isManualRefreshing}
          onOpenProfile={openProfileView}
          onLogout={handleLogout}
        />
      )}

      {supabaseSchemaMissing && !dismissedSchemaNotice && (
        <div className={`print:hidden masdeta-no-print ${isNativeApp ? 'mx-auto mb-2 w-full max-w-md px-3 sm:px-0' : 'mx-auto mb-2 w-full px-4 pt-3 md:pl-64 md:pr-6'}`}>
          <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 shadow-xs">
            <Database className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div className="min-w-0 flex-1">
              <p className="font-bold">Skema SQL Supabase belum dijalankan</p>
              <p className="mt-0.5 leading-snug text-amber-800">
                Tempel &amp; jalankan <span className="font-mono font-semibold">supabase/schema.sql</span> di Supabase SQL Editor untuk mengaktifkan database PostgreSQL multi-admin.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDismissedSchemaNotice(true)}
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-amber-700 hover:bg-amber-100"
              aria-label="Tutup pemberitahuan"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Global Bottom Toast Notification for Success / Error Feedback */}
      {feedback && (
        <div
          className={`fixed left-1/2 z-50 w-[calc(100%-1.5rem)] max-w-[416px] -translate-x-1/2 animate-[toastSlideUp_0.22s_ease-out] print:hidden masdeta-no-print ${
            showBottomNav ||
            subView === 'kpm-detail' ||
            subView === 'proposal-detail' ||
            subView === 'kpm-form' ||
            subView === 'edit-proposal'
              ? 'bottom-24'
              : 'bottom-5'
          } ${
            !isNativeApp ? 'md:left-auto md:right-6 md:bottom-6 md:w-96 md:translate-x-0' : ''
          }`}
        >
          <div
            role="status"
            className={`flex items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-3 text-xs shadow-xl ${
              feedback.type === 'success'
                ? 'border-teal-300 bg-teal-50 text-teal-950'
                : 'border-rose-300 bg-rose-50 text-rose-950'
            }`}
          >
            <div className="flex min-w-0 items-start gap-2">
              {feedback.type === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              )}
              <p className="font-medium leading-snug">{feedback.message}</p>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="Tutup notifikasi"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg hover:bg-black/5"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Interactive In-App Push Toast for Incoming 1-on-1 Direct Message */}
      {incomingToast && (
        <div
          className={`fixed top-3 left-1/2 z-50 w-[calc(100%-1.5rem)] max-w-[416px] -translate-x-1/2 print:hidden masdeta-no-print ${
            !isNativeApp ? 'md:top-4 md:right-6 md:left-auto md:w-96 md:translate-x-0' : ''
          }`}
        >
          <div className="flex items-start gap-3 rounded-2xl border border-teal-200 bg-white p-3 shadow-lg shadow-slate-900/10">
            <button
              type="button"
              onClick={() => {
                const peerId = incomingToast.senderId;
                setIncomingToast(null);
                openChatView(peerId);
              }}
              className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white">
                <MessageSquare className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-slate-900">
                  {incomingToast.senderName}{' '}
                  <span className="font-normal text-teal-700">· {incomingToast.senderRole}</span>
                </p>
                <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">{incomingToast.text}</p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setIncomingToast(null)}
              aria-label="Tutup notifikasi pesan"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Interactive In-App System Alert Toast (Proposal Deleted / SuperAdmin New Registration) */}
      {appAlertToast &&
        !incomingToast &&
        (appAlertToast.type !== 'user_registered' || currentUser.role === 'SuperAdmin') && (
        <div
          className={`fixed top-3 left-1/2 z-50 w-[calc(100%-1.5rem)] max-w-[416px] -translate-x-1/2 print:hidden masdeta-no-print ${
            !isNativeApp ? 'md:top-4 md:right-6 md:left-auto md:w-96 md:translate-x-0' : ''
          }`}
        >
          <div
            className={`flex items-start gap-3 rounded-2xl border bg-white p-3 shadow-lg shadow-slate-900/10 ${
              appAlertToast.type === 'proposal_deleted'
                ? 'border-rose-200'
                : 'border-amber-200'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                const action = appAlertToast.targetAction;
                const notifId = appAlertToast.id;
                setAppAlertToast(null);
                setAppNotifications((prev) =>
                  prev.map((n) => (n.id === notifId ? { ...n, read: true } : n))
                );
                if (action === 'users' && currentUser.role === 'SuperAdmin') {
                  navigateForwardScroll();
                  setSubView('none');
                  setMenuOpenedFromDashboard(false);
                  setMenuSection('users');
                  setActiveTab('menu');
                } else if (action === 'proposals') {
                  navigateForwardScroll();
                  setSubView('none');
                  setActiveTab('proposal');
                }
              }}
              className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
            >
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  appAlertToast.type === 'proposal_deleted'
                    ? 'bg-rose-600 text-white'
                    : 'bg-amber-600 text-white'
                }`}
              >
                {appAlertToast.type === 'proposal_deleted' ? (
                  <Trash2 className="h-4.5 w-4.5" />
                ) : (
                  <UserPlus className="h-4.5 w-4.5" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-slate-900">{appAlertToast.title}</p>
                <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">
                  {appAlertToast.message}
                </p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setAppAlertToast(null)}
              aria-label="Tutup notifikasi"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Dedicated Mobile Viewport Shell with Pull-to-Refresh */}
      <PullToRefresh
        onRefresh={handleManualRefresh}
        disabled={
          isDesktopWeb ||
          !isOnline ||
          subView === 'kpm-form' ||
          subView === 'add-proposal' ||
          subView === 'edit-proposal' ||
          subView === 'chat' ||
          Boolean(lightboxDoc) ||
          isQuickAddOpen ||
          isUpdateModalOpen
        }
      >
        <div
          className={
            isNativeApp
              ? 'mx-auto min-h-screen w-full max-w-md overflow-x-clip bg-slate-50 sm:min-h-[calc(100vh-1.5rem)] sm:rounded-3xl sm:border sm:border-slate-200 sm:shadow-sm print:max-w-none print:rounded-none print:border-0 print:bg-white print:shadow-none'
              : 'min-h-screen w-full overflow-x-clip bg-slate-100 md:overflow-x-visible md:pl-64 print:pl-0 print:bg-white'
          }
        >
        {/* Sub-Views */}
        {(subView === 'chat' ||
          (Boolean(kpmDetailReturnToChatPeerId) &&
            (subView === 'kpm-detail' ||
              subView === 'kpm-history' ||
              subView === 'kpm-form'))) && (
          <div className={subView === 'chat' ? '' : 'hidden'}>
            <Suspense fallback={<LazyViewFallback label="Memuat obrolan..." />}>
              <ChatView
                currentUser={currentUser}
                users={effectiveInternalUsers}
                userAliases={currentUserAliases}
                onSaveUserAlias={handleSaveUserAlias}
                messages={messagesWithDelivery}
                records={records}
                activePeerId={activeChatPeerId}
                onSelectPeer={(peerId) => {
                  if (peerId) {
                    navigateForwardScroll();
                  } else {
                    navigateRestoreScroll();
                  }
                  setActiveChatPeerId(peerId);
                  if (peerId) {
                    void handleMarkChatRead(peerId);
                  }
                }}
                onSendMessage={handleSendChatMessage}
                onMarkConversationRead={handleMarkChatRead}
                onOpenSharedKpm={(kpmId) => {
                  const found = records.find((r) => r.id === kpmId);
                  if (found) {
                    openKpmDetail(found, returnToTab, false, activeChatPeerId || '__list__');
                  } else {
                    setFeedback({
                      type: 'error',
                      message: 'Data KPM ini sudah tidak tersedia atau telah dihapus.',
                    });
                  }
                }}
                pushPermission={pushPermission}
                onRequestPushPermission={handleRequestPushPermission}
                onRefreshMessages={() => void syncIncomingMessagesRef.current()}
                onBack={() => {
                  navigateRestoreScroll();
                  setActiveChatPeerId(null);
                  setSubView('none');
                  setActiveTab(returnToTab);
                }}
              />
            </Suspense>
          </div>
        )}

        {subView === 'notifications' && (
          <Suspense fallback={<LazyViewFallback label="Memuat notifikasi..." />}>
            <NotificationPageView
              currentUser={currentUser}
              unreadChatCount={unreadChatCount}
              pendingUsersCount={currentUser.role === 'SuperAdmin' ? pendingUsersCount : 0}
              appNotifications={appNotifications}
              onMarkNotificationsRead={() => {
                if (!isOnlineRef.current) return;
                setAppNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
              }}
              onDismissNotification={(id) => {
                if (!isOnlineRef.current) return;
                setAppNotifications((prev) => prev.filter((n) => n.id !== id));
              }}
              onClearNotifications={() => {
                if (!isOnlineRef.current) return;
                setBellAckChatCount(unreadChatCount);
                setAppNotifications([]);
                setAppAlertToast(null);
              }}
              onOpenChat={() => openChatView()}
              onOpenUserApproval={() => {
                navigateForwardScroll();
                setSubView('none');
                setMenuOpenedFromDashboard(false);
                setMenuSection('users');
                setActiveTab('menu');
              }}
              onOpenProposalList={() => {
                navigateForwardScroll();
                setSubView('none');
                setActiveTab('proposal');
              }}
            />
          </Suspense>
        )}

        {subView === 'profile' && (
          <Suspense fallback={<LazyViewFallback label="Memuat profil..." />}>
            <UserProfileView
              user={currentUser}
              appVersion={effectiveAppVersion}
              pushEnabled={pushEnabled}
              pushPermission={pushPermission}
              onRequestPushPermission={handleRequestPushPermission}
              onTogglePushEnabled={handleTogglePushEnabled}
              onUpdateProfile={handleUpdateProfile}
              onLogout={handleLogout}
              onCheckAppUpdate={isNativeApp ? () => void handleManualCheckAppUpdate() : undefined}
              checkingAppUpdate={checkingAppUpdate}
              onBack={() => {
                navigateRestoreScroll();
                setSubView('none');
                setActiveTab(returnToTab);
              }}
            />
          </Suspense>
        )}

        {subView === 'kpm-detail' && activeKpmRecord && (
          <Suspense fallback={<LazyViewFallback label="Memuat detail KPM..." />}>
            <KpmDetailView
            record={activeKpmRecord}
            allRecords={records}
            proposals={proposals}
            items={items}
            wilayahList={wilayahList}
            proposalSlotMap={proposalSlotMap}
            proposalReportMetaMap={proposalReportMetaMap}
            auditLogs={kpmAuditLogs}
            currentUserId={currentUser.id}
            internalUsers={effectiveInternalUsers}
            userAliases={currentUserAliases}
            canUpdate={hasPermission('update')}
            canDelete={hasPermission('delete')}
            feedback={feedback}
            onDismissFeedback={() => setFeedback(null)}
            onBack={() => {
              navigateRestoreScroll();
              setFeedback(null);
              setActiveKpmId(null);
              if (kpmDetailReturnToChatPeerId) {
                const peer =
                  kpmDetailReturnToChatPeerId === '__list__' ? null : kpmDetailReturnToChatPeerId;
                setKpmDetailReturnToChatPeerId(null);
                setActiveChatPeerId(peer);
                setSubView('chat');
                if (peer) void handleMarkChatRead(peer);
              } else if (kpmDetailReturnToPhotoGallery) {
                setKpmDetailReturnToPhotoGallery(false);
                setSubView('proposal-photo-gallery');
              } else if (kpmDetailReturnToProposalDetail && activeProposal) {
                setKpmDetailReturnToProposalDetail(false);
                setSubView('proposal-detail');
              } else if (kpmDetailReturnToRecap) {
                setKpmDetailReturnToRecap(false);
                setSubView('subitem-recap');
              } else {
                setSubView('none');
                setActiveTab(returnToTab);
              }
            }}
            onEditRecord={(rec) => openKpmForm(rec, returnToTab, true)}
            onDeleteRecord={handleDeleteKpm}
            onUpdateStatus={handleUpdateKpmStatus}
            onToggleAttendance={handleToggleKpmAttendance}
            onUpdateAttendanceRepresentative={handleUpdateAttendanceRepresentative}
            onToggleSubItem={handleToggleSubItem}
            onMarkAllSubItemsDelivered={handleMarkAllSubItemsDelivered}
            onShareToChat={handleShareKpmToChat}
            onSelectDuplicateRecord={(dup) => {
              navigateForwardScroll();
              setActiveKpmId(dup.id);
            }}
            onOpenProposal={(proposalName, tahun) =>
              handleOpenProposalDetailByName(proposalName, tahun)
            }
            onOpenFullHistory={() => {
              navigateForwardScroll();
              setSubView('kpm-history');
            }}
            onPreviewDocument={(file, title) => setLightboxDoc({ file, title })}
            onUpdateKpmDocuments={handleUpdateKpmDocuments}
            onEnqueuePhoto={handleEnqueueKpmDetailPhoto}
            onCancelPendingPhoto={handleCancelPendingKpmDetailPhoto}
            onSwapPenerimaPhoto={handleSwapPenerimaPhoto}
            reportTemplate={reportTemplate}
            schedules={schedulesWithBooks}
            scheduleBooks={scheduleBooksState.books}
            scheduleBookMap={scheduleBooksState.scheduleBookMap}
            couponConfig={couponConfig}
            onSaveCouponConfig={handleSaveCouponConfig}
            bastTemplate={bastTemplate}
            onSaveBastTemplate={handleSaveBastTemplate}
            sptjmTemplate={sptjmTemplate}
            onSaveSptjmTemplate={handleSaveSptjmTemplate}
            pejabatList={pejabatList}
            proposalBastMap={proposalBastMap}
            onSaveProposalBastConfig={handleSaveProposalBastConfig}
            onSaveBast={handleSaveKpmBast}
            />
          </Suspense>
        )}

        {subView === 'kpm-history' && activeKpmRecord && (
          <Suspense fallback={<LazyViewFallback label="Memuat riwayat KPM..." />}>
            <HistoryDetailView
              mode="kpm"
              record={activeKpmRecord}
              kpmAuditLogs={kpmAuditLogs.filter((l) => l.kpmId === activeKpmRecord.id)}
              onBack={() => {
                navigateRestoreScroll();
                setSubView('kpm-detail');
              }}
            />
          </Suspense>
        )}

        {(subView === 'subitem-recap' ||
          (kpmDetailReturnToRecap &&
            (subView === 'kpm-detail' ||
              subView === 'kpm-history' ||
              subView === 'kpm-form'))) && (
          <div className={subView === 'subitem-recap' ? '' : 'hidden'}>
            <Suspense fallback={<LazyViewFallback label="Memuat rekap sub-item..." />}>
              <SubItemRecapView
                records={records}
                proposals={proposals}
                items={items}
                wilayahList={wilayahList}
                proposalSlotMap={proposalSlotMap}
                selectedYear={selectedYear}
                reportTemplate={reportTemplate}
                onChangeYear={setSelectedYear}
                drillTarget={recapDrillTarget}
                onChangeDrillTarget={(next) => {
                  if (next) {
                    navigateForwardScroll();
                  } else {
                    navigateRestoreScroll();
                  }
                  setRecapDrillTarget(next);
                }}
                onBack={() => {
                  navigateRestoreScroll();
                  setRecapDrillTarget(null);
                  setFeedback(null);
                  setSubView('none');
                  setActiveTab(returnToTab);
                }}
                onSelectKpm={(rec) => openKpmDetail(rec, returnToTab, true)}
              />
            </Suspense>
          </div>
        )}

        {(subView === 'kpm-form' || (subView === 'add-proposal' && addProposalFromKpmForm)) && (
          <div className={subView === 'kpm-form' ? '' : 'hidden'}>
            <Suspense fallback={<LazyViewFallback label="Memuat formulir KPM..." />}>
              <KpmRegistrationForm
                editingRecord={editingKpmRecord}
                existingRecords={records}
                pengelolaList={pengelolaList}
                proposals={proposals}
                itemOptions={items}
                pekerjaanOptions={pekerjaanList}
                yearOptions={allKnownYears}
                wilayahList={wilayahList}
                feedback={feedback}
                onDismissFeedback={() => setFeedback(null)}
                preselectedProposal={pendingSelectedProposal}
                lockedProposalScope={lockedKpmProposalScope}
                initialStandaloneStatus={kpmFormInitialStandaloneStatus}
                proposalSlotMap={proposalSlotMap}
                proposalReportMetaMap={proposalReportMetaMap}
                targetSlot={targetKpmFormSlot}
                onClearPreselectedProposal={() => setPendingSelectedProposal(null)}
                onBack={() => {
                  navigateRestoreScroll();
                  setFeedback(null);
                  setEditingKpmRecord(null);
                  setLockedKpmProposalScope(null);
                  setKpmFormInitialStandaloneStatus(null);
                  setTargetKpmFormSlot(null);
                  if (kpmFormReturnToDetail && activeKpmId) {
                    setKpmFormReturnToDetail(false);
                    setSubView('kpm-detail');
                  } else if (kpmFormReturnToProposalDetail && activeProposal) {
                    setKpmFormReturnToProposalDetail(false);
                    setSubView('proposal-detail');
                  } else {
                    setSubView('none');
                    setActiveTab(returnToTab);
                  }
                }}
                onOpenAddProposal={(selectedYr) => openAddProposalForm('kpm', true, selectedYr)}
                onCreatePengelola={handleCreatePengelola}
                onAddPekerjaan={handleAddPekerjaanFromForm}
                onAddYear={handleAddCustomYear}
                onSave={handleSaveKpm}
                onQuickSyncKpmDocuments={handleQuickSyncKpmDocuments}
                onCancelEdit={() => {
                  navigateRestoreScroll();
                  setEditingKpmRecord(null);
                  setLockedKpmProposalScope(null);
                  setKpmFormInitialStandaloneStatus(null);
                  setTargetKpmFormSlot(null);
                  if (kpmFormReturnToDetail && activeKpmId) {
                    setKpmFormReturnToDetail(false);
                    setSubView('kpm-detail');
                  } else if (kpmFormReturnToProposalDetail && activeProposal) {
                    setKpmFormReturnToProposalDetail(false);
                    setSubView('proposal-detail');
                  } else {
                    setSubView('none');
                    setActiveTab(returnToTab);
                  }
                }}
                onPreviewDocument={(file, title) => setLightboxDoc({ file, title })}
              />
            </Suspense>
          </div>
        )}

        {subView === 'add-proposal' && (
          <Suspense fallback={<LazyViewFallback label="Memuat formulir proposal..." />}>
            <AddProposalForm
              existingProposals={proposals}
              wilayahList={wilayahList}
              yearOptions={allKnownYears}
              initialTahun={addProposalInitialYear}
              onBack={() => {
                navigateRestoreScroll();
                setFeedback(null);
                if (addProposalFromKpmForm) {
                  setAddProposalFromKpmForm(false);
                  setSubView('kpm-form');
                } else {
                  setSubView('none');
                  setActiveTab(returnToTab);
                }
              }}
              onSaveNewProposal={handleCreateProposal}
            />
          </Suspense>
        )}

        {activeProposal &&
          (subView === 'proposal-detail' ||
            subView === 'proposal-history' ||
            subView === 'edit-proposal' ||
            (subView === 'kpm-detail' && kpmDetailReturnToProposalDetail) ||
            (subView === 'kpm-form' && kpmFormReturnToProposalDetail) ||
            (subView === 'none' && activeTab === 'kpm' && kpmOpenedFromProposalDetail)) && (
          <KeepAlivePane active={subView === 'proposal-detail'}>
            <Suspense fallback={<LazyViewFallback label="Memuat detail proposal..." />}>
              <ProposalDetailView
              proposal={activeProposal}
              allProposals={proposals}
              records={records}
              items={items}
              wilayahList={wilayahList}
              historyEntries={proposalHistory}
              proposalSlotMap={proposalSlotMap}
              schedules={schedulesWithBooks}
              scheduleBooks={scheduleBooksState.books}
              scheduleBookMap={scheduleBooksState.scheduleBookMap}
              reportTemplate={reportTemplate}
              bastTemplate={bastTemplate}
              sptjmTemplate={sptjmTemplate}
              pejabatList={pejabatList}
              proposalBastMap={proposalBastMap}
              onSaveProposalBastConfig={handleSaveProposalBastConfig}
              reportMeta={proposalReportMetaMap[activeProposal.id]}
              onSaveProposalReportMeta={handleSaveProposalReportMeta}
              canAdd={hasPermission('add')}
              canUpdate={hasPermission('update')}
              onBack={() => {
                navigateRestoreScroll();
                setFeedback(null);
                setSubView('none');
                setActiveTab(returnToTab);
              }}
              onEditProposal={(id) => openEditProposalById(id, returnToTab)}
              onAddKpmInProposal={(proposalName, tahun) => {
                openKpmForm(null, returnToTab, false, true, {
                  namaProposal: proposalName,
                  tahun,
                });
              }}
              onViewKpmInProposal={(proposalName, tahun) => {
                navigateForwardScroll();
                setSelectedYear(tahun);
                setKpmStatusFilter('accepted');
                setKpmItemFilter('all');
                setKpmProposalFilter(proposalName);
                setKpmOpenedFromProposalDetail(true);
                setSubView('none');
                setActiveTab('kpm');
              }}
              onTransferKpm={handleTransferProposalKpms}
              onOpenFullHistory={() => {
                navigateForwardScroll();
                setSubView('proposal-history');
              }}
              onPreviewDocument={(file, title) => setLightboxDoc({ file, title })}
              onUpdateProposalDocuments={handleQuickSyncProposalDocuments}
              onOpenPhotoGallery={(proposalId) => openPhotoGallery(proposalId, 'proposal-detail')}
              onSelectKpm={(rec) => openKpmDetail(rec, returnToTab, false, null, true)}
              onCreateForEmptySlot={(proposalId, proposalName, tahun, slotNumber, item) =>
                openKpmForm(
                  null,
                  returnToTab,
                  false,
                  true,
                  { namaProposal: proposalName, tahun },
                  null,
                  { proposalId, proposalName, tahun, slotNumber, item }
                )
              }
              onFillEmptySlotFromDatabase={(kpmId, proposalName, tahun, slotNumber, slotItem) =>
                void handleFillEmptySlotFromDatabase(
                  kpmId,
                  proposalName,
                  tahun,
                  slotNumber,
                  slotItem
                )
              }
              activeReconcileSnapshot={reconcileSnapshots[activeProposal.id] ?? null}
              reconcileApplyDetails={reconcileApplyDetails}
              onUndoReconcileSnapshot={handleUndoTroubleshootingSnapshot}
              highlightEmptySlots={highlightEmptySlotsProposalId === activeProposal.id}
              onDismissHighlightEmptySlots={() => setHighlightEmptySlotsProposalId(null)}
              onOpenProposalBuilder={(proposalId) =>
                openProposalBuilder(proposalId, 'proposal-detail')
              }
              proposalChangeLogs={proposalChangeLogs.filter(
                (entry) =>
                  (entry.proposalId && entry.proposalId === activeProposal.id) ||
                  (entry.proposalName === activeProposal.namaProposal &&
                    (!entry.tahun || entry.tahun === activeProposal.tahun))
              )}
              kpmAuditLogs={kpmAuditLogs}
              trashBin={trashBin}
              onReplaceKpmInProposal={handleReplaceKpmInProposal}
              onAddManualProposalChange={handleAddManualProposalChange}
              onUpdateProposalChangeReason={handleUpdateProposalChangeReason}
              onDeleteProposalChange={handleDeleteProposalChange}
              />
            </Suspense>
          </KeepAlivePane>
        )}

        {subView === 'proposal-history' && activeProposal && (
          <Suspense fallback={<LazyViewFallback label="Memuat riwayat proposal..." />}>
            <HistoryDetailView
              mode="proposal"
              proposal={activeProposal}
              proposalHistory={proposalHistory.filter(
                (h) =>
                  h.proposalName === activeProposal.namaProposal &&
                  (!h.tahun || h.tahun === activeProposal.tahun)
              )}
              records={records}
              kpmAuditLogs={kpmAuditLogs}
              proposalChangeLogs={proposalChangeLogs.filter(
                (entry) =>
                  (entry.proposalId && entry.proposalId === activeProposal.id) ||
                  (entry.proposalName === activeProposal.namaProposal &&
                    (!entry.tahun || entry.tahun === activeProposal.tahun))
              )}
              trashBin={trashBin}
              activeReconcileSnapshot={reconcileSnapshots[activeProposal.id] ?? null}
              reconcileApplyDetails={reconcileApplyDetails}
              onUndoReconcileSnapshot={handleUndoTroubleshootingSnapshot}
              onSelectKpm={(rec) => openKpmDetail(rec, returnToTab, false, null, true)}
              onAddManualProposalChange={handleAddManualProposalChange}
              onUpdateProposalChangeReason={handleUpdateProposalChangeReason}
              canUpdate={hasPermission('update')}
              onBack={() => {
                navigateRestoreScroll();
                setSubView('proposal-detail');
              }}
            />
          </Suspense>
        )}

        {subView === 'edit-proposal' && activeProposal && (
          <Suspense fallback={<LazyViewFallback label="Memuat editor proposal..." />}>
            <ProposalForm
              proposal={activeProposal}
              existingProposals={proposals}
              yearOptions={allKnownYears}
              reportMeta={proposalReportMetaMap[activeProposal.id]}
              onSaveProposalReportMeta={handleSaveProposalReportMeta}
              feedback={feedback}
              onDismissFeedback={() => setFeedback(null)}
              onBack={() => {
                navigateRestoreScroll();
                setFeedback(null);
                setSubView('proposal-detail');
              }}
              onSaveProposal={handleUpdateProposal}
              onQuickSyncProposalDocuments={handleQuickSyncProposalDocuments}
              onToggleProposalLock={handleToggleProposalLock}
              onPreviewDocument={(file, title) => setLightboxDoc({ file, title })}
            />
          </Suspense>
        )}

        {(subView === 'proposal-photo-gallery' ||
          (kpmDetailReturnToPhotoGallery &&
            (subView === 'kpm-detail' ||
              subView === 'kpm-history' ||
              subView === 'kpm-form'))) && (
          <KeepAlivePane active={subView === 'proposal-photo-gallery'}>
            <Suspense fallback={<LazyViewFallback label="Memuat galeri foto..." />}>
              <ProposalPhotoGalleryView
                proposals={proposals}
                records={records}
                items={items}
                wilayahList={wilayahList}
                proposalSlotMap={proposalSlotMap}
                initialProposalId={photoGalleryProposalId}
                selectedYear={selectedYear}
                canUpdate={hasPermission('update')}
                reportTemplate={reportTemplate}
                onBack={() => {
                  navigateRestoreScroll();
                  setFeedback(null);
                  if (photoGalleryReturnTarget === 'proposal-detail' && activeProposal) {
                    setSubView('proposal-detail');
                  } else if (photoGalleryReturnTarget === 'menu') {
                    setSubView('none');
                    setActiveTab('menu');
                  } else {
                    setSubView('none');
                    setActiveTab('proposal');
                  }
                }}
                onSelectKpm={(rec) =>
                  openKpmDetail(rec, returnToTab, false, null, false, true)
                }
                onPreviewDocument={(file, title) => setLightboxDoc({ file, title })}
                onOpenProposalDetail={(proposalId) => openProposalDetailById(proposalId, 'proposal')}
                onEnqueuePhoto={handleEnqueueKpmDetailPhoto}
                onSwapPenerimaPhoto={handleSwapPenerimaPhoto}
              />
            </Suspense>
          </KeepAlivePane>
        )}

        {/* Top-Level Main Tabs (kept mounted so scroll position, pagination & local filters persist across sub-views) */}
        <KeepAlivePane active={subView === 'none' && activeTab === 'dashboard'}>
          <DashboardView
            logo={<MasdetaLogo />}
            currentUser={currentUser}
            unreadChatCount={unreadChatCount}
            selectedYear={selectedYear}
            onChangeYear={(y) => setSelectedYear(y)}
            records={records}
            proposals={proposals}
            items={items}
            proposalSlotMap={proposalSlotMap}
            proposalReportMetaMap={proposalReportMetaMap}
            pendingUsersCount={currentUser.role === 'SuperAdmin' ? pendingUsersCount : 0}
            duplicateNikCount={duplicateNikCount}
            appNotifications={appNotifications}
            bellHasUnread={bellHasUnread}
            onOpenBell={() => {
              if (!isOnlineRef.current) return;
              setBellAckChatCount(unreadChatCount);
              setAppNotifications((prev) =>
                prev.some((n) => !n.read) ? prev.map((n) => ({ ...n, read: true })) : prev
              );
            }}
            onMarkNotificationsRead={() => {
              if (!isOnlineRef.current) return;
              setAppNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
            }}
            onDismissNotification={(id) => {
              if (!isOnlineRef.current) return;
              setAppNotifications((prev) => prev.filter((n) => n.id !== id));
            }}
            onClearNotifications={() => {
              if (!isOnlineRef.current) return;
              setBellAckChatCount(unreadChatCount);
              setAppNotifications([]);
              setAppAlertToast(null);
            }}
            feedback={feedback}
            onDismissFeedback={() => setFeedback(null)}
            isLoading={isOperationalLoading}
            isRefreshing={isManualRefreshing}
            onRefresh={() => void handleManualRefresh()}
            isOnline={isOnline}
            offlineQueueCount={offlineQueueCount}
            onSyncOfflineQueue={() => void handleFlushOfflineQueue()}
            schedules={schedulesWithBooks}
            onOpenSchedules={() => {
              navigateForwardScroll();
              setMenuOpenedFromDashboard(true);
              setMenuSection('jadwal');
              setActiveTab('menu');
            }}
            onOpenChat={() => openChatView()}
            onOpenProfile={openProfileView}
            onLogout={handleLogout}
            onOpenKpmList={(filter) => {
              navigateForwardScroll();
              setKpmStatusFilter(filter?.status ?? 'all');
              setKpmItemFilter(filter?.item ?? 'all');
              setKpmProposalFilter('all');
              setKpmOpenedFromProposalDetail(false);
              setActiveTab('kpm');
            }}
            onOpenKpmDetail={(rec) => openKpmDetail(rec, 'dashboard')}
            onOpenSubItemRecap={() => openSubItemRecap('dashboard')}
            onOpenProposalList={() => {
              navigateForwardScroll();
              setActiveTab('proposal');
            }}
            onOpenProposalDetail={(id) => openProposalDetailById(id, 'dashboard')}
            onOpenAddProposal={() => openAddProposalForm('dashboard')}
            onOpenUserApproval={() => {
              navigateForwardScroll();
              setMenuOpenedFromDashboard(true);
              setMenuSection('users');
              setActiveTab('menu');
            }}
            onOpenDuplicateCheck={() => {
              navigateForwardScroll();
              setMenuOpenedFromDashboard(true);
              setMenuSection('duplikasi');
              setActiveTab('menu');
            }}
            onOpenArsip={() => {
              navigateForwardScroll();
              setMenuOpenedFromDashboard(true);
              setMenuSection('arsip');
              setActiveTab('menu');
            }}
            onOpenDatabaseKpm={() => {
              navigateForwardScroll();
              setMenuOpenedFromDashboard(true);
              setMenuSection('database-kpm');
              setActiveTab('menu');
            }}
            onOpenDtsen={() => {
              navigateForwardScroll();
              setMenuOpenedFromDashboard(true);
              setMenuSection('dtsen');
              setActiveTab('menu');
            }}
            onOpenPengelolaList={() => {
              navigateForwardScroll();
              setMenuOpenedFromDashboard(true);
              setSelectedPengelolaDrill(null);
              setMenuSection('pengelola');
              setActiveTab('menu');
            }}
          />
        </KeepAlivePane>

        {mountedTabs.kpm && (
          <KeepAlivePane active={subView === 'none' && activeTab === 'kpm'}>
            <Suspense fallback={<LazyViewFallback label="Memuat daftar KPM..." />}>
              <KpmListView
                records={records}
                proposals={proposals}
                items={items}
                wilayahList={wilayahList}
                proposalSlotMap={proposalSlotMap}
                proposalReportMetaMap={proposalReportMetaMap}
                selectedYear={selectedYear}
                onChangeYear={setSelectedYear}
                statusFilter={kpmStatusFilter}
                onChangeStatusFilter={setKpmStatusFilter}
                itemFilter={kpmItemFilter}
                onChangeItemFilter={setKpmItemFilter}
                proposalFilter={kpmProposalFilter}
                onChangeProposalFilter={setKpmProposalFilter}
                canUpdate={hasPermission('update')}
                canDelete={hasPermission('delete')}
                isLoading={isOperationalLoading}
                isSupabaseOnline={supabaseReady && isOnline}
                openedFromProposalDetail={kpmOpenedFromProposalDetail && Boolean(activeProposal)}
                onOpenProposalDetail={(proposalId) => openProposalDetailById(proposalId, 'proposal')}
                onBack={() => {
                  navigateRestoreScroll();
                  if (kpmOpenedFromProposalDetail && activeProposal) {
                    setKpmOpenedFromProposalDetail(false);
                    setSubView('proposal-detail');
                  } else {
                    setActiveTab('dashboard');
                  }
                }}
                onCreateNew={() => openKpmForm(null, 'kpm')}
                onCreateForEmptySlot={(proposalId, proposalName, tahun, slotNumber, item) =>
                  openKpmForm(
                    null,
                    'kpm',
                    false,
                    false,
                    { namaProposal: proposalName, tahun },
                    null,
                    { proposalId, proposalName, tahun, slotNumber, item }
                  )
                }
                onMoveSlot={(proposalName, tahun, target, direction) =>
                  void handleMoveKpmSlot(proposalName, tahun, target, direction)
                }
                onReorderSlot={(proposalName, tahun, target, targetIndex) =>
                  void handleReorderKpmSlot(proposalName, tahun, target, targetIndex)
                }
                onRemoveEmptySlot={(proposalName, tahun, slotNumber) =>
                  void handleRemoveEmptySlot(proposalName, tahun, slotNumber)
                }
                onFillEmptySlotFromDatabase={(kpmId, proposalName, tahun, slotNumber, slotItem) =>
                  void handleFillEmptySlotFromDatabase(
                    kpmId,
                    proposalName,
                    tahun,
                    slotNumber,
                    slotItem
                  )
                }
                onSelectRecord={(rec) => openKpmDetail(rec, 'kpm')}
                onEditRecord={(rec) => openKpmForm(rec, 'kpm', false)}
                onDeleteRecord={handleDeleteKpm}
                onToggleAttendance={handleToggleKpmAttendance}
                onBulkUpdateKpms={handleBulkUpdateKpms}
                onBulkPermanentDeleteKpms={handleBulkPermanentDeleteKpms}
              />
            </Suspense>
          </KeepAlivePane>
        )}

        {mountedTabs.proposal && (
          <KeepAlivePane active={subView === 'none' && activeTab === 'proposal'}>
            <Suspense fallback={<LazyViewFallback label="Memuat daftar proposal..." />}>
              <ProposalListView
                proposals={proposals}
                records={records}
                wilayahList={wilayahList}
                schedules={schedulesWithBooks}
                scheduleBooks={scheduleBooksState.books}
                scheduleBookMap={scheduleBooksState.scheduleBookMap}
                proposalReportMetaMap={proposalReportMetaMap}
                yearOptions={allKnownYears}
                selectedYear={selectedYear}
                onChangeYear={setSelectedYear}
                canUpdate={hasPermission('update')}
                canDelete={hasPermission('delete')}
                onOpenProposalDetail={(id) => openProposalDetailById(id, 'proposal')}
                onOpenPhotoGallery={(id) => openPhotoGallery(id, 'proposal-list')}
                onToggleProposalLock={handleToggleProposalLock}
                onBulkSetProposalLock={handleBulkSetProposalLock}
                onDeleteProposal={handleDeleteProposal}
              />
            </Suspense>
          </KeepAlivePane>
        )}

        {mountedTabs.menu && (
          <KeepAlivePane active={subView === 'none' && activeTab === 'menu'}>
            <Suspense fallback={<LazyViewFallback label="Memuat menu..." />}>
              <MenuHubView
            activeSection={menuSection}
            onChangeSection={(section) => {
              if (section === 'root') {
                navigateRestoreScroll();
              } else if (
                section === 'superadmin' &&
                (menuSection === 'users' ||
                  menuSection === 'administrasi' ||
                  menuSection === 'sampah')
              ) {
                navigateRestoreScroll();
              } else {
                navigateForwardScroll();
              }
              setSelectedPengelolaDrill(null);
              setSelectedPekerjaanDrill(null);
              setSelectedDtsenDrill(null);
              if (section !== 'users' && section !== 'superadmin') {
                setUsersOpenedFromSuperAdmin(false);
              }
              if (section === 'buat-proposal') {
                setProposalBuilderInitialId(null);
                setProposalBuilderReturnTarget('menu');
                setProposalBuilderPrevMenuSection('root');
              }
              if (section === 'rab') {
                setRabInitialProposalId(null);
                setRabReturnToProposalBuilder(false);
              }
              if (section === 'root' && menuOpenedFromDashboard) {
                setMenuOpenedFromDashboard(false);
                setMenuSection('root');
                setActiveTab('dashboard');
                return;
              }
              setMenuSection(section);
            }}
            selectedPengelolaDrill={selectedPengelolaDrill}
            onSelectPengelolaDrill={(name) => {
              if (name) {
                navigateForwardScroll();
              } else {
                navigateRestoreScroll();
              }
              setSelectedPengelolaDrill(name);
            }}
            selectedPekerjaanDrill={selectedPekerjaanDrill}
            onSelectPekerjaanDrill={(name) => {
              if (name) {
                navigateForwardScroll();
              } else {
                navigateRestoreScroll();
              }
              setSelectedPekerjaanDrill(name);
            }}
            selectedDtsenDrill={selectedDtsenDrill}
            onSelectDtsenDrill={(val) => {
              if (val) {
                navigateForwardScroll();
              } else {
                navigateRestoreScroll();
              }
              setSelectedDtsenDrill(val);
            }}
            usersOpenedFromSuperAdmin={usersOpenedFromSuperAdmin}
            onChangeUsersOpenedFromSuperAdmin={setUsersOpenedFromSuperAdmin}
            currentUser={currentUser}
            unreadChatCount={unreadChatCount}
            selectedYear={selectedYear}
            records={records}
            proposals={proposals}
            items={items}
            pekerjaanList={pekerjaanList}
            pengelolaList={pengelolaList}
            wilayahList={wilayahList}
            internalUsers={effectiveInternalUsers}
            userAliases={currentUserAliases}
            onSaveUserAlias={handleSaveUserAlias}
            proposalHistory={proposalHistory}
            kpmAuditLogs={kpmAuditLogs}
            onOpenChat={(peerId) => openChatView(peerId)}
            onOpenNotifications={openNotificationsView}
            unreadNotificationsCount={visibleUnreadAppNotifCount}
            bellHasUnread={bellHasUnread}
            onOpenProfile={openProfileView}
            onCheckAppUpdate={isNativeApp ? () => void handleManualCheckAppUpdate() : undefined}
            checkingAppUpdate={checkingAppUpdate}
            hasAppUpdate={isNativeApp && Boolean(appUpdateInfo?.hasUpdate)}
            availableUpdateVersion={isNativeApp ? appUpdateInfo?.latestVersion : undefined}
            appVersion={effectiveAppVersion}
            githubReleases={githubReleases}
            onGithubReleasesUpdated={setGithubReleases}
            onSaveItem={handleSaveCatalogItem}
            onDeleteItem={handleDeleteCatalogItem}
            onMoveItemOrder={handleMoveItemOrder}
            onUpdateItemSubItems={handleUpdateItemSubItems}
            onCopyItemsFromYear={handleCopyItemsFromYear}
            onAddPekerjaan={(job) => {
              if (!requirePermission('add', 'menambah daftar pekerjaan')) return;
              const nextPekerjaan = [...pekerjaanList, job];
              setPekerjaanList(nextPekerjaan);
              if (supabaseReadyRef.current) {
                void runSupabaseMutation(
                  () =>
                    upsertPekerjaanListInSupabase({
                      pekerjaanList: nextPekerjaan,
                      proposals,
                      pengelolaList,
                    }),
                  'Gagal menambahkan pekerjaan ke Supabase'
                );
              } else {
                void syncOperationalData({ pekerjaanList: nextPekerjaan }, 'add');
              }
            }}
            onUpdatePekerjaan={handleUpdatePekerjaan}
            onDeletePekerjaan={handleDeletePekerjaan}
            onUpdateWilayahList={(nextList) => {
              if (!requirePermission('update', 'mengubah data wilayah')) return;
              const actEntry = createActivityHistoryEntry('wilayah_updated', {
                proposalName: 'Master Wilayah',
                detail: `Memperbarui daftar wilayah operasional (${nextList.length} Kab/Kota).`,
                action: 'entered',
              });
              const nextHistory = [actEntry, ...proposalHistory];
              setWilayahList(nextList);
              setProposalHistory(nextHistory);
              if (supabaseReadyRef.current) {
                void runSupabaseMutation(
                  () =>
                    syncWilayahInSupabase({
                      wilayahList: nextList,
                      historyEntries: [actEntry],
                    }),
                  'Gagal memperbarui data wilayah di Supabase'
                );
              } else {
                void syncOperationalData(
                  { wilayahList: nextList, proposalHistory: nextHistory },
                  'update'
                );
              }
            }}
            onOpenSubItemRecap={() => openSubItemRecap('menu')}
            onOpenPhotoGallery={() => openPhotoGallery(undefined, 'menu')}
            onAddPengelola={handleCreatePengelola}
            onUpdatePengelola={handleUpdatePengelola}
            onDeletePengelola={handleDeletePengelola}
            onAdminControlUser={handleAdminControlUser}
            onDeleteInternalUser={handleDeleteInternalUser}
            onAdminDataAction={handleAdminDataAction}
            onVerifySuperAdminPassword={handleVerifySuperAdminPassword}
            onRegisterInternalUser={handleRegisterInternalUser}
            onSelectKpm={(rec) => openKpmDetail(rec, 'menu')}
            onToggleBerkasDikembalikan={handleToggleBerkasDikembalikan}
            onSelectKpmFromDuplicate={(rec) => openKpmDetail(rec, 'menu')}
            onPreviewDocument={(file, title) => setLightboxDoc({ file, title })}
            schedules={schedulesWithBooks}
            unseenSchedulesCount={unseenSchedulesCount}
            unseenUrgentSchedulesCount={unseenUrgentSchedulesCount}
            scheduleBooks={scheduleBooksState.books}
            scheduleBookMap={scheduleBooksState.scheduleBookMap}
            onSaveScheduleBooks={handleSaveScheduleBooks}
            onAddSchedule={handleAddSchedule}
            onUpdateSchedule={handleUpdateSchedule}
            onToggleSchedule={handleToggleSchedule}
            onDeleteSchedule={handleDeleteSchedule}
            trashBin={trashBin}
            onRestoreTrashItem={handleRestoreTrashItem}
            onPermanentDeleteTrashItem={handlePermanentDeleteTrashItem}
            proposalSlotMap={proposalSlotMap}
            reportTemplate={reportTemplate}
            onSaveReportTemplate={handleSaveReportTemplate}
            couponConfig={couponConfig}
            onSaveCouponConfig={handleSaveCouponConfig}
            bastTemplate={bastTemplate}
            onSaveBastTemplate={handleSaveBastTemplate}
            sptjmTemplate={sptjmTemplate}
            onSaveSptjmTemplate={handleSaveSptjmTemplate}
            pejabatList={pejabatList}
            onSavePejabatList={handleSavePejabatList}
            proposalBastMap={proposalBastMap}
            onSaveProposalBastConfig={handleSaveProposalBastConfig}
            onOpenCreateStandaloneDatabaseKpm={() =>
              openKpmForm(null, 'menu', false, false, null, 'pending')
            }
            onBulkRecoverToDatabase={handleBulkRecoverToDatabase}
            onBulkRejectToArsip={handleBulkRejectToArsip}
            onBulkAssignToProposal={handleBulkAssignToProposal}
            onBulkPermanentDeleteKpms={handleBulkPermanentDeleteKpms}
            reconcileSnapshots={reconcileSnapshots}
            reconcileApplyDetails={reconcileApplyDetails}
            onApplyTroubleshootingReconciliation={handleApplyTroubleshootingReconciliation}
            onSyncProposalItemQuotas={handleSyncProposalItemQuotas}
            onApplyExcludeToArsip={handleApplyExcludeToArsip}
            onUndoTroubleshootingSnapshot={handleUndoTroubleshootingSnapshot}
            onOpenProposalDetailFromTroubleshooting={(proposalId) =>
              openProposalDetailById(proposalId, 'menu')
            }
            proposalRabMap={proposalRabMap}
            proposalStyleHistory={proposalStyleHistory}
            proposalBuilderInitialId={proposalBuilderInitialId}
            proposalBuilderBackLabel={
              proposalBuilderReturnTarget === 'proposal-detail'
                ? 'Kembali ke Detail Proposal'
                : 'Kembali'
            }
            onBackFromProposalBuilder={() => {
              navigateRestoreScroll();
              if (proposalBuilderReturnTarget === 'proposal-detail' && activeProposal) {
                setProposalBuilderReturnTarget('menu');
                setMenuSection(proposalBuilderPrevMenuSection);
                setSubView('proposal-detail');
              } else {
                setMenuSection('root');
              }
            }}
            rabInitialProposalId={rabInitialProposalId}
            rabReturnToProposalBuilder={rabReturnToProposalBuilder}
            onSaveProposalRab={handleSaveProposalRab}
            onOpenRabForProposal={(proposalId) => openRabForProposal(proposalId, true)}
            onReturnFromRabToProposalBuilder={(proposalId) => {
              navigateRestoreScroll();
              setRabReturnToProposalBuilder(false);
              setProposalBuilderInitialId(proposalId);
              setSubView('none');
              setActiveTab('menu');
              setMenuSection('buat-proposal');
            }}
            onRecordProposalStyleUsage={handleRecordProposalStyleUsage}
            onDeleteProposalStyleUsage={handleDeleteProposalStyleUsage}
            proposalSchemaMissingNotice={proposalSchemaMissingNotice}
            pengelolaBookings={pengelolaBookings}
            onSavePengelolaBookings={handleSavePengelolaBookings}
            proposalReportMetaMap={proposalReportMetaMap}
            onSaveProposalReportMeta={handleSaveProposalReportMeta}
            onUpdateProposalDocuments={handleQuickSyncProposalDocuments}
              />
            </Suspense>
          </KeepAlivePane>
        )}
        </div>
      </PullToRefresh>

      {/* Floating Scroll-To-Top Hover Button */}
      <ScrollToTopButton
        hasBottomNav={showBottomNav}
        hasFloatingAction={subView === 'kpm-detail' || subView === 'proposal-detail'}
      />

      {/* Bottom Navigation Bar with Central Circular Add Button */}
      {showBottomNav && (
        <BottomNavBar
          activeTab={activeTab}
          pendingUsersCount={currentUser.role === 'SuperAdmin' ? pendingUsersCount : 0}
          unreadChatCount={unreadChatCount}
          urgentSchedulesCount={unseenUrgentSchedulesCount}
          hasAppUpdate={isNativeApp && Boolean(appUpdateInfo?.hasUpdate)}
          onSelectTab={(tab) => {
            setFeedback(null);
            setMenuOpenedFromDashboard(false);
            const isSameActiveRootTab =
              subView === 'none' &&
              activeTab === tab &&
              !(tab === 'menu' && menuSection !== 'root');
            if (isSameActiveRootTab) {
              window.scrollTo({ top: 0, behavior: 'smooth' });
              return;
            }
            navigateRestoreScroll();
            if (tab === 'menu') {
              setMenuSection('root');
              setUsersOpenedFromSuperAdmin(false);
              setSelectedPengelolaDrill(null);
              setSelectedPekerjaanDrill(null);
              setSelectedDtsenDrill(null);
            }
            setActiveTab(tab);
          }}
          onOpenQuickAdd={() => {
            if (!requirePermission('add', 'menambah data KPM atau proposal baru', { allowOffline: true })) return;
            setIsQuickAddOpen(true);
          }}
        />
      )}

      {/* Center "+" Action Sheet */}
      <QuickAddSheet
        isOpen={isQuickAddOpen}
        onClose={() => setIsQuickAddOpen(false)}
        onAddKpm={() => openKpmForm(null, activeTab)}
        onAddProposal={() => openAddProposalForm(activeTab)}
      />

      {/* Logout Safety Guard when Photo Vault Queue still has pending uploads */}
      {pendingLogoutConfirmCount !== null && (
        <div
          className="fixed inset-0 z-[150] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="logout-pending-photo-title"
          onClick={() => setPendingLogoutConfirmCount(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-amber-200 bg-white p-5 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3
                  id="logout-pending-photo-title"
                  className="text-base font-bold text-slate-900"
                >
                  Masih Ada {pendingLogoutConfirmCount} Foto Belum Selesai Diunggah
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  Antrean brankas foto di perangkat masih memiliki{' '}
                  <strong className="text-slate-900">{pendingLogoutConfirmCount} foto</strong> yang
                  belum masuk ke Google Drive. Disarankan menunggu upload selesai terlebih dahulu agar
                  sinkronisasi akun tetap lengkap.
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingLogoutConfirmCount(null);
                  setPhotoQueueOpenSignal((n) => n + 1);
                }}
                className="min-h-[38px] rounded-xl border border-teal-200 bg-teal-50 px-3.5 text-xs font-semibold text-teal-800 hover:bg-teal-100"
              >
                Lihat Antrean Foto
              </button>
              <button
                type="button"
                onClick={() => setPendingLogoutConfirmCount(null)}
                className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void executeLogout()}
                className="min-h-[38px] rounded-xl bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Tetap Logout
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Persistent Photo Vault Queue Indicator & Recovery Drawer */}
      <PhotoUploadQueueBar
        hasBottomNav={showBottomNav}
        isNativeApp={isNativeApp}
        externalOpenSignal={photoQueueOpenSignal}
        onSelectKpm={(kpmId) => {
          const rec = latestDataRef.current.records.find((r) => r.id === kpmId);
          if (rec) openKpmDetail(rec, returnToTab);
        }}
        onJobRemoved={(job) => {
          if (!job.kpmId) return;
          const nextRecords = latestDataRef.current.records.map((r) =>
            r.id === job.kpmId
              ? {
                  ...r,
                  documents: removePendingJobFromDocuments(
                    r.documents,
                    job.id,
                    job.category,
                    job.existingDoc
                  ),
                }
              : r
          );
          latestDataRef.current.records = nextRecords;
          setRecords(nextRecords);
          void saveIdbValue('records', nextRecords);
        }}
      />

      {/* Fullscreen Document & PDF Lightbox */}
      {lightboxDoc && (
        <Suspense fallback={null}>
          <DocumentLightbox
            documentFile={lightboxDoc.file}
            title={lightboxDoc.title}
            onClose={() => setLightboxDoc(null)}
          />
        </Suspense>
      )}

      {/* In-App Android APK Auto-Updater Modal (Update Wajib / Patch Opsional) */}
      {isNativeApp && isUpdateModalOpen && (
        <Suspense fallback={null}>
          <AppUpdateModal
            updateInfo={appUpdateInfo}
            open={isNativeApp && isUpdateModalOpen}
            onDismissLater={
              appUpdateInfo && !appUpdateInfo.isMandatory ? handleDismissUpdateLater : undefined
            }
          />
        </Suspense>
      )}
      </div>
    </OfflineProvider>
  );
}
