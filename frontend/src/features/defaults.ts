import type { DayRequest, Location, Stop } from "../api/types";
import { FAKE_PLACES } from "./places";
import { browserTimeZone, todayIsoDate, zonedLocalToIso } from "./time";

export function newStopId(): string {
  return crypto.randomUUID();
}

export function emptyLocation(): Location {
  return { ...FAKE_PLACES[0] };
}

export function stopFromCalendar(event: {
  title: string;
  start_at: string;
  duration_min: number;
  location: Location;
}): Stop {
  return {
    id: newStopId(),
    title: event.title,
    location: { ...event.location },
    duration_min: event.duration_min,
    kind: "fixed",
    priority: "must",
    fixed_start: event.start_at,
    window_start: null,
    window_end: null,
    status: "pending",
  };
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

export function createSampleDay(): DayRequest {
  const date = todayIsoDate();
  const timezone = browserTimeZone();
  const pharmacy = FAKE_PLACES[1];
  const client = FAKE_PLACES[2];
  return {
    date,
    timezone,
    start_location: emptyLocation(),
    start_time: zonedLocalToIso(date, "08:00", timezone),
    end_time: zonedLocalToIso(date, "18:00", timezone),
    return_to_start: false,
    buffer_min: 5,
    stops: [
      {
        id: newStopId(),
        title: "Pharmacy",
        location: { ...pharmacy },
        duration_min: 15,
        kind: "flexible",
        priority: "must",
        fixed_start: null,
        window_start: null,
        window_end: null,
        status: "pending",
      },
      {
        id: newStopId(),
        title: "Client visit",
        location: { ...client },
        duration_min: 60,
        kind: "fixed",
        priority: "must",
        fixed_start: zonedLocalToIso(date, "10:00", timezone),
        window_start: null,
        window_end: null,
        status: "pending",
      },
    ],
  };
}

export function navigateUrl(location: Location): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${location.lat},${location.lng}&travelmode=driving`;
}
