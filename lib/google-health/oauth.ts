import "server-only";

const GOOGLE_OAUTH_REVOKE_ENDPOINT = "https://oauth2.googleapis.com/revoke";
const GOOGLE_OAUTH_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export type GoogleHealthOAuthError = { code: string; httpStatus: number; message: string; reconnectRequired: boolean };
export type GoogleHealthAccessTokenResult = { accessToken: string } | { error: GoogleHealthOAuthError };

function credentials() {
  const clientId = process.env.GOOGLE_HEALTH_OAUTH_CLIENT_ID?.trim() || "";
  const clientSecret = process.env.GOOGLE_HEALTH_OAUTH_CLIENT_SECRET?.trim() || "";
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

function sanitizeError(body: string, status: number): GoogleHealthOAuthError {
  try {
    const parsed: unknown = JSON.parse(body);
    const error = parsed && typeof parsed === "object" ? parsed as { error?: unknown; error_description?: unknown } : {};
    const code = typeof error.error === "string" ? error.error : `http-${status}`;
    const reconnectRequired = code === "invalid_grant" || status === 401;
    return { code, httpStatus: status, message: reconnectRequired ? "Google authorization needs to be reconnected." : "Google authorization could not be refreshed.", reconnectRequired };
  } catch {
    return { code: `http-${status}`, httpStatus: status, message: "Google authorization could not be refreshed.", reconnectRequired: status === 401 };
  }
}

export function isGoogleHealthOAuthConfigured() {
  return Boolean(credentials());
}

export async function refreshGoogleHealthAccessToken(refreshToken: string, fetcher: FetchLike = fetch): Promise<GoogleHealthAccessTokenResult> {
  const configuration = credentials();
  if (!configuration) return { error: { code: "configuration-error", httpStatus: 503, message: "Google Health server configuration is incomplete.", reconnectRequired: false } };
  const body = new URLSearchParams({ client_id: configuration.clientId, client_secret: configuration.clientSecret, grant_type: "refresh_token", refresh_token: refreshToken });
  const startedAt = Date.now();
  const response = await fetcher(GOOGLE_OAUTH_TOKEN_ENDPOINT, { body, cache: "no-store", headers: { "content-type": "application/x-www-form-urlencoded" }, method: "POST" });
  const text = await response.text();
  console.info("[google-health] token refresh", { durationMs: Date.now() - startedAt, status: response.status });
  if (!response.ok) return { error: sanitizeError(text, response.status) };
  try {
    const parsed: unknown = JSON.parse(text);
    const accessToken = parsed && typeof parsed === "object" && typeof (parsed as { access_token?: unknown }).access_token === "string" ? (parsed as { access_token: string }).access_token : null;
    return accessToken ? { accessToken } : { error: { code: "invalid-response", httpStatus: 502, message: "Google authorization could not be refreshed.", reconnectRequired: false } };
  } catch {
    return { error: { code: "invalid-response", httpStatus: 502, message: "Google authorization could not be refreshed.", reconnectRequired: false } };
  }
}

export async function revokeGoogleHealthAuthorization(refreshToken: string, fetcher: FetchLike = fetch) {
  const startedAt = Date.now();
  try {
    const response = await fetcher(GOOGLE_OAUTH_REVOKE_ENDPOINT, { body: new URLSearchParams({ token: refreshToken }), cache: "no-store", headers: { "content-type": "application/x-www-form-urlencoded" }, method: "POST" });
    console.info("[google-health] token revocation", { durationMs: Date.now() - startedAt, status: response.status });
  } catch {
    console.info("[google-health] token revocation", { durationMs: Date.now() - startedAt, status: 0 });
  }
}
