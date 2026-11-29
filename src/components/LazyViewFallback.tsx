export function LazyViewFallback({ label = 'Memuat halaman...' }: { label?: string }) {
  return (
    <div className="flex min-h-[220px] flex-col items-center justify-center gap-2.5 px-4 py-12 text-center">
      <div className="h-7 w-7 animate-spin rounded-full border-2 border-teal-700 border-t-transparent" />
      <p className="text-xs font-medium text-slate-500">{label}</p>
    </div>
  );
}
