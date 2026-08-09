import "server-only";

import { createHash } from "node:crypto";
import { AI_COACH_MAX_REPORT_HISTORY, isPersistableAICoachReport, stableStringify } from "@/lib/ai-coach";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { AICoachReport } from "@/lib/types";

const REPORT_COLUMNS = "user_id, report_id, generated_at, provider, model, prompt_id, prompt_version, schema_version, report_origin, evidence_fingerprint, report_payload, payload_sha256, created_at, updated_at";

export type AICoachReportRow = {
  user_id: string;
  report_id: string;
  generated_at: string;
  provider: string;
  model: string;
  prompt_id: string;
  prompt_version: number;
  schema_version: number;
  report_origin: string;
  evidence_fingerprint: string;
  report_payload: unknown;
  payload_sha256: string;
  created_at?: string;
  updated_at?: string;
};

export class AICoachReportPersistenceError extends Error {
  constructor(public readonly category: "database" | "identity-conflict" | "invalid-report") {
    super(category === "identity-conflict" ? "A report with this identity already has different content." : "AI Coach report persistence failed.");
    this.name = "AICoachReportPersistenceError";
  }
}

export function aiCoachReportPayloadSha256(report: AICoachReport): string {
  return createHash("sha256").update(stableStringify(report)).digest("hex");
}

export function aiCoachReportRow(userId: string, report: AICoachReport): AICoachReportRow {
  if (!isPersistableAICoachReport(report)) throw new AICoachReportPersistenceError("invalid-report");
  return {
    user_id: userId,
    report_id: report.id,
    generated_at: report.generatedAt,
    provider: report.provider!,
    model: report.model!,
    prompt_id: report.promptId!,
    prompt_version: report.promptVersion!,
    schema_version: report.schemaVersion!,
    report_origin: report.reportOrigin!,
    evidence_fingerprint: report.inputFingerprint,
    report_payload: report,
    payload_sha256: aiCoachReportPayloadSha256(report)
  };
}

export function reportFromAICoachRow(row: AICoachReportRow): AICoachReport | undefined {
  const report = row.report_payload;
  if (!isPersistableAICoachReport(report)) return undefined;
  if (row.report_id !== report.id || Date.parse(row.generated_at) !== Date.parse(report.generatedAt) || row.provider !== report.provider ||
      row.model !== report.model || row.prompt_id !== report.promptId || row.prompt_version !== report.promptVersion ||
      row.schema_version !== report.schemaVersion || row.report_origin !== report.reportOrigin ||
      row.evidence_fingerprint !== report.inputFingerprint || row.payload_sha256 !== aiCoachReportPayloadSha256(report)) return undefined;
  return report;
}

async function existingReportRow(userId: string, reportId: string): Promise<AICoachReportRow | undefined> {
  const { data, error } = await createSupabaseAdminClient()
    .from("ai_coach_reports")
    .select(REPORT_COLUMNS)
    .eq("user_id", userId)
    .eq("report_id", reportId)
    .maybeSingle();
  if (error) throw new AICoachReportPersistenceError("database");
  return data as AICoachReportRow | undefined;
}

export async function persistAICoachReport(userId: string, report: AICoachReport): Promise<"inserted" | "existing"> {
  const row = aiCoachReportRow(userId, report);
  const existing = await existingReportRow(userId, report.id);
  if (existing) {
    if (existing.payload_sha256 === row.payload_sha256 && reportFromAICoachRow(existing)) return "existing";
    throw new AICoachReportPersistenceError("identity-conflict");
  }

  const { error } = await createSupabaseAdminClient().from("ai_coach_reports").insert(row);
  if (!error) return "inserted";
  if ((error as { code?: string }).code === "23505") {
    const raced = await existingReportRow(userId, report.id);
    if (raced?.payload_sha256 === row.payload_sha256 && reportFromAICoachRow(raced)) return "existing";
    throw new AICoachReportPersistenceError("identity-conflict");
  }
  throw new AICoachReportPersistenceError("database");
}

export async function loadAICoachReports(userId: string): Promise<AICoachReport[]> {
  const { data, error } = await createSupabaseAdminClient()
    .from("ai_coach_reports")
    .select(REPORT_COLUMNS)
    .eq("user_id", userId)
    .order("generated_at", { ascending: false })
    .limit(AI_COACH_MAX_REPORT_HISTORY);
  if (error) throw new AICoachReportPersistenceError("database");
  return ((data || []) as AICoachReportRow[])
    .map(reportFromAICoachRow)
    .filter((report): report is AICoachReport => Boolean(report))
    .sort((a, b) => a.generatedAt.localeCompare(b.generatedAt));
}

export async function importAICoachReports(userId: string, reports: AICoachReport[]) {
  let inserted = 0;
  let existing = 0;
  for (const report of reports) {
    const result = await persistAICoachReport(userId, report);
    if (result === "inserted") inserted += 1;
    else existing += 1;
  }
  return { inserted, existing };
}

export async function deleteAICoachReports(userId: string, reportId?: string) {
  let query = createSupabaseAdminClient().from("ai_coach_reports").delete().eq("user_id", userId);
  if (reportId) query = query.eq("report_id", reportId);
  const { error } = await query;
  if (error) throw new AICoachReportPersistenceError("database");
}
