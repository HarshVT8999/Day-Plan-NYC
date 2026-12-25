import type { DayRequest, Plan, ReplanResponse } from "../api/types";
import { withTravelMode } from "../features/defaults";

export const STORAGE_KEY = "day-planner.v1";

export interface StoredDay {
  day: DayRequest | null;
  plan: Plan | null;
  last_replan: ReplanResponse | null;
}

export const emptyStoredDay = (): StoredDay => ({
  day: null,
  plan: null,
  last_replan: null,
});

export function loadStoredDay(): StoredDay {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return emptyStoredDay();
  }
  try {
    const parsed = JSON.parse(raw) as StoredDay;
    return {
      day: parsed.day ? withTravelMode(parsed.day) : null,
      plan: parsed.plan ?? null,
      last_replan: parsed.last_replan ?? null,
    };
  } catch {
    return emptyStoredDay();
  }
}

export function saveStoredDay(value: StoredDay): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
}
