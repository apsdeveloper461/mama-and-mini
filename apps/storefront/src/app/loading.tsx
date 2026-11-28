export default function Loading() {
  return (
    <section
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="container-page min-h-[55vh] py-10"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="mm-loading-mark grid size-10 place-items-center rounded-full bg-mama font-kids text-h3 text-brand"
        >
          ✦
        </span>
        <p className="text-small font-medium text-ink">Loading Mama &amp; Mini…</p>
      </div>
      <div aria-hidden="true" className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {['a', 'b', 'c', 'd'].map((item, index) => (
          <div key={item} className="rounded-xl border border-line bg-surface p-3">
            <div
              className={`mm-loading-skeleton aspect-square rounded-lg ${index % 2 === 0 ? 'bg-mama' : 'bg-mini'}`}
            />
            <div className="mm-loading-skeleton mt-4 h-3 w-4/5 rounded-full bg-surface-muted" />
            <div className="mm-loading-skeleton mt-2 h-3 w-2/5 rounded-full bg-surface-muted" />
          </div>
        ))}
      </div>
    </section>
  );
}
