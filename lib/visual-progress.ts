import type {
  BodyMeasurement,
  ProgressPhotoView,
  VisualCheckInPhoto,
  VisualComparisonMetadata,
  VisualPhotoCameraHeight,
  VisualPhotoDistance,
  VisualPhotoFraming,
  VisualPhotoLighting,
  VisualPhotoMimeType,
  VisualPhotoPose
} from "@/lib/types";

const views: ProgressPhotoView[] = ["front", "side", "back"];
const mimeTypes: VisualPhotoMimeType[] = ["image/jpeg", "image/png", "image/webp"];
const poses: VisualPhotoPose[] = ["relaxed", "flexed", "unknown"];
const lighting: VisualPhotoLighting[] = ["front-lit", "side-lit", "mixed", "unknown"];
const cameraHeights: VisualPhotoCameraHeight[] = ["low", "mid", "high", "unknown"];
const distances: VisualPhotoDistance[] = ["close", "standard", "far", "unknown"];
const framings: VisualPhotoFraming[] = ["full-body", "upper-body", "partial", "unknown"];

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && allowed.includes(value as T) ? value as T : fallback;
}

function nullableFinite(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

function nullableText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function normalizeVisualPhoto(value: unknown, view: ProgressPhotoView, checkInId: string, date: string): VisualCheckInPhoto | undefined {
  if (!value || typeof value !== "object") return undefined;
  const input = value as Partial<VisualCheckInPhoto>;
  const storagePath = nullableText(input.storagePath);
  if (!storagePath || !storagePath.startsWith(`${checkInId}/`) && !storagePath.includes(`/${checkInId}/`)) return undefined;
  return {
    view,
    storagePath,
    capturedAt: nullableText(input.capturedAt) || `${date}T12:00:00.000Z`,
    width: nullableFinite(input.width),
    height: nullableFinite(input.height),
    fileSizeBytes: nullableFinite(input.fileSizeBytes),
    mimeType: oneOf(input.mimeType, mimeTypes, "image/jpeg"),
    pose: oneOf(input.pose, poses, "unknown"),
    lighting: oneOf(input.lighting, lighting, "unknown"),
    cameraHeight: oneOf(input.cameraHeight, cameraHeights, "unknown"),
    distance: oneOf(input.distance, distances, "unknown"),
    framing: oneOf(input.framing, framings, "unknown")
  };
}

export function normalizeVisualPhotos(value: unknown, checkInId: string, date: string): Partial<Record<ProgressPhotoView, VisualCheckInPhoto>> | undefined {
  if (!value || typeof value !== "object") return undefined;
  const input = value as Partial<Record<ProgressPhotoView, unknown>>;
  const normalized = Object.fromEntries(views.flatMap((view) => {
    const photo = normalizeVisualPhoto(input[view], view, checkInId, date);
    return photo ? [[view, photo]] : [];
  })) as Partial<Record<ProgressPhotoView, VisualCheckInPhoto>>;
  return Object.keys(normalized).length ? normalized : undefined;
}

export function normalizeVisualComparison(value: unknown): VisualComparisonMetadata | undefined {
  if (!value || typeof value !== "object") return undefined;
  const input = value as Partial<VisualComparisonMetadata>;
  return {
    poseComparable: typeof input.poseComparable === "boolean" ? input.poseComparable : null,
    lightingComparable: typeof input.lightingComparable === "boolean" ? input.lightingComparable : null,
    framingComparable: typeof input.framingComparable === "boolean" ? input.framingComparable : null,
    clothingComparable: typeof input.clothingComparable === "boolean" ? input.clothingComparable : null,
    notes: nullableText(input.notes)
  };
}

export function visualPhotoCount(checkIn: Pick<BodyMeasurement, "visualPhotos">): number {
  return Object.values(checkIn.visualPhotos || {}).filter((photo) => Boolean(photo && typeof photo.storagePath === "string" && photo.storagePath.trim() && !photo.storagePath.startsWith("blob:") && !photo.storagePath.startsWith("data:"))).length;
}

export function photographedCheckIns(checkIns: BodyMeasurement[]): BodyMeasurement[] {
  return [...checkIns]
    .filter((checkIn) => visualPhotoCount(checkIn) > 0)
    .sort((left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id));
}

export function visualPhotoViews(checkIn: Pick<BodyMeasurement, "visualPhotos">): ProgressPhotoView[] {
  return views.filter((view) => Boolean(checkIn.visualPhotos?.[view]));
}

export type VisualComparisonReadyState = {
  kind: "ready";
  photographed: BodyMeasurement[];
  baseline?: BodyMeasurement;
  previous: BodyMeasurement;
  latest: BodyMeasurement;
  showBaseline: boolean;
};

export type VisualComparisonEntry = {
  label: "Baseline" | "Previous" | "Latest";
  checkIn: BodyMeasurement;
};

export function visualComparisonState(checkIns: BodyMeasurement[], baselineCheckInId?: string): VisualComparisonReadyState | { kind: "empty"; photographed: BodyMeasurement[] } | { kind: "single"; photographed: BodyMeasurement[] } {
  const photographed = photographedCheckIns(checkIns);
  if (!photographed.length) return { kind: "empty" as const, photographed };
  if (photographed.length === 1) return { kind: "single" as const, photographed };
  const previous = photographed.at(-2)!;
  const latest = photographed.at(-1)!;
  const baseline = baselineCheckInId ? photographed.find((checkIn) => checkIn.id === baselineCheckInId) : undefined;
  const showBaseline = Boolean(baseline && baseline.id !== previous.id && baseline.id !== latest.id);
  return { kind: "ready" as const, photographed, baseline, previous, latest, showBaseline };
}

export function visualComparisonEntries({ baseline, previous, latest, showBaseline }: Pick<VisualComparisonReadyState, "baseline" | "previous" | "latest" | "showBaseline">): VisualComparisonEntry[] {
  const entries: VisualComparisonEntry[] = [];
  if (showBaseline && baseline && baseline.id !== previous.id && baseline.id !== latest.id) entries.push({ label: "Baseline", checkIn: baseline });
  if (previous.id !== latest.id) entries.push({ label: "Previous", checkIn: previous });
  entries.push({ label: "Latest", checkIn: latest });
  return entries;
}
