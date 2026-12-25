import type { Location } from "../api/types";
import {
  currentFix,
  LocationError,
  rememberFix,
  type CachedFix,
  type LocationFailReason,
  locationFailReason,
} from "./locationNow";

export type LiveFix = CachedFix;

export function locationFromFix(fix: LiveFix): Location {
  return {
    label: "Current location",
    address: "Current location",
    lat: fix.lat,
    lng: fix.lng,
  };
}

function toFix(position: GeolocationPosition): LiveFix {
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

export function watchLocation(
  onFix: (fix: LiveFix) => void,
  onError: (reason: LocationFailReason) => void,
): () => void {
  if (!navigator.geolocation) {
    onError("unavailable");
    return () => undefined;
  }
  const id = navigator.geolocation.watchPosition(
    (position) => onFix(toFix(position)),
    (error) => onError(locationFailReason(error)),
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 20_000 },
  );
  return () => navigator.geolocation.clearWatch(id);
}

export async function readLiveFix(): Promise<LiveFix> {
  try {
    return await currentFix();
  } catch (error) {
    throw error instanceof LocationError ? error : new LocationError("unavailable");
  }
}
