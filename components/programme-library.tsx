"use client";

import { Archive as ArchiveIcon, ArrowLeft, ChevronDown, ChevronRight, MoreHorizontal, Pencil, Plus, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ProgrammeImportDialog } from "@/components/programme-import-dialog";
import { ExerciseCataloguePicker } from "@/components/exercise-catalogue-picker";
import { catalogueCompatible, equipmentPreset, exerciseEquipmentIssue } from "@/lib/exercise-equipment";
import { exerciseLoadLabel } from "@/lib/exercise-prescription";
import { exerciseFromCatalogue } from "@/lib/exercise-catalogue";
import { getExerciseMedia } from "@/lib/exercise-media";
import { localDateKey } from "@/lib/date-context";
import { ResponsiveDialog } from "@/components/responsive-dialog";
import { activeProgramme, archiveProgramme, createUniqueProgrammeEntityId, createWorkoutDayDraft, effectiveWorkoutDayEquipmentProfileId, exerciseDraft, exerciseFromDraft, exerciseRemovalReason, formatProgrammeDate, orderedWeekdays, orderedWorkoutDays, presetWeekdays, programmeDraft, programmeSummary, programmeSwitchBlockReason, programmeTrainingMode, programmeWizardHasChanges, restoreProgramme, saveProgrammeWizard, switchActiveProgramme, validateExerciseDraft, validateProgrammeDraft, validateNewProgrammePeriod, validateProgrammeExercises, validateProgrammeWizard, validateWorkoutDayDrafts, workoutDayDrafts, workoutDayRemovalReason, type ExerciseDraft, type ProgrammeDraft, type WorkoutDayDraft } from "@/lib/programme";
import type { AppState, DayKey, EquipmentProfile, Programme } from "@/lib/types";

function Metadata({ label, value }: { label: string; value?: string | number }) {
  if (value === undefined || value === "") return null;
  return <div><dt className="text-[11px] font-bold uppercase tracking-[0.08em] text-white/45">{label}</dt><dd className="mt-0.5 text-sm font-semibold text-white/80">{value}</dd></div>;
}

type LifecycleFeedback = { tone: "success" | "error"; message: string };

export function ProgrammeLibrary({ state, today, onBack, onCreate, onEdit, onStateChange, notice }: { state: AppState; today: string; onBack: () => void; onCreate: () => void; onEdit: (programmeId: string) => void; onStateChange: (nextState: AppState) => void; notice?: string }) {
  const [importOpen, setImportOpen] = useState(false);
  const active = activeProgramme(state);
  const programmes = Array.isArray(state.programmes) ? state.programmes : [];
  const available = programmes.filter((programme) => !programme.archived && programme.id !== active?.id);
  const archived = programmes.filter((programme) => programme.archived);
  const [switchTarget, setSwitchTarget] = useState<Programme>();
  const [archiveTarget, setArchiveTarget] = useState<Programme>();
  const [feedback, setFeedback] = useState<LifecycleFeedback>();
  const requestSwitch = (programme: Programme) => {
    const reason = programmeSwitchBlockReason(state, programme.id, today);
    if (reason === "workout-in-progress") {
      setFeedback({ tone: "error", message: "Finish or undo the current workout before switching programmes." });
      return;
    }
    if (reason) {
      setFeedback({ tone: "error", message: reason === "archived-programme" ? "Restore this programme before using it." : "This programme is no longer available." });
      return;
    }
    setFeedback(undefined);
    setSwitchTarget(programme);
  };
  const confirmSwitch = () => {
    if (!switchTarget) return;
    const next = switchActiveProgramme(state, switchTarget.id, today);
    if (next === state) {
      setSwitchTarget(undefined);
      setFeedback({ tone: "error", message: "The programme could not be activated. Review the current workout and try again." });
      return;
    }
    onStateChange(next);
    setSwitchTarget(undefined);
    setFeedback({ tone: "success", message: `${switchTarget.name} is now active.` });
  };
  const confirmArchive = () => {
    if (!archiveTarget) return;
    const next = archiveProgramme(state, archiveTarget.id);
    if (next === state) {
      setArchiveTarget(undefined);
      setFeedback({ tone: "error", message: archiveTarget.id === state.activeProgrammeId ? "Switch to another programme before archiving this one." : "The programme could not be archived." });
      return;
    }
    onStateChange(next);
    setArchiveTarget(undefined);
    setFeedback({ tone: "success", message: `${archiveTarget.name} was archived.` });
  };
  const restore = (programme: Programme) => {
    const next = restoreProgramme(state, programme.id);
    if (next === state) return setFeedback({ tone: "error", message: "The programme could not be restored." });
    onStateChange(next);
    setFeedback({ tone: "success", message: `${programme.name} is available again.` });
  };
  return (
    <section className="space-y-4 pt-4">
      <button type="button" onClick={onBack} className="inline-flex h-10 items-center gap-2 rounded-md px-2 text-sm font-bold text-white/75 hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua"><ArrowLeft size={17} />Back to Plan</button>
      <div>
        <h2 className="text-2xl font-bold">Programmes</h2>
        <p className="mt-1 text-sm text-white/60">Create, review and manage your training programmes.</p>
      </div>
      {notice && <p role="status" className="rounded-lg border border-aqua/30 bg-[#18181c] p-3 text-sm font-medium text-zinc-100">{notice}</p>}
      {feedback && <p role={feedback.tone === "error" ? "alert" : "status"} className={`rounded-lg border p-3 text-sm font-medium ${feedback.tone === "error" ? "border-ember/30 bg-ember/10 text-ember" : "border-aqua/30 bg-[#18181c] text-zinc-100"}`}>{feedback.message}</p>}
      {programmes.length === 0 ? (
        <section className="rounded-lg border border-white/10 bg-white/[0.06] p-5 text-center">
          <h3 className="font-bold">No programmes yet</h3>
          <p className="mt-2 text-sm text-white/60">Create your first training programme when you are ready.</p>
          <button type="button" onClick={onCreate} className="mt-4 inline-flex h-11 items-center gap-2 rounded-md bg-aqua px-4 font-bold text-night"><Plus size={17} />Create Programme</button>
        </section>
      ) : (
        <>
          {active ? <section aria-labelledby="active-programme-heading" className="space-y-2"><h3 id="active-programme-heading" className="text-sm font-bold uppercase tracking-[0.08em] text-white/55">Active programme</h3><ProgrammeCard programme={active} equipmentProfileName={state.equipmentProfiles?.find((profile) => profile.id === active.equipmentProfileId)?.name} status="active" onEdit={() => onEdit(active.id)} /></section> : available.length ? <p role="status" className="rounded-md border border-aqua/30 bg-aqua/[0.06] p-3 text-sm text-white/75">No active programme. Choose an available programme to power Today and Plan.</p> : null}
          {available.length ? <section aria-labelledby="available-programmes-heading" className="space-y-2"><h3 id="available-programmes-heading" className="text-sm font-bold uppercase tracking-[0.08em] text-white/55">Available programmes</h3><div className="space-y-3">{available.map((programme) => <ProgrammeCard key={programme.id} programme={programme} equipmentProfileName={state.equipmentProfiles?.find((profile) => profile.id === programme.equipmentProfileId)?.name} status="available" onEdit={() => onEdit(programme.id)} onUse={() => requestSwitch(programme)} onArchive={() => setArchiveTarget(programme)} />)}</div></section> : null}
          {archived.length ? <details className="group rounded-lg border border-white/10 bg-white/[0.04]"><summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-bold text-white/75 hover:bg-white/[0.04] focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua [&::-webkit-details-marker]:hidden"><span>Archived programmes <span className="ml-1 text-white/45">({archived.length})</span></span><ChevronDown size={17} className="shrink-0 transition-transform motion-reduce:transition-none group-open:rotate-180" /></summary><div className="space-y-3 border-t border-white/10 p-3">{archived.map((programme) => <ProgrammeCard key={programme.id} programme={programme} equipmentProfileName={state.equipmentProfiles?.find((profile) => profile.id === programme.equipmentProfileId)?.name} status="archived" onRestore={() => restore(programme)} />)}</div></details> : null}
          <button type="button" onClick={onCreate} className="flex h-11 w-full items-center justify-center gap-2 rounded-md border border-aqua/40 bg-aqua/10 font-bold text-aqua"><Plus size={17} />Create New Programme</button>
        </>
      )}
      <button type="button" onClick={() => setImportOpen(true)} className="tcc-focus min-h-11 rounded-md border border-white/25 px-4 text-sm font-bold">Import programme</button>
      {importOpen ? <ProgrammeImportDialog state={state} onClose={() => setImportOpen(false)} onSave={(next) => { onStateChange(next); setImportOpen(false); setFeedback({ tone: "success", message: "Programme imported. Existing history is preserved." }); }} /> : null}
      {switchTarget ? <ResponsiveDialog title={`Use ${switchTarget.name}?`} description="This programme will become active for future training." onClose={() => setSwitchTarget(undefined)} footer={<div className="grid grid-cols-2 gap-2"><button type="button" data-dialog-autofocus onClick={() => setSwitchTarget(undefined)} className="h-11 rounded-md bg-white/[0.09] font-bold">Cancel</button><button type="button" onClick={confirmSwitch} className="h-11 rounded-md bg-aqua font-bold text-night">Use programme</button></div>}><ul className="space-y-2 text-sm leading-6 text-white/70"><li>Today and Plan will use this programme for future scheduling.</li><li>Your previous programme, progression and workout history will be preserved.</li><li>Current-week consistency may recalculate for the newly active programme.</li></ul></ResponsiveDialog> : null}
      {archiveTarget ? <ResponsiveDialog title={`Archive ${archiveTarget.name}?`} description="The programme will leave your available list until you restore it." onClose={() => setArchiveTarget(undefined)} footer={<div className="grid grid-cols-2 gap-2"><button type="button" data-dialog-autofocus onClick={() => setArchiveTarget(undefined)} className="h-11 rounded-md bg-white/[0.09] font-bold">Cancel</button><button type="button" onClick={confirmArchive} className="h-11 rounded-md border border-ember/40 bg-ember/10 font-bold text-ember">Archive programme</button></div>}><p className="text-sm leading-6 text-white/70">Its workout structure, progression and history will remain preserved. Restore it before using it again.</p></ResponsiveDialog> : null}
    </section>
  );
}

function ProgrammeCard({ programme, equipmentProfileName, status, onEdit, onUse, onArchive, onRestore }: { programme: Programme; equipmentProfileName?: string; status: "active" | "available" | "archived"; onEdit?: () => void; onUse?: () => void; onArchive?: () => void; onRestore?: () => void }) {
  const summary = programmeSummary(programme);
  return (
    <article className="rounded-lg border border-white/10 bg-white/[0.06] p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><h3 className="truncate text-lg font-bold">{programme.name}</h3>{programme.description && <p className="mt-1 text-sm text-white/60">{programme.description}</p>}</div>
        {status === "active" && <span className="shrink-0 rounded-full border border-aqua/30 bg-aqua/10 px-2 py-1 text-[11px] font-medium text-aqua">Active</span>}
        {status === "archived" && <span className="shrink-0 rounded-full border border-white/15 px-2 py-1 text-[11px] font-bold text-white/60">Archived</span>}
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        <Metadata label="Version" value={`v${programme.version}`} />
        <Metadata label="Start" value={formatProgrammeDate(summary.startDate) || "Not set"} />
        <Metadata label="Duration" value={summary.durationLabel || "Not set"} />
        <Metadata label="Workout days" value={summary.workoutDays} />
        <Metadata label="Exercises" value={summary.totalExercises} />
        <Metadata label="Status" value={programme.archived ? "Archived" : "Current"} />
        <Metadata label="Equipment" value={equipmentProfileName} />
        <Metadata label="Training mode" value={programmeTrainingMode(programme) === "manual" ? "Manual" : "Progressive"} />
      </dl>
      {status === "active" && onEdit ? <button type="button" onClick={onEdit} className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-md bg-white/[0.09] text-sm font-bold hover:bg-white/[0.13]"><Pencil size={16} />Edit Programme<ChevronRight size={16} className="ml-auto text-white/55" /></button> : null}
      {status === "available" ? <div className="mt-4 space-y-2"><button type="button" onClick={onUse} className="h-11 w-full rounded-md bg-aqua px-4 font-bold text-night">Use programme</button><div className="grid grid-cols-[1fr_auto] gap-2"><button type="button" onClick={onEdit} className="flex h-11 items-center justify-center gap-2 rounded-md bg-white/[0.09] px-4 text-sm font-bold"><Pencil size={16} />Edit</button><details className="group relative"><summary aria-label={`More actions for ${programme.name}`} className="flex h-11 min-w-11 cursor-pointer list-none items-center justify-center gap-2 rounded-md border border-white/10 px-3 text-sm font-bold text-white/70 hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua [&::-webkit-details-marker]:hidden"><MoreHorizontal size={18} /><span className="sr-only sm:not-sr-only">More</span></summary><div className="mt-2 rounded-md border border-white/10 bg-night p-1"><button type="button" onClick={onArchive} className="flex h-11 w-full items-center gap-2 rounded px-3 text-left text-sm font-bold text-ember hover:bg-ember/10"><ArchiveIcon size={16} />Archive</button></div></details></div></div> : null}
      {status === "archived" ? <div className="mt-4"><p className="mb-3 text-sm text-white/55">Restore this programme before editing or using it.</p><button type="button" onClick={onRestore} className="flex h-11 w-full items-center justify-center gap-2 rounded-md border border-aqua/35 font-bold text-aqua"><RotateCcw size={16} />Restore</button></div> : null}
    </article>
  );
}

export function ProgrammeSetupForm({ state, mode, programme, onBack, onSaved }: { state: AppState; mode: "create" | "edit"; programme?: Programme; onBack: () => void; onSaved: (nextState: AppState) => void }) {
  const [pendingProfiles, setPendingProfiles] = useState<EquipmentProfile[]>([]);
  const profiles = [...(state.equipmentProfiles || []), ...pendingProfiles.filter((pending) => !state.equipmentProfiles?.some((profile) => profile.id === pending.id))];
  const setupState = { ...state, equipmentProfiles: profiles };
  const isCreate = mode === "create";
  const isFirstProgramme = isCreate && state.programmes.length === 0;
  const programmeId = useRef(programme?.id || createUniqueProgrammeEntityId(state.programmes, "programme"));
  const initialWizard = useRef({ draft: { ...programmeDraft(programme), ...(!programme ? { startDate: localDateKey() } : {}) }, days: workoutDayDrafts(programme) });
  const [draft, setDraft] = useState<ProgrammeDraft>(() => initialWizard.current.draft);
  const [days, setDays] = useState<WorkoutDayDraft[]>(() => initialWizard.current.days);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dayErrors, setDayErrors] = useState<Record<string, string>>({});
  const [daysError, setDaysError] = useState("");
  const [editingDayId, setEditingDayId] = useState<string>();
  const [selectedDayId, setSelectedDayId] = useState<string>();
  const [reviewExerciseTarget, setReviewExerciseTarget] = useState<{ dayId: string; exerciseId: string }>();
  const [saving, setSaving] = useState(false);
  const continueToDays = () => {
    const nextErrors = { ...validateProgrammeDraft(draft, state.programmes, profiles, programme?.id), ...(isCreate ? validateNewProgrammePeriod(draft) : {}) };
    if (Object.keys(nextErrors).length) return setErrors(nextErrors);
    setStep(2);
  };
  const continueToExercises = () => { const validation = validateWorkoutDayDrafts(days); if (validation.days || Object.keys(validation.byId).length) { setDaysError(validation.days || ""); setDayErrors(validation.byId); return; } setStep(3); };
  const updateDraft = <K extends keyof ProgrammeDraft>(key: K, value: ProgrammeDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: "" }));
  };
  const selectEquipmentPreset = (kind: "home" | "gym") => {
    const profile = equipmentPreset(kind, profiles, new Date().toISOString());
    if (!profiles.some((existing) => existing.id === profile.id)) setPendingProfiles((current) => [...current, profile]);
    updateDraft("equipmentProfileId", profile.id);
  };
  const addDay = (day: DayKey) => {
    if (days.some((item) => item.day === day)) return;
    const next = [...days, createWorkoutDayDraft(day, createUniqueProgrammeEntityId(state.programmes, "template", days), draft.equipmentProfileId)];
    setDays(orderedWorkoutDays(next));
    setEditingDayId(next.at(-1)?.id);
    setDaysError("");
  };
  const applyPreset = (count: 3 | 4 | 5 | 6) => {
    if (days.length) return;
    const created = presetWeekdays(count).reduce<WorkoutDayDraft[]>((result, day) => [...result, createWorkoutDayDraft(day, createUniqueProgrammeEntityId(state.programmes, "template", result), draft.equipmentProfileId)], []);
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
  const cancel = () => { if (window.confirm("Discard unsaved programme changes?")) onBack(); };
  const isDirty = isCreate || programmeWizardHasChanges(initialWizard.current, { draft, days });
  const finalSave = () => {
    if (saving) return;
    const periodErrors = isCreate ? validateNewProgrammePeriod(draft) : {};
    if (Object.keys(periodErrors).length) { setErrors(periodErrors); setStep(1); return; }
    const validation = validateProgrammeWizard(setupState, draft, days, programme, programmeId.current);
    if (validation.errors.length) return setErrors({ review: validation.errors.join("\n") });
    if (!isDirty) return;
    setSaving(true);
    onSaved(saveProgrammeWizard(setupState, draft, days, mode, programme, programmeId.current, new Date().toISOString()));
  };
  return (
    <section className="space-y-4 pt-4">
      <button type="button" onClick={cancel} className="inline-flex h-10 items-center gap-2 rounded-md px-2 text-sm font-bold text-white/75 hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua"><ArrowLeft size={17} />Back to Programmes</button>
      <section className="rounded-lg border border-white/10 bg-white/[0.06] p-5">
        <p className="text-xs font-bold uppercase tracking-[0.1em] text-aqua">Programme Management</p>
        <h2 className="mt-2 text-2xl font-bold">{isCreate ? "Create Programme" : "Edit Programme"}</h2>
        <div className="mt-5 grid grid-cols-4 gap-1 rounded-md bg-night/45 p-1 text-center text-[11px] font-bold" aria-label="Programme setup progress">{["Programme", "Workout Days", "Exercises", "Review"].map((label, index) => <div key={label} aria-current={index + 1 === step ? "step" : undefined} className={`rounded px-1 py-2 ${index + 1 === step ? "bg-chalk text-night" : index + 1 < step ? "bg-aqua/15 text-aqua" : "text-white/45"}`}><span className="block">{index + 1}</span><span className="mt-0.5 block leading-tight">{label}</span></div>)}</div>
        {step === 1 && <p className="mt-3 text-sm leading-6 text-white/65">{isCreate ? "Set the foundations for your new training programme." : "Update the programme details without changing its workout structure."}</p>}
        {!isCreate && <dl className="mt-4 grid grid-cols-2 gap-3 rounded-md bg-night/45 p-3 text-sm"><div><dt className="text-white/55">Version</dt><dd className="mt-0.5 font-bold">v{programme?.version}</dd></div><div><dt className="text-white/55">Status</dt><dd className="mt-0.5 font-bold">{programme?.archived ? "Archived" : "Current"}</dd></div></dl>}
        {step < 4 ? <section aria-label="Equipment setup" className="mt-4 space-y-2 rounded-md border border-white/20 p-3">
          <p className="text-sm text-white/80">{profiles.length ? "Use an existing environment below, or add a quick setup." : "No equipment environments saved. Choose a quick setup, or continue with all equipment."}</p>
          <div className="flex flex-wrap gap-2">{(["home", "gym"] as const).filter((kind) => !profiles.some((profile) => profile.name.trim().toLowerCase() === kind)).map((kind) => <button key={kind} type="button" onClick={() => selectEquipmentPreset(kind)} className="tcc-focus min-h-11 rounded-md border border-aqua/40 px-3 text-sm font-bold text-aqua">{kind === "home" ? "Set up Home" : "Set up Gym"}</button>)}</div>
          <p className="text-xs text-white/75">Home: pull-up bar, 2 × fixed 10 kg dumbbells, bands. Gym: full equipment. Saved with this programme; adjustable in Settings.</p>
        </section> : null}
        {step === 1 && <div className="mt-5 space-y-4">
          <label className="block text-sm font-bold">Programme Name<input value={draft.name} onChange={(event) => updateDraft("name", event.target.value)} className="mt-1 h-11 w-full rounded-md border border-white/10 bg-night px-3 font-normal" aria-invalid={Boolean(errors.name)} />{errors.name && <span className="mt-1 block font-normal text-ember">{errors.name}</span>}</label>
          <label className="block text-sm font-bold">Description<textarea value={draft.description} onChange={(event) => updateDraft("description", event.target.value)} className="mt-1 min-h-20 w-full rounded-md border border-white/10 bg-night p-3 font-normal" /></label>
          <div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm font-bold">Start Date{isCreate ? " (required)" : ""}<input type="date" value={draft.startDate} onChange={(event) => updateDraft("startDate", event.target.value)} className="mt-1 h-11 w-full rounded-md border border-white/10 bg-night px-3 font-normal" aria-invalid={Boolean(errors.startDate)} />{errors.startDate && <span className="mt-1 block font-normal text-ember">{errors.startDate}</span>}</label><label className="block text-sm font-bold">Duration in Weeks{isCreate && !draft.endDate ? " (required)" : ""}<input inputMode="numeric" value={draft.durationWeeks} onChange={(event) => updateDraft("durationWeeks", event.target.value)} className="mt-1 h-11 w-full rounded-md border border-white/10 bg-night px-3 font-normal" aria-invalid={Boolean(errors.durationWeeks)} />{errors.durationWeeks && <span className="mt-1 block font-normal text-ember">{errors.durationWeeks}</span>}</label></div>
          <label className="block text-sm font-bold">Exact End Date (optional)<input type="date" value={draft.endDate || ""} onChange={(event) => updateDraft("endDate", event.target.value)} className="tcc-focus mt-1 h-11 w-full rounded-md border border-white/20 bg-night px-3 font-normal" /><span className="mt-1 block text-xs font-normal text-white/75">An exact end date takes precedence over duration. Weeks can be left blank when an end date is set.</span>{errors.endDate ? <span role="alert" className="text-sm text-ember">{errors.endDate}</span> : null}</label>
          <label className="block text-sm font-bold">Default equipment environment<p className="mt-1 text-xs font-normal text-white/55">Used only as the starting environment for newly created workout days. Each day can be changed independently.</p><select value={draft.equipmentProfileId} onChange={(event) => updateDraft("equipmentProfileId", event.target.value)} className="mt-1 h-11 w-full rounded-md border border-white/10 bg-night px-3 font-normal" aria-invalid={Boolean(errors.equipmentProfileId)}><option value="">All equipment (no environment)</option>{draft.equipmentProfileId && !profiles.some((profile) => profile.id === draft.equipmentProfileId) ? <option value={draft.equipmentProfileId}>Missing environment — choose another</option> : null}{(profiles).map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}</select>{errors.equipmentProfileId && <span className="mt-1 block font-normal text-ember">{errors.equipmentProfileId}</span>}</label>
          <label className="block text-sm font-bold">Training mode<p className="mt-1 text-xs font-normal text-white/55">Progressive follows TCC load rules. Manual keeps targets under your control while history and analytics continue normally.</p><select value={draft.trainingMode || "progressive"} onChange={(event) => updateDraft("trainingMode", event.target.value as ProgrammeDraft["trainingMode"])} className="mt-1 h-11 w-full rounded-md border border-white/10 bg-night px-3 font-normal" aria-invalid={Boolean(errors.trainingMode)}><option value="progressive">Progressive</option><option value="manual">Manual</option></select>{errors.trainingMode && <span className="mt-1 block font-normal text-ember">{errors.trainingMode}</span>}</label>
        </div>}
        {step === 1 ? <div className="mt-6 flex gap-2"><button type="button" onClick={continueToDays} className="h-11 rounded-md bg-aqua px-4 font-bold text-night">Continue</button><button type="button" onClick={cancel} className="h-11 rounded-md bg-white/[0.09] px-4 font-bold">Cancel</button></div> : step === 2 ? <WorkoutDaysStep days={days} profiles={profiles} defaultEquipmentProfileId={draft.equipmentProfileId} dayErrors={dayErrors} daysError={daysError} editingDayId={editingDayId} onPreset={applyPreset} onAdd={addDay} onEdit={setEditingDayId} onUpdate={updateDay} onRemove={removeDay} onBack={() => setStep(1)} onSave={continueToExercises} /> : step === 3 ? <ExercisesStep days={days} state={setupState} programme={programme} defaultEquipmentProfileId={draft.equipmentProfileId} selectedDayId={selectedDayId} requestedExercise={reviewExerciseTarget} onRequestedExerciseHandled={() => setReviewExerciseTarget(undefined)} onSelectDay={setSelectedDayId} onChange={setDays} onBack={() => setStep(2)} onContinue={() => setStep(4)} /> : <ReviewStep draft={draft} days={days} programme={programme} profiles={profiles} validation={validateProgrammeWizard(setupState, draft, days, programme, programmeId.current)} isFirstProgramme={isFirstProgramme} onStep={setStep} onOpenExercise={(dayId, exerciseId) => { setSelectedDayId(dayId); setReviewExerciseTarget({ dayId, exerciseId }); setStep(3); }} onSave={finalSave} onCancel={cancel} saving={saving} isCreate={isCreate} isDirty={isDirty} />}
      </section>
    </section>
  );
}

function WorkoutDaysStep({ days, profiles, defaultEquipmentProfileId, dayErrors, daysError, editingDayId, onPreset, onAdd, onEdit, onUpdate, onRemove, onBack, onSave }: { days: WorkoutDayDraft[]; profiles: EquipmentProfile[]; defaultEquipmentProfileId: string; dayErrors: Record<string, string>; daysError: string; editingDayId?: string; onPreset: (count: 3 | 4 | 5 | 6) => void; onAdd: (day: DayKey) => void; onEdit: (id: string) => void; onUpdate: (id: string, patch: Partial<WorkoutDayDraft>) => void; onRemove: (day: WorkoutDayDraft) => void; onBack: () => void; onSave: () => void }) {
  return <div className="mt-5 space-y-4"><div><h3 className="text-lg font-bold">How many training days per week?</h3><p className="mt-1 text-sm leading-6 text-white/60">Choose your weekly training structure. Exercises will be added after the workout days are saved.</p><div className="mt-3 flex flex-wrap gap-2">{([3, 4, 5, 6] as const).map((count) => <button key={count} type="button" disabled={days.length > 0} onClick={() => onPreset(count)} className="h-10 min-w-11 rounded-md bg-white/[0.09] px-3 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-45">{count}</button>)}<span className="inline-flex h-10 items-center rounded-md border border-white/10 px-3 text-sm font-bold text-white/70">Custom: choose days below</span></div>{days.length > 0 && <p className="mt-2 text-xs text-white/50">Use the weekday cards below to customise your selected training days.</p>}</div>{daysError && <p role="alert" className="rounded-md border border-ember/30 bg-ember/10 p-3 text-sm text-ember">{daysError}</p>}<div className="space-y-3">{orderedWeekdays.map((weekday) => { const day = days.find((item) => item.day === weekday); return day ? <TrainingDayCard key={day.id} day={day} profiles={profiles} defaultEquipmentProfileId={defaultEquipmentProfileId} error={dayErrors[day.id]} editing={editingDayId === day.id} onEdit={() => onEdit(day.id)} onUpdate={onUpdate} onRemove={() => onRemove(day)} /> : <RestDayCard key={weekday} day={weekday} onAdd={() => onAdd(weekday)} />; })}</div><div className="flex flex-wrap gap-2"><button type="button" onClick={onBack} className="h-11 rounded-md bg-white/[0.09] px-4 font-bold">Back</button><button type="button" onClick={onSave} className="h-11 rounded-md bg-aqua px-4 font-bold text-night">Continue</button></div></div>;
}

function RestDayCard({ day, onAdd }: { day: DayKey; onAdd: () => void }) { return <article className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-night/35 p-3"><div><h4 className="font-bold capitalize">{day}</h4><p className="text-sm text-white/50">Rest Day</p></div><button type="button" onClick={onAdd} className="h-10 rounded-md border border-aqua/35 px-3 text-sm font-bold text-aqua">Convert to Training Day</button></article>; }

function TrainingDayCard({ day, profiles, defaultEquipmentProfileId, error, editing, onEdit, onUpdate, onRemove }: { day: WorkoutDayDraft; profiles: EquipmentProfile[]; defaultEquipmentProfileId: string; error?: string; editing: boolean; onEdit: () => void; onUpdate: (id: string, patch: Partial<WorkoutDayDraft>) => void; onRemove: () => void }) { const effective = effectiveWorkoutDayEquipmentProfileId(day, { equipmentProfileId: defaultEquipmentProfileId || undefined }); return <article className="rounded-lg border border-aqua/25 bg-aqua/[0.05] p-4"><div className="flex items-start justify-between gap-3"><div><h4 className="font-bold capitalize">{day.day}</h4><p className="mt-1 text-sm text-white/60">{day.title || "Untitled workout"} · {day.exercises.length} exercises</p><p className="mt-1 text-xs text-white/50">Environment: {profiles.find((profile) => profile.id === effective)?.name || (effective ? "Missing environment" : "All equipment")}{!day.equipmentProfileId && effective ? " · programme default" : ""}</p></div><button type="button" onClick={onEdit} className="h-10 rounded-md bg-white/[0.09] px-3 text-sm font-bold">Edit</button></div>{editing && <div className="mt-4 space-y-3"><label className="block text-sm font-bold">Weekday<select value={day.day} onChange={(event) => onUpdate(day.id, { day: event.target.value as DayKey })} className="mt-1 h-10 w-full rounded-md border border-white/10 bg-night px-3 font-normal">{orderedWeekdays.map((item) => <option key={item} value={item} className="capitalize">{item}</option>)}</select></label><label className="block text-sm font-bold">Workout Title<input value={day.title} onChange={(event) => onUpdate(day.id, { title: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-white/10 bg-night px-3 font-normal" /></label><label className="block text-sm font-bold">Focus<input value={day.focus} onChange={(event) => onUpdate(day.id, { focus: event.target.value })} className="mt-1 h-10 w-full rounded-md border border-white/10 bg-night px-3 font-normal" /></label><label className="block text-sm font-bold">Equipment environment<select value={day.equipmentProfileId || ""} onChange={(event) => onUpdate(day.id, { equipmentProfileId: event.target.value || undefined })} className="mt-1 h-10 w-full rounded-md border border-white/10 bg-night px-3 font-normal"><option value="">Use programme default ({profiles.find((profile) => profile.id === defaultEquipmentProfileId)?.name || "Not set"})</option>{effective && !profiles.some((profile) => profile.id === effective) ? <option value={effective}>Missing environment</option> : null}{profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}</select></label><label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={Boolean(day.optional)} onChange={(event) => onUpdate(day.id, { optional: event.target.checked })} />Optional workout</label><p className="text-sm text-white/55">Exercise count: {day.exercises.length}</p><button type="button" onClick={onRemove} className="h-10 rounded-md border border-ember/35 px-3 text-sm font-bold text-ember">Convert to Rest Day</button></div>}{error && <p role="alert" className="mt-3 text-sm text-ember">{error}</p>}</article>; }

function ExercisesStep({ days, state, programme, defaultEquipmentProfileId, selectedDayId, requestedExercise, onRequestedExerciseHandled, onSelectDay, onChange, onBack, onContinue }: { days: WorkoutDayDraft[]; state: AppState; programme?: Programme; defaultEquipmentProfileId: string; selectedDayId?: string; requestedExercise?: { dayId: string; exerciseId: string }; onRequestedExerciseHandled: () => void; onSelectDay: (id?: string) => void; onChange: (days: WorkoutDayDraft[]) => void; onBack: () => void; onContinue: () => void }) {
  const [addForm, setAddForm] = useState<ExerciseDraft>();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editForm, setEditForm] = useState<ExerciseDraft>();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dayErrors, setDayErrors] = useState<Record<string, string>>({});
  const selected = days.find((day) => day.id === selectedDayId) || days[0];
  useEffect(() => {
    if (!requestedExercise || requestedExercise.dayId !== selected?.id) return;
    const exercise = selected.exercises.find((item) => item.id === requestedExercise.exerciseId);
    if (exercise) { setEditForm(exerciseDraft(exercise)); setErrors({}); }
    onRequestedExerciseHandled();
  }, [onRequestedExerciseHandled, requestedExercise, selected]);
  const replaceExercises = (templateId: string, exercises: WorkoutDayDraft["exercises"]) => onChange(days.map((day) => day.id === templateId ? { ...day, exercises } : day));
  const selectedEnvironmentId = selected ? effectiveWorkoutDayEquipmentProfileId(selected, { equipmentProfileId: defaultEquipmentProfileId || undefined }) : undefined;
  const selectedEnvironment = state.equipmentProfiles?.find((profile) => profile.id === selectedEnvironmentId);
  const saveExercise = (form: ExerciseDraft, close: () => void) => {
    if (!selected) return;
    const nextErrors = validateExerciseDraft({ ...form, ...(selectedEnvironment ? { equipmentProfileId: selectedEnvironment.id } : {}) }, state.equipmentProfiles || []);
    if (!form.isExisting && form.source?.catalogueId) {
      const issue = selectedEnvironmentId && !selectedEnvironment ? "Choose an available environment." : exerciseEquipmentIssue(form.source, selectedEnvironment);
      if (issue) nextErrors.equipmentProfileId = issue;
    }
    const previous = programme?.templates.flatMap((day) => day.exercises).find((exercise) => exercise.id === form.id);
    if (previous && previous.equipmentProfileId === form.equipmentProfileId) {
      delete nextErrors.equipmentProfileId;
      if (String(previous.targetWeightKg) === form.targetWeightKg) delete nextErrors.targetWeightKg;
      if (String(previous.maximumWeightKg ?? "") === form.maximumWeightKg) delete nextErrors.maximumWeightKg;
    }
    if (Object.keys(nextErrors).length) return setErrors(nextErrors);
    const exercise = { ...exerciseFromDraft(form), ...(form.source ? { source: form.source } : {}) };
    const exercises = form.isExisting ? selected.exercises.map((item) => item.id === exercise.id ? exercise : item) : [...selected.exercises, exercise];
    replaceExercises(selected.id, exercises); close(); setErrors({});
  };
  const removeExercise = (exercise: WorkoutDayDraft["exercises"][number]) => {
    const reason = exerciseRemovalReason(exerciseDraft(exercise), state);
    if (reason) return setErrors({ [exercise.id]: reason });
    if (window.confirm(`Remove ${exercise.name}?`)) replaceExercises(selected!.id, selected!.exercises.filter((item) => item.id !== exercise.id));
  };
  const move = (index: number, direction: -1 | 1) => { if (!selected || index + direction < 0 || index + direction >= selected.exercises.length) return; const exercises = [...selected.exercises]; [exercises[index], exercises[index + direction]] = [exercises[index + direction], exercises[index]]; replaceExercises(selected.id, exercises); };
  const continueToReview = () => { const validation = validateProgrammeExercises(days); if (Object.keys(validation).length) return setDayErrors(validation); onContinue(); };
  return (
    <div className="mt-5 space-y-4">
      <div><h3 className="text-lg font-bold">Exercises</h3><p className="mt-1 text-sm text-white/60">Choose exercises, then edit any sets, reps or load.</p></div>
      {Object.keys(dayErrors).length ? <div role="alert" className="space-y-1 rounded-md border border-ember/35 p-3 text-sm text-ember">{Object.entries(dayErrors).map(([id, error]) => <p key={id}><span className="capitalize">{days.find((day) => day.id === id)?.day}</span>: {error}</p>)}</div> : null}
      <div role="group" aria-label="Workout day" className="flex flex-wrap gap-2">{days.map((day) => <button key={day.id} type="button" aria-pressed={selected?.id === day.id} onClick={() => { onSelectDay(day.id); setAddForm(undefined); setEditForm(undefined); setErrors({}); }} className={`tcc-focus min-h-11 rounded-md border px-3 text-sm font-bold capitalize ${selected?.id === day.id ? "border-aqua bg-aqua/10 text-aqua" : "border-white/20 text-white/80"}`}>{day.day} · {day.exercises.length}</button>)}</div>
      {pickerOpen && selected ? <ExerciseCataloguePicker key={`${selected.id}-${selectedEnvironmentId || "all"}`} dayName={selected.day} exercises={selected.exercises} profile={selectedEnvironment} unresolvedEnvironment={Boolean(selectedEnvironmentId && !selectedEnvironment)} onClose={() => setPickerOpen(false)} onAdd={(ids) => {
        if ((selectedEnvironmentId && !selectedEnvironment) || ids.some((id) => !catalogueCompatible(exerciseFromCatalogue(id, "validation"), selectedEnvironment))) return;
        let nextDays = days;
        ids.forEach((catalogueId) => {
          const id = createUniqueProgrammeEntityId(state.programmes, "exercise", nextDays);
          const exercise = exerciseFromCatalogue(catalogueId, id, selectedEnvironmentId, selectedEnvironment);
          nextDays = nextDays.map((day) => day.id === selected.id ? { ...day, exercises: [...day.exercises, exercise] } : day);
        });
        onChange(nextDays); setPickerOpen(false); setDayErrors({});
      }} /> : null}
      {selected ? (
        <>
          <label className="block text-sm font-bold">Day equipment environment<select value={selected.equipmentProfileId || ""} onChange={(event) => { onChange(days.map((day) => day.id === selected.id ? { ...day, equipmentProfileId: event.target.value || undefined } : day)); setAddForm(undefined); setEditForm(undefined); }} className="tcc-focus mt-1 h-11 w-full rounded-md border border-white/20 bg-night px-3 font-normal"><option value="">Use programme default ({state.equipmentProfiles?.find((profile) => profile.id === defaultEquipmentProfileId)?.name || "All equipment"})</option>{selectedEnvironmentId && !selectedEnvironment ? <option value={selectedEnvironmentId}>Missing environment</option> : null}{state.equipmentProfiles?.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}</select></label>
          <ExerciseManager day={selected} form={addForm} errors={errors} profiles={state.equipmentProfiles || []} onAdd={() => setPickerOpen(true)} onCustom={() => { setAddForm({ ...exerciseDraft(undefined, createUniqueProgrammeEntityId(state.programmes, "exercise", days)), equipmentProfileId: selectedEnvironmentId || "" }); setErrors({}); }} onEdit={(exercise) => { setEditForm(exerciseDraft(exercise)); setErrors({}); }} onChange={setAddForm} onSave={() => addForm && saveExercise(addForm, () => setAddForm(undefined))} onRemove={removeExercise} onMove={move} />
          {selectedEnvironmentId && !selectedEnvironment ? <p role="status" className="text-sm text-amber-100">This environment is missing. Select an available environment. Existing exercises are preserved.</p> : null}
          {selectedEnvironment ? selected.exercises.map((exercise) => { const issue = exerciseEquipmentIssue(exercise, selectedEnvironment); return issue ? <p key={exercise.id} role="status" className="rounded-md border border-amber-300/25 p-3 text-sm text-amber-100">{exercise.name}: {issue} Existing exercises are preserved.</p> : null; }) : null}
        </>
      ) : null}
      {editForm && selected ? <ResponsiveDialog title="Edit Exercise" description="Update this exercise without leaving its workout day." onClose={() => { setEditForm(undefined); setErrors({}); }} footer={<div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => { setEditForm(undefined); setErrors({}); }} className="h-11 rounded-md bg-white/[0.08] text-sm font-bold">Cancel</button><button type="button" onClick={() => saveExercise(editForm, () => setEditForm(undefined))} className="h-11 rounded-md bg-aqua text-sm font-bold text-night">Save Exercise</button></div>}><ExerciseForm draft={editForm} errors={errors} profiles={state.equipmentProfiles || []} onChange={setEditForm} /></ResponsiveDialog> : null}
      <div className="flex flex-wrap gap-2"><button type="button" onClick={onBack} className="h-11 rounded-md bg-white/[0.09] px-4 font-bold">Back</button><button type="button" onClick={continueToReview} className="h-11 rounded-md bg-aqua px-4 font-bold text-night">Continue to Review</button></div>
    </div>
  );
}

function ExerciseManager({ day, form, errors, profiles, onAdd, onCustom, onEdit, onChange, onSave, onRemove, onMove }: { day: WorkoutDayDraft; form?: ExerciseDraft; errors: Record<string, string>; profiles: AppState["equipmentProfiles"]; onAdd: () => void; onCustom: () => void; onEdit: (exercise: WorkoutDayDraft["exercises"][number]) => void; onChange: (draft: ExerciseDraft) => void; onSave: () => void; onRemove: (exercise: WorkoutDayDraft["exercises"][number]) => void; onMove: (index: number, direction: -1 | 1) => void }) {
  return <section className="space-y-3">
    <h4 className="font-bold capitalize">{day.day} · {day.title}</h4>
    {day.exercises.map((exercise, index) => {
      const media = getExerciseMedia(exercise);
      return <article key={exercise.id} className="rounded-lg border border-white/10 bg-night/35 p-3">
        <div className="flex items-center gap-3">{media.thumbnailSrc ? <img src={media.thumbnailSrc} alt={media.alt} loading="lazy" width={48} height={48} className="h-12 w-12 rounded-md object-cover" /> : null}<p className="font-bold break-words">{exercise.name}</p></div>
        <p className="mt-1 text-sm text-white/75">{exercise.muscleGroup} · {exercise.prescriptionKind === "duration" ? `${exercise.targetDurationMinutes} minutes` : `${exercise.targetSets} sets · ${exercise.targetReps} reps · ${exerciseLoadLabel(exercise)} · ${exercise.restSeconds}s rest`}{exercise.effectiveFromDate ? ` · From ${formatProgrammeDate(exercise.effectiveFromDate)}` : ""}{exercise.effectiveUntilDate ? ` · Through ${formatProgrammeDate(exercise.effectiveUntilDate)}` : ""}</p>
        {errors[exercise.id] ? <p role="alert" className="mt-2 text-sm text-ember">{errors[exercise.id]}</p> : null}
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => onEdit(exercise)} className="tcc-focus min-h-11 rounded-md bg-white/[0.09] px-3 text-sm font-bold">Edit</button>
          <button type="button" onClick={() => onRemove(exercise)} className="tcc-focus min-h-11 rounded-md border border-ember/35 px-3 text-sm font-bold text-ember">Remove</button>
          <button type="button" disabled={index === 0} onClick={() => onMove(index, -1)} className="tcc-focus min-h-11 rounded-md bg-white/[0.09] px-3 text-sm font-bold disabled:opacity-40">Move Up</button>
          <button type="button" disabled={index === day.exercises.length - 1} onClick={() => onMove(index, 1)} className="tcc-focus min-h-11 rounded-md bg-white/[0.09] px-3 text-sm font-bold disabled:opacity-40">Move Down</button>
        </div>
      </article>;
    })}
    {!form ? <div className="space-y-2"><button type="button" onClick={onAdd} className="tcc-focus flex min-h-11 w-full items-center justify-center gap-2 rounded-md border border-aqua/35 text-sm font-bold text-aqua"><Plus size={17} />Add Exercise</button><button type="button" onClick={onCustom} className="tcc-focus min-h-11 text-sm font-bold text-white/75">Add custom exercise</button></div> : <ExerciseForm draft={form} errors={errors} profiles={profiles || []} onChange={onChange} onSave={onSave} />}
  </section>;
}

function ExerciseForm({ draft, errors, profiles, onChange, onSave }: { draft: ExerciseDraft; errors: Record<string, string>; profiles: NonNullable<AppState["equipmentProfiles"]>; onChange: (draft: ExerciseDraft) => void; onSave?: () => void }) {
  const set = <K extends keyof ExerciseDraft>(key: K, value: ExerciseDraft[K]) => onChange({ ...draft, [key]: value });
  const timed = draft.prescriptionKind === "duration";
  const naturallyNonProgressing = timed || Boolean(draft.loadKind) || draft.muscleGroup === "cardio" || draft.muscleGroup === "recovery";
  const progressionMode = draft.progressionMode || (naturallyNonProgressing ? "none" : "");
  const updateMuscleGroup = (value: ExerciseDraft["muscleGroup"]) => {
    onChange({ ...draft, muscleGroup: value, progressionMode: value === "cardio" || value === "recovery" ? "none" : draft.progressionMode });
  };

  return (
    <section className="rounded-lg border border-aqua/30 bg-aqua/[0.05] p-4">
      <h3 className="font-bold">{draft.isExisting ? "Edit Exercise" : "Add Exercise"}</h3>
      <div className="mt-3 space-y-3">
        <label className="block text-sm font-bold">Exercise Name<input value={draft.name} onChange={(event) => set("name", event.target.value)} className="mt-1 h-10 w-full rounded-md bg-night px-3 font-normal" />{errors.name && <span className="text-ember">{errors.name}</span>}</label>
        {timed ? <label className="block text-sm font-bold">Duration minutes<input value={draft.targetDurationMinutes || ""} inputMode="decimal" onChange={(event) => set("targetDurationMinutes", event.target.value)} aria-invalid={Boolean(errors.targetDurationMinutes)} className="tcc-focus mt-1 h-11 w-full rounded-md border border-white/25 bg-night px-3 font-normal" />{errors.targetDurationMinutes ? <span role="alert" className="text-sm text-ember">{errors.targetDurationMinutes}</span> : null}</label> : <>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-bold">Muscle Group<select value={draft.muscleGroup} onChange={(event) => updateMuscleGroup(event.target.value as ExerciseDraft["muscleGroup"])} className="mt-1 h-10 w-full rounded-md bg-night px-3 font-normal"><option value="">Not set</option>{["chest", "back", "shoulders", "biceps", "triceps", "quads", "hamstrings", "glutes", "calves", "core", "cardio", "recovery"].map((group) => <option key={group} value={group}>{group}</option>)}</select></label>
          <label className="text-sm font-bold">Sets<input value={draft.targetSets} inputMode="numeric" onChange={(event) => set("targetSets", event.target.value)} className="mt-1 h-10 w-full rounded-md bg-night px-3 font-normal" />{errors.targetSets && <span className="text-ember">{errors.targetSets}</span>}</label>
        </div>
        <label className="block text-sm font-bold">Reps<input value={draft.targetReps} onChange={(event) => set("targetReps", event.target.value)} placeholder="8-10" className="mt-1 h-10 w-full rounded-md bg-night px-3 font-normal" />{errors.targetReps && <span className="text-ember">{errors.targetReps}</span>}</label>
        <label className="block text-sm font-bold">Target RIR<input value={draft.targetRir ?? String(draft.source?.targetRir ?? 2)} inputMode="decimal" onChange={(event) => set("targetRir", event.target.value)} aria-invalid={Boolean(errors.targetRir)} className="tcc-focus mt-1 h-11 w-full rounded-md border border-white/25 bg-night px-3 font-normal" /><span className="mt-1 block text-xs font-normal text-white/75">Desired repetitions left in reserve.</span>{errors.targetRir ? <span role="alert" className="text-sm text-ember">{errors.targetRir}</span> : null}</label>
        <label className="block text-sm font-bold">Load type<select value={draft.loadKind || "external"} onChange={(event) => onChange({ ...draft, loadKind: event.target.value === "external" ? undefined : event.target.value as ExerciseDraft["loadKind"], ...(event.target.value !== "external" ? { progressionMode: "none", targetWeightKg: "", loadIncrementKg: "" } : {}) })} className="tcc-focus mt-1 h-11 w-full rounded-md bg-night px-3"><option value="external">Quantified external load</option><option value="bodyweight">Bodyweight</option><option value="mobility">Mobility · no external load</option><option value="band">Band · resistance not quantified</option></select></label>
        <label className="block text-sm font-bold">Machine load basis<select value={draft.loadBasis || ""} onChange={(event) => set("loadBasis", event.target.value as ExerciseDraft["loadBasis"] || undefined)} className="tcc-focus mt-1 h-11 w-full rounded-md bg-night px-3"><option value="">Existing equipment convention</option><option value="external-plates">External plates only</option><option value="including-sled">Total including sled</option></select>{errors.loadBasis ? <span role="alert" className="text-sm text-ember">{errors.loadBasis}</span> : null}</label>
        {draft.loadBasis === "including-sled" || draft.source?.loadMetadata?.incrementVerified !== undefined ? <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={draft.incrementVerified === true} onChange={(event) => onChange({ ...draft, incrementVerified: event.target.checked, progressionMode: event.target.checked ? "load" : "none" })} />I have verified the displayed load step</label> : null}
        {draft.loadBasis === "including-sled" ? <p className="text-xs text-white/75">No sled weight is inferred or converted. Automatic changes stay paused until equipment steps are verified.</p> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-bold">Rest seconds<input value={draft.restSeconds} inputMode="numeric" onChange={(event) => set("restSeconds", event.target.value)} className="mt-1 h-10 w-full rounded-md bg-night px-3 font-normal" /></label>
          <label className="text-sm font-bold">Target Weight kg{draft.source?.loadMetadata?.displayedLoad === "per-dumbbell" ? " per dumbbell" : ""}<input disabled={Boolean(draft.loadKind)} placeholder={draft.source?.calibrationRequired ? "Calibrate before recording" : ""} value={draft.targetWeightKg} inputMode="decimal" onChange={(event) => set("targetWeightKg", event.target.value)} className="mt-1 h-10 w-full rounded-md bg-night px-3 font-normal" />{errors.targetWeightKg && <span className="text-ember">{errors.targetWeightKg}</span>}</label>
        </div>
        <section className="rounded-md border border-white/10 bg-night/35 p-3" aria-labelledby="progression-heading">
          <h4 id="progression-heading" className="font-bold">Progression</h4>
          <label className="mt-3 block text-sm font-bold">Progression Mode<select value={progressionMode} onChange={(event) => set("progressionMode", event.target.value as ExerciseDraft["progressionMode"])} disabled={naturallyNonProgressing} className="mt-1 h-10 w-full rounded-md bg-night px-3 font-normal disabled:opacity-65"><option value="">Choose a progression mode</option><option value="load">Load Progression</option><option value="none">No Automatic Load Progression</option></select>{errors.progressionMode && <span className="mt-1 block text-ember">{errors.progressionMode}</span>}</label>
          {progressionMode === "load" ? <div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-sm font-bold">Progression Rule<select value={draft.progressionKind} onChange={(event) => set("progressionKind", event.target.value as ExerciseDraft["progressionKind"])} className="mt-1 h-10 w-full rounded-md bg-night px-3 font-normal"><option value="double-progression">Double progression</option><option value="reps-first">Reps first</option></select></label><label className="text-sm font-bold">Load Increment kg<input value={draft.loadIncrementKg} inputMode="decimal" onChange={(event) => set("loadIncrementKg", event.target.value)} className="mt-1 h-10 w-full rounded-md bg-night px-3 font-normal" />{errors.loadIncrementKg && <span className="mt-1 block text-ember">{errors.loadIncrementKg}</span>}</label></div> : <p className="mt-3 text-xs text-white/60">Today and history still record this exercise normally. TCC will not increase its target weight automatically.</p>}
          <label className="mt-3 block text-sm font-bold">Maximum Load kg <span className="font-normal text-white/55">(optional)</span><input value={draft.maximumWeightKg} inputMode="decimal" onChange={(event) => set("maximumWeightKg", event.target.value)} className="mt-1 h-10 w-full rounded-md bg-night px-3 font-normal" />{errors.maximumWeightKg && <span className="mt-1 block text-ember">{errors.maximumWeightKg}</span>}</label>
        </section>
        </>}
        <label className="block text-sm font-bold">First workout date (optional)<input type="date" value={draft.effectiveFromDate || ""} onChange={(event) => set("effectiveFromDate", event.target.value)} className="tcc-focus mt-1 h-11 w-full rounded-md border border-white/25 bg-night px-3 font-normal" />{errors.effectiveFromDate ? <span role="alert" className="text-sm text-ember">{errors.effectiveFromDate}</span> : null}</label>
        <label className="block text-sm font-bold">Equipment Profile<select value={draft.equipmentProfileId} onChange={(event) => set("equipmentProfileId", event.target.value)} className="mt-1 h-10 w-full rounded-md bg-night px-3 font-normal"><option value="">Not set</option>{profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}</select>{errors.equipmentProfileId && <span className="mt-1 block text-ember">{errors.equipmentProfileId}</span>}</label>
        <label className="block text-sm font-bold">Last workout date (optional)<input type="date" value={draft.effectiveUntilDate || ""} onChange={(event) => set("effectiveUntilDate", event.target.value)} className="tcc-focus mt-1 h-11 w-full rounded-md border border-white/25 bg-night px-3 font-normal" />{errors.effectiveUntilDate ? <span role="alert" className="text-sm text-ember">{errors.effectiveUntilDate}</span> : null}</label>
        <label className="block text-sm font-bold">Notes<textarea value={draft.note} onChange={(event) => set("note", event.target.value)} className="mt-1 min-h-16 w-full rounded-md bg-night p-3 font-normal" /></label>
        <details className="rounded-md border border-white/20 p-3"><summary className="tcc-focus flex min-h-11 cursor-pointer items-center text-sm font-bold text-white/80">Time and energy estimates</summary><p className="my-2 text-xs text-white/75">Optional estimates, not measured energy expenditure. Use zero when no estimate is provided.</p><div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-bold">Duration minutes<input value={draft.durationMinutes ?? String(draft.source?.durationMinutes ?? 0)} inputMode="decimal" onChange={(event) => set("durationMinutes", event.target.value)} aria-invalid={Boolean(errors.durationMinutes)} className="tcc-focus mt-1 h-11 w-full rounded-md border border-white/25 bg-night px-3 font-normal" />{errors.durationMinutes ? <span role="alert" className="text-sm text-ember">{errors.durationMinutes}</span> : null}</label><label className="block text-sm font-bold">MET estimate<input value={draft.met ?? String(draft.source?.met ?? 0)} inputMode="decimal" onChange={(event) => set("met", event.target.value)} aria-invalid={Boolean(errors.met)} className="tcc-focus mt-1 h-11 w-full rounded-md border border-white/25 bg-night px-3 font-normal" />{errors.met ? <span role="alert" className="text-sm text-ember">{errors.met}</span> : null}</label></div></details>
        {onSave ? <button type="button" onClick={onSave} className="h-10 rounded-md bg-aqua px-3 font-bold text-night">Save Exercise</button> : null}
      </div>
    </section>
  );
}

function ReviewStep({ draft, days, programme, profiles, validation, isFirstProgramme, onStep, onOpenExercise, onSave, onCancel, saving, isCreate, isDirty }: { draft: ProgrammeDraft; days: WorkoutDayDraft[]; programme?: Programme; profiles: NonNullable<AppState["equipmentProfiles"]>; validation: { errors: string[]; warnings: string[] }; isFirstProgramme: boolean; onStep: (step: 1 | 2 | 3 | 4) => void; onOpenExercise: (dayId: string, exerciseId: string) => void; onSave: () => void; onCancel: () => void; saving: boolean; isCreate: boolean; isDirty: boolean }) {
  const profileName = profiles.find((profile) => profile.id === draft.equipmentProfileId)?.name;
  const dayEnvironmentName = (day: WorkoutDayDraft) => profiles.find((profile) => profile.id === effectiveWorkoutDayEquipmentProfileId(day, { equipmentProfileId: draft.equipmentProfileId || undefined }))?.name || "Not set";
  const exerciseCount = days.reduce((total, day) => total + day.exercises.length, 0);
  const trainingModeLabel = draft.trainingMode === "manual" ? "Manual" : "Progressive";
  const errors = Array.from(new Set(validation.errors));
  const exerciseForError = (error: string) => {
    const name = error.match(/^Exercise (.+?):/)?.[1];
    if (!name) return undefined;
    for (const day of days) { const exercise = day.exercises.find((item) => item.name === name); if (exercise) return { dayId: day.id, exerciseId: exercise.id }; }
    return undefined;
  };
  const invalid = errors.length > 0;
  const saveDisabled = saving || invalid || !isDirty;
  return <div className="mt-5 space-y-4">
    <div><h3 className="text-lg font-bold">Review</h3><p className="mt-1 text-sm text-white/60">Review your programme before saving it.</p><p className="mt-2 text-sm font-semibold text-aqua">Training mode: {trainingModeLabel}</p></div>
    {invalid && <section role="alert" className="rounded-lg border border-ember/35 bg-ember/10 p-4"><h4 className="font-bold text-ember">Fix these items before saving</h4><ul className="mt-2 space-y-2 text-sm text-white/75">{errors.map((error) => { const target = exerciseForError(error); return <li key={error} className="flex flex-wrap items-center justify-between gap-2"><span>{error}</span>{target ? <button type="button" onClick={() => onOpenExercise(target.dayId, target.exerciseId)} className="h-8 rounded-md border border-white/15 px-2 text-xs font-bold">Open exercise</button> : null}</li>; })}</ul><div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => onStep(1)} className="h-9 rounded-md bg-white/[0.09] px-3 text-sm font-bold">Programme</button><button type="button" onClick={() => onStep(2)} className="h-9 rounded-md bg-white/[0.09] px-3 text-sm font-bold">Workout Days</button><button type="button" onClick={() => onStep(3)} className="h-9 rounded-md bg-white/[0.09] px-3 text-sm font-bold">Exercises</button></div></section>}
    {validation.warnings.length > 0 && <section role="status" className="rounded-lg border border-aqua/25 bg-aqua/[0.06] p-4"><h4 className="font-bold text-aqua">Compatibility notes</h4><ul className="mt-2 space-y-1 text-sm text-white/75">{validation.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></section>}
    <section className="rounded-lg border border-white/10 bg-night/35 p-4"><div className="flex items-start justify-between gap-3"><div><h4 className="text-lg font-bold">{draft.name || "Untitled programme"}</h4>{draft.description && <p className="mt-1 text-sm text-white/60">{draft.description}</p>}</div><button type="button" onClick={() => onStep(1)} className="h-9 rounded-md bg-white/[0.09] px-3 text-sm font-bold">Edit</button></div><dl className="mt-4 grid grid-cols-2 gap-3 text-sm"><div><dt className="text-white/55">Start</dt><dd className="font-bold">{formatProgrammeDate(draft.startDate) || "Not set"}</dd></div><div><dt className="text-white/55">Duration</dt><dd className="font-bold">{draft.endDate ? `Until ${formatProgrammeDate(draft.endDate)}` : draft.durationWeeks ? `${draft.durationWeeks} weeks` : "Not set"}</dd></div><div><dt className="text-white/55">Equipment</dt><dd className="font-bold">{profileName || "Not set"}</dd></div>{programme && <><div><dt className="text-white/55">Version</dt><dd className="font-bold">v{programme.version}</dd></div><div><dt className="text-white/55">Status</dt><dd className="font-bold">{programme.archived ? "Archived" : "Current"}</dd></div></>}</dl></section>
    <section className="rounded-lg border border-white/10 bg-night/35 p-4"><div className="flex items-center justify-between"><h4 className="font-bold">Weekly structure</h4><button type="button" onClick={() => onStep(2)} className="h-9 rounded-md bg-white/[0.09] px-3 text-sm font-bold">Edit</button></div><p className="mt-1 text-sm text-white/55">{days.length} training days · {7 - days.length} rest days · {exerciseCount} exercises</p><div className="mt-3 space-y-2">{orderedWeekdays.map((weekday) => { const day = days.find((item) => item.day === weekday); return day ? <article key={day.id} className="rounded-md border border-aqua/20 bg-aqua/[0.04] p-3"><p className="font-bold capitalize">{weekday} · {day.title}{day.optional ? " · Optional" : ""}</p>{day.focus && <p className="mt-1 text-sm text-white/60">{day.focus}</p>}<p className="mt-1 text-sm text-white/55">Environment: {dayEnvironmentName(day)}{!day.equipmentProfileId && draft.equipmentProfileId ? " · programme default" : ""} · {day.exercises.length} exercises</p><ul className="mt-2 space-y-1 text-sm text-white/75">{day.exercises.map((exercise) => <li key={exercise.id}>{exercise.name} · {exercise.prescriptionKind === "duration" ? `${exercise.targetDurationMinutes} minutes` : `${exercise.targetSets} × ${exercise.targetReps}`}</li>)}</ul></article> : <div key={weekday} className="rounded-md border border-white/10 px-3 py-2 text-sm text-white/50"><span className="font-semibold capitalize">{weekday}</span> · Rest Day</div>; })}</div></section>
    {isCreate ? <section className="rounded-xl border border-white/[0.07] bg-[#18181c] p-4 text-sm"><strong>{isFirstProgramme ? "Ready to use" : "Available after creation"}</strong><p className="mt-1 text-white/60">{isFirstProgramme ? "This is your first programme, so it will become active when created." : "Your current active programme will stay active. You can use this programme later from Programmes."}</p></section> : null}
    <div className="space-y-2"><div className="flex flex-wrap gap-2"><button type="button" onClick={() => onStep(3)} className="h-11 rounded-md bg-white/[0.09] px-4 font-bold">Back</button><button type="button" disabled={saveDisabled} onClick={onSave} className="h-11 rounded-md bg-aqua px-4 font-bold text-night disabled:opacity-45">{isCreate ? "Create Programme" : "Save Changes"}</button><button type="button" onClick={onCancel} className="h-11 rounded-md bg-white/[0.09] px-4 font-bold">Cancel</button></div>{invalid ? <p className="text-sm text-ember">Resolve the validation issues above before saving.</p> : !isDirty ? <p className="text-sm text-white/60">No changes to save.</p> : null}</div>
  </div>;
}
