import Link from "next/link";

export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="app-shell mx-auto min-h-[100dvh] max-w-2xl text-chalk">
      <header className="border-b border-white/10 pb-4"><Link href="/" className="text-sm font-bold text-aqua">TCC</Link><h1 className="mt-3 text-3xl font-bold">{title}</h1></header>
      <article className="space-y-5 py-6 text-sm leading-6 text-white/75">{children}</article>
      <footer className="flex flex-wrap gap-4 border-t border-white/10 py-5 text-sm text-aqua"><Link href="/">TCC</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/deletion">Deletion</Link></footer>
    </main>
  );
}
