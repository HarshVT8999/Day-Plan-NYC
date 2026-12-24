import type { DayRequest, Plan, ReplanResponse } from "../api/types";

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
