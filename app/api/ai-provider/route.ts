import { requireAuthenticatedUser } from "@/lib/api-auth";
import { aiRateLimitResponse, consumeAuthenticatedAIRateLimit, recordAISecurityEvent } from "@/lib/ai-request-security";
import { deleteStoredProviderCredential, getStoredProviderCredential, maskProviderKey, upsertStoredProviderCredential, type AIProviderName } from "@/lib/ai-provider-credentials";
import { AIProviderError, managedAIEligibility, managedProviderStatus, providerErrorDiagnostic, validateProviderCredential } from "@/lib/ai-provider";
import { DEFAULT_GEMINI_MODEL, modelDefinition, modelSupportsFeature } from "@/lib/ai/model-registry";

export const dynamic = "force-dynamic";

function response(body: Record<string, unknown>, status = 200) { return Response.json(body, { status, headers: { "cache-control": "no-store" } }); }
function provider(value: unknown): AIProviderName | undefined { return value === "gemini" || value === "openai" ? value : undefined; }
function model(value: unknown, selected: AIProviderName): string { const candidate = typeof value === "string" ? value.trim() : ""; return /^[A-Za-z0-9._:-]{1,120}$/.test(candidate) ? candidate : selected === "gemini" ? DEFAULT_GEMINI_MODEL : "gpt-4.1-mini"; }

export async function GET(request: Request) {
  const authenticated = await requireAuthenticatedUser();
  if (!authenticated.ok) {
    recordAISecurityEvent("unauthenticated-attempt", { route: "/api/ai-provider", request, scope: "provider-validation" });
    return authenticated.response;
  }
  const current = authenticated.user;
  const rawManaged = managedProviderStatus();
  const managed = Object.fromEntries((['gemini', 'openai'] as const).map((item) => { const raw = rawManaged[item] as { model: string; visualModel?: string; coachModel?: string }; const eligibility = managedAIEligibility(item, current.id, raw.visualModel || raw.model, raw.coachModel || raw.model); return [item, { ...rawManaged[item], configured: eligibility.ready, available: eligibility.globallyEnabled && eligibility.currentUserEntitled, status: eligibility.ready ? "Available" : eligibility.reason === "needs-attention" ? "Needs attention" : "Not available" }]; }));
  const personal = await Promise.all(((["gemini", "openai"] as const)).map(async (item) => {
    try {
      const credential = await getStoredProviderCredential(current.id, item);
      return [item, credential ? { configured: true, masked: maskProviderKey(credential.apiKey), model: credential.model } : { configured: false }] as const;
    } catch { return [item, { configured: false, needsAttention: true }] as const; }
  }));
  return response({ ok: true, managed, personal: Object.fromEntries(personal) });
}

export async function POST(request: Request) {
  const authenticated = await requireAuthenticatedUser();
  if (!authenticated.ok) {
    recordAISecurityEvent("unauthenticated-attempt", { route: "/api/ai-provider", request, scope: "provider-validation" });
    return authenticated.response;
  }
  const current = authenticated.user;
  let body: Record<string, unknown>;
  try { body = JSON.parse(await request.text()) as Record<string, unknown>; } catch { return response({ ok: false, code: "invalid-request", message: "The provider settings were not valid." }, 400); }
  const selected = provider(body.provider);
  const mode = body.mode === "byok" ? "byok" : body.mode === "managed" ? "managed" : undefined;
  if (!selected || !mode) return response({ ok: false, code: "invalid-request", message: "Choose a supported provider and mode." }, 400);
  const selectedModel = model(body.model, selected);
  const visualModel = model(body.visualModel ?? selectedModel, selected);
  const coachModel = model(body.coachModel ?? selectedModel, selected);
  const visualDefinition = modelDefinition(selected, visualModel);
  const coachDefinition = modelDefinition(selected, coachModel);
  if (visualDefinition && !modelSupportsFeature(selected, visualModel, "visual-progress")) return response({ ok: false, code: "unsupported-model", message: "This model does not support Visual Progress image analysis." }, 400);
  if (coachDefinition && !modelSupportsFeature(selected, coachModel, "ai-coach")) return response({ ok: false, code: "unsupported-model", message: "This model is not approved for structured AI Coach reports." }, 400);
  const registered = modelDefinition(selected, selectedModel);
  if (registered && (!modelSupportsFeature(selected, selectedModel, "visual-progress") || !modelSupportsFeature(selected, selectedModel, "ai-coach"))) {
    return response({ ok: false, code: "unsupported-model", message: "This model is not approved for both Visual Progress image analysis and AI Coach reports." }, 400);
  }
  let operation = "validate-provider";
  try {
    if (mode === "managed") {
      const eligibility = managedAIEligibility(selected, current.id, visualModel, coachModel);
      if (!eligibility.ready) return response({ ok: false, code: eligibility.reason, message: eligibility.reason === "not-enabled" || eligibility.reason === "not-entitled" ? "TCC AI is not available for this account." : "The selected managed provider needs attention." }, 503);
      return response({ ok: true, provider: selected, mode, model: selectedModel, status: "configured" });
    }
    const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
    if (!apiKey || apiKey.length > 500) return response({ ok: false, code: "invalid-key", message: "Enter a valid provider key." }, 400);
    const rateLimit = await consumeAuthenticatedAIRateLimit("provider-validation", current.id);
    if (!rateLimit.allowed) {
      recordAISecurityEvent("rate-limit-rejected", { route: "/api/ai-provider", request, provider: selected, scope: "provider-validation" });
      return aiRateLimitResponse(rateLimit.retryAfterSeconds);
    }
    recordAISecurityEvent("provider-started", { route: "/api/ai-provider", request, provider: selected, scope: "provider-validation" });
    await validateProviderCredential(selected, apiKey, visualModel);
    operation = "persist-provider-credential";
    await upsertStoredProviderCredential(current.id, selected, apiKey, visualModel);
    recordAISecurityEvent("provider-succeeded", { route: "/api/ai-provider", request, provider: selected, scope: "provider-validation" });
    return response({ ok: true, provider: selected, mode, model: visualModel, visualModel, coachModel, masked: maskProviderKey(apiKey) });
  } catch (error) {
    const diagnostic = error instanceof AIProviderError ? error.diagnostic : providerErrorDiagnostic(error);
    console.error("AI provider credential operation failed", { operation, provider: selected, errorType: error instanceof Error ? error.name : "unknown", ...diagnostic });
    recordAISecurityEvent("provider-failed", { route: "/api/ai-provider", request, provider: selected, scope: "provider-validation" });
    return response({ ok: false, code: "provider-error", message: "The selected AI provider needs attention." }, 502);
  }
}

export async function DELETE(request: Request) {
  const authenticated = await requireAuthenticatedUser();
  if (!authenticated.ok) {
    recordAISecurityEvent("unauthenticated-attempt", { route: "/api/ai-provider", request, scope: "provider-validation" });
    return authenticated.response;
  }
  const current = authenticated.user;
  let body: Record<string, unknown> = {};
  try { body = JSON.parse(await request.text()) as Record<string, unknown>; } catch { /* Empty body removes the selected default only. */ }
  const selected = provider(body.provider);
  if (!selected) return response({ ok: false, code: "invalid-request", message: "Choose a provider key to remove." }, 400);
  try { await deleteStoredProviderCredential(current.id, selected); return response({ ok: true, removed: true, provider: selected }); }
  catch { return response({ ok: false, code: "delete-failed", message: "The provider key could not be removed." }, 502); }
}
