"use client";

import { useState } from "react";
import { canonicalBodyCheckIns } from "@/lib/body-checkins";
import { prepareBackupRestore, type BackupPreparation } from "@/lib/backup-restore";
import type { AppState } from "@/lib/types";

type RestoreStep = "input" | "preview" | "confirm" | "result";

function Count({ label, value }: { label: string; value: string | number }) {
  return <div className="rounded-md bg-night/55 p-3"><p className="text-[11px] text-white/50">{label}</p><p className="mt-1 text-sm font-bold">{value}</p></div>;
}

export function BackupRestorePanel({ state, normalize, onReplace }: { state: AppState; normalize: (value: Partial<AppState>) => AppState; onReplace: (value: AppState) => boolean }) {
  const [text, setText] = useState("");
  const [step, setStep] = useState<RestoreStep>("input");
  const [preparation, setPreparation] = useState<BackupPreparation>();
  const [recoverySnapshot, setRecoverySnapshot] = useState<AppState>();
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState("");

  function validate() {
    const next = prepareBackupRestore(text, normalize);
    setPreparation(next); setError("");
    setStep(next.ok ? "preview" : "input");
  }

  function cancel() {
    setPreparation(undefined); setText(""); setError(""); setStep("input");
  }

  function restore() {
    if (restoring || !preparation?.ok) return;
    setRestoring(true); setError("");
    const snapshot = state;
    setRecoverySnapshot(snapshot);
    if (!onReplace(preparation.normalized)) { setError("TCC could not save the restored data. Your current data has not been replaced."); setRestoring(false); return; }
    setRestoring(false); setStep("result");
  }

  function undo() {
    if (restoring || !recoverySnapshot) return;
    setRestoring(true); setError("");
    if (!onReplace(recoverySnapshot)) { setError("TCC could not restore the recovery copy. Keep this page open and try again."); setRestoring(false); return; }
    setRecoverySnapshot(undefined); setPreparation(undefined); setText(""); setRestoring(false); setStep("input");
  }

  function accept() { setRecoverySnapshot(undefined); setPreparation(undefined); setText(""); setError(""); setStep("input"); }
  const preview = preparation?.ok ? preparation.preview : undefined;
  const meaningfulData = state.sessions.length > 0 || canonicalBodyCheckIns(state).length > 0 || state.programmes.length > 0;

  return <section className="rounded-lg border border-white/10 bg-white/[0.06] p-4" aria-labelledby="backup-restore-heading">
    <h3 id="backup-restore-heading" className="font-bold">Backup and restore</h3>
    <p className="mt-1 text-sm text-white/60">Export a recovery copy or preview a backup before replacing local TCC data.</p>
    {step === "input" ? <div className="mt-4 space-y-3"><label className="block text-sm font-semibold">Paste JSON backup<textarea value={text} onChange={(event) => setText(event.target.value)} placeholder="Paste JSON backup to validate" className="mt-2 min-h-28 w-full rounded-md border border-white/10 bg-night/55 p-3 text-sm font-normal outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua" /></label>{preparation && !preparation.ok ? <div role="alert" className="rounded-md border border-ember/35 bg-ember/10 p-3 text-sm text-ember">{preparation.errors.map((item) => <p key={item}>{item}</p>)}</div> : null}{preparation?.warnings.length ? <Warnings warnings={preparation.warnings} /> : null}<button type="button" onClick={validate} disabled={!text.trim()} className="h-11 w-full rounded-md bg-aqua px-4 text-sm font-bold text-night disabled:opacity-40">Validate backup</button></div> : null}
    {step === "preview" && preview ? <div className="mt-4 space-y-4"><p className="text-sm text-white/70">Preview the normalized data TCC will restore. No local data has changed.</p><Preview preview={preview} />{preparation?.warnings.length ? <Warnings warnings={preparation.warnings} /> : null}<p className="rounded-md bg-night/55 p-3 text-xs text-white/60">A recovery copy of your current data will be kept until this restore is accepted. Restoring while signed in may sync the restored data to the connected account.</p><div className="flex gap-2"><button type="button" onClick={cancel} className="h-10 flex-1 rounded-md bg-white/[0.08] text-sm font-bold">Cancel</button><button type="button" onClick={() => setStep("confirm")} className="h-10 flex-1 rounded-md border border-aqua/35 text-sm font-bold text-aqua">Continue</button></div></div> : null}
    {step === "confirm" && preview ? <div className="mt-4 space-y-4"><div className="rounded-md border border-ember/35 bg-ember/10 p-3"><h4 className="font-bold text-ember">Replace local TCC data?</h4><p className="mt-1 text-sm text-white/75">This backup will replace your current local programmes, sessions, progression, and body check-ins.</p>{meaningfulData ? <p className="mt-2 text-xs text-white/60">Your current local data contains records and will be kept as a temporary recovery copy.</p> : null}</div><Preview preview={preview} /><div className="flex gap-2"><button type="button" onClick={() => setStep("preview")} disabled={restoring} className="h-10 flex-1 rounded-md bg-white/[0.08] text-sm font-bold disabled:opacity-40">Back</button><button type="button" onClick={cancel} disabled={restoring} className="h-10 flex-1 rounded-md bg-white/[0.08] text-sm font-bold disabled:opacity-40">Cancel</button></div><button type="button" onClick={restore} disabled={restoring} className="h-11 w-full rounded-md bg-ember text-sm font-bold text-night disabled:opacity-40">{restoring ? "Restoring…" : "Restore Backup"}</button>{error ? <p role="alert" className="text-sm text-ember">{error}</p> : null}</div> : null}
    {step === "result" && preview ? <div className="mt-4 space-y-4"><div className="rounded-md border border-moss/35 bg-moss/10 p-3"><h4 className="font-bold text-moss">Backup restored</h4><p className="mt-1 text-sm text-white/75">{preview.programmes} programmes, {preview.completedSessions} completed sessions, and {preview.bodyCheckIns} body check-ins restored{preview.activeProgrammeName ? ` · Active: ${preview.activeProgrammeName}` : ""}.</p></div><p className="text-sm text-white/60">Use the restored data when you are happy with it, or return to the temporary recovery copy.</p><div className="grid grid-cols-2 gap-2"><button type="button" onClick={undo} disabled={restoring || !recoverySnapshot} className="h-11 rounded-md bg-white/[0.08] text-sm font-bold disabled:opacity-40">Undo Restore</button><button type="button" onClick={accept} disabled={restoring} className="h-11 rounded-md bg-aqua text-sm font-bold text-night disabled:opacity-40">Use Restored Data</button></div>{error ? <p role="alert" className="text-sm text-ember">{error}</p> : null}</div> : null}
  </section>;
}

function Warnings({ warnings }: { warnings: string[] }) { return <div className="rounded-md border border-aqua/25 bg-aqua/10 p-3 text-sm text-white/75"><p className="font-bold text-aqua">Restore notes</p>{warnings.map((item) => <p key={item} className="mt-1">{item}</p>)}</div>; }

function Preview({ preview }: { preview: NonNullable<Extract<BackupPreparation, { ok: true }>["preview"]> }) {
  return <div className="grid grid-cols-2 gap-2"><Count label="Backup schema" value={preview.sourceSchemaVersion ?? "Older"} /><Count label="Normalized schema" value={preview.normalizedSchemaVersion ?? "--"} /><Count label="Programmes" value={preview.programmes} /><Count label="Active programme" value={preview.activeProgrammeName || "Not set"} /><Count label="Workout templates" value={preview.templates} /><Count label="Exercises" value={preview.exercises} /><Count label="Completed sessions" value={preview.completedSessions} /><Count label="Body check-ins" value={preview.bodyCheckIns} /><Count label="Equipment profiles" value={preview.equipmentProfiles} /><Count label="Profile" value={preview.hasProfile ? "Included" : "Not included"} /><Count label="AI Coach" value={preview.hasAICoachData ? "Included" : "Not included"} />{preview.exportedAt ? <Count label="Backup date" value={new Date(preview.exportedAt).toLocaleDateString("en-GB")} /> : null}</div>;
}
