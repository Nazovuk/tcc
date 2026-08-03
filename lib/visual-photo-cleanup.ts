import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { ProgressPhotoView } from "@/lib/types";
import { VISUAL_PHOTO_BUCKET } from "@/lib/visual-photo-storage";

/** Removes every object below one opaque user prefix before account deletion. */
export async function deleteUserVisualPhotoObjects(admin: SupabaseClient, userId: string) {
  const paths: string[] = [];
  const walk = async (prefix: string): Promise<void> => {
    const { data, error } = await admin.storage.from(VISUAL_PHOTO_BUCKET).list(prefix, { limit: 1000, offset: 0 });
    if (error) throw error;
    for (const entry of data || []) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.id) paths.push(path);
      else await walk(path);
    }
  };
  await walk(userId);
  for (let index = 0; index < paths.length; index += 100) {
    const { error } = await admin.storage.from(VISUAL_PHOTO_BUCKET).remove(paths.slice(index, index + 100));
    if (error) throw error;
  }
  return paths.length;
}

/** Removes every private object under one owned check-in prefix. Missing files are harmless. */
export async function deleteCheckInVisualPhotoObjects(admin: SupabaseClient, userId: string, checkInId: string, knownPaths: Partial<Record<ProgressPhotoView, string>> = {}) {
  const prefix = `${userId}/${checkInId}`;
  const paths = new Set(Object.values(knownPaths).filter((path): path is string => typeof path === "string" && path.startsWith(`${prefix}/`)));
  let listFailed = false;
  const walk = async (folder: string): Promise<void> => {
    const { data, error } = await admin.storage.from(VISUAL_PHOTO_BUCKET).list(folder, { limit: 1000, offset: 0 });
    if (error) { listFailed = true; return; }
    for (const entry of data || []) {
      const path = `${folder}/${entry.name}`;
      if (entry.id) paths.add(path);
      else await walk(path);
    }
  };
  await walk(prefix);
  let removeFailed = false;
  const items = Array.from(paths);
  for (let index = 0; index < items.length; index += 100) {
    const { error } = await admin.storage.from(VISUAL_PHOTO_BUCKET).remove(items.slice(index, index + 100));
    if (error) removeFailed = true;
  }
  return { removedCount: items.length, cleanupIncomplete: listFailed || removeFailed };
}
