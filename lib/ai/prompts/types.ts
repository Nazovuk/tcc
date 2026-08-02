import type { AIModelFeature } from "@/lib/ai/model-registry";

export type AIImageInput = { mimeType: "image/jpeg" | "image/png" | "image/webp"; bytes: Buffer };

export type AIRequestContract = {
  feature: AIModelFeature;
  promptId: string;
  promptVersion: number;
  systemInstruction: string;
  userContent: string;
  images?: AIImageInput[];
  responseSchema: Record<string, unknown>;
  contextMetadata?: Record<string, string | number | boolean | undefined>;
  safetyPolicy: string;
  maxOutputTokens: number;
  thinkingLevel?: "minimal" | "low" | "medium";
};
