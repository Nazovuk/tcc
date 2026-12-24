"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { EquipmentProfileEditor } from "@/components/equipment-profile-editor";
import { EquipmentProfile } from "@/lib/types";

export function EquipmentProfilesList({
  profiles,
  programmeReferenceCount,
  onSave,
  onDelete,
}: {
  profiles: EquipmentProfile[];
  programmeReferenceCount?: (profileId: string) => number | { programmes: number; workoutDays: number };
  onSave: (profile: EquipmentProfile) => void;
  onDelete: (profileId: string) => void;
}) {
  const [editing, setEditing] = useState<EquipmentProfile | null | undefined>();
  const [pendingDeletion, setPendingDeletion] = useState<EquipmentProfile | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deletionError, setDeletionError] = useState("");

  function confirmDeletion() {
    const profileId = pendingDeletion?.id?.trim();
    if (!profileId || isDeleting) {
      setPendingDeletion(null);
      return;
    }
    const referenceValue = programmeReferenceCount?.(profileId) || 0;
    const references = typeof referenceValue === "number" ? { programmes: referenceValue, workoutDays: 0 } : referenceValue;
    if (references.programmes > 0 || references.workoutDays > 0) {
      const parts = [];
      if (references.programmes > 0) parts.push(`${references.programmes} programme${references.programmes === 1 ? "" : "s"}`);
      if (references.workoutDays > 0) parts.push(`${references.workoutDays} workout day${references.workoutDays === 1 ? "" : "s"}`);
      setDeletionError(`This profile is used by ${parts.join(" and ")}. Reassign those references before deleting it.`);
      return;
    }

    setIsDeleting(true);
    onDelete(profileId);
    setPendingDeletion(null);
    setIsDeleting(false);
  }

  if (editing !== undefined) {
    return (
      <EquipmentProfileEditor
        profile={editing || undefined}
        profiles={profiles}
        onCancel={() => setEditing(undefined)}
        onSave={(profile) => {
          onSave(profile);
          setEditing(undefined);
        }}
      />
    );
  }

  return (
    <section className="rounded-lg border border-white/10 bg-white/[0.06] p-4">
      <div className="flex items-center justify-between gap-3">
        <div><h3 className="font-bold">Equipment environments</h3><p className="mt-1 text-xs text-white/55">Reusable profiles for gym, home or travel equipment.</p></div>
        <button type="button" onClick={() => setEditing(null)} className="flex h-9 items-center gap-1 rounded-md bg-aqua px-3 text-xs font-bold text-night">
          <Plus size={15} />Create Profile
        </button>
      </div>
      {profiles.length ? (
        <div className="mt-3 space-y-2">
          {profiles.map((profile) => (
            <div key={profile.id} className="rounded-md bg-night/55 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold">{profile.name}</p>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setEditing(profile)} aria-label={`Edit ${profile.name}`}>
                    <Pencil size={15} />
                  </button>
                  <button type="button" onClick={() => { setDeletionError(""); setPendingDeletion(profile); }} aria-label={`Delete ${profile.name}`} className="text-ember">
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
              <span className={`mt-1 inline-block rounded-full px-2 py-1 text-xs font-bold ${profile.active ? "border border-aqua/30 bg-aqua/10 text-aqua" : "bg-white/10 text-white/55"}`}>
                {profile.active ? "Available" : "Unavailable"}
              </span>
              {profile.description && <p className="mt-1 text-sm text-white/60">{profile.description}</p>}
              {(() => { const value = programmeReferenceCount?.(profile.id) || 0; const references = typeof value === "number" ? { programmes: value, workoutDays: 0 } : value; return references.programmes || references.workoutDays ? <p className="mt-2 text-xs text-white/50">Used by {references.programmes ? `${references.programmes} programme${references.programmes === 1 ? "" : "s"}` : ""}{references.programmes && references.workoutDays ? " and " : ""}{references.workoutDays ? `${references.workoutDays} workout day${references.workoutDays === 1 ? "" : "s"}` : ""}</p> : null; })()}
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-3 rounded-md bg-night/55 p-4 text-sm text-white/60">No equipment profiles yet.</div>
      )}
      {pendingDeletion && (
        <div className="app-dialog-backdrop fixed inset-0 z-[60] flex items-center justify-center bg-night/90 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="delete-equipment-profile-title">
          <div className="w-full max-w-sm rounded-lg border border-white/10 bg-graphite p-5 shadow-glow">
            <h4 id="delete-equipment-profile-title" className="text-xl font-bold">Delete profile?</h4>
            <p className="mt-2 text-sm text-white/65">Delete &lsquo;{pendingDeletion.name}&rsquo;? This action cannot be undone.</p>
            {deletionError ? <p role="alert" className="mt-2 rounded-md border border-ember/30 bg-ember/10 p-2 text-sm text-ember">{deletionError}</p> : null}
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setPendingDeletion(null)} disabled={isDeleting} className="h-12 rounded-lg bg-white/[0.08] font-bold disabled:opacity-50">
                Cancel
              </button>
              <button type="button" onClick={confirmDeletion} disabled={isDeleting} className="h-12 rounded-lg bg-ember px-3 font-bold text-night disabled:opacity-50">
                Delete Profile
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
