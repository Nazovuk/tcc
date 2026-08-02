"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

export function ResponsiveDialog({ title, description, children, footer, onClose }: { title: string; description?: string; children: React.ReactNode; footer?: React.ReactNode; onClose: () => void }) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descriptionId = useId();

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

  return <div className="app-dialog-backdrop fixed inset-0 z-[70] flex items-end bg-night/75 backdrop-blur-sm sm:items-center sm:justify-center" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }} role="presentation"><div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined} tabIndex={-1} className="flex max-h-[calc(100dvh-env(safe-area-inset-top))] w-full flex-col rounded-t-lg border border-[var(--tcc-border-subtle)] bg-[var(--tcc-bg-surface-elevated)] shadow-2xl motion-safe:animate-[fadeIn_160ms_ease-out] sm:max-h-[min(90dvh,52rem)] sm:max-w-xl md:max-w-2xl sm:rounded-lg"><header className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--tcc-border-subtle)] px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] sm:pt-4"><div><h2 id={titleId} className="text-lg font-bold">{title}</h2>{description ? <p id={descriptionId} className="mt-1 text-sm text-white/60">{description}</p> : null}</div><button type="button" onClick={onClose} aria-label={`Close ${title}`} className="tcc-btn tcc-btn-secondary tcc-focus h-10 w-10 shrink-0 px-0"><X size={18} /></button></header><div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">{children}</div>{footer ? <footer className="shrink-0 border-t border-[var(--tcc-border-subtle)] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">{footer}</footer> : null}</div></div>;
}
