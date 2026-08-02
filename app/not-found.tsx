import Link from "next/link";

export default function NotFound() {
  return (
    <main className="app-shell flex items-center justify-center">
      <section className="tcc-card w-full max-w-md text-center" aria-labelledby="tcc-not-found-title">
        <p className="text-xs font-bold uppercase tracking-wide text-aqua">TCC</p>
        <h1 id="tcc-not-found-title" className="mt-2 text-xl font-bold text-white">This page is not here</h1>
        <p className="mt-2 text-sm leading-6 text-white/70">Return to your dashboard to continue your training plan.</p>
        <Link href="/" className="tcc-btn tcc-btn-primary mt-5">Go to dashboard</Link>
      </section>
    </main>
  );
}
