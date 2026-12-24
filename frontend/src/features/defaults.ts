import type { DayRequest, Location, Stop } from "../api/types";
import { FAKE_PLACES } from "./places";
import { browserTimeZone, todayIsoDate, zonedLocalToIso } from "./time";

export function newStopId(): string {
  return crypto.randomUUID();
}

export function emptyLocation(): Location {
  return { ...FAKE_PLACES[0] };
}

export function createStop(): Stop {
  return {
    id: newStopId(),
    title: FAKE_PLACES[1].label,
    location: { ...FAKE_PLACES[1] },
    duration_min: 15,
    kind: "flexible",
    priority: "must",
    fixed_start: null,
    window_start: null,
    window_end: null,
    status: "pending",
  };
}

export function createDefaultDay(): DayRequest {
  const date = todayIsoDate();
  const timezone = browserTimeZone();
  return {
    date,
    timezone,
    start_location: emptyLocation(),
    start_time: zonedLocalToIso(date, "08:00", timezone),
    end_time: zonedLocalToIso(date, "18:00", timezone),
    return_to_start: false,
    buffer_min: 5,
    stops: [],
  };
}

export function navigateUrl(location: Location): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${location.lat},${location.lng}&travelmode=driving`;
}
