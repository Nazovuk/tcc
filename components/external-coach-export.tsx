"use client";

import { Clipboard, Download } from "lucide-react";
import { useMemo, useState } from "react";
import {
  buildExternalCoachExport,
  defaultExternalCoachExportOptions,
  ExternalCoachExportOptions
} from "@/lib/external-coach-export";
import { AppState } from "@/lib/types";

export function ExternalCoachExportPanel({ state }: { state: AppState }) {
  const [options, setOptions] = useState<ExternalCoachExportOptions>(defaultExternalCoachExportOptions);
  const [copied, setCopied] = useState(false);
  const text = useMemo(() => buildExternalCoachExport(state, options), [options, state]);

  function update<K extends keyof ExternalCoachExportOptions>(key: K, value: ExternalCoachExportOptions[K]) {
    setOptions((current) => ({ ...current, [key]: value }));
  }

  async function copy() {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  function download() {
    const blob = new Blob([text], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "tcc-external-coach-export.md";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.06] p-4">
      <h3 className="font-bold">Export for External Review</h3>
      <p className="mt-1 text-xs text-white/55">
        Manual fallback only. TCC does not analyse this export.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <ExportToggle
          label="Measurements"
          checked={options.includeBodyMeasurements}
          onChange={(value) => update("includeBodyMeasurements", value)}
        />
        <ExportToggle
          label="Workouts"
          checked={options.includeWorkoutHistory}
          onChange={(value) => update("includeWorkoutHistory", value)}
        />
        <ExportToggle
          label="Volume audit"
          checked={options.includeWeeklyVolumeAudit}
          onChange={(value) => update("includeWeeklyVolumeAudit", value)}
        />
        <ExportToggle
          label="Check-in notes"
          checked={options.includeCheckInNotes}
          onChange={(value) => update("includeCheckInNotes", value)}
        />
        <ExportToggle
          label="Photo instructions"
          checked={options.includePhotoInstructions}
          onChange={(value) => update("includePhotoInstructions", value)}
        />
      </div>
      <textarea
        readOnly
        value={text}
        className="mt-3 max-h-56 min-h-40 w-full rounded-lg border border-white/10 bg-night/80 p-3 text-xs text-white/70 outline-none"
      />
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={copy}
          className="flex h-11 items-center justify-center gap-2 rounded-lg bg-aqua text-sm font-bold text-night"
        >
          <Clipboard size={16} />
          {copied ? "Copied" : "Copy Markdown"}
        </button>
        <button
          type="button"
          onClick={download}
          className="flex h-11 items-center justify-center gap-2 rounded-lg bg-white/[0.08] text-sm font-bold"
        >
          <Download size={16} />
          Download
        </button>
      </div>
    </div>
  );
}
function ExportToggle({
  label,
  checked,
  onChange
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-12 items-center justify-between gap-2 rounded-md bg-night/55 p-3 text-xs font-semibold">
      {label}
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-5 w-5 shrink-0 accent-[#60a5fa]"
      />
    </label>
  );
}
