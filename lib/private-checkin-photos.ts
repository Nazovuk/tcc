import { normalizeVisualPhotos } from "@/lib/visual-progress";
import type { ProgressPhotoView, VisualCheckInPhoto } from "@/lib/types";

type StoredPhotoFields = {
  visual_photos?: unknown;
  photo_metadata?: unknown;
};

export function privateCheckInPhotoUrl(checkInId: string, view: ProgressPhotoView, retry = 0): string {
  const path = `/api/body-checkins/${encodeURIComponent(checkInId)}/photos/${view}`;
  return retry ? `${path}?retry=${retry}` : path;
}

/** `visual_photos` is canonical; older rows may still carry the same data in photo_metadata. */
export function storedVisualPhotos(row: StoredPhotoFields, checkInId: string, date: string): Partial<Record<ProgressPhotoView, VisualCheckInPhoto>> {
  return normalizeVisualPhotos(row.visual_photos, checkInId, date)
    || normalizeVisualPhotos(
      row.photo_metadata && typeof row.photo_metadata === "object" && "visualPhotos" in row.photo_metadata
        ? (row.photo_metadata as { visualPhotos?: unknown }).visualPhotos
        : undefined,
      checkInId,
      date
    )
    || {};
}
