import type { DayRequest, Location } from "../api/types";
import { strings } from "../copy/strings";

export type LocationFailReason = "denied" | "timeout" | "unavailable";

export class LocationError extends Error {
  readonly reason: LocationFailReason;

  constructor(reason: LocationFailReason) {
    super(reason);
    this.name = "LocationError";
    this.reason = reason;
  }
}

export class LocationDeniedError extends LocationError {
  constructor() {
    super("denied");
    this.name = "LocationDeniedError";
  }
}

export interface CachedFix {
  lat: number;
  lng: number;
  accuracy: number;
  heading: number | null;
  at: number;
}

const FIX_KEY = "day-planner.fix.v1";

let lastFix: CachedFix | null = null;

function readStoredFix(): CachedFix | null {
  try {
    const raw = localStorage.getItem(FIX_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as CachedFix;
    if (!Number.isFinite(parsed.lat) || !Number.isFinite(parsed.lng) || !Number.isFinite(parsed.at)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function rememberFix(fix: CachedFix): void {
  lastFix = fix;
  try {
    localStorage.setItem(FIX_KEY, JSON.stringify(fix));
  } catch {
    // Ignore quota or private-mode storage failures.
  }
}

export function recentFix(maxAgeMs = 60_000): CachedFix | null {
  const candidate = lastFix ?? readStoredFix();
  if (!candidate) {
    return null;
  }
  if (Date.now() - candidate.at > maxAgeMs) {
    return null;
  }
  lastFix = candidate;
  return candidate;
}

export function locationFailReason(error: unknown): LocationFailReason {
  if (error instanceof LocationError) {
    return error.reason;
  }
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = Number((error as GeolocationPositionError).code);
    if (code === 1) {
      return "denied";
    }
    if (code === 3) {
      return "timeout";
    }
  }
  return "unavailable";
}

export function locationFailMessage(error: unknown, purpose: "start" | "drive"): string {
  const reason = locationFailReason(error);
  if (purpose === "start") {
    return reason === "denied" ? strings.locationStartDenied : strings.locationStartTimeout;
  }
  return reason === "denied" ? strings.locationDenied : strings.locationDriveTimeout;
}

function toFix(position: GeolocationPosition): CachedFix {
  const fix = {
    lat: position.coords.latitude,
    lng: position.coords.longitude,
    accuracy: position.coords.accuracy,
    heading: Number.isFinite(position.coords.heading) ? position.coords.heading : null,
    at: position.timestamp || Date.now(),
  };
  rememberFix(fix);
  return fix;
}

function readPosition(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

function watchPosition(options: PositionOptions, timeoutMs: number): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (callback: () => void) => {
      if (settled) {
        return;
      }
      settled = true;
      window.clearTimeout(timer);
      navigator.geolocation.clearWatch(watchId);
      callback();
    };
    const watchId = navigator.geolocation.watchPosition(
      (position) => finish(() => resolve(position)),
      (error) => {
        if (locationFailReason(error) === "denied") {
          finish(() => reject(error));
        }
      },
      options,
    );
    const timer = window.setTimeout(() => {
      finish(() => reject(new LocationError("timeout")));
    }, timeoutMs);
  });
}

export async function currentFix(): Promise<CachedFix> {
  if (!navigator.geolocation) {
    throw new LocationError("unavailable");
  }
  const cached = recentFix(5 * 60_000);
  if (cached) {
    return cached;
  }
  const attempts: PositionOptions[] = [
    { enableHighAccuracy: false, maximumAge: 300_000, timeout: 4000 },
    { enableHighAccuracy: true, maximumAge: 15_000, timeout: 12_000 },
    { enableHighAccuracy: false, maximumAge: 60_000, timeout: 12_000 },
  ];
  let lastReason: LocationFailReason = "unavailable";
  for (const options of attempts) {
    try {
      return toFix(await readPosition(options));
    } catch (error) {
      lastReason = locationFailReason(error);
      if (lastReason === "denied") {
        throw new LocationDeniedError();
      }
    }
  }
  try {
    return toFix(
      await watchPosition({ enableHighAccuracy: false, maximumAge: 300_000, timeout: 15_000 }, 15_000),
    );
  } catch (error) {
    lastReason = locationFailReason(error);
    if (lastReason === "denied") {
      throw new LocationDeniedError();
    }
  }
  const stale = recentFix(30 * 60_000);
  if (stale) {
    return stale;
  }
  throw new LocationError(lastReason);
}

export async function currentLocation(): Promise<Location> {
  const fix = await currentFix();
  return {
    label: "Current location",
    address: "Current location",
    lat: fix.lat,
    lng: fix.lng,
  };
}

export function fallbackLocation(day: DayRequest): Location {
  const done = [...day.stops].reverse().find((stop) => stop.status === "done");
  return done?.location ?? day.start_location;
}

export async function locationOrFallback(day: DayRequest): Promise<Location> {
  try {
    return await currentLocation();
  } catch {
    return fallbackLocation(day);
  }
}
