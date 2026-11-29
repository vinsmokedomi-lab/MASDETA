import {
  ItemBantuan,
  PengelolaBookingItem,
  PengelolaProfile,
  ProposalRecord,
  WilayahKabKota,
} from '../types/kpm';

export function PengelolaBookingPanel({
  bookings,
}: {
  bookings: PengelolaBookingItem[];
  pengelolaList: PengelolaProfile[];
  proposals: ProposalRecord[];
  items: ItemBantuan[];
  wilayahList: WilayahKabKota[];
  currentUserName: string;
  canAdd?: boolean;
  canUpdate?: boolean;
  canDelete?: boolean;
  isOffline?: boolean;
  initialPrefill?: {
    pengelolaId?: string;
    pengelolaName: string;
    kontak?: string;
    kecamatan?: string;
    kelurahan?: string;
    alamatCatatan?: string;
  } | null;
  onConsumePrefill?: () => void;
  onSaveBookings: (next: PengelolaBookingItem[]) => void;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="text-sm font-bold text-slate-900">Booking Pengelola Tahun Depan</h2>
      <p className="mt-1 text-xs text-slate-500">{bookings.length} booking tercatat.</p>
    </div>
  );
}
