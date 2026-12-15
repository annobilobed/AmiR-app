"use client";

import { weekKey } from "@aimr/engine";
import { useSyncExternalStore } from "react";

/** Today as "YYYY-MM-DD", updating by itself after midnight. Empty on the server. */
function useDateKey(): string {
  return useSyncExternalStore(
    (notify) => {
      const t = setInterval(notify, 60_000);
      return () => clearInterval(t);
    },
    () => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    },
    () => "",
  );
}

/** Today's weekday (0 = Monday ... 6 = Sunday) and this week's key ("2026-W51"). */
export function useToday(): { ready: boolean; day: number; week: string } {
  const key = useDateKey();
  if (!key) return { ready: false, day: 0, week: "" };
  const [y, m, d] = key.split("-").map(Number) as [number, number, number];
  const date = new Date(y, m - 1, d);
  return { ready: true, day: (date.getDay() + 6) % 7, week: weekKey(date) };
}
