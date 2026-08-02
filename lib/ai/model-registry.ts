export type AIModelLifecycle = "stable" | "preview" | "deprecated" | "shutdown" | "unknown";
export type AIModelFeature = "visual-progress" | "ai-coach";

export type AIModelDefinition = {
  provider: "gemini" | "openai";
  modelId: string;
  displayName: string;
  lifecycle: AIModelLifecycle;
  recommended: boolean;
  supportsText: boolean;
  supportsImages: boolean;
  supportsStructuredOutput: boolean;
  supportsThinking: boolean;
  allowedFeatures: AIModelFeature[];
  recommendedFeatures: AIModelFeature[];
  qualityTier: "standard" | "fast";
  costTier: "standard" | "lower";
  deprecatedAfter?: string;
  replacementModelId?: string;
  freeTierEligible?: boolean;
  privacyTierNotice?: string;
};

export const AI_MODEL_REGISTRY: readonly AIModelDefinition[] = [
  {
    provider: "gemini",
    modelId: "gemini-3.6-flash",
    displayName: "Gemini 3.6 Flash",
    lifecycle: "stable",
    recommended: true,
    supportsText: true,
    supportsImages: true,
    supportsStructuredOutput: true,
    supportsThinking: true,
    allowedFeatures: ["visual-progress", "ai-coach"],
    recommendedFeatures: ["visual-progress", "ai-coach"],
    qualityTier: "standard",
    costTier: "standard",
    freeTierEligible: true,
    privacyTierNotice: "Free Tier data-use terms may differ from paid-tier handling."
  },
  {
    provider: "gemini",
    modelId: "gemini-3.5-flash-lite",
    displayName: "Gemini 3.5 Flash-Lite",
    lifecycle: "stable",
    recommended: false,
    supportsText: true,
    supportsImages: true,
    supportsStructuredOutput: true,
    supportsThinking: true,
    allowedFeatures: ["visual-progress", "ai-coach"],
    recommendedFeatures: [],
    qualityTier: "fast",
    costTier: "lower",
    freeTierEligible: true,
    privacyTierNotice: "Free Tier data-use terms may differ from paid-tier handling."
  },
  {
    provider: "gemini",
    modelId: "gemini-2.5-flash",
    displayName: "Gemini 2.5 Flash (deprecated)",
    lifecycle: "deprecated",
    recommended: false,
    supportsText: true,
    supportsImages: true,
    supportsStructuredOutput: true,
    supportsThinking: true,
    allowedFeatures: ["visual-progress", "ai-coach"],
    recommendedFeatures: [],
    qualityTier: "standard",
    costTier: "standard",
    replacementModelId: "gemini-3.6-flash",
    freeTierEligible: true
  },
  {
    provider: "openai",
    modelId: "gpt-4.1-mini",
    displayName: "OpenAI GPT-4.1 mini",
    lifecycle: "stable",
    recommended: true,
    supportsText: true,
    supportsImages: true,
    supportsStructuredOutput: true,
    supportsThinking: false,
    allowedFeatures: ["visual-progress", "ai-coach"],
    recommendedFeatures: ["visual-progress", "ai-coach"],
    qualityTier: "standard",
    costTier: "standard"
  }
];

export const DEFAULT_GEMINI_MODEL = "gemini-3.6-flash";

export function modelDefinition(provider: AIModelDefinition["provider"], modelId: string): AIModelDefinition | undefined {
  return AI_MODEL_REGISTRY.find((model) => model.provider === provider && model.modelId === modelId);
}

export function modelSupportsFeature(provider: AIModelDefinition["provider"], modelId: string, feature: AIModelFeature): boolean {
  const model = modelDefinition(provider, modelId);
  return Boolean(model && model.lifecycle !== "shutdown" && model.allowedFeatures.includes(feature));
}

export function isDeprecatedModel(provider: AIModelDefinition["provider"], modelId: string): boolean {
  return modelDefinition(provider, modelId)?.lifecycle === "deprecated";
}

export function modelsForFeature(provider: AIModelDefinition["provider"], feature: AIModelFeature): AIModelDefinition[] {
  return AI_MODEL_REGISTRY.filter((model) => model.provider === provider && model.allowedFeatures.includes(feature) && model.lifecycle !== "shutdown");
}
