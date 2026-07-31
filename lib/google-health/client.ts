export const GOOGLE_HEALTH_PROOF_SCOPES = [
  "https://www.googleapis.com/auth/googlehealth.settings.readonly",
  "https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly",
  "https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly",
  "https://www.googleapis.com/auth/googlehealth.sleep.readonly"
] as const;
export const GOOGLE_HEALTH_PROOF_SCOPE = GOOGLE_HEALTH_PROOF_SCOPES.join(" ");
export const GOOGLE_HEALTH_IDENTITY_ENDPOINT = "https://health.googleapis.com/v4/users/me/identity";

export type GoogleHealthHttpResult = {
  body: string;
  contentType: string;
  durationMs: number;
  status: number;
};

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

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
