import type { PhotoUploadJob } from '../utils/photoUploadManager';

export function PhotoUploadQueueBar(_props: {
  hasBottomNav?: boolean;
  isNativeApp?: boolean;
  externalOpenSignal?: number;
  onSelectKpm?: (kpmId: string) => void;
  onJobRemoved?: (job: PhotoUploadJob) => void;
}) {
  return null;
}
