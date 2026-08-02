"use client";

export default function RootError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="app-shell flex items-center justify-center">
      <section className="tcc-card w-full max-w-md text-center" role="alert" aria-labelledby="tcc-recovery-title">
        <p className="text-xs font-bold uppercase tracking-wide text-aqua">TCC</p>
        <h1 id="tcc-recovery-title" className="mt-2 text-xl font-bold text-white">Something needs another try</h1>
        <p className="mt-2 text-sm leading-6 text-white/70">Your saved data has not been changed. Try again or return to your dashboard.</p>
        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          <button type="button" onClick={reset} className="tcc-btn tcc-btn-primary">Try again</button>
          <a href="/" className="tcc-btn tcc-btn-secondary">Go to dashboard</a>
        </div>
      </section>
    </main>
  );
}
