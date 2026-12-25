import type { Location } from "../api/types";

const HOME_KEY = "day-planner.home.v1";
const FLAGS_KEY = "day-planner.flags.v1";

export interface UiFlags {
  heroHintDismissed: boolean;
  calendarOfferDismissed: boolean;
}

const defaultFlags = (): UiFlags => ({
  heroHintDismissed: false,
  calendarOfferDismissed: false,
});

export function loadHome(): Location | null {
  const raw = localStorage.getItem(HOME_KEY);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as Location;
  } catch {
    return null;
  }
}

export function saveHome(location: Location): void {
  localStorage.setItem(HOME_KEY, JSON.stringify(location));
}

export function loadFlags(): UiFlags {
  const raw = localStorage.getItem(FLAGS_KEY);
  if (!raw) {
    return defaultFlags();
  }
  try {
    return { ...defaultFlags(), ...(JSON.parse(raw) as Partial<UiFlags>) };
  } catch {
    return defaultFlags();
  }
}

export function saveFlags(flags: UiFlags): void {
  localStorage.setItem(FLAGS_KEY, JSON.stringify(flags));
}
