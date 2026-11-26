export function DashboardSkeleton() {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Loading market simulation">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="h-28 rounded-xl border border-white/[0.06] bg-[#0B1222]/80 p-5"
          >
            <div className="h-3 w-24 rounded bg-slate-800" />
            <div className="mt-4 h-7 w-32 rounded bg-slate-800/90" />
            <div className="mt-3 h-3 w-20 rounded bg-slate-800/70" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="h-[440px] rounded-xl border border-white/[0.06] bg-[#0B1222]/80 lg:col-span-8" />
        <div className="h-[440px] rounded-xl border border-white/[0.06] bg-[#0B1222]/80 lg:col-span-4" />
      </div>
    </div>
  );
}
