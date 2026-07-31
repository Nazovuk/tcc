"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";

export function ResponsiveDialog({ title, description, children, footer, onClose }: { title: string; description?: string; children: React.ReactNode; footer?: React.ReactNode; onClose: () => void }) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusables = () => Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])') || []);
    const focusFirst = () => (dialogRef.current?.querySelector<HTMLElement>("[data-dialog-autofocus]") || focusables()[0] || dialogRef.current)?.focus({ preventScroll: true });
    const timer = window.setTimeout(focusFirst, 0);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); onClose(); return; }
      if (event.key !== "Tab") return;
      const items = focusables(); if (!items.length) return;
      const first = items[0]; const last = items.at(-1)!;
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => { window.clearTimeout(timer); document.removeEventListener("keydown", onKeyDown); document.body.style.overflow = previousOverflow; returnFocusRef.current?.focus({ preventScroll: true }); };
  }, [onClose]);

  return <div className="fixed inset-0 z-[70] flex items-end bg-night/75 p-0 backdrop-blur-sm sm:items-center sm:justify-center sm:p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }} role="presentation"><div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="responsive-dialog-title" tabIndex={-1} className="flex max-h-[calc(100dvh-env(safe-area-inset-top))] w-full flex-col rounded-t-lg border border-white/10 bg-night shadow-2xl motion-safe:animate-[fadeIn_160ms_ease-out] sm:max-h-[min(90dvh,52rem)] sm:max-w-2xl sm:rounded-lg"><header className="flex shrink-0 items-start justify-between gap-3 border-b border-white/10 px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] sm:pt-4"><div><h2 id="responsive-dialog-title" className="text-lg font-bold">{title}</h2>{description ? <p className="mt-1 text-sm text-white/60">{description}</p> : null}</div><button type="button" onClick={onClose} data-dialog-autofocus aria-label={`Close ${title}`} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-white/[0.08] focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua"><X size={18} /></button></header><div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">{children}</div>{footer ? <footer className="shrink-0 border-t border-white/10 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">{footer}</footer> : null}</div></div>;
}
