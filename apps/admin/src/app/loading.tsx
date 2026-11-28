export default function Loading() {
  return (
    <div className="min-h-dvh bg-surface-muted">
      <div
        aria-hidden="true"
        className="fixed inset-y-0 left-0 hidden w-62 border-r border-line bg-surface lg:block"
      />
      <div className="lg:pl-62">
        <header
          aria-hidden="true"
          className="flex h-16 items-center border-b border-line bg-surface px-6"
        >
          <div className="mm-loading-skeleton h-4 w-32 rounded-full bg-surface-muted" />
          <div className="mm-loading-skeleton ml-auto size-9 rounded-full bg-mama" />
        </header>
        <main
          role="status"
          aria-live="polite"
          aria-busy="true"
          aria-label="Loading admin dashboard"
          className="px-4 py-6 md:px-6 lg:px-8 lg:py-8"
        >
          <div
            aria-hidden="true"
            className="mm-loading-mark mb-6 grid size-10 place-items-center rounded-full bg-mama font-kids text-h3 text-brand"
          >
            ✦
          </div>
          <div aria-hidden="true" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {['a', 'b', 'c', 'd'].map((item) => (
              <div key={item} className="rounded-lg border border-line bg-surface p-5">
                <div className="mm-loading-skeleton h-3 w-2/5 rounded-full bg-surface-muted" />
                <div className="mm-loading-skeleton mt-4 h-8 w-1/2 rounded-md bg-mini" />
              </div>
            ))}
          </div>
          <div
            aria-hidden="true"
            className="mm-loading-skeleton mt-6 h-72 rounded-lg border border-line bg-surface"
          />
        </main>
      </div>
    </div>
  );
}
