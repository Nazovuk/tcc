"use client";

import { ArrowLeft, ChevronRight, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { activeProgramme, createProgramme, formatProgrammeDate, programmeDraft, programmeSummary, updateProgramme, validateProgrammeDraft, type ProgrammeDraft } from "@/lib/programme";
import type { AppState, Programme } from "@/lib/types";

function Metadata({ label, value }: { label: string; value?: string | number }) {
  if (value === undefined || value === "") return null;
  return <div><dt className="text-[11px] font-bold uppercase tracking-[0.08em] text-white/45">{label}</dt><dd className="mt-0.5 text-sm font-semibold text-white/80">{value}</dd></div>;
}

export function ProgrammeLibrary({ state, onBack, onCreate, onEdit }: { state: AppState; onBack: () => void; onCreate: () => void; onEdit: (programmeId: string) => void }) {
  const active = activeProgramme(state);
  const programmes = Array.isArray(state.programmes) ? state.programmes : [];
  return (
    <section className="space-y-4 pt-4">
      <button type="button" onClick={onBack} className="inline-flex h-10 items-center gap-2 rounded-md px-2 text-sm font-bold text-white/75 hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua"><ArrowLeft size={17} />Back to Plan</button>
      <div>
        <h2 className="text-2xl font-bold">Programmes</h2>
        <p className="mt-1 text-sm text-white/60">Create, review and manage your training programmes.</p>
      </div>
      {programmes.length === 0 ? (
        <section className="rounded-lg border border-white/10 bg-white/[0.06] p-5 text-center">
          <h3 className="font-bold">No programmes yet</h3>
          <p className="mt-2 text-sm text-white/60">Create your first training programme when you are ready.</p>
          <button type="button" onClick={onCreate} className="mt-4 inline-flex h-11 items-center gap-2 rounded-md bg-aqua px-4 font-bold text-night"><Plus size={17} />Create Programme</button>
        </section>
      ) : (
        <>
          <div className="space-y-3">{programmes.map((programme) => <ProgrammeCard key={programme.id} programme={programme} equipmentProfileName={state.equipmentProfiles?.find((profile) => profile.id === programme.equipmentProfileId)?.name} active={active?.id === programme.id} onEdit={() => onEdit(programme.id)} />)}</div>
          <button type="button" onClick={onCreate} className="flex h-11 w-full items-center justify-center gap-2 rounded-md border border-aqua/40 bg-aqua/10 font-bold text-aqua"><Plus size={17} />Create New Programme</button>
        </>
      )}
    </section>
  );
}

function ProgrammeCard({ programme, equipmentProfileName, active, onEdit }: { programme: Programme; equipmentProfileName?: string; active: boolean; onEdit: () => void }) {
  const summary = programmeSummary(programme);
  return (
    <article className="rounded-lg border border-white/10 bg-white/[0.06] p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><h3 className="truncate text-lg font-bold">{programme.name}</h3>{programme.description && <p className="mt-1 text-sm text-white/60">{programme.description}</p>}</div>
        {active && <span className="shrink-0 rounded-full bg-moss/15 px-2 py-1 text-[11px] font-bold text-moss">Active</span>}
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        <Metadata label="Version" value={`v${programme.version}`} />
        <Metadata label="Start" value={formatProgrammeDate(summary.startDate) || "Not set"} />
        <Metadata label="Duration" value={summary.durationLabel || "Not set"} />
        <Metadata label="Workout days" value={summary.workoutDays} />
        <Metadata label="Exercises" value={summary.totalExercises} />
        <Metadata label="Status" value={programme.archived ? "Archived" : "Current"} />
        <Metadata label="Equipment" value={equipmentProfileName} />
      </dl>
      <button type="button" onClick={onEdit} className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-md bg-white/[0.09] text-sm font-bold hover:bg-white/[0.13]"><Pencil size={16} />Edit Programme<ChevronRight size={16} className="ml-auto text-white/55" /></button>
    </article>
  );
}

export function ProgrammeSetupForm({ state, mode, programme, onBack, onSaved }: { state: AppState; mode: "create" | "edit"; programme?: Programme; onBack: () => void; onSaved: (nextState: AppState) => void }) {
  const isCreate = mode === "create";
  const [draft, setDraft] = useState<ProgrammeDraft>(() => programmeDraft(programme));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = () => {
    const nextErrors = validateProgrammeDraft(draft, state.programmes, state.equipmentProfiles || [], programme?.id);
    if (Object.keys(nextErrors).length) return setErrors(nextErrors);
    const now = new Date().toISOString();
    const nextState = isCreate
      ? createProgramme(state, draft, crypto.randomUUID(), now)
      : programme ? updateProgramme(state, programme.id, draft, now) : state;
    onSaved(nextState);
  };
  const updateDraft = <K extends keyof ProgrammeDraft>(key: K, value: ProgrammeDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: "" }));
  };
  return (
    <section className="space-y-4 pt-4">
      <button type="button" onClick={onBack} className="inline-flex h-10 items-center gap-2 rounded-md px-2 text-sm font-bold text-white/75 hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua"><ArrowLeft size={17} />Back to Programmes</button>
      <section className="rounded-lg border border-white/10 bg-white/[0.06] p-5">
        <p className="text-xs font-bold uppercase tracking-[0.1em] text-aqua">Programme Management</p>
        <h2 className="mt-2 text-2xl font-bold">{isCreate ? "Create Programme" : "Edit Programme"}</h2>
        <p className="mt-3 text-sm leading-6 text-white/65">{isCreate ? "Set the foundations for your new training programme. Workout days and exercises will be added next." : "Update the programme details without changing its workout structure."}</p>
        {!isCreate && <dl className="mt-4 grid grid-cols-2 gap-3 rounded-md bg-night/45 p-3 text-sm"><div><dt className="text-white/55">Version</dt><dd className="mt-0.5 font-bold">v{programme?.version}</dd></div><div><dt className="text-white/55">Status</dt><dd className="mt-0.5 font-bold">{programme?.archived ? "Archived" : "Current"}</dd></div></dl>}
        <div className="mt-5 space-y-4">
          <label className="block text-sm font-bold">Programme Name<input value={draft.name} onChange={(event) => updateDraft("name", event.target.value)} className="mt-1 h-11 w-full rounded-md border border-white/10 bg-night px-3 font-normal" aria-invalid={Boolean(errors.name)} />{errors.name && <span className="mt-1 block font-normal text-ember">{errors.name}</span>}</label>
          <label className="block text-sm font-bold">Description<textarea value={draft.description} onChange={(event) => updateDraft("description", event.target.value)} className="mt-1 min-h-20 w-full rounded-md border border-white/10 bg-night p-3 font-normal" /></label>
          <div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm font-bold">Start Date<input type="date" value={draft.startDate} onChange={(event) => updateDraft("startDate", event.target.value)} className="mt-1 h-11 w-full rounded-md border border-white/10 bg-night px-3 font-normal" aria-invalid={Boolean(errors.startDate)} />{errors.startDate && <span className="mt-1 block font-normal text-ember">{errors.startDate}</span>}</label><label className="block text-sm font-bold">Duration in Weeks<input inputMode="numeric" value={draft.durationWeeks} onChange={(event) => updateDraft("durationWeeks", event.target.value)} className="mt-1 h-11 w-full rounded-md border border-white/10 bg-night px-3 font-normal" aria-invalid={Boolean(errors.durationWeeks)} />{errors.durationWeeks && <span className="mt-1 block font-normal text-ember">{errors.durationWeeks}</span>}</label></div>
          <label className="block text-sm font-bold">Equipment Profile<select value={draft.equipmentProfileId} onChange={(event) => updateDraft("equipmentProfileId", event.target.value)} className="mt-1 h-11 w-full rounded-md border border-white/10 bg-night px-3 font-normal" aria-invalid={Boolean(errors.equipmentProfileId)}><option value="">Not set</option>{(state.equipmentProfiles || []).map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}</select>{errors.equipmentProfileId && <span className="mt-1 block font-normal text-ember">{errors.equipmentProfileId}</span>}</label>
        </div>
        <div className="mt-6 flex gap-2"><button type="button" onClick={save} className="h-11 rounded-md bg-aqua px-4 font-bold text-night">Save Programme</button><button type="button" onClick={onBack} className="h-11 rounded-md bg-white/[0.09] px-4 font-bold">Cancel</button></div>
      </section>
    </section>
  );
}
