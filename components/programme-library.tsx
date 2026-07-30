"use client";

import { ArrowLeft, ChevronRight, Pencil, Plus } from "lucide-react";
import { activeProgramme, formatProgrammeDate, programmeSummary } from "@/lib/programme";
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
          <div className="space-y-3">{programmes.map((programme) => <ProgrammeCard key={programme.id} programme={programme} active={active?.id === programme.id} onEdit={() => onEdit(programme.id)} />)}</div>
          <button type="button" onClick={onCreate} className="flex h-11 w-full items-center justify-center gap-2 rounded-md border border-aqua/40 bg-aqua/10 font-bold text-aqua"><Plus size={17} />Create New Programme</button>
        </>
      )}
    </section>
  );
}

function ProgrammeCard({ programme, active, onEdit }: { programme: Programme; active: boolean; onEdit: () => void }) {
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
      </dl>
      <button type="button" onClick={onEdit} className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-md bg-white/[0.09] text-sm font-bold hover:bg-white/[0.13]"><Pencil size={16} />Edit Programme<ChevronRight size={16} className="ml-auto text-white/55" /></button>
    </article>
  );
}

export function ProgrammeEntry({ mode, programme, onBack, onContinue }: { mode: "create" | "edit"; programme?: Programme; onBack: () => void; onContinue: () => void }) {
  const isCreate = mode === "create";
  return (
    <section className="space-y-4 pt-4">
      <button type="button" onClick={onBack} className="inline-flex h-10 items-center gap-2 rounded-md px-2 text-sm font-bold text-white/75 hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua"><ArrowLeft size={17} />Back to Programmes</button>
      <section className="rounded-lg border border-white/10 bg-white/[0.06] p-5">
        <p className="text-xs font-bold uppercase tracking-[0.1em] text-aqua">Programme Management</p>
        <h2 className="mt-2 text-2xl font-bold">{isCreate ? "Create Programme" : "Edit Programme"}</h2>
        {isCreate ? <p className="mt-3 text-sm leading-6 text-white/65">You are about to build a completely new training programme. Programme setup will be available in the next sprint.</p> : <><dl className="mt-4 space-y-2 text-sm"><div className="flex justify-between gap-4"><dt className="text-white/55">Programme</dt><dd className="text-right font-bold">{programme?.name}</dd></div><div className="flex justify-between gap-4"><dt className="text-white/55">Version</dt><dd className="font-bold">v{programme?.version}</dd></div><div className="flex justify-between gap-4"><dt className="text-white/55">Status</dt><dd className="font-bold">{programme?.archived ? "Archived" : "Current"}</dd></div></dl><p className="mt-4 text-sm leading-6 text-white/65">Programme configuration will be available in the next sprint.</p></>}
        <div className="mt-6 flex gap-2"><button type="button" onClick={onContinue} className="h-11 rounded-md bg-aqua px-4 font-bold text-night">Continue</button><button type="button" onClick={onBack} className="h-11 rounded-md bg-white/[0.09] px-4 font-bold">{isCreate ? "Cancel" : "Back"}</button></div>
      </section>
    </section>
  );
}
