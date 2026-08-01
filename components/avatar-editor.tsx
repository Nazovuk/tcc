"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

type AvatarEditorProps = { value?: string; onChange: (dataUrl?: string) => void };

export function AvatarEditor({ value, onChange }: AvatarEditorProps) {
  const [source, setSource] = useState<string | undefined>(value);
  const [scale, setScale] = useState(1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [error, setError] = useState("");
  const previewRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const dragStart = useRef<{ x: number; y: number; offsetX: number; offsetY: number }>();
  const pinchStart = useRef<{ distance: number; scale: number }>();

  useEffect(() => () => { if (source?.startsWith("blob:")) URL.revokeObjectURL(source); }, [source]);

  function choose(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("image/")) { setError("Choose an image file."); return; }
    if (source?.startsWith("blob:")) URL.revokeObjectURL(source);
    setSource(URL.createObjectURL(file));
    setScale(1);
    setOffsetX(0);
    setOffsetY(0);
    setError("");
  }

  useEffect(() => {
    if (!source) return;
    const image = new Image();
    image.onload = () => {
      const side = Math.min(image.naturalWidth, image.naturalHeight) / scale;
      const maxX = (image.naturalWidth - side) / 2;
      const maxY = (image.naturalHeight - side) / 2;
      const sx = Math.max(0, Math.min(image.naturalWidth - side, maxX - (offsetX / 100) * side));
      const sy = Math.max(0, Math.min(image.naturalHeight - side, maxY - (offsetY / 100) * side));
      const canvas = document.createElement("canvas");
      canvas.width = 256;
      canvas.height = 256;
      const context = canvas.getContext("2d");
      if (!context) return;
      context.drawImage(image, sx, sy, side, side, 0, 0, 256, 256);
      onChange(canvas.toDataURL("image/jpeg", 0.86));
    };
    image.onerror = () => setError("This image could not be prepared.");
    image.src = source;
    // The parent callback is intentionally omitted: crop controls should not
    // re-run the image pipeline merely because the parent re-rendered.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, scale, offsetX, offsetY]);

  function allowedOffset(nextScale = scale) {
    // Keep a bounded pan range even at the default crop so wide/tall images can
    // be repositioned without exposing an empty crop.
    return Math.min(35, Math.max(0, 35 + (nextScale - 1) * 15));
  }
  function clamp(value: number, limit: number) { return Math.max(-limit, Math.min(limit, value)); }
  function updateZoom(nextScale: number) {
    const safeScale = Math.max(1, Math.min(2.5, nextScale));
    const limit = allowedOffset(safeScale);
    setScale(safeScale);
    setOffsetX((current) => clamp(current, limit));
    setOffsetY((current) => clamp(current, limit));
  }
  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && !event.isPrimary) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* pointer may have ended before capture */ }
    if (pointers.current.size === 1) dragStart.current = { x: event.clientX, y: event.clientY, offsetX, offsetY };
    if (pointers.current.size === 2) {
      const [first, second] = Array.from(pointers.current.values());
      pinchStart.current = { distance: Math.hypot(first.x - second.x, first.y - second.y), scale };
      dragStart.current = undefined;
    }
  }
  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2 && pinchStart.current) {
      const [first, second] = Array.from(pointers.current.values());
      const distance = Math.hypot(first.x - second.x, first.y - second.y);
      updateZoom(pinchStart.current.scale * (distance / Math.max(1, pinchStart.current.distance)));
      return;
    }
    if (!dragStart.current || !previewRef.current) return;
    const rect = previewRef.current.getBoundingClientRect();
    const limit = allowedOffset();
    setOffsetX(clamp(dragStart.current.offsetX + ((event.clientX - dragStart.current.x) / rect.width) * 100, limit));
    setOffsetY(clamp(dragStart.current.offsetY + ((event.clientY - dragStart.current.y) / rect.height) * 100, limit));
  }
  function pointerUp(event: PointerEvent<HTMLDivElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinchStart.current = undefined;
    if (!pointers.current.size) dragStart.current = undefined;
  }
  function keyboardMove(event: KeyboardEvent<HTMLDivElement>) {
    const step = 4;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight" || event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      const limit = allowedOffset();
      setOffsetX((current) => clamp(current + (event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0), limit));
      setOffsetY((current) => clamp(current + (event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0), limit));
    } else if (event.key === "+" || event.key === "=") { event.preventDefault(); updateZoom(scale + 0.1); }
    else if (event.key === "-") { event.preventDefault(); updateZoom(scale - 0.1); }
    else if (event.key === "0") { event.preventDefault(); setScale(1); setOffsetX(0); setOffsetY(0); }
  }

  const preview = source || value;
  return <div className="space-y-3 rounded-lg border border-white/10 bg-night/45 p-3">
    <div className="flex items-center gap-3">
      <div ref={previewRef} role="img" tabIndex={0} aria-label="Avatar crop. Drag to reposition, use pinch or mouse wheel to zoom, or use arrow keys." onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} onWheel={(event) => { event.preventDefault(); updateZoom(scale - event.deltaY * 0.002); }} onKeyDown={keyboardMove} className="h-24 w-24 shrink-0 touch-none overflow-hidden rounded-full border border-aqua/35 bg-aqua/10 outline-none focus-visible:ring-2 focus-visible:ring-aqua">
        {preview ? <img src={preview} alt="Profile avatar preview" draggable={false} className="h-full w-full select-none object-cover" style={{ objectPosition: `${50 + offsetX}% ${50 + offsetY}%`, transform: `scale(${scale})` }} /> : <span className="flex h-full items-center justify-center text-xs font-bold text-aqua">You</span>}
      </div>
      <div className="min-w-0 flex-1"><p className="font-bold">Profile photo</p><p className="mt-1 text-xs text-white/55">Drag to reposition. Use pinch or wheel to zoom. Arrow keys and +/− are available as keyboard controls.</p></div>
    </div>
    <label className="flex h-11 cursor-pointer items-center justify-center rounded-md bg-white/[0.08] px-3 text-sm font-bold">{preview ? "Choose a different photo" : "Choose photo"}<input type="file" accept="image/*" className="sr-only" onChange={(event) => { choose(event.target.files?.[0]); event.currentTarget.value = ""; }} /></label>
    {source ? <button type="button" onClick={() => { setScale(1); setOffsetX(0); setOffsetY(0); }} className="text-xs font-semibold text-aqua underline">Reset crop</button> : null}
    {preview ? <button type="button" onClick={() => { setSource(undefined); onChange(undefined); }} className="text-xs font-semibold text-ember underline">Remove profile photo</button> : null}
    {error ? <p role="alert" className="text-sm text-ember">{error}</p> : null}
  </div>;
}
