"use client";
import { useState } from "react";
import { ResponsiveDialog } from "@/components/responsive-dialog";
import { currentBackupAvailable, prepareProgrammeImport, type ProgrammeImport } from "@/lib/programme-import";
import type { AppState } from "@/lib/types";

export function ProgrammeImportDialog({ state, onClose, onSave }: { state: AppState; onClose: () => void; onSave: (next: AppState) => void }) {
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<ProgrammeImport>();
  const validate = () => setPreview(prepareProgrammeImport(state, text, new Date().toISOString()));
  const commit = () => {
    if (!currentBackupAvailable(state)) return;
    const fresh = prepareProgrammeImport(state, text, new Date().toISOString());
    setPreview(fresh);
    if (fresh.ok) onSave(fresh.next);
  };
  return <ResponsiveDialog title="Import programme" description="Add one programme. Existing programmes, history and progression are retained." onClose={onClose} footer={<div className="flex flex-wrap gap-2"><button type="button" onClick={onClose} className="tcc-focus transition-none min-h-11 rounded-md bg-white/10 px-4 font-bold">Cancel</button><button type="button" disabled={!preview?.ok || !currentBackupAvailable(state)} onClick={commit} className="tcc-focus transition-none min-h-11 rounded-md bg-aqua px-4 font-bold text-night disabled:opacity-45">Add programme</button></div>}>
    <div className="space-y-3"><label className="block text-sm font-bold">Programme JSON<textarea data-dialog-autofocus value={text} onChange={(event) => { setText(event.target.value); setPreview(undefined); }} className="tcc-focus mt-2 min-h-40 w-full rounded-md border border-white/25 bg-night p-3 text-sm font-normal" /></label><button type="button" disabled={!text.trim()} onClick={validate} className="tcc-focus transition-none min-h-11 rounded-md border border-aqua/40 px-4 font-bold text-aqua disabled:opacity-45">Validate programme</button>
    {!currentBackupAvailable(state) ? <p role="status" className="text-sm text-white/80">Export a current JSON backup from Settings before adding this programme. You can validate it first.</p> : null}
    {preview?.ok ? <section role="status" className="space-y-2 text-sm text-white/80"><h3 className="font-bold">{preview.programme.name}</h3><p>{preview.programme.templates.length} workout days · {preview.programme.templates.reduce((sum, day) => sum + day.exercises.length, 0)} exercises · {preview.newProfiles} new equipment profiles</p><p>Start: {preview.programme.startDate} · End: {preview.programme.endDate || `${preview.programme.durationWeeks} weeks`}</p><p>{state.programmes.length ? "Saved as Available. Your active programme stays unchanged." : "Your first programme becomes active."}</p>{preview.warnings.map((warning) => <p key={warning}>{warning}</p>)}</section> : preview ? <div role="alert" className="text-sm text-ember">{preview.errors.map((error) => <p key={error}>{error}</p>)}</div> : null}</div>
  </ResponsiveDialog>;
}
