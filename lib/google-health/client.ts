export const GOOGLE_HEALTH_PROOF_SCOPES = [
  "https://www.googleapis.com/auth/googlehealth.settings.readonly",
  "https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly",
  "https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly",
  "https://www.googleapis.com/auth/googlehealth.sleep.readonly"
] as const;
export const GOOGLE_HEALTH_PROOF_SCOPE = GOOGLE_HEALTH_PROOF_SCOPES.join(" ");
export const GOOGLE_HEALTH_IDENTITY_ENDPOINT = "https://health.googleapis.com/v4/users/me/identity";
const GOOGLE_OAUTH_TOKEN_INFO_ENDPOINT = "https://oauth2.googleapis.com/tokeninfo";

export type GoogleHealthHttpResult = {
  body: string;
  contentType: string;
  durationMs: number;
  status: number;
};

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

type GoogleTokenInfo = { scope?: unknown };

export function parseGoogleGrantedScopes(value: unknown): string[] {
  if (!value || typeof value !== "object" || !("scope" in value)) return [];
  const scope = (value as GoogleTokenInfo).scope;
  if (typeof scope !== "string") return [];
  return Array.from(new Set(scope.split(/\s+/).filter(Boolean)));
}

export async function getGoogleGrantedScopes(accessToken: string, fetcher: FetchLike = fetch): Promise<string[]> {
  const url = new URL(GOOGLE_OAUTH_TOKEN_INFO_ENDPOINT);
  url.searchParams.set("access_token", accessToken);
  const response = await fetcher(url.toString(), { cache: "no-store", headers: { accept: "application/json" } });
  if (!response.ok) {
    console.warn("[google-health] token scope inspection failed", { status: response.status });
    return [];
  }

  try {
    return parseGoogleGrantedScopes(await response.json());
  } catch {
    console.warn("[google-health] token scope inspection returned invalid JSON");
    return [];
  }
}

export async function requestGoogleHealthIdentity(accessToken: string, fetcher: FetchLike = fetch): Promise<GoogleHealthHttpResult> {
  const startedAt = Date.now();
  const response = await fetcher(GOOGLE_HEALTH_IDENTITY_ENDPOINT, {
    headers: {
      authorization: `Bearer ${accessToken}`,
      accept: "application/json"
    },
    cache: "no-store"
  });

  return {
    body: await response.text(),
    contentType: response.headers.get("content-type") || "application/json",
    durationMs: Date.now() - startedAt,
    status: response.status
  };
}
