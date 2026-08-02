import { requireAuthenticatedUser } from "@/lib/api-auth";
import { aiRateLimitResponse, consumeAuthenticatedAIRateLimit, recordAISecurityEvent } from "@/lib/ai-request-security";
import { getStoredProviderCredential } from "@/lib/ai-provider-credentials";
import { parseGeminiDiagnosticTestId, runGeminiCompatibilityTest } from "@/lib/ai-provider-diagnostic";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const authenticated = await requireAuthenticatedUser();
  if (!authenticated.ok) {
    recordAISecurityEvent("unauthenticated-attempt", { route: "/api/ai-provider/diagnose", request, scope: "provider-validation" });
    return authenticated.response;
  }
  const userId = authenticated.user.id;
  const rateLimit = await consumeAuthenticatedAIRateLimit("provider-validation", userId);
  if (!rateLimit.allowed) return aiRateLimitResponse(rateLimit.retryAfterSeconds);

  try {
    let body: { testId?: unknown };
    try {
      body = await request.json() as { testId?: unknown };
    } catch {
      return Response.json({ ok: false, code: "invalid-test-id", message: "Choose one supported Gemini compatibility test." }, { status: 400, headers: { "cache-control": "no-store" } });
    }
    const testId = parseGeminiDiagnosticTestId(body?.testId);
    if (!testId) return Response.json({ ok: false, code: "invalid-test-id", message: "Choose one supported Gemini compatibility test." }, { status: 400, headers: { "cache-control": "no-store" } });
    const credential = await getStoredProviderCredential(userId, "gemini");
    if (!credential) return Response.json({ ok: false, code: "not-configured", message: "Configure a personal Gemini key before running the diagnostic." }, { status: 409, headers: { "cache-control": "no-store" } });
    const result = await runGeminiCompatibilityTest({ apiKey: credential.apiKey, model: credential.model, testId });
    return Response.json(result, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ ok: false, code: "diagnostic-failed", message: "The Gemini compatibility diagnostic could not be completed." }, { status: 502, headers: { "cache-control": "no-store" } });
  }
}
