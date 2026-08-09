"use client";

import { useEffect, type Dispatch, type SetStateAction } from "react";
import { mergeCanonicalAICoachHistory } from "@/lib/ai-coach";
import type { AppState } from "@/lib/types";

export function AICoachReportHydrator({ setState }: { setState: Dispatch<SetStateAction<AppState>> }) {
  useEffect(() => {
    let active = true;
    void fetch("/api/ai-coach/reports", { headers: { accept: "application/json" }, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return;
        const result: unknown = await response.json();
        if (!active || !result || typeof result !== "object" || !Array.isArray((result as { reports?: unknown }).reports)) return;
        const serverReports = (result as { reports: unknown[] }).reports;
        setState((current) => {
          const merged = mergeCanonicalAICoachHistory(current.aiCoach, serverReports);
          return { ...current, aiCoach: merged.state };
        });
      })
      .catch(() => {
        // Local valid history remains available when canonical hydration is offline.
      });
    return () => {
      active = false;
    };
  }, [setState]);

  return null;
}
