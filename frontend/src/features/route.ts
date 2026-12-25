import type { TravelMode } from "../api/types";
import { osmProfile } from "./mode";

export interface RoutePoint {
  lat: number;
  lng: number;
}

export async function fetchDriveRoute(
  points: RoutePoint[],
  mode: TravelMode = "drive",
): Promise<RoutePoint[]> {
  if (points.length < 2) {
    return points;
  }
  const path = points.map((point) => `${point.lng},${point.lat}`).join(";");
  const { base, profile } = osmProfile(mode);
  try {
    const response = await fetch(
      `${base}/route/v1/${profile}/${path}?overview=full&geometries=geojson`,
    );
    if (!response.ok) {
      return points;
    }
    const body = (await response.json()) as {
      routes?: Array<{ geometry?: { coordinates?: Array<[number, number]> } }>;
    };
    const coordinates = body.routes?.[0]?.geometry?.coordinates;
    if (!coordinates || coordinates.length < 2) {
      return points;
    }
    return coordinates.map(([lng, lat]) => ({ lat, lng }));
  } catch {
    return points;
  }
}
