"use client";

import { useEffect, useState } from "react";

type AvatarEditorProps = { value?: string; onChange: (dataUrl?: string) => void };

export function AvatarEditor({ value, onChange }: AvatarEditorProps) {
  const [source, setSource] = useState<string>();
  const [scale, setScale] = useState(1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => () => { if (source) URL.revokeObjectURL(source); }, [source]);

  function choose(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("image/")) { setError("Choose an image file."); return; }
    if (source) URL.revokeObjectURL(source);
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

  const preview = source || value;
  return <div className="space-y-3 rounded-lg border border-white/10 bg-night/45 p-3">
    <div className="flex items-center gap-3">
      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-full border border-aqua/35 bg-aqua/10">
        {preview ? <img src={preview} alt="Profile avatar preview" className="h-full w-full object-cover" /> : <span className="flex h-full items-center justify-center text-xs font-bold text-aqua">You</span>}
      </div>
      <div className="min-w-0 flex-1"><p className="font-bold">Profile photo</p><p className="mt-1 text-xs text-white/55">This circular crop is how your avatar will appear in the TCC header.</p></div>
    </div>
    <label className="flex h-11 cursor-pointer items-center justify-center rounded-md bg-white/[0.08] px-3 text-sm font-bold">{preview ? "Choose a different photo" : "Choose photo"}<input type="file" accept="image/*" className="sr-only" onChange={(event) => { choose(event.target.files?.[0]); event.currentTarget.value = ""; }} /></label>
    {source ? <div className="grid gap-2 text-xs text-white/65"><label>Zoom<input aria-label="Avatar zoom" type="range" min="1" max="2.5" step="0.01" value={scale} onChange={(event) => setScale(Number(event.target.value))} className="mt-1 w-full accent-[#8bd450]" /></label><label>Horizontal position<input aria-label="Avatar horizontal position" type="range" min="-35" max="35" step="1" value={offsetX} onChange={(event) => setOffsetX(Number(event.target.value))} className="mt-1 w-full accent-[#8bd450]" /></label><label>Vertical position<input aria-label="Avatar vertical position" type="range" min="-35" max="35" step="1" value={offsetY} onChange={(event) => setOffsetY(Number(event.target.value))} className="mt-1 w-full accent-[#8bd450]" /></label></div> : null}
    {preview ? <button type="button" onClick={() => { setSource(undefined); onChange(undefined); }} className="text-xs font-semibold text-ember underline">Remove profile photo</button> : null}
    {error ? <p role="alert" className="text-sm text-ember">{error}</p> : null}
  </div>;
}
