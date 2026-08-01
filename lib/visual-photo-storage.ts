import "server-only";

import { randomUUID } from "node:crypto";
import type { ProgressPhotoView, VisualPhotoMimeType } from "@/lib/types";

export const VISUAL_PHOTO_BUCKET = "body-checkin-photos";
export const MAX_VISUAL_PHOTO_BYTES = 10 * 1024 * 1024;
export const SIGNED_PHOTO_URL_SECONDS = 300;
const allowedViews: ProgressPhotoView[] = ["front", "side", "back"];
const allowedMimeTypes: VisualPhotoMimeType[] = ["image/jpeg", "image/png", "image/webp"];

export function isVisualPhotoView(value: string): value is ProgressPhotoView {
  return allowedViews.includes(value as ProgressPhotoView);
}

export function isVisualPhotoMimeType(value: string): value is VisualPhotoMimeType {
  return allowedMimeTypes.includes(value as VisualPhotoMimeType);
}

export function visualPhotoPath(userId: string, checkInId: string, view: ProgressPhotoView): string {
  return `${userId}/${checkInId}/${view}/${randomUUID()}`;
}

function hasPrefix(bytes: Uint8Array, prefix: number[]) {
  return prefix.every((byte, index) => bytes[index] === byte);
}

function jpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (!hasPrefix(bytes, [0xff, 0xd8])) return null;
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) { offset += 1; continue; }
    const marker = bytes[offset + 1];
    const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (length < 2) return null;
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
      return { height: (bytes[offset + 5] << 8) | bytes[offset + 6], width: (bytes[offset + 7] << 8) | bytes[offset + 8] };
    }
    offset += 2 + length;
  }
  return null;
}

function pngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (!hasPrefix(bytes, [137, 80, 78, 71, 13, 10, 26, 10]) || bytes.length < 24) return null;
  return { width: new DataView(bytes.buffer, bytes.byteOffset).getUint32(16), height: new DataView(bytes.buffer, bytes.byteOffset).getUint32(20) };
}

function webpDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (!hasPrefix(bytes, [82, 73, 70, 70]) || String.fromCharCode(...Array.from(bytes.slice(8, 12))) !== "WEBP") return null;
  if (String.fromCharCode(...Array.from(bytes.slice(12, 16))) === "VP8X" && bytes.length >= 30) {
    const width = 1 + bytes[24] + (bytes[25] << 8) + (bytes[26] << 16);
    const height = 1 + bytes[27] + (bytes[28] << 8) + (bytes[29] << 16);
    return { width, height };
  }
  return null;
}

export function imageDimensions(bytes: Uint8Array, mimeType: VisualPhotoMimeType) {
  return mimeType === "image/jpeg" ? jpegDimensions(bytes) : mimeType === "image/png" ? pngDimensions(bytes) : webpDimensions(bytes);
}

export function validateVisualPhotoUpload(input: { view: string; mimeType: string; size: number; bytes: Uint8Array }) {
  if (!isVisualPhotoView(input.view)) return { ok: false as const, code: "invalid-view", message: "Choose a front, side, or back photo." };
  if (!isVisualPhotoMimeType(input.mimeType)) return { ok: false as const, code: "invalid-mime", message: "Only JPEG, PNG, and WebP photos are supported." };
  if (!input.size || input.size > MAX_VISUAL_PHOTO_BYTES) return { ok: false as const, code: "file-too-large", message: "Photos must be 10 MB or smaller." };
  const dimensions = imageDimensions(input.bytes, input.mimeType);
  if (!dimensions || dimensions.width < 240 || dimensions.height < 240 || dimensions.width > 12000 || dimensions.height > 12000) {
    return { ok: false as const, code: "invalid-image", message: "The selected file is not a supported image." };
  }
  return { ok: true as const, dimensions };
}
