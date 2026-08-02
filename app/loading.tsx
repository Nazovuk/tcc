export default function Loading() {
  return (
    <main className="app-shell flex items-center justify-center" aria-busy="true" aria-live="polite">
      <div className="tcc-card flex min-h-32 w-full max-w-sm flex-col items-center justify-center gap-3 text-center">
        <span className="tcc-loading-indicator" aria-hidden="true" />
        <p className="text-sm font-semibold text-white">Loading TCC</p>
      </div>
    </main>
  );
}
