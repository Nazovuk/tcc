import { modelSupportsFeature } from "@/lib/ai/model-registry";
import type { AICoachPreferences } from "@/lib/types";

export type AIProviderReadinessState =
  | "checking"
  | "ready"
  | "not-configured"
  | "needs-attention"
  | "managed-unavailable"
  | "provider-unavailable";

export type ProviderCapability = {
  configured?: boolean;
  needsAttention?: boolean;
  masked?: string;
  available?: boolean;
  status?: string;
};

export type ProviderStatus = {
  managed?: Record<string, ProviderCapability>;
  personal?: Record<string, ProviderCapability>;
};

export function resolveAIProviderReadiness(
  preferences: AICoachPreferences,
  status: ProviderStatus | undefined,
  loadFailed = false
): AIProviderReadinessState {
  if (!status) return loadFailed ? "provider-unavailable" : "checking";

  const provider = preferences.provider || "gemini";
  const mode = preferences.providerMode || "byok";
  const visualModel = preferences.visualProgressModel || preferences.providerModel || "gemini-3.6-flash";
  const coachModel = preferences.aiCoachModel || preferences.providerModel || "gemini-3.6-flash";
  if (!modelSupportsFeature(provider, visualModel, "visual-progress") || !modelSupportsFeature(provider, coachModel, "ai-coach")) return "needs-attention";

  const selected = (mode === "byok" ? status.personal : status.managed)?.[provider];
  if (selected?.needsAttention) return "needs-attention";
  if (mode === "byok") return selected?.configured ? "ready" : "not-configured";
  if (selected?.configured) return "ready";
  if (selected?.available === false) return "managed-unavailable";
  return "provider-unavailable";
}

export function providerReadinessLabel(readiness: AIProviderReadinessState): string {
  return {
    checking: "Checking connection",
    ready: "Ready",
    "not-configured": "Not configured",
    "needs-attention": "Needs attention",
    "managed-unavailable": "TCC AI unavailable",
    "provider-unavailable": "Provider unavailable"
  }[readiness];
}
