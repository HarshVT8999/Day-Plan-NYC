import type { DayRequest, Location, PlaceHit, Stop } from "../api/types";
import { NYC_TIMEZONE, travelMode } from "./mode";
import { addMinutesIso, nowIso, todayIsoDate, zonedLocalToIso } from "./time";

const SAMPLE_PLACES: Location[] = [
  { label: "Home", address: "12 Oak Street", lat: 40.7, lng: -74.01 },
  { label: "Pharmacy", address: "88 Market Street", lat: 40.73, lng: -73.99 },
  { label: "Client office", address: "200 Park Avenue", lat: 40.75, lng: -73.98 },
];

export function newStopId(): string {
  return crypto.randomUUID();
}

export function emptyLocation(): Location {
  return { label: "", address: "", lat: null, lng: null };
}

export function locationFromPlace(place: PlaceHit): Location {
  return {
    label: place.name,
    address: place.address,
    lat: place.lat,
    lng: place.lng,
  };
}

export function stopFromPlace(place: PlaceHit): Stop {
  return {
    id: newStopId(),
    title: place.name,
    location: locationFromPlace(place),
    duration_min: 15,
    kind: "flexible",
    priority: "must",
    fixed_start: null,
    window_start: null,
    window_end: null,
    status: "pending",
  };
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

function todayWindow(date: string, timezone: string): { start: string; end: string } {
  const morning = zonedLocalToIso(date, "08:00", timezone);
  const evening = zonedLocalToIso(date, "18:00", timezone);
  const late = zonedLocalToIso(date, "23:45", timezone);
  if (date !== todayIsoDate()) {
    return { start: morning, end: evening };
  }
  const now = nowIso(timezone);
  const start = now > morning ? now : morning;
  const remainingMin = (new Date(evening).getTime() - new Date(now).getTime()) / 60000;
  const end = now >= evening || remainingMin < 180 ? late : evening;
  return { start, end: end > start ? end : late };
}

export function withTravelMode(day: DayRequest): DayRequest {
  return {
    ...day,
    travel_mode: travelMode(day.travel_mode),
    return_deadline: day.return_deadline !== false,
  };
}

export function planningDay(day: DayRequest): DayRequest {
  const next = withTravelMode(day);
  if (next.return_deadline) {
    return next;
  }
  return {
    ...next,
    end_time: zonedLocalToIso(next.date, "23:45", next.timezone),
  };
}

export function createDefaultDay(): DayRequest {
  const date = todayIsoDate();
  const timezone = NYC_TIMEZONE;
  const window = todayWindow(date, timezone);
  return {
    date,
    timezone,
    start_location: emptyLocation(),
    start_time: window.start,
    end_time: window.end,
    return_to_start: true,
    return_deadline: true,
    buffer_min: 5,
    travel_mode: "drive",
    stops: [],
  };
}

export function createSampleDay(): DayRequest {
  const date = todayIsoDate();
  const timezone = NYC_TIMEZONE;
  const pharmacy = SAMPLE_PLACES[1];
  const client = SAMPLE_PLACES[2];
  const window = todayWindow(date, timezone);
  const start = addMinutesIso(window.start, 15, timezone);
  const endCandidate = addMinutesIso(start, 8 * 60, timezone);
  const endOfDay = zonedLocalToIso(date, "23:45", timezone);
  const end =
    endCandidate < endOfDay && endCandidate.slice(0, 10) === date && endCandidate > window.end
      ? endCandidate
      : window.end > start
        ? window.end
        : endOfDay;
  let clientStart = addMinutesIso(start, 90, timezone);
  if (addMinutesIso(clientStart, 60, timezone) > end) {
    clientStart = addMinutesIso(start, 45, timezone);
  }
  return {
    date,
    timezone,
    start_location: { ...SAMPLE_PLACES[0] },
    start_time: start < end ? start : window.start,
    end_time: end > start ? end : endOfDay,
    return_to_start: true,
    return_deadline: true,
    buffer_min: 5,
    travel_mode: "drive",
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
        fixed_start: clientStart,
        window_start: null,
        window_end: null,
        status: "pending",
      },
    ],
  };
}

export function hasPlace(location: Location): boolean {
  return location.lat != null && location.lng != null;
}
