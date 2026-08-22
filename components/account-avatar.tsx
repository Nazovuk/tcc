"use client";

import { UserRound } from "lucide-react";
import { useEffect, useState } from "react";

function initialsForDisplayName(displayName: string | null | undefined) {
  const words = displayName?.trim().split(/\s+/).filter(Boolean) || [];
  if (words.length === 0) return "";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}

export function AccountAvatar({ avatarUrl, fallbackImageSrc, displayName, className = "h-10 w-10" }: { avatarUrl?: string | null; fallbackImageSrc?: string | null; displayName?: string | null; className?: string }) {
  const candidateUrl = typeof avatarUrl === "string" ? avatarUrl.trim() : "";
  const fallbackUrl = typeof fallbackImageSrc === "string" ? fallbackImageSrc.trim() : "";
  const [failedRemoteUrl, setFailedRemoteUrl] = useState<string | null>(null);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const localFallbackUrl = fallbackUrl && fallbackUrl !== candidateUrl ? fallbackUrl : "";
  const imageUrl = candidateUrl && failedRemoteUrl !== candidateUrl ? candidateUrl : localFallbackUrl;

  useEffect(() => {
    setLoadedUrl(null);
    if (!imageUrl) return;

    let active = true;
    const image = new window.Image();
    image.onload = () => { if (active) setLoadedUrl(imageUrl); };
    image.onerror = () => {
      if (!active) return;
      if (imageUrl === candidateUrl) setFailedRemoteUrl(candidateUrl);
      else setLoadedUrl(null);
    };
    image.src = imageUrl;

    return () => {
      active = false;
      image.onload = null;
      image.onerror = null;
    };
  }, [candidateUrl, imageUrl]);

  if (imageUrl && loadedUrl === imageUrl) {
    return <img src={imageUrl} alt="" onError={() => {
      if (imageUrl === candidateUrl) setFailedRemoteUrl(candidateUrl);
      else setLoadedUrl(null);
    }} className={`${className} rounded-full object-cover`} />;
  }

  const initials = initialsForDisplayName(displayName);
  return <span data-testid="account-avatar-fallback" aria-hidden="true" className={`${className} flex items-center justify-center rounded-full bg-aqua/15 font-bold text-aqua`}>{initials || <UserRound size={17} aria-hidden="true" />}</span>;
}
