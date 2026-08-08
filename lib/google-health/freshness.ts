export const GOOGLE_HEALTH_FRESH_MS = 15 * 60_000;

export function isGoogleHealthFresh(lastSyncedAt: string | null | undefined, now = Date.now()) {
  if (!lastSyncedAt) return false;
  const syncedAt = Date.parse(lastSyncedAt);
  return Number.isFinite(syncedAt) && now >= syncedAt && now - syncedAt < GOOGLE_HEALTH_FRESH_MS;
}
