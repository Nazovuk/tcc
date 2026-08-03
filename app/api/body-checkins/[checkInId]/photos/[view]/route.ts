import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { normalizeVisualPhotos } from "@/lib/visual-progress";
import {
  isVisualPhotoMimeType,
  isVisualPhotoView,
  SIGNED_PHOTO_URL_SECONDS,
  validateVisualPhotoUpload,
  visualPhotoPath,
  VISUAL_PHOTO_BUCKET
} from "@/lib/visual-photo-storage";
import type { ProgressPhotoView, VisualCheckInPhoto } from "@/lib/types";

type RouteContext = { params: Promise<{ checkInId: string; view: string }> };
type CreateCheckInInput = { date?: string; bodyWeightKg?: string; waistCm?: string };

function safeError(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status, headers: { "cache-control": "no-store" } });
}

function stageLog(requestId: string, stage: string, fields: Record<string, unknown>) {
  console.info("[tcc-body-checkin]", { requestId, stage, ...fields });
}

async function ownedCheckIn(context: RouteContext, requestId: string, createInput?: CreateCheckInInput) {
  const params = await context.params;
  if (!isVisualPhotoView(params.view) || !/^[A-Za-z0-9_-]{1,128}$/.test(params.checkInId)) {
    stageLog(requestId, "client-validation", { success: false, userPresent: false, view: params.view, errorCategory: "invalid-request" });
    return { error: safeError("invalid-request", "That photo request is not valid.", 400) };
  }
  const auth = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await auth.auth.getUser();
  if (authError || !user) {
    stageLog(requestId, "ownership-verification", { success: false, userPresent: false, checkInId: params.checkInId, view: params.view, errorCategory: "not-authenticated" });
    return { error: safeError("not-authenticated", "Sign in to manage private progress photos.", 401) };
  }
  const admin = createSupabaseAdminClient();
  stageLog(requestId, "ownership-verification", { success: true, userPresent: true, checkInId: params.checkInId, view: params.view });
  const { data, error } = await admin.from("body_measurements").select("client_id, local_date, photo_metadata").eq("user_id", user.id).eq("client_id", params.checkInId).maybeSingle();
  if (error) {
    stageLog(requestId, "checkin-verification", { success: false, userPresent: true, checkInId: params.checkInId, view: params.view, errorCategory: "database-lookup", databaseCode: (error as { code?: string }).code || "unknown" });
    return { error: safeError("check-in-lookup-failed", "The check-in could not be verified. Please try again.", 500) };
  }
  stageLog(requestId, "checkin-verification", { success: Boolean(data), userPresent: true, checkInId: params.checkInId, view: params.view, errorCategory: data ? undefined : "not-found" });
  if (!data && createInput) {
    const date = createInput.date || "";
    const bodyWeightKg = Number(createInput.bodyWeightKg);
    const waistCm = Number(createInput.waistCm);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(bodyWeightKg) || bodyWeightKg <= 0 || !Number.isFinite(waistCm) || waistCm <= 0) {
      stageLog(requestId, "checkin-payload", { success: false, userPresent: true, checkInId: params.checkInId, view: params.view, errorCategory: "invalid-measurement" });
      return { error: safeError("invalid-check-in", "The measurement must be saved with the photo.", 400) };
    }
    const created = await admin.from("body_measurements").insert({
      id: params.checkInId,
      user_id: user.id,
      client_id: params.checkInId,
      source: "manual_tcc",
      measured_at: `${date}T12:00:00.000Z`,
      local_date: date,
      timezone: "UTC",
      weight_kg: bodyWeightKg,
      waist_cm: waistCm,
      photo_metadata: null
    }).select("client_id, local_date, photo_metadata").maybeSingle();
    if (created.error || !created.data) {
      stageLog(requestId, "checkin-write", { success: false, userPresent: true, checkInId: params.checkInId, view: params.view, databaseCode: (created.error as { code?: string } | null)?.code || "unknown", errorCategory: "database-write" });
      return { error: safeError("check-in-create-failed", "The check-in could not be prepared for private photo storage.", 500) };
    }
    stageLog(requestId, "checkin-write", { success: true, userPresent: true, checkInId: params.checkInId, view: params.view });
    return { admin, user, data: created.data, view: params.view as ProgressPhotoView, createdCheckIn: true };
  }
  if (!data) return { error: safeError("check-in-not-owned", "That check-in is not available for this account.", 404) };
  return { admin, user, data, view: params.view as ProgressPhotoView, createdCheckIn: false };
}

function visualPhotosFromMetadata(value: unknown, checkInId: string, date: string) {
  return normalizeVisualPhotos(value && typeof value === "object" && "visualPhotos" in value ? (value as { visualPhotos?: unknown }).visualPhotos : undefined, checkInId, date) || {};
}

export async function POST(request: NextRequest, context: RouteContext) {
  const requestId = request.headers.get("x-request-id") || randomUUID();
  const startedAt = Date.now();
  const form = await request.formData().catch(() => null);
  stageLog(requestId, "checkin-payload", { success: Boolean(form), userPresent: false, durationMs: Date.now() - startedAt, errorCategory: form ? undefined : "invalid-form" });
  const owner = await ownedCheckIn(context, requestId, {
    date: typeof form?.get("date") === "string" ? form.get("date") as string : undefined,
    bodyWeightKg: typeof form?.get("bodyWeightKg") === "string" ? form.get("bodyWeightKg") as string : undefined,
    waistCm: typeof form?.get("waistCm") === "string" ? form.get("waistCm") as string : undefined
  });
  if ("error" in owner) return owner.error;
  const discardCreatedCheckIn = async () => {
    if (owner.createdCheckIn) await owner.admin.from("body_measurements").delete().eq("user_id", owner.user.id).eq("client_id", owner.data.client_id);
  };
  const file = form?.get("file");
  if (!(file instanceof File)) { await discardCreatedCheckIn(); stageLog(requestId, "photo-upload", { success: false, userPresent: true, checkInId: owner.data.client_id, view: owner.view, storagePathCategory: "user-checkin-view", errorCategory: "file-required" }); return safeError("file-required", "Choose a photo before uploading.", 400); }
  const mimeType = file.type;
  if (!isVisualPhotoMimeType(mimeType)) { await discardCreatedCheckIn(); stageLog(requestId, "photo-upload", { success: false, userPresent: true, checkInId: owner.data.client_id, view: owner.view, storagePathCategory: "user-checkin-view", errorCategory: "invalid-mime" }); return safeError("invalid-mime", "Only JPEG, PNG, and WebP photos are supported.", 415); }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const validation = validateVisualPhotoUpload({ view: owner.view, mimeType, size: file.size, bytes });
  if (!validation.ok) { await discardCreatedCheckIn(); stageLog(requestId, "photo-upload", { success: false, userPresent: true, checkInId: owner.data.client_id, view: owner.view, storagePathCategory: "user-checkin-view", errorCategory: validation.code }); return safeError(validation.code, validation.message, 400); }
  const path = visualPhotoPath(owner.user.id, owner.data.client_id, owner.view);
  const { error: uploadError } = await owner.admin.storage.from(VISUAL_PHOTO_BUCKET).upload(path, bytes, { contentType: mimeType, upsert: false });
  if (uploadError) { await discardCreatedCheckIn(); stageLog(requestId, "photo-upload", { success: false, userPresent: true, checkInId: owner.data.client_id, view: owner.view, storagePathCategory: "user-checkin-view", storageCode: (uploadError as { statusCode?: string }).statusCode || "unknown", errorCategory: "storage-upload" }); return safeError("upload-failed", "The photo could not be stored privately.", 500); }
  stageLog(requestId, "photo-upload", { success: true, userPresent: true, checkInId: owner.data.client_id, view: owner.view, storagePathCategory: "user-checkin-view" });

  const previous = visualPhotosFromMetadata(owner.data.photo_metadata, owner.data.client_id, owner.data.local_date);
  const metadata: VisualCheckInPhoto = {
    view: owner.view,
    storagePath: path,
    capturedAt: new Date().toISOString(),
    width: validation.dimensions.width,
    height: validation.dimensions.height,
    fileSizeBytes: file.size,
    mimeType,
    pose: "unknown",
    lighting: "unknown",
    cameraHeight: "unknown",
    distance: "unknown",
    framing: "unknown"
  };
  const nextPhotoMetadata = { ...(owner.data.photo_metadata && typeof owner.data.photo_metadata === "object" ? owner.data.photo_metadata : {}), visualPhotos: { ...previous, [owner.view]: metadata } };
  const { error: updateError } = await owner.admin.from("body_measurements").update({ photo_metadata: nextPhotoMetadata }).eq("user_id", owner.user.id).eq("client_id", owner.data.client_id);
  if (updateError) {
    await owner.admin.storage.from(VISUAL_PHOTO_BUCKET).remove([path]);
    if (owner.createdCheckIn) await owner.admin.from("body_measurements").delete().eq("user_id", owner.user.id).eq("client_id", owner.data.client_id);
    stageLog(requestId, "photo-metadata", { success: false, userPresent: true, checkInId: owner.data.client_id, view: owner.view, databaseCode: (updateError as { code?: string }).code || "unknown", errorCategory: "database-update" });
    return safeError("metadata-update-failed", "The photo could not be attached to the check-in.", 500);
  }
  stageLog(requestId, "photo-metadata", { success: true, userPresent: true, checkInId: owner.data.client_id, view: owner.view, storagePathCategory: "user-checkin-view" });
  const replacedPhoto = previous[owner.view];
  if (replacedPhoto?.storagePath) await owner.admin.storage.from(VISUAL_PHOTO_BUCKET).remove([replacedPhoto.storagePath]);
  stageLog(requestId, "checkin-verification", { success: true, userPresent: true, checkInId: owner.data.client_id, view: owner.view, durationMs: Date.now() - startedAt });
  return NextResponse.json({ photo: metadata, createdCheckIn: owner.createdCheckIn }, { headers: { "cache-control": "no-store" } });
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const owner = await ownedCheckIn(context, randomUUID());
  if ("error" in owner) return owner.error;
  const photos = visualPhotosFromMetadata(owner.data.photo_metadata, owner.data.client_id, owner.data.local_date);
  const photo = photos[owner.view];
  if (!photo) return safeError("photo-not-found", "No photo is stored for this view.", 404);
  const { data, error } = await owner.admin.storage.from(VISUAL_PHOTO_BUCKET).createSignedUrl(photo.storagePath, SIGNED_PHOTO_URL_SECONDS);
  if (error || !data?.signedUrl) return safeError("signed-url-failed", "The private photo could not be opened.", 500);
  return NextResponse.json({ photo, signedUrl: data.signedUrl, expiresInSeconds: SIGNED_PHOTO_URL_SECONDS }, { headers: { "cache-control": "no-store" } });
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const owner = await ownedCheckIn(context, randomUUID());
  if ("error" in owner) return owner.error;
  const photos = visualPhotosFromMetadata(owner.data.photo_metadata, owner.data.client_id, owner.data.local_date);
  const photo = photos[owner.view];
  const nextPhotos = { ...photos };
  delete nextPhotos[owner.view];
  if (photo?.storagePath) {
    const { error } = await owner.admin.storage.from(VISUAL_PHOTO_BUCKET).remove([photo.storagePath]);
    if (error) return safeError("delete-failed", "The private photo could not be removed.", 500);
  }
  const nextMetadata = { ...(owner.data.photo_metadata && typeof owner.data.photo_metadata === "object" ? owner.data.photo_metadata : {}), visualPhotos: Object.keys(nextPhotos).length ? nextPhotos : undefined };
  const { error } = await owner.admin.from("body_measurements").update({ photo_metadata: nextMetadata }).eq("user_id", owner.user.id).eq("client_id", owner.data.client_id);
  if (error) return safeError("metadata-delete-failed", "The photo reference could not be removed.", 500);
  if (request.nextUrl.searchParams.get("cleanupCheckIn") === "1" && Object.keys(nextPhotos).length === 0) {
    await owner.admin.from("body_measurements").delete().eq("user_id", owner.user.id).eq("client_id", owner.data.client_id);
  }
  return NextResponse.json({ deleted: Boolean(photo) }, { headers: { "cache-control": "no-store" } });
}
