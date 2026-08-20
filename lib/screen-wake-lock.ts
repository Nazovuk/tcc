export type WakeLockSentinelLike = { release: () => Promise<void> };
export type WakeLockDocument = { hidden: boolean; addEventListener: (type: "visibilitychange", listener: () => void) => void; removeEventListener: (type: "visibilitychange", listener: () => void) => void };
export type WakeLockNavigator = { wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> } };

export function startScreenWakeLock(wakeNavigator: WakeLockNavigator, documentRef: WakeLockDocument, enabled: boolean): () => void {
  if (!enabled || !wakeNavigator.wakeLock) return () => undefined;
  let sentinel: WakeLockSentinelLike | undefined;
  let cancelled = false;
  let acquiring = false;
  const acquire = async () => {
    if (documentRef.hidden || cancelled || sentinel || acquiring) return;
    acquiring = true;
    try {
      const requested = await wakeNavigator.wakeLock?.request("screen");
      if (!requested) return;
      if (cancelled || documentRef.hidden) void requested.release().catch(() => undefined);
      else sentinel = requested;
    } catch {
      sentinel = undefined;
    } finally {
      acquiring = false;
    }
  };
  const release = () => {
    const current = sentinel;
    sentinel = undefined;
    if (current) void current.release().catch(() => undefined);
  };
  const onVisibilityChange = () => { if (documentRef.hidden) release(); else void acquire(); };
  documentRef.addEventListener("visibilitychange", onVisibilityChange);
  void acquire();
  return () => { cancelled = true; documentRef.removeEventListener("visibilitychange", onVisibilityChange); release(); };
}
