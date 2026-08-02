import "server-only";

import { GoogleGenAI } from "@google/genai";
import { AI_COACH_REPORT_SCHEMA } from "@/lib/ai-coach-provider";
import { providerErrorDiagnostic } from "@/lib/ai-provider";

type GeminiSchema = Record<string, unknown>;

export type GeminiDiagnosticTest = {
  id: string;
  success: boolean;
  durationMs: number;
  providerStatus?: number;
  providerCode?: string;
  providerReason?: string;
  safeMessage?: string;
};

export type GeminiDiagnosticResult = {
  model: string;
  tests: GeminiDiagnosticTest[];
  firstFailingTest?: string;
  failingSchemaPath?: string;
  conclusion: string;
};

const minimalSchema: GeminiSchema = {
  type: "object",
  properties: { status: { type: "string" } },
  required: ["status"]
};

function schemaSubset(schema: GeminiSchema, keys: string[]): GeminiSchema {
  const properties = schema.properties as Record<string, unknown>;
  const selected = Object.fromEntries(keys.filter((key) => key in properties).map((key) => [key, properties[key]]));
  const required = Array.isArray(schema.required) ? schema.required.filter((key): key is string => typeof key === "string" && key in selected) : [];
  return { type: "object", properties: selected, required, additionalProperties: false };
}

function topLevelKeys(schema: GeminiSchema): string[] {
  return schema.properties && typeof schema.properties === "object" && !Array.isArray(schema.properties) ? Object.keys(schema.properties) : [];
}

function safeConclusion(test: GeminiDiagnosticTest): string {
  return test.providerStatus ? `Gemini rejected the request with HTTP ${test.providerStatus}.` : "Gemini rejected the request.";
}

export async function runGeminiCompatibilityDiagnostic(input: { apiKey: string; model: string }): Promise<GeminiDiagnosticResult> {
  const ai = new GoogleGenAI({ apiKey: input.apiKey });
  const tests: GeminiDiagnosticTest[] = [];

  async function runTest(id: string, config?: Record<string, unknown>): Promise<GeminiDiagnosticTest> {
    const startedAt = Date.now();
    try {
      await ai.models.generateContent({
        model: input.model,
        contents: "Return a short synthetic compatibility response.",
        ...(config ? { config } : {})
      });
      const result = { id, success: true, durationMs: Date.now() - startedAt };
      tests.push(result);
      return result;
    } catch (error) {
      const diagnostic = providerErrorDiagnostic(error);
      const result: GeminiDiagnosticTest = {
        id,
        success: false,
        durationMs: Date.now() - startedAt,
        ...(diagnostic.status !== undefined ? { providerStatus: diagnostic.status } : {}),
        ...(diagnostic.code ? { providerCode: diagnostic.code } : {}),
        ...(diagnostic.reason ? { providerReason: diagnostic.reason } : {}),
        ...(diagnostic.message ? { safeMessage: diagnostic.message } : {})
      };
      tests.push(result);
      return result;
    }
  }

  const plain = await runTest("plain-generation");
  if (!plain.success) return { model: input.model, tests, firstFailingTest: plain.id, conclusion: safeConclusion(plain) };

  const jsonMime = await runTest("json-mime-only", { responseMimeType: "application/json" });
  if (!jsonMime.success) return { model: input.model, tests, firstFailingTest: jsonMime.id, conclusion: safeConclusion(jsonMime) };

  const minimal = await runTest("minimal-response-json-schema", { responseMimeType: "application/json", responseJsonSchema: minimalSchema });
  if (!minimal.success) return { model: input.model, tests, firstFailingTest: minimal.id, conclusion: safeConclusion(minimal) };

  const additionalProperties = await runTest("minimal-schema-additional-properties-false", { responseMimeType: "application/json", responseJsonSchema: { ...minimalSchema, additionalProperties: false } });
  if (!additionalProperties.success) return { model: input.model, tests, firstFailingTest: additionalProperties.id, conclusion: safeConclusion(additionalProperties) };

  const production = await runTest("production-ai-coach-schema", { responseMimeType: "application/json", responseJsonSchema: AI_COACH_REPORT_SCHEMA });
  if (production.success) return { model: input.model, tests, conclusion: "Plain, JSON MIME, minimal structured output and the production schema were accepted by Gemini." };

  const keys = topLevelKeys(AI_COACH_REPORT_SCHEMA);
  const groups: Array<[string, string[]]> = [
    ["identity-metadata", ["periodStart", "periodEnd", "overallStatus", "confidence"]],
    ["headline-summary", ["headline", "executiveSummary", "summary"]],
    ["evidence-coverage", ["evidenceCoverage", "keyFindings", "evidence"]],
    ["priority-actions", ["recommendations", "keepUnchanged"]],
    ["assessments", ["progressAssessment", "trainingAssessment", "volumeAssessment", "bodyAssessment", "adherenceAssessment", "dataQuality"]],
    ["photo-recovery", ["photoAssessment", "recoveryLimitations"]],
    ["safety-limitations", ["missingData", "safetyNotes", "limitations", "safetyFlags", "nextReviewTrigger"]]
  ];

  async function isolate(keysToCheck: string[], path: string): Promise<string | undefined> {
    const result = await runTest(`schema-isolation:${path}`, { responseMimeType: "application/json", responseJsonSchema: schemaSubset(AI_COACH_REPORT_SCHEMA, keysToCheck) });
    if (result.success || keysToCheck.length <= 1) return result.success ? undefined : path;
    const midpoint = Math.ceil(keysToCheck.length / 2);
    return (await isolate(keysToCheck.slice(0, midpoint), `${path}.left`)) || (await isolate(keysToCheck.slice(midpoint), `${path}.right`));
  }

  const failingGroups = groups.filter(([, groupKeys]) => groupKeys.some((key) => keys.includes(key)));
  for (const [name, groupKeys] of failingGroups) {
    const failingPath = await isolate(groupKeys.filter((key) => keys.includes(key)), name);
    if (failingPath) return { model: input.model, tests, firstFailingTest: production.id, failingSchemaPath: failingPath, conclusion: "The production schema was rejected; schema isolation identified the smallest failing subtree." };
  }
  return { model: input.model, tests, firstFailingTest: production.id, conclusion: "The production schema failed, but no isolated top-level subtree failed independently." };
}
