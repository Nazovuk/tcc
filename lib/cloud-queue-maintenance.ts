"use client";

import {
  inspectObsoleteLegacyCloudStateMutation,
  retireObsoleteLegacyCloudStateMutation,
  serializeLegacyCloudMutationBackup
} from "@/lib/cloud-sync";

const ACTION_PARAM = "tcc-legacy-queue-maintenance";
const MARKER_PARAM = "markerId";
const BACKUP_SHA_PARAM = "backupSha256";

type MaintenanceResult = {
  action: "backup" | "retire";
  status: "backup-created" | "retired" | "refused" | "failed";
  matchCount: number;
  markerId?: string;
  sha256?: string;
  size?: number;
  remainingCount?: number;
};

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function downloadBackup(filename: string, contents: string) {
  const url = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function publishResult(result: MaintenanceResult) {
  document.documentElement.dataset.tccLegacyQueueMaintenance = JSON.stringify(result);
  console.info("[TCC legacy queue maintenance]", result);
}

function clearMaintenanceParameters(url: URL) {
  url.searchParams.delete(ACTION_PARAM);
  url.searchParams.delete(MARKER_PARAM);
  url.searchParams.delete(BACKUP_SHA_PARAM);
  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
}

/** Explicit, one-time maintenance path. It never runs during normal Cloud Sync. */
export async function runLegacyCloudQueueMaintenanceFromUrl(userId: string) {
  const url = new URL(window.location.href);
  const action = url.searchParams.get(ACTION_PARAM);
  if (action !== "backup" && action !== "retire") return null;

  try {
    const inspection = await inspectObsoleteLegacyCloudStateMutation(userId);
    if (inspection.matches.length !== 1) {
      const result: MaintenanceResult = { action, status: "refused", matchCount: inspection.matches.length };
      publishResult(result);
      return result;
    }

    const marker = inspection.matches[0];
    const backup = serializeLegacyCloudMutationBackup(marker);
    const backupSha = await sha256(backup);
    if (action === "backup") {
      downloadBackup(`tcc-legacy-cloud-queue-${marker.id}.json`, backup);
      const result: MaintenanceResult = {
        action,
        status: "backup-created",
        matchCount: 1,
        markerId: marker.id,
        sha256: backupSha,
        size: new TextEncoder().encode(backup).byteLength
      };
      publishResult(result);
      return result;
    }

    const expectedId = url.searchParams.get(MARKER_PARAM);
    const expectedSha = url.searchParams.get(BACKUP_SHA_PARAM);
    if (expectedId !== marker.id || expectedSha !== backupSha) {
      const result: MaintenanceResult = { action, status: "refused", matchCount: 1 };
      publishResult(result);
      return result;
    }
    const retired = await retireObsoleteLegacyCloudStateMutation(userId, marker.id, async (captured) => {
      if (serializeLegacyCloudMutationBackup(captured) !== backup) throw new Error("The backed-up marker changed before deletion.");
    });
    const result: MaintenanceResult = {
      action,
      status: "retired",
      matchCount: 1,
      markerId: marker.id,
      sha256: backupSha,
      size: new TextEncoder().encode(backup).byteLength,
      remainingCount: retired.remainingCount
    };
    publishResult(result);
    return result;
  } catch {
    const result: MaintenanceResult = { action, status: "failed", matchCount: 0 };
    publishResult(result);
    return result;
  } finally {
    clearMaintenanceParameters(url);
  }
}
