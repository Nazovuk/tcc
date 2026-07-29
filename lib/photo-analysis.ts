import {
  AICoachPhotoUsed,
  BodyMetric,
  PhotoComparabilityMark,
  PhotoConsistency,
  ProgressPhotoMetadata,
  ProgressPhotoView
} from "@/lib/types";

export type PhotoComparisonMode = "latest" | "previous" | "baseline";
export type PhotoComparabilityRating = "Insufficient" | "Low" | "Moderate" | "High";

export interface SelectedProgressPhoto extends AICoachPhotoUsed {
  dataUrl: string;
  comparable: boolean;
  metadata: ProgressPhotoMetadata;
}

export interface PhotoComparisonSelection {
  mode: PhotoComparisonMode;
  latestCheckInId?: string;
  comparisonCheckInId?: string;
  photos: SelectedProgressPhoto[];
  matchedViews: ProgressPhotoView[];
  comparability: PhotoComparabilityRating;
  limitations: string[];
}

export interface PreparedCoachPhoto {
  dataUrl: string;
  checkInId: string;
  date: string;
  view: ProgressPhotoView;
  role: "latest" | "comparison";
  comparable: boolean;
}

const views: ProgressPhotoView[] = ["front", "side", "back"];

function photoForView(metric: BodyMetric, view: ProgressPhotoView): string | undefined {
  if (view === "front") return metric.photoFront;
  if (view === "side") return metric.photoSide;
  return metric.photoBack;
}

function metadataForView(metric: BodyMetric, view: ProgressPhotoView): ProgressPhotoMetadata {
  return {
    userMarkedComparability: "unknown",
    ...metric.photoMetadata?.[view],
    viewType: view,
    captureDate: metric.photoMetadata?.[view]?.captureDate || metric.date,
    checkInId: metric.id
  };
}

export function normalizeMetricPhotoMetadata(metric: BodyMetric): BodyMetric {
  const photoMetadata = { ...(metric.photoMetadata || {}) };
  views.forEach((view) => {
    if (!photoForView(metric, view)) return;
    photoMetadata[view] = metadataForView(metric, view);
  });
  return {
    ...metric,
    ...(Object.keys(photoMetadata).length ? { photoMetadata } : {})
  };
}

function hasPhotos(metric: BodyMetric): boolean {
  return views.some((view) => Boolean(photoForView(metric, view)));
}

function viewsForMetric(metric: BodyMetric): ProgressPhotoView[] {
  return views.filter((view) => Boolean(photoForView(metric, view)));
}

function markIsComparable(mark: PhotoComparabilityMark): boolean {
  return mark !== "not-comparable";
}

function consistencyIsComparable(value?: PhotoConsistency): boolean {
  return value !== "different";
}

function pairComparable(latest: ProgressPhotoMetadata, comparison: ProgressPhotoMetadata): boolean {
  return (
    markIsComparable(latest.userMarkedComparability) &&
    markIsComparable(comparison.userMarkedComparability) &&
    consistencyIsComparable(latest.lightingConsistency) &&
    consistencyIsComparable(comparison.lightingConsistency) &&
    consistencyIsComparable(latest.postureConsistency) &&
    consistencyIsComparable(comparison.postureConsistency)
  );
}

function isExplicitlyComparable(metadata: ProgressPhotoMetadata): boolean {
  return (
    metadata.userMarkedComparability === "comparable" &&
    metadata.lightingConsistency === "consistent" &&
    metadata.postureConsistency === "consistent"
  );
}

function selectionRating(
  mode: PhotoComparisonMode,
  photos: SelectedProgressPhoto[],
  matchedViews: ProgressPhotoView[]
): PhotoComparabilityRating {
  if (mode === "latest") return photos.length >= 2 ? "Low" : "Insufficient";
  if (!matchedViews.length || photos.length < 2) return "Insufficient";
  const allComparable = photos.every((photo) => photo.comparable);
  if (!allComparable) return "Low";
  const allExplicit = photos.every((photo) => isExplicitlyComparable(photo.metadata));
  if (matchedViews.length >= 2 && allExplicit) return "High";
  if (matchedViews.length >= 2) return "Moderate";
  return "Low";
}

export function selectProgressPhotos(
  metrics: BodyMetric[],
  mode: PhotoComparisonMode,
  baselineCheckInId?: string
): PhotoComparisonSelection {
  const candidates = metrics
    .map(normalizeMetricPhotoMetadata)
    .filter(hasPhotos)
    .sort((a, b) => a.date.localeCompare(b.date));
  const latest = candidates.at(-1);
  if (!latest) {
    return {
      mode,
      photos: [],
      matchedViews: [],
      comparability: "Insufficient",
      limitations: ["No progress photos are available."]
    };
  }

  const latestViews = viewsForMetric(latest);
  if (mode === "latest") {
    const photos = latestViews.map((view) => ({
      checkInId: latest.id,
      date: latest.date,
      view,
      role: "latest" as const,
      dataUrl: photoForView(latest, view)!,
      comparable: false,
      metadata: metadataForView(latest, view)
    }));
    return {
      mode,
      latestCheckInId: latest.id,
      photos,
      matchedViews: latestViews,
      comparability: selectionRating(mode, photos, latestViews),
      limitations: ["A single check-in can be described, but it cannot establish visual change."]
    };
  }

  const comparison =
    mode === "baseline"
      ? candidates.find((metric) => metric.id === baselineCheckInId && metric.id !== latest.id)
      : [...candidates].reverse().find((metric) => metric.id !== latest.id);
  if (!comparison) {
    return {
      mode,
      latestCheckInId: latest.id,
      photos: [],
      matchedViews: [],
      comparability: "Insufficient",
      limitations: [
        mode === "baseline"
          ? "The selected baseline is unavailable or is the latest check-in."
          : "No previous check-in with photos is available."
      ]
    };
  }

  const comparisonViews = new Set(viewsForMetric(comparison));
  const matchedViews = latestViews.filter((view) => comparisonViews.has(view));
  const photos = matchedViews.flatMap((view) => {
    const latestMetadata = metadataForView(latest, view);
    const comparisonMetadata = metadataForView(comparison, view);
    const comparable = pairComparable(latestMetadata, comparisonMetadata);
    return [
      {
        checkInId: comparison.id,
        date: comparison.date,
        view,
        role: "comparison" as const,
        dataUrl: photoForView(comparison, view)!,
        comparable,
        metadata: comparisonMetadata
      },
      {
        checkInId: latest.id,
        date: latest.date,
        view,
        role: "latest" as const,
        dataUrl: photoForView(latest, view)!,
        comparable,
        metadata: latestMetadata
      }
    ];
  });
  const limitations = [
    ...(matchedViews.length === 0 ? ["The check-ins have no matching front, side or back views."] : []),
    ...(matchedViews.length < Math.max(latestViews.length, viewsForMetric(comparison).length)
      ? ["Mismatched views were excluded rather than compared."]
      : []),
    ...(photos.some((photo) => !photo.comparable)
      ? ["One or more views were marked non-comparable or have different lighting/posture."]
      : [])
  ];

  return {
    mode,
    latestCheckInId: latest.id,
    comparisonCheckInId: comparison.id,
    photos: photos.slice(0, 6),
    matchedViews,
    comparability: selectionRating(mode, photos, matchedViews),
    limitations
  };
}

export function photoFingerprintDescriptors(selection: PhotoComparisonSelection): unknown[] {
  return selection.photos.map((photo) => ({
    checkInId: photo.checkInId,
    date: photo.date,
    view: photo.view,
    role: photo.role,
    comparable: photo.comparable,
    sourceLength: photo.dataUrl.length,
    sourceTail: photo.dataUrl.slice(-32)
  }));
}

export function imagePreparationPlan(
  width: number,
  height: number,
  maxDimension = 768,
  quality = 0.7
): { width: number; height: number; quality: number; mimeType: "image/jpeg" } {
  const largest = Math.max(width, height);
  const scale = largest > maxDimension ? maxDimension / largest : 1;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    quality,
    mimeType: "image/jpeg"
  };
}

export function prepareImageDataUrl(dataUrl: string, maxDimension = 768, quality = 0.7): Promise<string> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || typeof Image === "undefined") {
      reject(new Error("Photo preparation requires a browser."));
      return;
    }
    const image = new Image();
    image.onload = () => {
      const plan = imagePreparationPlan(image.width, image.height, maxDimension, quality);
      const canvas = document.createElement("canvas");
      canvas.width = plan.width;
      canvas.height = plan.height;
      const context = canvas.getContext("2d");
      if (!context) {
        reject(new Error("Photo preparation is unavailable."));
        return;
      }
      context.drawImage(image, 0, 0, plan.width, plan.height);
      resolve(canvas.toDataURL(plan.mimeType, plan.quality));
    };
    image.onerror = () => reject(new Error("The selected progress photo could not be prepared."));
    image.src = dataUrl;
  });
}

export async function prepareCoachPhotos(selection: PhotoComparisonSelection): Promise<PreparedCoachPhoto[]> {
  const prepared = await Promise.all(
    selection.photos.slice(0, 6).map(async (photo) => ({
      dataUrl: await prepareImageDataUrl(photo.dataUrl),
      checkInId: photo.checkInId,
      date: photo.date,
      view: photo.view,
      role: photo.role,
      comparable: photo.comparable
    }))
  );
  return prepared;
}
