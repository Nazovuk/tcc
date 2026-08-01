import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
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
