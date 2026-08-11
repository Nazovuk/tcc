export type BodyAnalyticsRange = "30d" | "90d" | "6m" | "1y" | "all";

export type DatedBodyAnalyticsPoint = { date: string; value: number };

export const BODY_ANALYTICS_RANGES: ReadonlyArray<{ id: BodyAnalyticsRange; label: string }> = [
  { id: "30d", label: "30 Days" },
  { id: "90d", label: "90 Days" },
  { id: "6m", label: "6 Months" },
  { id: "1y", label: "1 Year" },
  { id: "all", label: "All" }
];

export const GOOGLE_HEALTH_BODY_ANALYTICS_MAX_DAYS = 366;

function validDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T12:00:00Z`));
}

function shiftDate(value: string, transform: (date: Date) => void) {
  const date = new Date(`${value}T12:00:00Z`);
  transform(date);
  return date.toISOString().slice(0, 10);
}

/** Inclusive rolling calendar boundaries ending on the selected local date. */
export function bodyAnalyticsRangeStart(range: BodyAnalyticsRange, endDate: string): string | undefined {
  if (!validDate(endDate) || range === "all") return undefined;
  if (range === "30d") return shiftDate(endDate, (date) => date.setUTCDate(date.getUTCDate() - 29));
  if (range === "90d") return shiftDate(endDate, (date) => date.setUTCDate(date.getUTCDate() - 89));
  if (range === "6m") return shiftDate(endDate, (date) => date.setUTCMonth(date.getUTCMonth() - 6));
  return shiftDate(endDate, (date) => date.setUTCFullYear(date.getUTCFullYear() - 1));
}

export function filterBodyAnalyticsRange<T extends { date: string }>(points: readonly T[], range: BodyAnalyticsRange, endDate: string): T[] {
  const startDate = bodyAnalyticsRangeStart(range, endDate);
  return points.filter((point) => point.date <= endDate && (!startDate || point.date >= startDate));
}

/**
 * Body's All range retains all already-stored observations. Provider retrieval is
 * deliberately capped to one year so selecting All never creates an unbounded
 * Google Health request.
 */
export function googleHealthBodyAnalyticsCoverage(range: BodyAnalyticsRange, endDate: string) {
  const requestedStart = bodyAnalyticsRangeStart(range, endDate);
  const minimumStart = shiftDate(endDate, (date) => date.setUTCDate(date.getUTCDate() - (GOOGLE_HEALTH_BODY_ANALYTICS_MAX_DAYS - 1)));
  return { from: requestedStart && requestedStart > minimumStart ? requestedStart : minimumStart, to: endDate };
}

/** Uses only the first and last valid points currently visible in the selected range. */
export function averageWeeklyBodyChange(points: readonly DatedBodyAnalyticsPoint[]): number | undefined {
  if (points.length < 2) return undefined;
  const ordered = [...points].sort((left, right) => left.date.localeCompare(right.date));
  const first = ordered[0];
  const last = ordered.at(-1)!;
  const elapsedDays = (Date.parse(`${last.date}T12:00:00Z`) - Date.parse(`${first.date}T12:00:00Z`)) / 86_400_000;
  if (!Number.isFinite(elapsedDays) || elapsedDays <= 0) return undefined;
  return Number((((last.value - first.value) / elapsedDays) * 7).toFixed(2));
}

export function targetDistanceLabel(current: number | undefined, target: number | undefined, unit: string): string | undefined {
  if (!Number.isFinite(current) || !Number.isFinite(target)) return undefined;
  const difference = Number((current! - target!).toFixed(1));
  if (Math.abs(difference) < 0.05) return "At target";
  return `${Math.abs(difference).toFixed(1)} ${unit} ${difference > 0 ? "above" : "below"} target`;
}
