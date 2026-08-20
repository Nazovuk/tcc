"use client";

import { ChevronRight } from "lucide-react";
import { TccPageHeader } from "@/components/tcc-ui";
import { programmeHubData } from "@/lib/programme-hub";
import { AppState } from "@/lib/types";
import type { ProgrammeDay } from "@/lib/programme-hub";

function formatDate(date: string) {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "short" }).format(new Date(`${date}T12:00:00`));
}

export function ProgrammeHub({ state, today, onManageProgrammes, onMoveWorkout, onRestoreMove }: { state: AppState; today: string; onManageProgrammes: () => void; onMoveWorkout?: (day: ProgrammeDay) => void; onRestoreMove?: (rescheduleId: string) => void }) {
  const programme = programmeHubData(state, today);
  return (
    <section className="tcc-dashboard-width space-y-4 pt-4 pb-40">
      <TccPageHeader title="Plan" description="Your active training week, upcoming workout and programme details." />

      <section className="rounded-lg border border-moss/30 bg-moss/10 p-4 shadow-[0_12px_32px_rgba(0,0,0,.14)]">
        <h3 className="text-xl font-bold">{programme.programmeName || "No active programme"}</h3>
        {programme.programmeName ? <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">{programme.currentWeek ? <span><span className="text-white/55">Week</span> <strong>{programme.currentWeek}</strong></span> : <span><span className="text-white/55">Starts</span> <strong>{formatDate(programme.programmeStart)}</strong></span>}<span><strong>{programme.weeklyCompletion.completed} of {programme.weeklyCompletion.planned}</strong> <span className="text-white/55">required workouts completed</span></span><span><span className="text-white/55">Training mode</span> <strong>{programme.trainingMode === "manual" ? "Manual" : "Progressive"}</strong></span></div> : <p className="mt-3 text-sm text-white/60">Add programme sessions to see your weekly structure.</p>}
        <div className="mt-3 border-t border-moss/20 pt-3 text-sm"><span className="text-xs font-bold uppercase tracking-[0.12em] text-moss">Next</span><p className="mt-1 font-bold">{programme.next ? `${formatDate(programme.next.date)} · ${programme.next.template.title}${programme.next.movedFrom ? ` · moved from ${formatDate(programme.next.movedFrom)}` : ""}` : "No scheduled workout"}</p></div>
      </section>

      <details open className="rounded-lg border border-white/10 bg-white/[0.06] shadow-[0_12px_32px_rgba(0,0,0,.14)]">
        <summary className="tcc-focus cursor-pointer list-none px-4 py-4 font-bold [&::-webkit-details-marker]:hidden">Weekly Plan</summary>
        <div className="border-t border-white/10 px-3 py-2">
          {programme.week.map((day) => <details key={day.date} className={`border-b border-white/10 last:border-b-0 ${day.isToday ? "border-l-2 border-l-aqua bg-aqua/[0.07]" : ""}`}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-2 py-3"><span className="flex min-w-0 items-center gap-3"><span className={`w-8 text-xs font-bold ${day.isToday ? "text-aqua" : "text-white/70"}`}>{day.dayLabel}</span><span className="truncate font-semibold">{day.template?.title || "Rest / Walking Day"}</span></span><span className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-bold ${day.completed ? "bg-moss/15 text-moss" : day.kind === "moved-in" || day.kind === "moved-away" ? "bg-aqua/15 text-aqua" : day.isToday ? "bg-aqua/15 text-aqua" : "bg-white/[0.07] text-white/55"}`}>{day.completed ? "Complete" : day.kind === "moved-in" || day.kind === "moved-away" ? "Moved" : day.isToday ? "Today" : day.template?.optional ? "Optional" : day.template ? "Scheduled" : "Rest"}</span></summary>
            <div className="px-2 pb-3 text-sm text-white/60">{day.template ? <><p>{day.template.focus}</p><p className="mt-1 text-xs text-white/45">{day.template.exercises.length} exercises</p>{day.kind === "moved-in" && day.sourceDate ? <p className="mt-2 text-xs font-semibold text-aqua">Moved from {formatDate(day.sourceDate)}</p> : null}{day.kind === "moved-away" && day.targetDate ? <p className="mt-2 text-xs font-semibold text-aqua">Moved to {formatDate(day.targetDate)}</p> : null}{day.kind === "moved-in" && day.rescheduleId && !day.completed && onRestoreMove ? <button type="button" onClick={() => onRestoreMove(day.rescheduleId!)} className="tcc-btn tcc-btn-secondary tcc-focus mt-3 h-10 px-3 text-xs">Restore original day</button> : null}{day.kind === "authored" && !day.completed && day.date >= today && onMoveWorkout ? <button type="button" onClick={() => onMoveWorkout(day)} className="tcc-btn tcc-btn-outline tcc-focus mt-3 h-10 px-3 text-xs">Move workout</button> : null}</> : <p>Recovery, walking, and scheduled check-in time.</p>}</div>
          </details>)}
        </div>
      </details>

      <button type="button" onClick={onManageProgrammes} className="tcc-btn tcc-btn-secondary tcc-focus flex w-full justify-between px-4"><span>Manage programmes</span><ChevronRight size={17} /></button>

      <details className="rounded-lg border border-white/10 bg-white/[0.06]">
        <summary className="tcc-focus cursor-pointer list-none px-4 py-4 font-bold [&::-webkit-details-marker]:hidden"><span className="flex items-center justify-between">Active programme statistics <ChevronRight size={17} className="text-white/50" /></span></summary>
        <div className="grid grid-cols-3 gap-2 border-t border-white/10 p-4"><Summary label="This week" value={`${programme.weeklyCompletion.completed} / ${programme.weeklyCompletion.planned} workouts`} /><Summary label="Completed workouts" value={`${programme.completedWorkouts} workouts`} /><Summary label="All-time consistency" value={`${programme.consistency}%`} /></div>
      </details>
    </section>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return <div className="rounded-md bg-night/55 p-3"><p className="text-[11px] text-white/50">{label}</p><p className="mt-1 text-sm font-bold">{value}</p></div>;
}
