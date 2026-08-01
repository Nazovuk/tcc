import type { BodyGoal } from "@/lib/types";
import type { BodyWeightObservation } from "@/lib/body-weight";

export type BodyGoalProgress = { status: "progress" | "complete" | "insufficient"; currentKg: number | null; targetKg: number | null; baselineKg: number | null; percent: number | null; change7dKg: number | null; change30dKg: number | null; remainingKg: number | null; latestDate: string | null };

function valid(value: number | null | undefined): value is number { return typeof value === "number" && Number.isFinite(value) && value > 0; }
function priorTo(observations: BodyWeightObservation[], date: string) { return [...observations].reverse().find((item) => item.date <= date); }

export function calculateBodyGoalProgress(observations: BodyWeightObservation[], goal?: BodyGoal): BodyGoalProgress {
  const ordered = [...observations].sort((a, b) => a.date.localeCompare(b.date));
  const current = ordered.at(-1); const target = goal?.targetWeightKg ?? null; const baseline = ordered.find((item) => item.source === "initial-assessment") || ordered[0];
  const change = (days: number) => { if (!current) return null; const date = new Date(`${current.date}T12:00:00Z`); date.setUTCDate(date.getUTCDate() - days); const prior = priorTo(ordered, date.toISOString().slice(0, 10)); return prior && current.date >= date.toISOString().slice(0, 10) ? Number((current.weightKg - prior.weightKg).toFixed(1)) : null; };
  if (!current || !valid(target) || !baseline || target === baseline.weightKg) return { status: "insufficient", currentKg: current?.weightKg ?? null, targetKg: target, baselineKg: baseline?.weightKg ?? null, percent: null, change7dKg: change(7), change30dKg: change(30), remainingKg: current && valid(target) ? Number((target - current.weightKg).toFixed(1)) : null, latestDate: current?.date || null };
  const percent = Math.max(0, Math.min(100, Number((((current.weightKg - baseline.weightKg) / (target - baseline.weightKg)) * 100).toFixed(1))));
  return { status: Math.abs(current.weightKg - target) <= 0.1 ? "complete" : "progress", currentKg: current.weightKg, targetKg: target, baselineKg: baseline.weightKg, percent, change7dKg: change(7), change30dKg: change(30), remainingKg: Number((target - current.weightKg).toFixed(1)), latestDate: current.date };
}
