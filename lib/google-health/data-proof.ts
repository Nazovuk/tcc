import {
  GOOGLE_HEALTH_IDENTITY_ENDPOINT,
  GOOGLE_HEALTH_PROOF_SCOPES,
  type GoogleHealthHttpResult
} from "./client";

const GOOGLE_HEALTH_BASE_URL = "https://health.googleapis.com/v4/users/me";
const MAX_PROOF_PAGES = 10;

export type StepsDay = { date: string; steps: number | null };
export type SleepStageType = "AWAKE" | "LIGHT" | "DEEP" | "REM" | "ASLEEP" | "RESTLESS";
export type SleepStage = { startTime: string; endTime: string; type: SleepStageType };
export type SleepSession = { startTime: string; endTime: string; durationMinutes: number | null; stagesAvailable: boolean; stages: SleepStage[] };
export type RestingHeartRateDay = { date: string; beatsPerMinute: number | null; calculationMethod?: string | null };
export type GoogleHealthWeightSample = { measuredAt: string; localDate: string; weightKg: number; sourceLabel: string | null; sourceRecordKey: string | null };
type DatasetStatus = "success" | "no-data" | "error" | "missing-permissions";
type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

type GoogleError = { code: number | null; message: string | null; status: string | null };
type RequestMeta = { endpoint: string; status: number; durationMs: number; resultCount: number; page: number };
type DatasetResult<T> = {
  status: DatasetStatus;
  data: T[];
  error?: GoogleError;
  missing?: string[];
  requests: RequestMeta[];
  pagination: { complete: boolean; pages: number };
};

type GoogleSettings = { timeZone?: unknown };
type GoogleDataPoint = {
  dailyRestingHeartRate?: { beatsPerMinute?: unknown; date?: { day?: unknown; month?: unknown; year?: unknown }; dailyRestingHeartRateMetadata?: { calculationMethod?: unknown } };
  sleep?: { interval?: { startTime?: unknown; endTime?: unknown }; stages?: unknown[]; summary?: { minutesAsleep?: unknown; minutesAwake?: unknown } };
  weight?: { sampleTime?: { physicalTime?: unknown; civilTime?: unknown }; weightGrams?: unknown };
  name?: unknown;
  dataSource?: { application?: { name?: unknown }; platform?: unknown };
};
type RollupPoint = { startTime?: unknown; steps?: { countSum?: unknown } };
type ListResponse = { dataPoints?: GoogleDataPoint[]; nextPageToken?: unknown };
type RollupResponse = { rollupDataPoints?: RollupPoint[]; nextPageToken?: unknown };

export type GoogleHealthProof = {
  identity: { status: DatasetStatus; httpStatus: number; error?: GoogleError };
  query: {
    endTime: string;
    proofCookieInvalidated: true;
    startTime: string;
    timeZone: string;
    timeZoneSource: "google-settings" | "utc-fallback";
  };
  permissions: {
    requested: readonly string[];
    granted: string[];
    missing: string[];
  };
  steps: DatasetResult<StepsDay>;
  sleep: DatasetResult<SleepSession>;
  restingHeartRate: DatasetResult<RestingHeartRateDay>;
  weight: DatasetResult<GoogleHealthWeightSample>;
};

export type GoogleHealthWeightHistory = {
  query: Pick<GoogleHealthProof["query"], "endTime" | "startTime" | "timeZone" | "timeZoneSource">;
  weight: DatasetResult<GoogleHealthWeightSample>;
};

function sanitizeText(value: unknown) {
  if (typeof value !== "string") return null;
  return value.replace(/[A-Za-z0-9_-]{24,}/g, "[redacted]").replace(/\s+/g, " ").trim().slice(0, 500) || null;
}

function opaqueSourceRecordKey(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
  return `ghw-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

function finiteNumber(value: unknown) {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

const SLEEP_STAGE_TYPES = new Set<SleepStageType>(["AWAKE", "LIGHT", "DEEP", "REM", "ASLEEP", "RESTLESS"]);

function parseSleepStages(stages: unknown[] | undefined): SleepStage[] {
  if (!Array.isArray(stages)) return [];
  return stages.flatMap((stage) => {
    if (!stage || typeof stage !== "object") return [];
    const value = stage as { startTime?: unknown; endTime?: unknown; type?: unknown };
    const startTime = typeof value.startTime === "string" ? value.startTime : null;
    const endTime = typeof value.endTime === "string" ? value.endTime : null;
    const type = typeof value.type === "string" && SLEEP_STAGE_TYPES.has(value.type as SleepStageType) ? value.type as SleepStageType : null;
    if (!startTime || !endTime || !type || !Number.isFinite(Date.parse(startTime)) || !Number.isFinite(Date.parse(endTime)) || Date.parse(endTime) <= Date.parse(startTime)) return [];
    return [{ startTime, endTime, type }];
  });
}

function parseGoogleError(body: string): GoogleError {
  try {
    const parsed: unknown = JSON.parse(body);
    const error = parsed && typeof parsed === "object" && "error" in parsed ? (parsed as { error?: unknown }).error : null;
    if (!error || typeof error !== "object") return { code: null, message: sanitizeText(body), status: null };
    const value = error as { code?: unknown; message?: unknown; status?: unknown };
    return { code: finiteNumber(value.code), message: sanitizeText(value.message), status: sanitizeText(value.status) };
  } catch {
    return { code: null, message: sanitizeText(body), status: null };
  }
}

function parseJson<T>(body: string): T | null {
  try {
    const value: unknown = JSON.parse(body);
    return value && typeof value === "object" ? value as T : null;
  } catch {
    return null;
  }
}

async function googleRequest(accessToken: string, url: string, init: RequestInit, fetcher: FetchLike): Promise<GoogleHealthHttpResult> {
  const startedAt = Date.now();
  const response = await fetcher(url, {
    ...init,
    cache: "no-store",
    headers: { accept: "application/json", authorization: `Bearer ${accessToken}`, ...init.headers }
  });
  return { body: await response.text(), contentType: response.headers.get("content-type") || "application/json", durationMs: Date.now() - startedAt, status: response.status };
}

function dateParts(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-CA", { day: "2-digit", month: "2-digit", timeZone, year: "numeric" });
  const parts = Object.fromEntries(formatter.formatToParts(date).filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  return { day: Number(parts.day), month: Number(parts.month), year: Number(parts.year) };
}

function dateString(parts: { year: number; month: number; day: number }) {
  return `${parts.year.toString().padStart(4, "0")}-${parts.month.toString().padStart(2, "0")}-${parts.day.toString().padStart(2, "0")}`;
}

function addCalendarDays(parts: { year: number; month: number; day: number }, days: number) {
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return { day: date.getUTCDate(), month: date.getUTCMonth() + 1, year: date.getUTCFullYear() };
}

function offsetMinutes(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" });
  const value = formatter.formatToParts(date).find((part) => part.type === "timeZoneName")?.value || "GMT";
  const match = /^GMT([+-])(\d{2}):(\d{2})$/.exec(value);
  if (!match) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === "+" ? minutes : -minutes;
}

function zonedMidnight(parts: { year: number; month: number; day: number }, timeZone: string) {
  const civilMidnight = Date.UTC(parts.year, parts.month - 1, parts.day);
  let timestamp = civilMidnight;
  for (let index = 0; index < 2; index += 1) timestamp = civilMidnight - offsetMinutes(new Date(timestamp), timeZone) * 60_000;
  return new Date(timestamp).toISOString();
}

function parseDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? { day, month, year } : null;
}

export function createGoogleHealthQueryWindow(settings: GoogleSettings | null, now = new Date(), calendarDays = 8) {
  const configuredTimeZone = typeof settings?.timeZone === "string" && settings.timeZone ? settings.timeZone : null;
  const timeZone = configuredTimeZone || "UTC";
  const timeZoneSource = configuredTimeZone ? "google-settings" as const : "utc-fallback" as const;
  const today = dateParts(now, timeZone);
  const safeCalendarDays = Math.max(1, Math.min(90, Math.floor(calendarDays)));
  const firstDay = addCalendarDays(today, -(safeCalendarDays - 1));
  return {
    dayWindows: Array.from({ length: safeCalendarDays }, (_, index) => {
      const date = addCalendarDays(firstDay, index);
      const nextDate = addCalendarDays(date, 1);
      const startTime = zonedMidnight(date, timeZone);
      const endTime = index === safeCalendarDays - 1 ? now.toISOString() : zonedMidnight(nextDate, timeZone);
      return { date: dateString(date), endTime, startTime };
    }),
    endDateExclusive: dateString(addCalendarDays(today, 1)),
    endTime: now.toISOString(),
    startDate: dateString(firstDay),
    startTime: zonedMidnight(firstDay, timeZone),
    timeZone,
    timeZoneSource
  };
}

async function resolveSettings(accessToken: string, fetcher: FetchLike) {
  const result = await googleRequest(accessToken, `${GOOGLE_HEALTH_BASE_URL}/settings`, { method: "GET" }, fetcher);
  return result.status >= 200 && result.status < 300 ? parseJson<GoogleSettings>(result.body) : null;
}

function hasScope(grantedScopes: ReadonlySet<string>, scope: string) {
  return grantedScopes.has(scope);
}

function missingPermissions<T>(scope: string): DatasetResult<T> {
  return {
    data: [],
    missing: [scope],
    pagination: { complete: true, pages: 0 },
    requests: [],
    status: "missing-permissions"
  };
}

function requestMeta(endpoint: string, result: GoogleHealthHttpResult, resultCount: number, page: number): RequestMeta {
  console.info("[google-health] data proof request", { durationMs: result.durationMs, endpoint, page, resultCount, status: result.status });
  return { durationMs: result.durationMs, endpoint, page, resultCount, status: result.status };
}

async function querySteps(accessToken: string, window: ReturnType<typeof createGoogleHealthQueryWindow>, fetcher: FetchLike, grantedScopes: ReadonlySet<string>): Promise<DatasetResult<StepsDay>> {
  const requiredScope = "https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly";
  if (!hasScope(grantedScopes, requiredScope)) return missingPermissions(requiredScope);
  const requests: RequestMeta[] = [];
  const days: StepsDay[] = [];
  let paginationComplete = true;
  for (const day of window.dayWindows) {
    const durationSeconds = Math.max(1, Math.round((Date.parse(day.endTime) - Date.parse(day.startTime)) / 1000));
    const endpoint = `${GOOGLE_HEALTH_BASE_URL}/dataTypes/steps/dataPoints:rollUp`;
    let firstPoint: RollupPoint | undefined;
    let pageToken: string | null = null;
    for (let page = 1; page <= MAX_PROOF_PAGES; page += 1) {
      const result = await googleRequest(accessToken, endpoint, {
        body: JSON.stringify({ pageSize: 1, ...(pageToken ? { pageToken } : {}), range: { endTime: day.endTime, startTime: day.startTime }, windowSize: `${durationSeconds}s` }),
        headers: { "content-type": "application/json" },
        method: "POST"
      }, fetcher);
      const parsed = parseJson<RollupResponse>(result.body);
      const points = parsed?.rollupDataPoints || [];
      requests.push(requestMeta(endpoint, result, points.length, page));
      if (result.status < 200 || result.status >= 300) return { data: days, error: parseGoogleError(result.body), pagination: { complete: true, pages: requests.length }, requests, status: "error" };
      firstPoint = firstPoint || points[0];
      pageToken = typeof parsed?.nextPageToken === "string" && parsed.nextPageToken ? parsed.nextPageToken : null;
      if (!pageToken) break;
      if (page === MAX_PROOF_PAGES) paginationComplete = false;
    }
    days.push({ date: day.date, steps: finiteNumber(firstPoint?.steps?.countSum) });
  }
  return { data: days, pagination: { complete: paginationComplete, pages: requests.length }, requests, status: days.some((day) => day.steps !== null) ? "success" : "no-data" };
}

async function listDataPoints(accessToken: string, dataType: "sleep" | "daily-resting-heart-rate" | "weight", filter: string, fetcher: FetchLike): Promise<{ dataPoints: GoogleDataPoint[]; error?: GoogleError; pagination: { complete: boolean; pages: number }; requests: RequestMeta[] }> {
  const endpoint = `${GOOGLE_HEALTH_BASE_URL}/dataTypes/${dataType}/dataPoints`;
  const dataPoints: GoogleDataPoint[] = [];
  const requests: RequestMeta[] = [];
  let pageToken: string | null = null;
  for (let page = 1; page <= MAX_PROOF_PAGES; page += 1) {
    const url = new URL(endpoint);
    url.searchParams.set("filter", filter);
    url.searchParams.set("pageSize", dataType === "sleep" ? "25" : "1000");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const result = await googleRequest(accessToken, url.toString(), { method: "GET" }, fetcher);
    const parsed = parseJson<ListResponse>(result.body);
    const pagePoints = parsed?.dataPoints || [];
    requests.push(requestMeta(endpoint, result, pagePoints.length, page));
    if (result.status < 200 || result.status >= 300) return { dataPoints, error: parseGoogleError(result.body), pagination: { complete: true, pages: requests.length }, requests };
    dataPoints.push(...pagePoints);
    pageToken = typeof parsed?.nextPageToken === "string" && parsed.nextPageToken ? parsed.nextPageToken : null;
    if (!pageToken) return { dataPoints, pagination: { complete: true, pages: requests.length }, requests };
  }
  return { dataPoints, pagination: { complete: false, pages: requests.length }, requests };
}

async function queryWeight(accessToken: string, window: Pick<ReturnType<typeof createGoogleHealthQueryWindow>, "endTime" | "startTime" | "timeZone">, fetcher: FetchLike, grantedScopes: ReadonlySet<string>): Promise<DatasetResult<GoogleHealthWeightSample>> {
  const requiredScope = "https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly";
  if (!hasScope(grantedScopes, requiredScope)) return missingPermissions(requiredScope);
  const listed = await listDataPoints(accessToken, "weight", `weight.sample_time.physical_time >= "${window.startTime}" AND weight.sample_time.physical_time < "${window.endTime}"`, fetcher);
  if (listed.error) return { data: [], error: listed.error, pagination: listed.pagination, requests: listed.requests, status: "error" };
  const data = listed.dataPoints.flatMap((point) => {
    const weight = finiteNumber(point.weight?.weightGrams);
    const measuredAt = typeof point.weight?.sampleTime?.physicalTime === "string" ? point.weight.sampleTime.physicalTime : null;
    const parsedTime = measuredAt ? Date.parse(measuredAt) : Number.NaN;
    if (weight === null || weight <= 0 || !measuredAt || !Number.isFinite(parsedTime)) return [];
    const sourceLabel = typeof point.dataSource?.application?.name === "string" ? sanitizeText(point.dataSource.application.name) : null;
    return [{ measuredAt: new Date(parsedTime).toISOString(), localDate: localDateKey(new Date(parsedTime), window.timeZone), sourceLabel, sourceRecordKey: typeof point.name === "string" ? opaqueSourceRecordKey(point.name) : null, weightKg: Number((weight / 1000).toFixed(3)) }];
  });
  return { data, pagination: listed.pagination, requests: listed.requests, status: data.length ? "success" : "no-data" };
}

function weightHistoryWindow(settings: GoogleSettings | null, startDate: string, now: Date) {
  const configuredTimeZone = typeof settings?.timeZone === "string" && settings.timeZone ? settings.timeZone : null;
  const timeZone = configuredTimeZone || "UTC";
  const timeZoneSource = configuredTimeZone ? "google-settings" as const : "utc-fallback" as const;
  const today = dateParts(now, timeZone);
  const requestedStart = parseDate(startDate) || today;
  const start = Date.UTC(requestedStart.year, requestedStart.month - 1, requestedStart.day) > Date.UTC(today.year, today.month - 1, today.day) ? today : requestedStart;
  return {
    endTime: now.toISOString(),
    startTime: zonedMidnight(start, timeZone),
    timeZone,
    timeZoneSource
  };
}

/** Weight-only retrieval keeps wider Body Analytics coverage independent from daily Health snapshots. */
export async function readGoogleHealthWeightHistory(accessToken: string, grantedScopes: readonly string[], startDate: string, fetcher: FetchLike = fetch, now = new Date()): Promise<GoogleHealthWeightHistory> {
  const grantedScopeSet = new Set(grantedScopes);
  const settingsScope = "https://www.googleapis.com/auth/googlehealth.settings.readonly";
  const settings = hasScope(grantedScopeSet, settingsScope) ? await resolveSettings(accessToken, fetcher) : null;
  const window = weightHistoryWindow(settings, startDate, now);
  const weight = await queryWeight(accessToken, window, fetcher, grantedScopeSet);
  return { query: window, weight };
}

function localDateKey(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

async function querySleep(accessToken: string, window: ReturnType<typeof createGoogleHealthQueryWindow>, fetcher: FetchLike, grantedScopes: ReadonlySet<string>): Promise<DatasetResult<SleepSession>> {
  const requiredScope = "https://www.googleapis.com/auth/googlehealth.sleep.readonly";
  if (!hasScope(grantedScopes, requiredScope)) return missingPermissions(requiredScope);
  const listed = await listDataPoints(accessToken, "sleep", `sleep.interval.end_time >= "${window.startTime}" AND sleep.interval.end_time < "${window.endTime}"`, fetcher);
  if (listed.error) return { data: [], error: listed.error, pagination: listed.pagination, requests: listed.requests, status: "error" };
  const data = listed.dataPoints.flatMap((point) => {
    const interval = point.sleep?.interval;
    if (typeof interval?.startTime !== "string" || typeof interval.endTime !== "string") return [];
    const duration = (Date.parse(interval.endTime) - Date.parse(interval.startTime)) / 60_000;
    const stages = parseSleepStages(point.sleep?.stages);
    return [{ durationMinutes: Number.isFinite(duration) && duration >= 0 ? Math.round(duration) : null, endTime: interval.endTime, stages, stagesAvailable: stages.length > 0, startTime: interval.startTime }];
  });
  return { data, pagination: listed.pagination, requests: listed.requests, status: data.length ? "success" : "no-data" };
}

function dailyDate(value: { day?: unknown; month?: unknown; year?: unknown } | undefined) {
  if (!value || typeof value !== "object") return null;
  const date = value as { day?: unknown; month?: unknown; year?: unknown };
  const day = finiteNumber(date.day);
  const month = finiteNumber(date.month);
  const year = finiteNumber(date.year);
  return day && month && year ? dateString({ day, month, year }) : null;
}

async function queryRestingHeartRate(accessToken: string, window: ReturnType<typeof createGoogleHealthQueryWindow>, fetcher: FetchLike, grantedScopes: ReadonlySet<string>): Promise<DatasetResult<RestingHeartRateDay>> {
  const requiredScope = "https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly";
  if (!hasScope(grantedScopes, requiredScope)) return missingPermissions(requiredScope);
  const listed = await listDataPoints(accessToken, "daily-resting-heart-rate", `daily_resting_heart_rate.date >= "${window.startDate}" AND daily_resting_heart_rate.date < "${window.endDateExclusive}"`, fetcher);
  if (listed.error) return { data: [], error: listed.error, pagination: listed.pagination, requests: listed.requests, status: "error" };
  const data = listed.dataPoints.flatMap((point) => {
    const measurement = point.dailyRestingHeartRate;
    const date = dailyDate(measurement?.date);
    if (!measurement || !date) return [];
    const calculationMethod = sanitizeText(measurement.dailyRestingHeartRateMetadata?.calculationMethod);
    return [{ beatsPerMinute: finiteNumber(measurement.beatsPerMinute), calculationMethod, date }];
  });
  return { data, pagination: listed.pagination, requests: listed.requests, status: data.length ? "success" : "no-data" };
}

async function queryIdentity(accessToken: string, fetcher: FetchLike, grantedScopes: ReadonlySet<string>) {
  const requiredScope = "https://www.googleapis.com/auth/googlehealth.settings.readonly";
  if (!hasScope(grantedScopes, requiredScope)) {
    return { error: { code: null, message: "Required Google Health settings scope was not granted.", status: "MISSING_PERMISSIONS" }, httpStatus: 0, status: "missing-permissions" as const };
  }
  const result = await googleRequest(accessToken, GOOGLE_HEALTH_IDENTITY_ENDPOINT, { method: "GET" }, fetcher);
  console.info("[google-health] data proof request", { durationMs: result.durationMs, endpoint: GOOGLE_HEALTH_IDENTITY_ENDPOINT, page: 1, resultCount: 0, status: result.status });
  return result.status >= 200 && result.status < 300
    ? { httpStatus: result.status, status: "success" as const }
    : { error: parseGoogleError(result.body), httpStatus: result.status, status: "error" as const };
}

export async function runGoogleHealthDataProof(accessToken: string, grantedScopes: readonly string[], fetcher: FetchLike = fetch, now = new Date(), calendarDays = 8): Promise<GoogleHealthProof> {
  const requestedScopes = [...GOOGLE_HEALTH_PROOF_SCOPES];
  const grantedScopeSet = new Set(grantedScopes);
  const granted = requestedScopes.filter((scope) => grantedScopeSet.has(scope));
  const missing = requestedScopes.filter((scope) => !grantedScopeSet.has(scope));
  const settingsScope = "https://www.googleapis.com/auth/googlehealth.settings.readonly";
  const settings = hasScope(grantedScopeSet, settingsScope) ? await resolveSettings(accessToken, fetcher) : null;
  const window = createGoogleHealthQueryWindow(settings, now, calendarDays);
  const [identity, steps, sleep, restingHeartRate, weight] = await Promise.all([
    queryIdentity(accessToken, fetcher, grantedScopeSet),
    querySteps(accessToken, window, fetcher, grantedScopeSet),
    querySleep(accessToken, window, fetcher, grantedScopeSet),
    queryRestingHeartRate(accessToken, window, fetcher, grantedScopeSet),
    queryWeight(accessToken, window, fetcher, grantedScopeSet)
  ]);
  return {
    identity,
    permissions: { granted, missing, requested: GOOGLE_HEALTH_PROOF_SCOPES },
    query: { endTime: window.endTime, proofCookieInvalidated: true, startTime: window.startTime, timeZone: window.timeZone, timeZoneSource: window.timeZoneSource },
    restingHeartRate,
    sleep,
    steps,
    weight
  };
}
