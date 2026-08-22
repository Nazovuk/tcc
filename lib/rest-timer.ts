export type RestTimerState = {
  exerciseId: string;
  startedAt: number;
  durationSeconds: number;
};

export function normalizeRestDuration(value: unknown): number | undefined {
  const seconds = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(seconds) || seconds <= 0) return undefined;
  const normalized = Math.round(seconds);
  return normalized > 0 ? normalized : undefined;
}

export function remainingRestSeconds(timer: RestTimerState, now: number): number {
  const elapsedSeconds = Math.max(0, now - timer.startedAt) / 1000;
  return Math.max(0, Math.ceil(timer.durationSeconds - elapsedSeconds));
}

export function isRestTimerComplete(timer: RestTimerState, now: number): boolean {
  return remainingRestSeconds(timer, now) === 0;
}

export function formatRestDuration(seconds: number): string {
  const normalized = normalizeRestDuration(seconds);
  if (!normalized) return "0 sec";
  if (normalized < 120) return `${normalized} sec`;
  const minutes = Math.floor(normalized / 60);
  const remainder = normalized % 60;
  return remainder ? `${minutes} min ${remainder} sec` : `${minutes} min`;
}

export function formatRestCountdown(seconds: number): string {
  const remaining = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(remaining / 60);
  const secs = remaining % 60;
  return `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
