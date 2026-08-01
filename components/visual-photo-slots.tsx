"use client";

import { useEffect, useState } from "react";
import { ResponsiveDialog } from "@/components/responsive-dialog";
import type { ProgressPhotoView } from "@/lib/types";

export type PreparedVisualPhoto = {
  view: ProgressPhotoView;
  file: File;
  previewUrl: string;
  width: number;
  height: number;
};

const labels: Record<ProgressPhotoView, string> = { front: "Front", side: "Side", back: "Back" };
const views: ProgressPhotoView[] = ["front", "side", "back"];
const guidanceKey = "tcc-visual-photo-guidance-v1";

async function preparePhoto(view: ProgressPhotoView, source: File): Promise<PreparedVisualPhoto> {
  const bitmap = await createImageBitmap(source, { imageOrientation: "from-image" });
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot prepare the photo safely.");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("The photo could not be prepared.")), "image/jpeg", 0.88));
  const file = new File([blob], `${view}.jpg`, { type: "image/jpeg" });
  const previewUrl = URL.createObjectURL(blob);
  return { view, file, previewUrl, width: canvas.width, height: canvas.height };
}

export function VisualPhotoSlots({ value, onChange }: { value: Partial<Record<ProgressPhotoView, PreparedVisualPhoto>>; onChange: (next: Partial<Record<ProgressPhotoView, PreparedVisualPhoto>>) => void }) {
  const [guidanceOpen, setGuidanceOpen] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [pending, setPending] = useState<ProgressPhotoView | null>(null);
  const [preview, setPreview] = useState<ProgressPhotoView | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setAcknowledged(window.localStorage.getItem(guidanceKey) === "acknowledged");
    return () => Object.values(value).forEach((photo) => photo && URL.revokeObjectURL(photo.previewUrl));
    // The parent owns the draft lifetime; object URLs are revoked when this editor unmounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function selectFile(view: ProgressPhotoView, file?: File) {
    if (!file) return;
    setError("");
    if (!acknowledged) {
      setPending(view);
      setGuidanceOpen(true);
      return;
    }
    await processFile(view, file);
  }

  async function processFile(view: ProgressPhotoView, file: File) {
    try {
      const prepared = await preparePhoto(view, file);
      const previous = value[view];
      if (previous) URL.revokeObjectURL(previous.previewUrl);
      onChange({ ...value, [view]: prepared });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The photo could not be prepared.");
    }
  }

  function acknowledge() {
    setAcknowledged(true);
    window.localStorage.setItem(guidanceKey, "acknowledged");
    setGuidanceOpen(false);
    if (pending) {
      const fileInput = document.querySelector<HTMLInputElement>(`input[data-photo-view="${pending}"]`);
      fileInput?.click();
    }
    setPending(null);
  }

  function remove(view: ProgressPhotoView) {
    const previous = value[view];
    if (previous) URL.revokeObjectURL(previous.previewUrl);
    const next = { ...value };
    delete next[view];
    onChange(next);
    setPreview(null);
  }

  return <div className="space-y-3">
    <div className="flex items-center justify-between gap-3">
      <div><h4 className="font-bold">Standardised photos</h4><p className="mt-1 text-xs text-white/55">Optional · front, side and back views for your own visual comparisons.</p></div>
      <span className="text-xs text-white/45">Private</span>
    </div>
    <div className="grid grid-cols-3 gap-2">
      {views.map((view) => {
        const photo = value[view];
        return <div key={view} className="space-y-1">
          <label className="relative flex aspect-[3/4] cursor-pointer items-center justify-center overflow-hidden rounded-md border border-dashed border-white/20 bg-night/70 text-center text-xs text-white/55">
            {photo ? <img src={photo.previewUrl} alt={`${labels[view]} photo preview`} className="h-full w-full object-cover" /> : <span>Add {labels[view]}</span>}
            <input data-photo-view={view} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="absolute inset-0 cursor-pointer opacity-0" onChange={(event) => { void selectFile(view, event.target.files?.[0]); event.currentTarget.value = ""; }} />
          </label>
          {photo ? <div className="flex gap-1"><button type="button" onClick={() => setPreview(view)} className="min-h-9 flex-1 rounded-md bg-white/[0.08] px-1 text-xs font-semibold">View</button><button type="button" onClick={() => remove(view)} className="min-h-9 flex-1 rounded-md bg-ember/10 px-1 text-xs font-semibold text-ember">Remove</button></div> : null}
        </div>;
      })}
    </div>
    {error ? <p role="alert" className="rounded-md border border-ember/30 bg-ember/10 p-2 text-xs text-ember">{error}</p> : null}
    <p className="text-xs text-white/50">Photos are optional. A saved measurement is not blocked when no photo is available.</p>
    {guidanceOpen ? <ResponsiveDialog title="Photo check-in guidance" description="Use the same simple setup each time so your own comparisons stay useful." onClose={() => { setGuidanceOpen(false); setPending(null); }} footer={<button type="button" onClick={acknowledge} className="h-11 w-full rounded-md bg-aqua font-bold text-night">I understand</button>}><ul className="space-y-2 text-sm text-white/70"><li>Stand naturally and keep your full body visible.</li><li>Use similar lighting, clothing, camera height and distance.</li><li>Avoid a training pump and do not pull your stomach in.</li></ul><p className="mt-4 rounded-md border border-aqua/20 bg-aqua/10 p-3 text-xs text-aqua">Body photos are stored privately in your TCC account. They are not sent to an AI provider unless you later choose Analyse photos.</p></ResponsiveDialog> : null}
    {preview && value[preview] ? <ResponsiveDialog title={`${labels[preview]} photo`} onClose={() => setPreview(null)} footer={<button type="button" onClick={() => setPreview(null)} className="h-11 w-full rounded-md bg-white/10 font-bold">Close</button>}><img src={value[preview]!.previewUrl} alt={`${labels[preview]} photo preview`} className="mx-auto max-h-[60dvh] w-auto max-w-full rounded-md object-contain" /></ResponsiveDialog> : null}
  </div>;
}
