"use client";

import { ChevronRight } from "lucide-react";
import { TccPageHeader } from "@/components/tcc-ui";
import { programmeHubData } from "@/lib/programme-hub";
import { AppState } from "@/lib/types";
import type { ProgrammeDay } from "@/lib/programme-hub";

function formatDate(date: string) {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "short" }).format(new Date(`${date}T12:00:00`));
}

function formatShortDate(date: string) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(`${date}T12:00:00`));
}

export function ProgrammeHub({ state, today, onManageProgrammes, onMoveWorkout, onRestoreMove }: { state: AppState; today: string; onManageProgrammes: () => void; onMoveWorkout?: (day: ProgrammeDay) => void; onRestoreMove?: (rescheduleId: string) => void }) {
  const programme = programmeHubData(state, today);
  return (
    <section className="tcc-dashboard-width space-y-4 pt-4 pb-40">
      <TccPageHeader title="Plan" description="Your active training week, upcoming workout and programme details." />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <details open className="min-w-0 border-y border-white/15">
          <summary className="tcc-focus flex min-h-11 cursor-pointer list-none items-center justify-between py-2 font-bold [&::-webkit-details-marker]:hidden"><span>Weekly Plan</span><span className="text-xs font-semibold text-white/50">{programme.weeklyCompletion.completed} / {programme.weeklyCompletion.planned} required</span></summary>
          <div className="border-t border-white/10">
            {programme.week.map((day) => {
              const moved = day.kind === "moved-in" || day.kind === "moved-away";
              const status = day.completed ? "Complete" : moved ? "Moved" : day.isToday ? "Today" : day.template?.optional ? "Optional" : undefined;
              const provenance = day.kind === "moved-in" && day.sourceDate
                ? `Moved from ${formatDate(day.sourceDate)}`
                : day.kind === "moved-away" && day.targetDate
                  ? `Moved to ${formatDate(day.targetDate)}`
                  : undefined;
              return <details key={day.date} className={`group border-b border-white/10 last:border-b-0 ${day.isToday ? "border-l-2 border-l-aqua bg-aqua/[0.06]" : moved ? "bg-aqua/[0.035]" : day.template ? "" : "bg-white/[0.018]"}`}>
                <summary className="tcc-focus grid min-h-11 cursor-pointer list-none grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-3 px-2 py-2 [&::-webkit-details-marker]:hidden">
                  <span className={`leading-tight ${day.isToday ? "text-aqua" : "text-white/60"}`}><span className="block text-xs font-bold">{day.dayLabel}</span><span className="block text-[10px]">{formatShortDate(day.date)}</span></span>
                  <span className="min-w-0"><span className={`block text-sm font-semibold leading-snug ${day.template ? "text-white" : "text-white/55"}`}>{day.template?.title || "Rest / Walking Day"}</span>{provenance ? <span className="mt-0.5 block text-[11px] font-semibold text-aqua">{provenance}</span> : null}</span>
                  <span className="flex items-center gap-1.5">{status ? <span className={`text-[11px] font-bold ${day.completed ? "text-aqua" : moved || day.isToday ? "text-aqua" : "text-white/50"}`}>{status}</span> : null}<ChevronRight size={15} className="text-white/35 transition-transform group-open:rotate-90" aria-hidden="true" /></span>
                </summary>
                <div className="border-t border-white/[0.06] py-3 pl-[4.75rem] pr-3 text-sm text-white/60">{day.template ? <><p>{day.template.focus}</p><p className="mt-1 text-xs text-white/45">{day.template.exercises.length} exercises</p>{day.kind === "moved-in" && day.rescheduleId && !day.completed && onRestoreMove ? <button type="button" onClick={() => onRestoreMove(day.rescheduleId!)} className="tcc-btn tcc-btn-secondary tcc-focus mt-3 h-11 px-3 text-xs">Restore original day</button> : null}{day.kind === "authored" && !day.completed && day.date >= today && onMoveWorkout ? <button type="button" onClick={() => onMoveWorkout(day)} className="tcc-btn tcc-btn-outline tcc-focus mt-3 h-11 px-3 text-xs">Move workout</button> : null}</> : <p>Recovery, walking, and scheduled check-in time.</p>}</div>
              </details>;
            })}
          </div>
        </details>

        <aside className="space-y-3 border-t border-white/[0.07] pt-4 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0" aria-label="Active programme context">
          <section>
            <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-zinc-500">Active programme</p>
            <h3 className="mt-1 text-lg font-bold leading-tight">{programme.programmeName || "No active programme"}</h3>
            {programme.programmeName ? <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/60">{programme.currentWeek ? <span>Week <strong className="text-white">{programme.currentWeek}</strong></span> : <span>Starts <strong className="text-white">{formatDate(programme.programmeStart)}</strong></span>}<span><strong className="text-white">{programme.weeklyCompletion.completed} of {programme.weeklyCompletion.planned}</strong> completed</span><span>Training mode <strong className="text-white">{programme.trainingMode === "manual" ? "Manual" : "Progressive"}</strong></span></div> : <p className="mt-2 text-sm text-white/60">Add programme sessions to see your weekly structure.</p>}
            <div className="mt-3 border-t border-white/10 pt-3 text-sm"><span className="text-[11px] font-bold uppercase tracking-[0.12em] text-white/45">Next workout</span><p className="mt-1 font-semibold leading-snug">{programme.next ? `${formatDate(programme.next.date)} · ${programme.next.template.title}${programme.next.movedFrom ? ` · moved from ${formatDate(programme.next.movedFrom)}` : ""}` : "No scheduled workout"}</p></div>
          </section>

          <button type="button" onClick={onManageProgrammes} className="tcc-btn tcc-btn-secondary tcc-focus flex w-full justify-between px-4"><span>Manage programmes</span><ChevronRight size={17} /></button>

          <details className="rounded-lg border border-white/10 bg-white/[0.06]">
            <summary className="tcc-focus cursor-pointer list-none px-3 py-3 text-sm font-bold [&::-webkit-details-marker]:hidden"><span className="flex items-center justify-between">Active programme statistics <ChevronRight size={17} className="text-white/50" /></span></summary>
            <div className="grid grid-cols-3 gap-2 border-t border-white/10 p-3 lg:grid-cols-1"><Summary label="This week" value={`${programme.weeklyCompletion.completed} / ${programme.weeklyCompletion.planned} workouts`} /><Summary label="Completed workouts" value={`${programme.completedWorkouts} workouts`} /><Summary label="All-time consistency" value={`${programme.consistency}%`} /></div>
          </details>
        </aside>
      </div>
    </section>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return <div className="rounded-md bg-night/55 p-3"><p className="text-[11px] text-white/50">{label}</p><p className="mt-1 text-sm font-bold">{value}</p></div>;
}
