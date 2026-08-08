"use client";

import { Camera, SwitchCamera } from "lucide-react";
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { ResponsiveDialog } from "@/components/responsive-dialog";
import { privateCheckInPhotoUrl } from "@/lib/private-checkin-photos";
import type { ProgressPhotoView, VisualCheckInPhoto } from "@/lib/types";

export type PreparedVisualPhoto = { view: ProgressPhotoView; file: File; previewUrl: string; width: number; height: number };
type PhotoDrafts = Partial<Record<ProgressPhotoView, PreparedVisualPhoto>>;
type CameraFacingMode = "environment" | "user";
type CameraRequest = { view: ProgressPhotoView; facingMode: CameraFacingMode };

const labels: Record<ProgressPhotoView, string> = { front: "Front", side: "Side", back: "Back" };
const views: ProgressPhotoView[] = ["front", "side", "back"];

async function preparePhoto(view: ProgressPhotoView, source: File | Blob): Promise<PreparedVisualPhoto> {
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
  return { view, file: new File([blob], `${view}.jpg`, { type: "image/jpeg" }), previewUrl: URL.createObjectURL(blob), width: canvas.width, height: canvas.height };
}

export function VisualPhotoSlots({ value, savedPhotos = {}, checkInId, onChange, onRemoveSaved, guidanceDismissed = false, onGuidanceDismissedChange }: { value: PhotoDrafts; savedPhotos?: Partial<Record<ProgressPhotoView, VisualCheckInPhoto>>; checkInId?: string; onChange: Dispatch<SetStateAction<PhotoDrafts>>; onRemoveSaved?: (view: ProgressPhotoView) => void; guidanceDismissed?: boolean; onGuidanceDismissedChange?: (dismissed: boolean) => void }) {
  const [guidanceOpen, setGuidanceOpen] = useState(false);
  const [acknowledged, setAcknowledged] = useState(guidanceDismissed);
  const [dontShowAgain, setDontShowAgain] = useState(guidanceDismissed);
  const [pendingView, setPendingView] = useState<ProgressPhotoView>();
  const [cameraChoiceView, setCameraChoiceView] = useState<ProgressPhotoView>();
  const [cameraRequest, setCameraRequest] = useState<CameraRequest>();
  const [cameraError, setCameraError] = useState("");
  const [fallbackView, setFallbackView] = useState<ProgressPhotoView>();
  const [preview, setPreview] = useState<{ view: ProgressPhotoView; url: string; title: string }>();
  const [lastFacingMode, setLastFacingMode] = useState<CameraFacingMode>("environment");
  const inputRefs = useRef<Partial<Record<ProgressPhotoView, HTMLInputElement | null>>>({});
  const draftPhotosRef = useRef(value);

  useEffect(() => { draftPhotosRef.current = value; }, [value]);
  useEffect(() => () => Object.values(draftPhotosRef.current).forEach((photo) => photo && URL.revokeObjectURL(photo.previewUrl)), []);
  useEffect(() => { setAcknowledged(guidanceDismissed); setDontShowAgain(guidanceDismissed); }, [guidanceDismissed]);

  async function acceptFile(view: ProgressPhotoView, file: File) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setCameraError("Only JPEG, PNG, and WebP photos are supported. HEIC/HEIF photos must be converted before upload.");
      return;
    }
    try {
      const prepared = await preparePhoto(view, file);
      onChange((current) => {
        const previous = current[view];
        if (previous) URL.revokeObjectURL(previous.previewUrl);
        return { ...current, [view]: prepared };
      });
    } catch (reason) {
      setCameraError(reason instanceof Error ? reason.message : "The photo could not be prepared.");
    }
  }

  function requestPhoto(view: ProgressPhotoView) {
    setCameraError("");
    if (!acknowledged) { setPendingView(view); setFallbackView(undefined); setGuidanceOpen(true); }
    else setCameraChoiceView(view);
  }

  function acknowledgeGuidance() {
    setAcknowledged(true);
    onGuidanceDismissedChange?.(dontShowAgain);
    setGuidanceOpen(false);
    if (pendingView) setCameraChoiceView(pendingView);
    setPendingView(undefined);
  }

  function removeDraft(view: ProgressPhotoView) {
    onChange((current) => {
      const previous = current[view];
      if (previous) URL.revokeObjectURL(previous.previewUrl);
      const next = { ...current };
      delete next[view];
      return next;
    });
  }

  function openFilePicker(view: ProgressPhotoView) {
    setCameraChoiceView(undefined);
    setFallbackView(undefined);
    inputRefs.current[view]?.click();
  }

  function startCamera(view: ProgressPhotoView, facingMode: CameraFacingMode) {
    setCameraChoiceView(undefined);
    setLastFacingMode(facingMode);
    setCameraRequest({ view, facingMode });
  }

  return <div className="space-y-3">
    <div className="flex items-center justify-between gap-3"><div><h4 className="font-bold">Standardised photos</h4><p className="mt-1 text-xs text-white/55">Optional · camera-first Front, Side and Back views.</p></div><span className="text-xs text-white/45">Private</span></div>
    <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-3">
      {views.map((view) => {
        const draft = value[view];
        const saved = savedPhotos[view];
        return <div key={view} className="space-y-1">
          {draft ? <div className="relative aspect-[3/4] overflow-hidden rounded-md bg-night"><img src={draft.previewUrl} alt={`${labels[view]} draft preview`} className="h-full w-full object-cover" /><span className="absolute bottom-1 left-1 rounded bg-night/80 px-1.5 py-0.5 text-[10px] text-aqua">Draft</span></div> : saved ? <SavedPhoto checkInId={checkInId} view={view} onView={(url) => setPreview({ view, url, title: `${labels[view]} saved photo` })} onReplace={() => requestPhoto(view)} onRemove={() => onRemoveSaved?.(view)} /> : <button type="button" onClick={() => requestPhoto(view)} className="flex aspect-[3/4] w-full flex-col items-center justify-center gap-2 rounded-md border border-dashed border-white/20 bg-night/50 text-xs font-semibold text-white/65"><Camera size={20} className="text-aqua" />{labels[view]}<span className="text-aqua">Add photo</span></button>}
          {draft ? <div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => requestPhoto(view)} className="min-h-11 w-full rounded-md bg-white/[0.08] px-2 text-xs font-semibold">Retake</button><button type="button" onClick={() => removeDraft(view)} className="min-h-11 w-full rounded-md bg-ember/10 px-2 text-xs font-semibold text-ember">Remove</button></div> : saved ? <p className="text-center text-[11px] text-white/45">Saved {labels[view].toLowerCase()} view</p> : null}
          <input ref={(input) => { inputRefs.current[view] = input; }} data-photo-view={view} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; if (file) void acceptFile(view, file); event.currentTarget.value = ""; }} />
        </div>;
      })}
    </div>
    {cameraError ? <p role="alert" className="rounded-md border border-ember/30 bg-ember/10 p-2 text-xs text-ember">{cameraError}</p> : null}
    <details className="rounded-md border border-white/10 bg-night/40 p-3 text-sm"><summary className="cursor-pointer font-semibold">How to take consistent photos</summary><ul className="mt-2 space-y-1 text-xs text-white/60"><li>Stand naturally and keep the full body visible.</li><li>Use the same camera height and distance.</li><li>Use similar lighting and clothing.</li><li>Avoid training pump and do not pull the stomach in.</li></ul></details>
    <p className="text-xs text-white/50">Photos are optional. A check-in can be saved with any views absent.</p>
    {guidanceOpen ? <ResponsiveDialog title="Photo check-in guidance" description="Use the same simple setup each time so your own comparisons stay useful." onClose={() => { setGuidanceOpen(false); setPendingView(undefined); setFallbackView(undefined); }} footer={<div className="space-y-3"><label className="flex min-h-11 items-center gap-3 text-sm text-white/75"><input type="checkbox" checked={dontShowAgain} onChange={(event) => setDontShowAgain(event.target.checked)} className="h-5 w-5 accent-[#8bd450]" />Don't show again</label><button type="button" onClick={acknowledgeGuidance} className="h-11 w-full rounded-md bg-aqua font-bold text-night">I understand</button></div>}><p className="text-sm text-white/70">Body photos are stored privately in your TCC account. They are not sent to an AI provider unless you later choose Analyse photos.</p></ResponsiveDialog> : null}
    {cameraChoiceView ? <ResponsiveDialog title={`Add ${labels[cameraChoiceView]} photo`} description="How would you like to take this photo?" onClose={() => setCameraChoiceView(undefined)} footer={<button type="button" onClick={() => setCameraChoiceView(undefined)} className="h-11 w-full rounded-md bg-white/10 font-bold">Cancel</button>}><div className="grid gap-2"><button type="button" onClick={() => startCamera(cameraChoiceView, "environment")} className="tcc-btn tcc-btn-primary tcc-focus min-h-11">Use camera</button><button type="button" onClick={() => startCamera(cameraChoiceView, "user")} className="tcc-btn tcc-btn-secondary tcc-focus min-h-11">Use selfie camera</button><button type="button" onClick={() => openFilePicker(cameraChoiceView)} className="tcc-btn tcc-btn-outline tcc-focus min-h-11">Choose photo from device</button></div></ResponsiveDialog> : null}
    {cameraRequest ? <CameraDialog view={cameraRequest.view} initialFacingMode={cameraRequest.facingMode} onFacingModeChange={setLastFacingMode} onCaptured={(photo) => { const targetView = cameraRequest.view; setCameraRequest(undefined); onChange((current) => { const previous = current[targetView]; if (previous) URL.revokeObjectURL(previous.previewUrl); return { ...current, [targetView]: photo }; }); }} onRetake={() => { const targetView = cameraRequest.view; setCameraRequest(undefined); setCameraChoiceView(targetView); }} onFallback={() => { const targetView = cameraRequest.view; setCameraRequest(undefined); setFallbackView(targetView); }} onClose={() => setCameraRequest(undefined)} /> : null}
    {fallbackView ? <ResponsiveDialog title={`Choose ${labels[fallbackView]} photo`} description="Camera permission was denied or the selected camera is unavailable. Try the other camera or choose a photo from your library." onClose={() => setFallbackView(undefined)} footer={<button type="button" onClick={() => setFallbackView(undefined)} className="h-11 w-full rounded-md bg-white/10 font-bold">Cancel</button>}><div className="grid gap-2"><button type="button" onClick={() => startCamera(fallbackView, lastFacingMode === "user" ? "environment" : "user")} className="tcc-btn tcc-btn-secondary tcc-focus min-h-11">Try the other camera</button><button type="button" onClick={() => openFilePicker(fallbackView)} className="tcc-btn tcc-btn-primary tcc-focus min-h-11">Choose photo from device</button></div></ResponsiveDialog> : null}
    {preview ? <ResponsiveDialog title={preview.title} onClose={() => setPreview(undefined)} footer={<button type="button" onClick={() => setPreview(undefined)} className="h-11 w-full rounded-md bg-white/10 font-bold">Close</button>}><img src={preview.url} alt={preview.title} className="mx-auto max-h-[65dvh] max-w-full rounded-md object-contain" /></ResponsiveDialog> : null}
  </div>;
}

function SavedPhoto({ checkInId, view, onView, onReplace, onRemove }: { checkInId?: string; view: ProgressPhotoView; onView: (url: string) => void; onReplace: () => void; onRemove: () => void }) {
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const src = checkInId ? privateCheckInPhotoUrl(checkInId, view, retry) : "";
  const unavailable = failed || !src;
  return <div className="space-y-1"><button type="button" onClick={() => !unavailable && onView(src)} className="relative flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded-md bg-night text-xs text-white/55">{unavailable ? "Photo unavailable" : <img src={src} alt={`${labels[view]} saved photo`} className="h-full w-full object-cover" onError={() => setFailed(true)} />}</button>{failed ? <button type="button" onClick={() => { setFailed(false); setRetry((current) => current + 1); }} className="min-h-11 w-full rounded-md bg-white/[0.08] px-2 text-xs font-semibold">Retry photo</button> : null}<div className="grid grid-cols-2 gap-2"><button type="button" onClick={onReplace} className="min-h-11 w-full rounded-md bg-white/[0.08] px-2 text-xs font-semibold">Replace</button><button type="button" onClick={onRemove} className="min-h-11 w-full rounded-md bg-ember/10 px-2 text-xs font-semibold text-ember">Remove</button></div></div>;
}

function CameraDialog({ view, initialFacingMode, onFacingModeChange, onCaptured, onRetake, onFallback, onClose }: { view: ProgressPhotoView; initialFacingMode: CameraFacingMode; onFacingModeChange: (facingMode: CameraFacingMode) => void; onCaptured: (photo: PreparedVisualPhoto) => void; onRetake: () => void; onFallback: () => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream>();
  const [facingMode, setFacingMode] = useState<CameraFacingMode>(initialFacingMode);
  const [error, setError] = useState("");
  const [captured, setCaptured] = useState<PreparedVisualPhoto>();
  useEffect(() => { let active = true; const start = async () => { if (!navigator.mediaDevices?.getUserMedia) { setError("Camera access is not available in this browser. Choose a photo from your device instead."); return; } try { setError(""); streamRef.current?.getTracks().forEach((track) => track.stop()); const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facingMode } }, audio: false }); if (!active) { stream.getTracks().forEach((track) => track.stop()); return; } streamRef.current = stream; if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); } } catch { setError("Camera permission was denied or the selected camera is unavailable. Try the other camera or choose a photo from your library."); } }; void start(); return () => { active = false; streamRef.current?.getTracks().forEach((track) => track.stop()); streamRef.current = undefined; }; }, [facingMode]);
  async function capture() { const video = videoRef.current; if (!video || video.videoWidth < 1) return; const canvas = document.createElement("canvas"); canvas.width = video.videoWidth; canvas.height = video.videoHeight; canvas.getContext("2d")?.drawImage(video, 0, 0); const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88)); if (blob) setCaptured(await preparePhoto(view, blob)); }
  return <ResponsiveDialog title={`${labels[view]} camera`} description="Keep the full body inside the guide. The photo stays in this draft until you choose Use photo." onClose={onClose} footer={captured ? <div className="grid grid-cols-3 gap-2"><button type="button" onClick={onRetake} className="h-11 rounded-md bg-white/10 font-bold">Retake</button><button type="button" onClick={onClose} className="h-11 rounded-md bg-white/10 font-bold">Cancel</button><button type="button" onClick={() => captured && onCaptured(captured)} className="h-11 rounded-md bg-aqua font-bold text-night">Use photo</button></div> : <div className="grid grid-cols-2 gap-2"><button type="button" onClick={onFallback} className="h-11 rounded-md bg-white/10 font-bold">Choose photo instead</button><button type="button" onClick={onClose} className="h-11 rounded-md bg-white/10 font-bold">Cancel</button></div>}><div className="relative mx-auto aspect-[3/4] max-h-[65dvh] overflow-hidden rounded-md bg-black">{captured ? <img src={captured.previewUrl} alt={`${labels[view]} captured preview`} className="h-full w-full object-contain" /> : <video ref={videoRef} muted playsInline className={`h-full w-full object-cover ${facingMode === "user" ? "scale-x-[-1]" : ""}`} />}{!captured ? <div className="pointer-events-none absolute inset-6 rounded-[42%] border-2 border-aqua/70"><span className="absolute left-1/2 top-1/4 h-px w-3/4 -translate-x-1/2 bg-aqua/60" /><span className="absolute bottom-1/4 left-1/2 h-px w-3/4 -translate-x-1/2 bg-aqua/60" /><span className="absolute left-1/2 top-1/2 h-3/4 w-px -translate-y-1/2 bg-aqua/40" /></div> : null}</div>{error ? <p role="status" className="mt-3 text-sm text-ember">{error}</p> : null}{!captured && !error ? <div className="mt-3 flex flex-wrap justify-center gap-2"><button type="button" onClick={() => void capture()} className="flex h-12 items-center gap-2 rounded-full bg-aqua px-5 font-bold text-night"><Camera size={18} />Capture</button><button type="button" onClick={() => setFacingMode((current) => { const next = current === "environment" ? "user" : "environment"; onFacingModeChange(next); return next; })} className="flex h-12 items-center gap-2 rounded-full bg-white/10 font-bold"><SwitchCamera size={18} />Switch camera</button></div> : null}</ResponsiveDialog>;
}
