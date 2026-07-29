import { BodyMetric } from "@/lib/types";

export type TransformationSummary =
  | { state: "insufficient"; message: string }
  | { state: "above" | "inside" | "below"; baseline: number; current: number; change: number; progressPercent: number; remainingCm: number; trend: "down" | "up" | "flat" };

export function transformationSummary(metrics: BodyMetric[], goalMin: number, goalMax: number): TransformationSummary {
  const ordered = [...metrics].filter((metric) => Number.isFinite(metric.waistCm)).sort((a, b) => a.date.localeCompare(b.date));
  if (!ordered.length) return { state: "insufficient", message: "Add a waist measurement to begin the transformation summary." };
  const baseline = ordered[0];
  const current = ordered.at(-1)!;
  if (ordered.length < 2) return { state: "insufficient", message: "Add one more waist measurement to calculate change and trend." };
  const change = Number((current.waistCm - baseline.waistCm).toFixed(1));
  const goalDistance = baseline.waistCm - goalMax;
  const state = current.waistCm > goalMax ? "above" : current.waistCm < goalMin ? "below" : "inside";
  const remainingCm = state === "above" ? Number((current.waistCm - goalMax).toFixed(1)) : 0;
  const progressPercent = goalDistance > 0 ? Math.max(0, Math.min(100, Math.round(((baseline.waistCm - current.waistCm) / goalDistance) * 100))) : state === "inside" || state === "below" ? 100 : 0;
  return { state, baseline: baseline.waistCm, current: current.waistCm, change, progressPercent, remainingCm, trend: change < 0 ? "down" : change > 0 ? "up" : "flat" };
}
