"use client";

import { useMemo, useState } from "react";
import { ResponsiveDialog } from "@/components/responsive-dialog";
import { parseLocalDate, localDateKey } from "@/lib/date-context";
import { validateWorkoutReschedule, type WorkoutRescheduleReason } from "@/lib/workout-reschedule";
import type { AppState, WorkoutReschedule, WorkoutTemplate } from "@/lib/types";

const reasonText: Record<WorkoutRescheduleReason, string> = {
  "missing-programme": "No active programme is available.",
  "source-before-today": "Choose a current or future workout.",
  "target-before-today": "Choose today or a future date.",
  "source-outside-programme": "The source date is outside the programme period.",
  "target-outside-programme": "This date is outside the programme period.",
  "source-not-authored": "This workout is no longer on the authored programme day.",
  "source-completed": "A completed workout cannot be moved.",
  "source-has-results": "A workout with recorded results cannot be moved.",
  "target-occupied": "That date already has a scheduled workout.",
  "target-session-exists": "That date already has a workout session.",
  "target-has-results": "That date already has recorded workout results.",
  "target-completed": "That date already has a completed workout.",
  "target-rescheduled": "That date is already involved in another move.",
  "same-date": "Choose a different date."
};

function formatDate(date: string) {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "short" }).format(new Date(`${date}T12:00:00`));
}

function tomorrow(date: string) {
  const value = parseLocalDate(date);
  value.setDate(value.getDate() + 1);
  return localDateKey(value);
}

export function WorkoutRescheduleDialog({ state, today, sourceDate, template, onClose, onSaved }: { state: AppState; today: string; sourceDate: string; template: WorkoutTemplate; onClose: () => void; onSaved: (value: WorkoutReschedule) => void }) {
  const [targetDate, setTargetDate] = useState(() => tomorrow(sourceDate));
  const validation = useMemo(() => {
    const programme = state.programmes.find((item) => item.id === state.activeProgrammeId);
    return programme ? validateWorkoutReschedule(state, sourceDate, template.id, targetDate, today) : { ok: false as const, reason: "missing-programme" as const };
  }, [state, sourceDate, targetDate, template.id, today]);

  return <ResponsiveDialog title={`Move ${template.title}`} description="The programme schedule will not change. Only this occurrence will move." onClose={onClose} footer={<div className="grid grid-cols-2 gap-2"><button type="button" onClick={onClose} className="h-11 rounded-md bg-white/[0.08] font-bold">Cancel</button><button type="button" disabled={!validation.ok} onClick={() => { if (validation.ok) { onSaved(validation.value); onClose(); } }} className="h-11 rounded-md bg-aqua font-bold text-night disabled:cursor-not-allowed disabled:opacity-40">Move workout</button></div>}>
    <div className="space-y-4">
      <div className="rounded-md bg-night/50 p-3 text-sm text-white/70"><p className="font-semibold text-white">{formatDate(sourceDate)}</p><p className="mt-1">Move this scheduled occurrence to a different date.</p></div>
      <label className="block text-sm font-semibold"><span>Target date</span><input type="date" min={today} value={targetDate} onChange={(event) => setTargetDate(event.target.value)} className="tcc-focus mt-2 h-11 w-full rounded-md bg-night px-3" /></label>
      {!validation.ok ? <p role="alert" className="rounded-md border border-ember/30 bg-ember/10 p-3 text-sm text-ember">{reasonText[validation.reason]}</p> : <p className="rounded-md border border-aqua/20 bg-aqua/10 p-3 text-sm text-white/70">Move {template.title} from {formatDate(sourceDate)} to {formatDate(targetDate)}?</p>}
    </div>
  </ResponsiveDialog>;
}
