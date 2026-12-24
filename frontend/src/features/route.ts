export interface RoutePoint {
  lat: number;
  lng: number;
}

export async function fetchDriveRoute(points: RoutePoint[]): Promise<RoutePoint[]> {
  if (points.length < 2) {
    return points;
  }
  const path = points.map((point) => `${point.lng},${point.lat}`).join(";");
  try {
    const response = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${path}?overview=full&geometries=geojson`,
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
