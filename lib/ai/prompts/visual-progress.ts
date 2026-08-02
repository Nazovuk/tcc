import type { ProgressPhotoView } from "@/lib/types";
import type { AIRequestContract } from "@/lib/ai/prompts/types";

export const VISUAL_PROGRESS_PROMPT_ID = "visual-progress-comparison";
export const VISUAL_PROGRESS_PROMPT_VERSION = 1;
export const VISUAL_PROGRESS_SAFETY_POLICY = "Visible, cautious observations only; no identity, sensitive-trait, medical, diagnosis, exact body-composition or exact measurement inference.";

export function buildVisualProgressPrompt(input: { context: unknown; allowedViews: ProgressPhotoView[]; images: AIRequestContract["images"]; responseSchema: Record<string, unknown> }): AIRequestContract {
  return {
    feature: "visual-progress",
    promptId: VISUAL_PROGRESS_PROMPT_ID,
    promptVersion: VISUAL_PROGRESS_PROMPT_VERSION,
    systemInstruction: `You are TCC Visual Progress AI. Return only the requested JSON schema. Comment only on visible, cautious differences between matched progress photos. Account for lighting, camera angle, distance, pose, clothing and framing differences. Never infer identity, face, ethnicity, age, sensitive traits, medical conditions, injury, hormones or diagnosis. Never state an exact body-fat percentage, centimetre, kilogram, muscle-mass value or other measurement from photos. Recorded numeric context is supplied only as context and must not be re-measured. Use low confidence whenever evidence is ambiguous. Avoid body-shaming language. Recommendations must be short, practical and compatible with the existing programme. Include limitations and safetyFlags whenever uncertainty or safety context matters. ${VISUAL_PROGRESS_SAFETY_POLICY}`,
    userContent: `Compare the matched photos and use this precomputed context without inventing missing values:\n${JSON.stringify(input.context)}\nAllowed views: ${input.allowedViews.join(", ")}.`,
    images: input.images,
    responseSchema: input.responseSchema,
    safetyPolicy: VISUAL_PROGRESS_SAFETY_POLICY,
    maxOutputTokens: 3000,
    thinkingLevel: "low"
  };
}
