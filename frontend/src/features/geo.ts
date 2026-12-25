export interface GeoPoint {
  lat: number;
  lng: number;
}

const EARTH_M = 6371000;

export const ARRIVE_RADIUS_M = 100;
export const FAR_ARRIVE_M = 250;
export const OFF_ROUTE_M = 80;

export function distanceMeters(a: GeoPoint, b: GeoPoint): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatDistance(meters: number): string {
  if (meters < 1000) {
    return `${Math.max(1, Math.round(meters))} m`;
  }
  const km = meters / 1000;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

export function arriveRadius(accuracy: number | null | undefined): number {
  if (accuracy == null || !Number.isFinite(accuracy)) {
    return ARRIVE_RADIUS_M;
  }
  return Math.min(200, Math.max(ARRIVE_RADIUS_M, accuracy));
}

export function isNear(
  here: GeoPoint,
  dest: GeoPoint,
  accuracy?: number | null,
): boolean {
  return distanceMeters(here, dest) <= arriveRadius(accuracy);
}

export function distanceToPath(here: GeoPoint, path: GeoPoint[]): number {
  if (path.length === 0) {
    return Number.POSITIVE_INFINITY;
  }
  let best = Number.POSITIVE_INFINITY;
  for (const point of path) {
    best = Math.min(best, distanceMeters(here, point));
  }
  return best;
}
