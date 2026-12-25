import type { TravelMode } from "../api/types";
import { strings } from "../copy/strings";

export const NYC_CENTER = "40.7580,-73.9855";
export const NYC_LAT = 40.758;
export const NYC_LNG = -73.9855;
export const NYC_TIMEZONE = "America/New_York";

export function travelMode(value: string | null | undefined): TravelMode {
  if (value === "walk" || value === "bike" || value === "drive") {
    return value;
  }
  return "drive";
}

export function modeLabel(mode: TravelMode): string {
  if (mode === "walk") {
    return strings.modeWalk;
  }
  if (mode === "bike") {
    return strings.modeBike;
  }
  return strings.modeDrive;
}

export function modeMetric(mode: TravelMode): string {
  if (mode === "walk") {
    return strings.metricWalk;
  }
  if (mode === "bike") {
    return strings.metricBike;
  }
  return strings.metricDrive;
}

export function googleTravelMode(mode: TravelMode): "DRIVING" | "WALKING" | "BICYCLING" {
  if (mode === "walk") {
    return "WALKING";
  }
  if (mode === "bike") {
    return "BICYCLING";
  }
  return "DRIVING";
}

export function osmProfile(mode: TravelMode): { base: string; profile: string } {
  if (mode === "walk") {
    return { base: "https://routing.openstreetmap.de/routed-foot", profile: "foot" };
  }
  if (mode === "bike") {
    return { base: "https://routing.openstreetmap.de/routed-bike", profile: "bike" };
  }
  return { base: "https://router.project-osrm.org", profile: "driving" };
}
