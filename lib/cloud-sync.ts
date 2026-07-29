export type CloudDataStatus = "local-only" | "signed-in-unsynced" | "synced";

export interface CloudSyncBoundary {
  status: CloudDataStatus;
  schemaVersion: number;
  /** Phase B will supply an authenticated, explicit upload operation. */
  migrateLocalData?: () => Promise<void>;
}

export const localOnlyCloudBoundary: CloudSyncBoundary = {
  status: "local-only",
  schemaVersion: 1
};
