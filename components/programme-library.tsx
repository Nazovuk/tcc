"use client";

import { ArrowLeft, ChevronRight, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { activeProgramme, createProgramme, createWorkoutDayDraft, formatProgrammeDate, orderedWeekdays, orderedWorkoutDays, presetWeekdays, programmeDraft, programmeSummary, updateProgramme, validateProgrammeDraft, validateWorkoutDayDrafts, workoutDayDrafts, workoutDayRemovalReason, type ProgrammeDraft, type WorkoutDayDraft } from "@/lib/programme";
import type { AppState, DayKey, Programme } from "@/lib/types";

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
  const [days, setDays] = useState<WorkoutDayDraft[]>(() => workoutDayDrafts(programme));
  const [step, setStep] = useState<1 | 2>(1);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dayErrors, setDayErrors] = useState<Record<string, string>>({});
  const [daysError, setDaysError] = useState("");
  const [editingDayId, setEditingDayId] = useState<string>();
  const continueToDays = () => {
    const nextErrors = validateProgrammeDraft(draft, state.programmes, state.equipmentProfiles || [], programme?.id);
    if (Object.keys(nextErrors).length) return setErrors(nextErrors);
    setStep(2);
  };
  const save = () => {
    const detailErrors = validateProgrammeDraft(draft, state.programmes, state.equipmentProfiles || [], programme?.id);
    const workoutDayErrors = validateWorkoutDayDrafts(days);
    if (Object.keys(detailErrors).length || workoutDayErrors.days || Object.keys(workoutDayErrors.byId).length) {
      setErrors(detailErrors);
      setDaysError(workoutDayErrors.days || "");
      setDayErrors(workoutDayErrors.byId);
      return;
    }
    const now = new Date().toISOString();
    const templates = orderedWorkoutDays(days).map(({ isExisting: _isExisting, ...template }) => template);
    const nextState = isCreate
      ? createProgramme(state, draft, crypto.randomUUID(), now, templates)
      : programme ? updateProgramme(state, programme.id, draft, now, templates) : state;
    onSaved(nextState);
  };
  const updateDraft = <K extends keyof ProgrammeDraft>(key: K, value: ProgrammeDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: "" }));
  };
  const addDay = (day: DayKey) => {
    if (days.some((item) => item.day === day)) return;
    const next = [...days, createWorkoutDayDraft(day, `template-${crypto.randomUUID()}`)];
    setDays(orderedWorkoutDays(next));
    setEditingDayId(next.at(-1)?.id);
    setDaysError("");
  };
  const applyPreset = (count: 3 | 4 | 5 | 6) => {
    if (days.length) return;
    const created = presetWeekdays(count).map((day) => createWorkoutDayDraft(day, `template-${crypto.randomUUID()}`));
    setDays(orderedWorkoutDays(created));
    setDaysError("");
  };
  const updateDay = (id: string, patch: Partial<WorkoutDayDraft>) => {
    setDays((current) => orderedWorkoutDays(current.map((day) => day.id === id ? { ...day, ...patch } : day)));
    setDayErrors((current) => ({ ...current, [id]: "" }));
  };
  const removeDay = (day: WorkoutDayDraft) => {
    const reason = workoutDayRemovalReason(day, state.sessions);
    if (reason) return setDayErrors((current) => ({ ...current, [day.id]: reason }));
    setDays((current) => current.filter((item) => item.id !== day.id));
    setEditingDayId(undefined);
  };
  return (
    <section className="space-y-4 pt-4">
      <button type="button" onClick={onBack} className="inline-flex h-10 items-center gap-2 rounded-md px-2 text-sm font-bold text-white/75 hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua"><ArrowLeft size={17} />Back to Programmes</button>
      <section className="rounded-lg border border-white/10 bg-white/[0.06] p-5">
        <p className="text-xs font-bold uppercase tracking-[0.1em] text-aqua">Programme Management</p>
        <h2 className="mt-2 text-2xl font-bold">{isCreate ? "Create Programme" : "Edit Programme"}</h2>
        <div className="mt-5 grid grid-cols-4 gap-1 rounded-md bg-night/45 p-1 text-center text-[11px] font-bold" aria-label="Programme setup progress">{["Programme Details", "Workout Days", "Exercises", "Review & Activate"].map((label, index) => <div key={label} className={`rounded px-1 py-2 ${index + 1 === step ? "bg-aqua text-night" : index + 1 < step ? "bg-moss/15 text-moss" : "text-white/45"}`}><span className="block">Step {index + 1} of 4</span><span className="mt-0.5 block leading-tight">{label}</span></div>)}</div>
        {step === 1 && <p className="mt-3 text-sm leading-6 text-white/65">{isCreate ? "Set the foundations for your new training programme." : "Update the programme details without changing its workout structure."}</p>}
        {!isCreate && <dl className="mt-4 grid grid-cols-2 gap-3 rounded-md bg-night/45 p-3 text-sm"><div><dt className="text-white/55">Version</dt><dd className="mt-0.5 font-bold">v{programme?.version}</dd></div><div><dt className="text-white/55">Status</dt><dd className="mt-0.5 font-bold">{programme?.archived ? "Archived" : "Current"}</dd></div></dl>}
        {step === 1 && <div className="mt-5 space-y-4">
          <label className="block text-sm font-bold">Programme Name<input value={draft.name} onChange={(event) => updateDraft("name", event.target.value)} className="mt-1 h-11 w-full rounded-md border border-white/10 bg-night px-3 font-normal" aria-invalid={Boolean(errors.name)} />{errors.name && <span className="mt-1 block font-normal text-ember">{errors.name}</span>}</label>
          <label className="block text-sm font-bold">Description<textarea value={draft.description} onChange={(event) => updateDraft("description", event.target.value)} className="mt-1 min-h-20 w-full rounded-md border border-white/10 bg-night p-3 font-normal" /></label>
          <div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm font-bold">Start Date<input type="date" value={draft.startDate} onChange={(event) => updateDraft("startDate", event.target.value)} className="mt-1 h-11 w-full rounded-md border border-white/10 bg-night px-3 font-normal" aria-invalid={Boolean(errors.startDate)} />{errors.startDate && <span className="mt-1 block font-normal text-ember">{errors.startDate}</span>}</label><label className="block text-sm font-bold">Duration in Weeks<input inputMode="numeric" value={draft.durationWeeks} onChange={(event) => updateDraft("durationWeeks", event.target.value)} className="mt-1 h-11 w-full rounded-md border border-white/10 bg-night px-3 font-normal" aria-invalid={Boolean(errors.durationWeeks)} />{errors.durationWeeks && <span className="mt-1 block font-normal text-ember">{errors.durationWeeks}</span>}</label></div>
          <label className="block text-sm font-bold">Equipment Profile<select value={draft.equipmentProfileId} onChange={(event) => updateDraft("equipmentProfileId", event.target.value)} className="mt-1 h-11 w-full rounded-md border border-white/10 bg-night px-3 font-normal" aria-invalid={Boolean(errors.equipmentProfileId)}><option value="">Not set</option>{(state.equipmentProfiles || []).map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}</select>{errors.equipmentProfileId && <span className="mt-1 block font-normal text-ember">{errors.equipmentProfileId}</span>}</label>
        </div>}
        {step === 1 ? <div className="mt-6 flex gap-2"><button type="button" onClick={continueToDays} className="h-11 rounded-md bg-aqua px-4 font-bold text-night">Continue to Workout Days</button><button type="button" onClick={onBack} className="h-11 rounded-md bg-white/[0.09] px-4 font-bold">Cancel</button></div> : <WorkoutDaysStep days={days} dayErrors={dayErrors} daysError={daysError} editingDayId={editingDayId} onPreset={applyPreset} onAdd={addDay} onEdit={setEditingDayId} onUpdate={updateDay} onRemove={removeDay} onBack={() => setStep(1)} onSave={save} isCreate={isCreate} />}
      </section>
    </section>
  );
}

function WorkoutDaysStep({ days, dayErrors, daysError, editingDayId, onPreset, onAdd, onEdit, onUpdate, onRemove, onBack, onSave, isCreate }: { days: WorkoutDayDraft[]; dayErrors: Record<string, string>; daysError: string; editingDayId?: string; onPreset: (count: 3 | 4 | 5 | 6) => void; onAdd: (day: DayKey) => void; onEdit: (id: string) => void; onUpdate: (id: string, patch: Partial<WorkoutDayDraft>) => void; onRemove: (day: WorkoutDayDraft) => void; onBack: () => void; onSave: () => void; isCreate: boolean }) {
  return <div className="mt-5 space-y-4"><div><h3 className="text-lg font-bold">How many training days per week?</h3><p className="mt-1 text-sm leading-6 text-white/60">Choose your weekly training structure. Exercises will be added after the workout days are saved.</p><div className="mt-3 flex flex-wrap gap-2">{([3, 4, 5, 6] as const).map((count) => <button key={count} type="button" disabled={days.length > 0} onClick={() => onPreset(count)} className="h-10 min-w-11 rounded-md bg-white/[0.09] px-3 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-45">{count}</button>)}<span className="inline-flex h-10 items-center rounded-md border border-white/10 px-3 text-sm font-bold text-white/70">Custom</span></div>{days.length > 0 && <p className="mt-2 text-xs text-white/50">Use the weekday cards below to customise your selected training days.</p>}</div>{daysError && <p role="alert" className="rounded-md border border-ember/30 bg-ember/10 p-3 text-sm text-ember">{daysError}</p>}<div className="space-y-3">{orderedWeekdays.map((weekday) => { const day = days.find((item) => item.day === weekday); return day ? <TrainingDayCard key={day.id} day={day} error={dayErrors[day.id]} editing={editingDayId === day.id} onEdit={() => onEdit(day.id)} onUpdate={onUpdate} onRemove={() => onRemove(day)} /> : <RestDayCard key={weekday} day={weekday} onAdd={() => onAdd(weekday)} />; })}</div><div className="flex flex-wrap gap-2"><button type="button" onClick={onBack} className="h-11 rounded-md bg-white/[0.09] px-4 font-bold">Back to Programme Details</button><button type="button" onClick={onSave} className="h-11 rounded-md bg-aqua px-4 font-bold text-night">{isCreate ? "Create Programme" : "Save Programme Structure"}</button></div></div>;
}

function RestDayCard({ day, onAdd }: { day: DayKey; onAdd: () => void }) { return <article className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-night/35 p-3"><div><h4 className="font-bold capitalize">{day}</h4><p className="text-sm text-white/50">Rest Day</p></div><button type="button" onClick={onAdd} className="h-10 rounded-md border border-aqua/35 px-3 text-sm font-bold text-aqua">Convert to Training Day</button></article>; }

function TrainingDayCard({ day, error, editing, onEdit, onUpdate, onRemove }: { day: WorkoutDayDraft; error?: string; editing: boolean; onEdit: () => void; onUpdate: (id: string, patch: Partial<WorkoutDayDraft>) => void; onRemove: () => void }) { return <article className="rounded-lg border border-aqua/25 bg-aqua/[0.05] p-4"><div className="flex items-start justify-between gap-3"><div><h4 className="font-bold capitalize">{day.day}</h4><p className="mt-1 text-sm text-white/60">{day.title || "Untitled workout"} · {day.exercises.length} exercises</p></div><button type="button" onClick={onEdit} className="h-10 rounded-md bg-white/[0.09] px-3 text-sm font-bold">Edit</button></div>{editing && <div className="mt-4 space-y-3"><label className="block text-sm font-bold">Weekday<select value={day.day} onChange={(event) => onUpdate(day.id, { day: event.target.value as DayKey })} className="mt-1 h-10 w-full rounded-md border border-white/10 bg-night px-3 font-normal">{orderedWeekdays.map((item) => <option key={item} value={item} className="capitalize">{item}</option>)}</select></label><label className="block text-sm font-bold">Workout Title<input value={day.title} onChange={(event) => onUpdate(day.id, { title: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-white/10 bg-night px-3 font-normal" /></label><label className="block text-sm font-bold">Focus<input value={day.focus} onChange={(event) => onUpdate(day.id, { focus: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-white/10 bg-night px-3 font-normal" /></label><label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={Boolean(day.optional)} onChange={(event) => onUpdate(day.id, { optional: event.target.checked })} />Optional workout</label><p className="text-sm text-white/55">Exercise count: {day.exercises.length}</p><button type="button" onClick={onRemove} className="h-10 rounded-md border border-ember/35 px-3 text-sm font-bold text-ember">Convert to Rest Day</button></div>}{error && <p role="alert" className="mt-3 text-sm text-ember">{error}</p>}</article>; }
