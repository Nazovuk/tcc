import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { storedVisualPhotos } from "@/lib/private-checkin-photos";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { deleteCheckInVisualPhotoObjects } from "@/lib/visual-photo-cleanup";

type RouteContext = { params: Promise<{ checkInId: string }> };

function response(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });
}

function logDelete(requestId: string, stage: string, fields: Record<string, unknown> = {}) {
  const { success, status, errorCategory, databaseCode, cleanupIncomplete, removedCount } = fields;
  console.info("[tcc-body-checkin-delete]", { requestId, stage, success, status, errorCategory, databaseCode, cleanupIncomplete, removedCount });
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const requestId = request.headers.get("x-request-id") || randomUUID();
  const { checkInId } = await context.params;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(checkInId)) {
    logDelete(requestId, "request-validation", { success: false, status: 400, errorCategory: "invalid-request" });
    return response({ error: { code: "invalid-request", message: "The check-in could not be deleted. Please try again." } }, 400);
  }

  const auth = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await auth.auth.getUser();
  if (authError || !user) {
    logDelete(requestId, "authentication", { success: false, status: 401, errorCategory: "not-authenticated" });
    return response({ error: { code: "not-authenticated", message: "Your session expired. Sign in again and retry." } }, 401);
  }

  const admin = createSupabaseAdminClient();
  const { data: checkIn, error: lookupError } = await admin
    .from("body_measurements")
    .select("client_id, local_date, photo_metadata, visual_photos")
    .eq("user_id", user.id)
    .eq("client_id", checkInId)
    .maybeSingle();
  if (lookupError) {
    logDelete(requestId, "ownership-check", { success: false, status: 500, errorCategory: "database-lookup", databaseCode: lookupError.code || "unknown" });
    return response({ error: { code: "delete-lookup-failed", message: "The check-in could not be deleted. Please try again." } }, 500);
  }

  if (!checkIn) {
    const { data: foreignRows, error: foreignLookupError } = await admin
      .from("body_measurements")
      .select("client_id")
      .eq("client_id", checkInId)
      .neq("user_id", user.id)
      .limit(1);
    if (foreignLookupError) {
      logDelete(requestId, "ownership-check", { success: false, status: 500, errorCategory: "database-lookup", databaseCode: foreignLookupError.code || "unknown" });
      return response({ error: { code: "delete-lookup-failed", message: "The check-in could not be deleted. Please try again." } }, 500);
    }
    if (foreignRows?.length) {
      logDelete(requestId, "ownership-check", { success: false, status: 404, errorCategory: "not-found" });
      return response({ error: { code: "not-found", message: "The check-in is not available." } }, 404);
    }
    logDelete(requestId, "idempotent-result", { success: true, status: 200 });
    return response({ deleted: false, alreadyAbsent: true, cleanupIncomplete: false });
  }

  logDelete(requestId, "ownership-check", { success: true, status: 200 });
  const photos = storedVisualPhotos(checkIn, checkIn.client_id, checkIn.local_date);
  const knownPaths = Object.fromEntries(Object.entries(photos).map(([view, photo]) => [view, photo.storagePath]));
  let cleanup = { removedCount: 0, cleanupIncomplete: false };
  try {
    cleanup = await deleteCheckInVisualPhotoObjects(admin, user.id, checkIn.client_id, knownPaths);
  } catch {
    cleanup = { removedCount: 0, cleanupIncomplete: true };
  }
  logDelete(requestId, "private-photo-cleanup", { success: !cleanup.cleanupIncomplete, status: 200, cleanupIncomplete: cleanup.cleanupIncomplete, removedCount: cleanup.removedCount });

  const { error: metadataError } = await admin
    .from("body_measurements")
    .update({ photo_metadata: null, visual_photos: null })
    .eq("user_id", user.id)
    .eq("client_id", checkIn.client_id);
  if (metadataError) {
    logDelete(requestId, "metadata-clear", { success: false, status: 500, errorCategory: "database-update", databaseCode: metadataError.code || "unknown" });
    return response({ error: { code: "metadata-delete-failed", message: "The check-in could not be deleted. Please try again." } }, 500);
  }
  logDelete(requestId, "metadata-clear", { success: true, status: 200 });

  const { data: deletedRows, error: deleteError } = await admin
    .from("body_measurements")
    .delete()
    .eq("user_id", user.id)
    .eq("client_id", checkIn.client_id)
    .select("client_id");
  if (deleteError) {
    logDelete(requestId, "checkin-delete", { success: false, status: 500, errorCategory: "database-delete", databaseCode: deleteError.code || "unknown" });
    return response({ error: { code: "check-in-delete-failed", message: "The check-in could not be deleted. Please try again." } }, 500);
  }
  logDelete(requestId, "checkin-delete", { success: true, status: 200, cleanupIncomplete: cleanup.cleanupIncomplete });
  return response({ deleted: Boolean(deletedRows?.length), alreadyAbsent: !deletedRows?.length, cleanupIncomplete: cleanup.cleanupIncomplete });
}
