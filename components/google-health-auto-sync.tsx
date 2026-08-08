"use client";

import { useEffect, useRef } from "react";
import { GOOGLE_HEALTH_FOREGROUND_INTERVAL_MS, requestGoogleHealthSync } from "@/lib/google-health/client-sync";

function localToday() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const values = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function GoogleHealthAutoSync({ selectedDate }: { selectedDate: string }) {
  const selectedDateRef = useRef(selectedDate);
  selectedDateRef.current = selectedDate;

  useEffect(() => {
    const trigger = () => {
      if (document.visibilityState !== "visible") return;
      if (selectedDateRef.current > localToday()) return;
      void requestGoogleHealthSync(false);
    };
    trigger();
    const onVisibility = () => trigger();
    const onFocus = () => trigger();
    const onConnected = () => trigger();
    const interval = window.setInterval(trigger, GOOGLE_HEALTH_FOREGROUND_INTERVAL_MS);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    window.addEventListener("tcc-google-health-connected", onConnected);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("tcc-google-health-connected", onConnected);
      window.clearInterval(interval);
    };
  }, []);
  return null;
}
