"use client";

import { ChevronRight, Download, Settings2 } from "lucide-react";
import { programmeHubData } from "@/lib/programme-hub";
import { AppState } from "@/lib/types";

function formatDate(date: string) {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "short" }).format(new Date(`${date}T12:00:00`));
}

export function ProgrammeHub({ state, today, onOpenSettings }: { state: AppState; today: string; onOpenSettings: () => void }) {
  const programme = programmeHubData(state, today);
  return (
    <section className="space-y-4 pt-4">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-aqua">Programme overview</p>
        <h2 className="mt-1 text-2xl font-bold">Programme Hub</h2>
      </div>

      <section className="rounded-lg border border-moss/30 bg-moss/10 p-4">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-moss">Current programme</p>
        <h3 className="mt-1 text-xl font-bold">{programme.programmeName || "No active programme"}</h3>
        {programme.programmeName ? <div className="mt-4 grid grid-cols-2 gap-2 text-sm"><Summary label="Programme week" value={`Week ${programme.currentWeek}`} /><Summary label="This week" value={`${programme.weeklyCompletion.completed} of ${programme.weeklyCompletion.planned} completed`} /></div> : <p className="mt-3 text-sm text-white/60">Add programme sessions to see your weekly structure.</p>}
        <div className="mt-3 rounded-md bg-night/50 px-3 py-2 text-sm"><span className="text-white/55">Next</span><p className="mt-1 font-bold">{programme.next ? `${formatDate(programme.next.date)} - ${programme.next.template.title}` : "No scheduled workout"}</p></div>
      </section>

      <details open className="rounded-lg border border-white/10 bg-white/[0.06]">
        <summary className="cursor-pointer list-none px-4 py-4 font-bold"><span className="flex items-center justify-between gap-3">Weekly Plan <span className="text-xs font-medium text-white/55">{programme.weeklyCompletion.completed}/{programme.weeklyCompletion.planned}</span></span></summary>
        <div className="border-t border-white/10 px-3 py-2">
          {programme.week.map((day) => <details key={day.date} className={`border-b border-white/10 last:border-b-0 ${day.isToday ? "bg-aqua/[0.05]" : ""}`}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-2 py-3"><span className="flex min-w-0 items-center gap-3"><span className={`w-8 text-xs font-bold ${day.isToday ? "text-aqua" : "text-white/50"}`}>{day.dayLabel}</span><span className="truncate font-semibold">{day.template?.title || "Rest / Walking Day"}</span></span><span className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-bold ${day.completed ? "bg-moss/15 text-moss" : day.isToday ? "bg-aqua/15 text-aqua" : "bg-white/[0.07] text-white/55"}`}>{day.completed ? "Complete" : day.isToday ? "Today" : day.template?.optional ? "Optional" : day.template ? "Scheduled" : "Rest"}</span></summary>
            <div className="px-2 pb-3 text-sm text-white/60">{day.template ? <><p>{day.template.focus}</p><p className="mt-1 text-xs text-white/45">{day.template.exercises.length} exercises</p></> : <p>Recovery, walking, and scheduled check-in time.</p>}</div>
          </details>)}
        </div>
      </details>

      <details className="rounded-lg border border-white/10 bg-white/[0.06]">
        <summary className="cursor-pointer list-none px-4 py-4 font-bold"><span className="flex items-center justify-between">Manage Programme <ChevronRight size={17} className="text-white/50" /></span></summary>
        <div className="space-y-3 border-t border-white/10 p-4 text-sm">
          <button type="button" onClick={onOpenSettings} className="flex h-11 w-full items-center justify-between rounded-md bg-aqua px-3 font-bold text-night"><span className="flex items-center gap-2"><Download size={16} />Export / import programme data</span><ChevronRight size={16} /></button>
          <div className="rounded-md bg-night/55 p-3 text-white/60"><p className="flex items-center gap-2 font-semibold text-white"><Settings2 size={16} className="text-white/50" />Programme editing</p><p className="mt-1 text-xs">Edit programme, manage exercises, duplicate, templates, and archive are not available in this version.</p></div>
        </div>
      </details>

      <details className="rounded-lg border border-white/10 bg-white/[0.06]">
        <summary className="cursor-pointer list-none px-4 py-4 font-bold"><span className="flex items-center justify-between">Programme Statistics <ChevronRight size={17} className="text-white/50" /></span></summary>
        <div className="grid grid-cols-3 gap-2 border-t border-white/10 p-4"><Summary label="This week" value={`${programme.weeklyCompletion.completed}/${programme.weeklyCompletion.planned}`} /><Summary label="Completed" value={String(programme.completedWorkouts)} /><Summary label="Consistency" value={`${programme.consistency}%`} /></div>
      </details>
    </section>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return <div className="rounded-md bg-night/55 p-3"><p className="text-[11px] text-white/50">{label}</p><p className="mt-1 text-sm font-bold">{value}</p></div>;
}
