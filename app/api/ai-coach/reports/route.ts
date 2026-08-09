import { NextResponse, type NextRequest } from "next/server";
import { isPersistableAICoachReport } from "@/lib/ai-coach";
import {
  AICoachReportPersistenceError,
  deleteAICoachReports,
  importAICoachReports,
  loadAICoachReports
} from "@/lib/ai-coach-report-store";
import { requireAuthenticatedUser } from "@/lib/api-auth";
import type { AICoachReport } from "@/lib/types";

export const dynamic = "force-dynamic";

const MAX_IMPORT_BYTES = 1_000_000;
const MAX_IMPORT_REPORTS = 26;

function noStoreJson(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "cache-control": "private, no-store" } });
}

export async function GET() {
  const authenticated = await requireAuthenticatedUser();
  if (!authenticated.ok) return authenticated.response;
  try {
    const reports = await loadAICoachReports(authenticated.user.id);
    return noStoreJson({ ok: true, reports });
  } catch {
    return noStoreJson({ ok: false, code: "history-unavailable", message: "AI Coach history could not be loaded." }, 503);
  }
}

export async function POST(request: NextRequest) {
  const authenticated = await requireAuthenticatedUser();
  if (!authenticated.ok) return authenticated.response;
  if (Number(request.headers.get("content-length") || "0") > MAX_IMPORT_BYTES) {
    return noStoreJson({ ok: false, code: "import-too-large", message: "The AI Coach history backup is too large." }, 413);
  }
  try {
    const text = await request.text();
    if (text.length > MAX_IMPORT_BYTES) return noStoreJson({ ok: false, code: "import-too-large", message: "The AI Coach history backup is too large." }, 413);
    const parsed: unknown = JSON.parse(text);
    const reports = parsed && typeof parsed === "object" && Array.isArray((parsed as { reports?: unknown }).reports)
      ? (parsed as { reports: unknown[] }).reports
      : undefined;
    if (!reports || reports.length < 1 || reports.length > MAX_IMPORT_REPORTS || !reports.every(isPersistableAICoachReport)) {
      return noStoreJson({ ok: false, code: "invalid-history", message: "The selected AI Coach history is not a valid canonical report backup." }, 400);
    }
    const result = await importAICoachReports(authenticated.user.id, reports as AICoachReport[]);
    return noStoreJson({ ok: true, ...result, reports: await loadAICoachReports(authenticated.user.id) });
  } catch (error) {
    const status = error instanceof AICoachReportPersistenceError && error.category === "identity-conflict" ? 409 : 503;
    return noStoreJson({ ok: false, code: status === 409 ? "identity-conflict" : "import-failed", message: status === 409 ? "A report identity already has different content." : "AI Coach history could not be imported." }, status);
  }
}

export async function DELETE(request: NextRequest) {
  const authenticated = await requireAuthenticatedUser();
  if (!authenticated.ok) return authenticated.response;
  const reportId = request.nextUrl.searchParams.get("reportId") || undefined;
  if (reportId && !/^[A-Za-z0-9_-]{1,160}$/.test(reportId)) {
    return noStoreJson({ ok: false, code: "invalid-report-id", message: "The selected AI Coach report is not valid." }, 400);
  }
  try {
    await deleteAICoachReports(authenticated.user.id, reportId);
    return noStoreJson({ ok: true, deleted: true });
  } catch {
    return noStoreJson({ ok: false, code: "delete-failed", message: "AI Coach history could not be deleted." }, 503);
  }
}
