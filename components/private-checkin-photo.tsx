"use client";

import { useEffect, useState } from "react";
import { privateCheckInPhotoUrl } from "@/lib/private-checkin-photos";
import type { ProgressPhotoView } from "@/lib/types";

export function PrivateCheckInPhoto({ checkInId, view, alt, className = "", imageClassName = "" }: { checkInId: string; view: ProgressPhotoView; alt: string; className?: string; imageClassName?: string }) {
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);
  const src = privateCheckInPhotoUrl(checkInId, view, retry);

  useEffect(() => {
    setRetry(0);
    setFailed(false);
  }, [checkInId, view]);

  if (failed) {
    return <div className={`flex min-h-20 flex-col items-center justify-center gap-2 bg-night/70 p-2 text-center text-xs text-white/55 ${className}`}><span>Photo unavailable</span><button type="button" onClick={() => { setFailed(false); setRetry((current) => current + 1); }} className="min-h-11 rounded-md bg-white/10 px-2 text-xs font-semibold text-white">Retry</button></div>;
  }

  return <div className={`overflow-hidden bg-night/70 ${className}`}><img src={src} alt={alt} className={`h-full w-full object-cover ${imageClassName}`} onLoad={() => console.info("[tcc-body-checkin-photo]", { stage: "client-render", view, success: true })} onError={() => { console.info("[tcc-body-checkin-photo]", { stage: "client-render", view, success: false }); setFailed(true); }} /></div>;
}
