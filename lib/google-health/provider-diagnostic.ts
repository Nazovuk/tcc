import { aggregateSleepByEndDate } from "./sync";
import type { GoogleHealthProof } from "./data-proof";

export const PROVIDER_DIAGNOSTIC_START_DATE = "2026-08-18";
export const PROVIDER_DIAGNOSTIC_END_DATE = "2026-08-24";
export const PROVIDER_DIAGNOSTIC_INCIDENT_DATE = "2026-08-24";

type SafeErrorCategory = "permission" | "provider" | "transient" | "unknown";

type DiagnosticMetric = {
  request: "success" | "error";
  providerRecordCount: number | null;
  qualifyingRecordCount: number | null;
  datesWithData: string[];
  normalizedValuePresentForIncidentDate: boolean;
  safeErrorCategory: SafeErrorCategory | null;
};

export type ProviderDiagnosticResult = {
  range: { start: string; end: string; timeZone: string };
  sleep: DiagnosticMetric;
  restingHr: DiagnosticMetric;
  steps: Omit<DiagnosticMetric, "normalizedValuePresentForIncidentDate">;
  weight: Omit<DiagnosticMetric, "normalizedValuePresentForIncidentDate">;
};

type Dataset = {
  status: "success" | "no-data" | "error" | "missing-permissions";
  data: unknown[];
  error?: { status?: string | null };
  requests: Array<{ status: number; resultCount: number }>;
};

function providerRecordCount(dataset: Dataset) {
  return dataset.requests.length ? dataset.requests.reduce((total, request) => total + request.resultCount, 0) : 0;
}

function safeErrorCategory(dataset: Dataset): SafeErrorCategory | null {
  if (dataset.status === "missing-permissions") return "permission";
  if (dataset.status !== "error") return null;
  const status = dataset.requests.at(-1)?.status || null;
  if (status === 401 || status === 403 || /permission|unauth/i.test(dataset.error?.status || "")) return "permission";
  if (status === 429 || (status !== null && status >= 500)) return "transient";
  if (status !== null && status >= 400) return "provider";
  return "unknown";
}

function requestState(dataset: Dataset) {
  return {
    providerRecordCount: providerRecordCount(dataset),
    request: dataset.status === "error" || dataset.status === "missing-permissions" ? "error" as const : "success" as const,
    safeErrorCategory: safeErrorCategory(dataset)
  };
}

function localDate(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", { day: "2-digit", month: "2-digit", timeZone, year: "numeric" }).format(new Date(value));
}

function inRange(value: string) {
  return value >= PROVIDER_DIAGNOSTIC_START_DATE && value <= PROVIDER_DIAGNOSTIC_END_DATE;
}

function uniqueSorted(values: string[]) {
  return Array.from(new Set(values)).sort();
}

function summarizeSleep(dataset: Dataset, timeZone: string): DiagnosticMetric {
  const state = requestState(dataset);
  const sleep = dataset.data as Array<{ startTime?: string; endTime?: string }>;
  const dates = sleep.flatMap((session) => session.endTime ? [localDate(session.endTime, timeZone)] : []).filter(inRange);
  const normalized = aggregateSleepByEndDate(sleep as Parameters<typeof aggregateSleepByEndDate>[0], timeZone);
  const normalizedDates = uniqueSorted(Array.from(normalized.keys()).filter(inRange));
  return {
    ...state,
    datesWithData: normalizedDates,
    normalizedValuePresentForIncidentDate: normalized.has(PROVIDER_DIAGNOSTIC_INCIDENT_DATE),
    qualifyingRecordCount: dates.length
  };
}

function summarizeRestingHr(dataset: Dataset): DiagnosticMetric {
  const state = requestState(dataset);
  const data = dataset.data as Array<{ date?: string; beatsPerMinute?: number | null }>;
  const qualifying = data.filter((entry) => Boolean(entry.date && inRange(entry.date) && entry.beatsPerMinute !== null && entry.beatsPerMinute !== undefined));
  const dates = uniqueSorted(qualifying.flatMap((entry) => entry.date ? [entry.date] : []));
  return {
    ...state,
    datesWithData: dates,
    normalizedValuePresentForIncidentDate: dates.includes(PROVIDER_DIAGNOSTIC_INCIDENT_DATE),
    qualifyingRecordCount: qualifying.length
  };
}

function summarizeSteps(dataset: Dataset): Omit<DiagnosticMetric, "normalizedValuePresentForIncidentDate"> {
  const state = requestState(dataset);
  const data = dataset.data as Array<{ date?: string; steps?: number | null }>;
  const qualifying = data.filter((entry) => Boolean(entry.date && inRange(entry.date) && entry.steps !== null && entry.steps !== undefined));
  return { ...state, datesWithData: uniqueSorted(qualifying.flatMap((entry) => entry.date ? [entry.date] : [])), qualifyingRecordCount: qualifying.length };
}

function summarizeWeight(dataset: Dataset): Omit<DiagnosticMetric, "normalizedValuePresentForIncidentDate"> {
  const state = requestState(dataset);
  const data = dataset.data as Array<{ localDate?: string; weightKg?: number | null }>;
  const qualifying = data.filter((entry) => Boolean(entry.localDate && inRange(entry.localDate) && entry.weightKg !== null && entry.weightKg !== undefined));
  return { ...state, datesWithData: uniqueSorted(qualifying.flatMap((entry) => entry.localDate ? [entry.localDate] : [])), qualifyingRecordCount: qualifying.length };
}

export function summarizeGoogleHealthProviderProof(proof: GoogleHealthProof): ProviderDiagnosticResult {
  return {
    range: { end: PROVIDER_DIAGNOSTIC_END_DATE, start: PROVIDER_DIAGNOSTIC_START_DATE, timeZone: proof.query.timeZone },
    restingHr: summarizeRestingHr(proof.restingHeartRate as Dataset),
    sleep: summarizeSleep(proof.sleep as Dataset, proof.query.timeZone),
    steps: summarizeSteps(proof.steps as Dataset),
    weight: summarizeWeight(proof.weight as Dataset)
  };
}
