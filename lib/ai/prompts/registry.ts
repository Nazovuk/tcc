export const AI_PROMPT_REGISTRY = {
  "visual-progress-comparison": { promptId: "visual-progress-comparison", promptVersion: 1, schemaVersion: 1 },
  "ai-coach-weekly-report": { promptId: "ai-coach-weekly-report", promptVersion: 4, schemaVersion: 3 }
} as const;

export function currentPromptDefinition(promptId: keyof typeof AI_PROMPT_REGISTRY) {
  return AI_PROMPT_REGISTRY[promptId];
}
