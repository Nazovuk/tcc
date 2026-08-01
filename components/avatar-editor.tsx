"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cropGeometry, type AvatarCrop, type AvatarImageSize } from "@/lib/avatar-crop";

type ImageSize = AvatarImageSize;
type AvatarEditorProps = { value?: string; onChange: (dataUrl?: string) => void };

const OUTPUT_SIZE = 256;
const DEFAULT_CROP: AvatarCrop = { scale: 1, offsetX: 0, offsetY: 0 };

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

/** The same geometry powers the editor preview and the persisted avatar. */
export function renderAvatarCrop(source: string, crop: AvatarCrop): Promise<string> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const geometry = cropGeometry({ width: image.naturalWidth, height: image.naturalHeight }, crop);
      const canvas = document.createElement("canvas");
      canvas.width = OUTPUT_SIZE;
      canvas.height = OUTPUT_SIZE;
      const context = canvas.getContext("2d");
      if (!context) {
        reject(new Error("Avatar canvas is unavailable."));
        return;
      }
      context.drawImage(image, geometry.sx, geometry.sy, geometry.side, geometry.side, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
      resolve(canvas.toDataURL("image/jpeg", 0.86));
    };
    image.onerror = () => reject(new Error("This image could not be prepared."));
    image.src = source;
  });
}

function readImageSize(source: string): Promise<ImageSize> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => reject(new Error("This image could not be prepared."));
    image.src = source;
  });
}

export function AvatarEditor({ value, onChange }: AvatarEditorProps) {
  const [source, setSource] = useState<string | undefined>(value);
  const [crop, setCrop] = useState<AvatarCrop>(DEFAULT_CROP);
  const [imageSize, setImageSize] = useState<ImageSize>();
  const [preview, setPreview] = useState<string | undefined>(value);
  const [error, setError] = useState("");
  const previewRef = useRef<HTMLDivElement>(null);
  const lastEmittedPreview = useRef<string>();
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const dragStart = useRef<{ x: number; y: number; crop: AvatarCrop }>();
  const pinchStart = useRef<{ distance: number; scale: number }>();

  useEffect(() => {
    if (value === lastEmittedPreview.current) {
      lastEmittedPreview.current = undefined;
      return;
    }
    if (value === source) return;
    if (source?.startsWith("blob:")) URL.revokeObjectURL(source);
    setSource(value);
    setCrop(DEFAULT_CROP);
    setPreview(value);
  }, [value, source]);

  useEffect(() => {
    if (!source) {
      setImageSize(undefined);
      setPreview(undefined);
      return;
    }
    let active = true;
    void readImageSize(source).then((size) => {
      if (active) setImageSize(size);
    }).catch(() => {
      if (active) setError("This image could not be prepared.");
    });
    return () => { active = false; };
  }, [source]);

  useEffect(() => {
    if (!source) return;
    let active = true;
    // Reusing an already-saved centered 256px avatar avoids lossy re-encoding
    // on a profile reopen while retaining exact equality for edited crops.
    if (source === value && crop.scale === 1 && crop.offsetX === 0 && crop.offsetY === 0) {
      setPreview(source);
      lastEmittedPreview.current = source;
      onChange(source);
      return;
    }
    void renderAvatarCrop(source, crop).then((dataUrl) => {
      if (!active) return;
      setPreview(dataUrl);
      lastEmittedPreview.current = dataUrl;
      onChange(dataUrl);
    }).catch(() => {
      if (active) setError("This image could not be prepared.");
    });
    return () => { active = false; };
    // Parent callbacks are intentionally excluded from the crop pipeline.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, crop.scale, crop.offsetX, crop.offsetY, value]);

  useEffect(() => () => {
    if (source?.startsWith("blob:")) URL.revokeObjectURL(source);
  }, [source]);

  function choose(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Choose an image file.");
      return;
    }
    if (source?.startsWith("blob:")) URL.revokeObjectURL(source);
    setSource(URL.createObjectURL(file));
    setCrop(DEFAULT_CROP);
    setError("");
  }

  function axisLimit(axis: "x" | "y", nextCrop = crop) {
    if (!imageSize) return 0;
    const geometry = cropGeometry(imageSize, nextCrop);
    return axis === "x" ? (geometry.travelX > 0 ? 1 : 0) : (geometry.travelY > 0 ? 1 : 0);
  }

  function updateCrop(next: Partial<AvatarCrop>) {
    setCrop((current) => {
      const merged = { ...current, ...next, scale: clamp(next.scale ?? current.scale, 1, 2.5) };
      return {
        scale: merged.scale,
        offsetX: clamp(merged.offsetX, -axisLimit("x", merged), axisLimit("x", merged)),
        offsetY: clamp(merged.offsetY, -axisLimit("y", merged), axisLimit("y", merged))
      };
    });
  }

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && !event.isPrimary) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* pointer ended before capture */ }
    if (pointers.current.size === 1) dragStart.current = { x: event.clientX, y: event.clientY, crop };
    if (pointers.current.size === 2) {
      const [first, second] = Array.from(pointers.current.values());
      pinchStart.current = { distance: Math.hypot(first.x - second.x, first.y - second.y), scale: crop.scale };
      dragStart.current = undefined;
    }
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2 && pinchStart.current) {
      const [first, second] = Array.from(pointers.current.values());
      const distance = Math.hypot(first.x - second.x, first.y - second.y);
      updateCrop({ scale: pinchStart.current.scale * (distance / Math.max(1, pinchStart.current.distance)) });
      return;
    }
    if (!dragStart.current || !imageSize || !previewRef.current) return;
    const geometry = cropGeometry(imageSize, dragStart.current.crop);
    const rect = previewRef.current.getBoundingClientRect();
    const sourceDeltaX = ((event.clientX - dragStart.current.x) / Math.max(1, rect.width)) * geometry.side;
    const sourceDeltaY = ((event.clientY - dragStart.current.y) / Math.max(1, rect.height)) * geometry.side;
    const nextX = geometry.travelX > 0 ? dragStart.current.crop.offsetX - sourceDeltaX / geometry.travelX : 0;
    const nextY = geometry.travelY > 0 ? dragStart.current.crop.offsetY - sourceDeltaY / geometry.travelY : 0;
    updateCrop({ offsetX: nextX, offsetY: nextY });
  }

  function pointerUp(event: PointerEvent<HTMLDivElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinchStart.current = undefined;
    if (!pointers.current.size) dragStart.current = undefined;
  }

  function keyboardMove(event: KeyboardEvent<HTMLDivElement>) {
    const step = 0.08;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight" || event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      updateCrop({
        offsetX: crop.offsetX + (event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0),
        offsetY: crop.offsetY + (event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0)
      });
    } else if (event.key === "+" || event.key === "=") { event.preventDefault(); updateCrop({ scale: crop.scale + 0.1 }); }
    else if (event.key === "-") { event.preventDefault(); updateCrop({ scale: crop.scale - 0.1 }); }
    else if (event.key === "0") { event.preventDefault(); setCrop(DEFAULT_CROP); }
  }

  return <div className="space-y-3 rounded-lg border border-white/10 bg-night/45 p-3">
    <div className="flex items-center gap-3">
      <div ref={previewRef} role="img" tabIndex={0} aria-label="Avatar crop. Drag to reposition, use pinch or mouse wheel to zoom, or use arrow keys." onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} onWheel={(event) => { event.preventDefault(); updateCrop({ scale: crop.scale - event.deltaY * 0.002 }); }} onKeyDown={keyboardMove} className="h-24 w-24 shrink-0 cursor-grab touch-none overflow-hidden rounded-full border border-aqua/35 bg-aqua/10 outline-none focus-visible:ring-2 focus-visible:ring-aqua active:cursor-grabbing">
        {preview ? <img src={preview} alt="Profile avatar preview" draggable={false} className="h-full w-full select-none object-cover" /> : <span className="flex h-full items-center justify-center text-xs font-bold text-aqua">You</span>}
      </div>
      <p className="min-w-0 flex-1 text-xs text-white/55">Drag to reposition · Pinch or scroll to zoom</p>
    </div>
    <label className="flex h-11 cursor-pointer items-center justify-center rounded-md bg-white/[0.08] px-3 text-sm font-bold">{preview ? "Choose a different photo" : "Choose photo"}<input type="file" accept="image/*" className="sr-only" onChange={(event) => { choose(event.target.files?.[0]); event.currentTarget.value = ""; }} /></label>
    {source || preview ? <div className="flex flex-wrap items-center justify-between gap-2">
      <button type="button" onClick={() => setCrop(DEFAULT_CROP)} className="min-h-11 rounded-md px-3 text-xs font-semibold text-aqua underline">Reset crop</button>
      <button type="button" onClick={() => { if (source?.startsWith("blob:")) URL.revokeObjectURL(source); setSource(undefined); setCrop(DEFAULT_CROP); onChange(undefined); }} className="min-h-11 rounded-md px-3 text-xs font-semibold text-ember underline">Remove photo</button>
    </div> : null}
    {error ? <p role="alert" className="text-sm text-ember">{error}</p> : null}
  </div>;
}
