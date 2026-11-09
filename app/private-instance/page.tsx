import { ShieldCheck } from "lucide-react";

export default async function PrivateInstancePage({ searchParams }: { searchParams: Promise<{ reason?: string }> }) {
  const reason = (await searchParams).reason;
  return (
    <main className="app-shell flex min-h-screen items-center justify-center px-4 text-chalk">
      <section className="w-full max-w-md text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-aqua/30 bg-aqua/10 text-aqua">
          <ShieldCheck size={22} aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-xl font-bold text-moss">TCC</h1>
        <p role="alert" className="mt-2 text-sm text-white/70">
          {reason === "denied" ? "This private TCC instance is not available for this account." : "This private TCC instance is unavailable."}
        </p>
        {reason !== "denied" ? <a href="/" className="tcc-focus mt-4 inline-flex min-h-11 items-center rounded-md bg-moss px-4 font-bold text-night">Try again</a> : null}
      </section>
    </main>
  );
}
