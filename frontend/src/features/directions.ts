import type { TravelMode } from "../api/types";
import { hasBrowserMapsKey, loadGoogleMaps } from "./maps";
import type { GeoPoint } from "./geo";
import { googleTravelMode, osmProfile } from "./mode";

export interface NavStep {
  instruction: string;
  distanceM: number;
  durationS: number;
  end: GeoPoint;
}

export interface NavRoute {
  path: GeoPoint[];
  steps: NavStep[];
  distanceM: number;
  durationS: number;
}

interface GoogleLatLngLike {
  lat: () => number;
  lng: () => number;
}

interface GoogleStep {
  instructions?: string;
  distance?: { value?: number };
  duration?: { value?: number };
  end_location?: GoogleLatLngLike;
}

interface GoogleLeg {
  distance?: { value?: number };
  duration?: { value?: number };
  steps?: GoogleStep[];
}

interface GoogleRoute {
  overview_path?: GoogleLatLngLike[];
  legs?: GoogleLeg[];
}

interface GoogleDirectionsResult {
  routes?: GoogleRoute[];
}

function stripHtml(value: string): string {
  const main = value.split(/<div[\s>]/i)[0] ?? value;
  return main.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function pointFromGoogle(value: GoogleLatLngLike): GeoPoint {
  return { lat: value.lat(), lng: value.lng() };
}

async function googleRoute(
  origin: GeoPoint,
  dest: GeoPoint,
  mode: TravelMode,
): Promise<NavRoute | null> {
  if (!hasBrowserMapsKey()) {
    return null;
  }
  try {
    const maps = await loadGoogleMaps();
    const result = await new Promise<GoogleDirectionsResult>((resolve, reject) => {
      const service = new maps.DirectionsService();
      service.route(
        {
          origin,
          destination: dest,
          travelMode: googleTravelMode(mode),
        },
        (response, status) => {
          if (status !== "OK" || !response) {
            reject(new Error(status));
            return;
          }
          resolve(response as GoogleDirectionsResult);
        },
      );
    });
    const route = result.routes?.[0];
    const leg = route?.legs?.[0];
    if (!route || !leg) {
      return null;
    }
    const path = (route.overview_path ?? []).map(pointFromGoogle);
    const steps = (leg.steps ?? []).map((step) => ({
      instruction: stripHtml(step.instructions || "Continue"),
      distanceM: step.distance?.value ?? 0,
      durationS: step.duration?.value ?? 0,
      end: step.end_location ? pointFromGoogle(step.end_location) : dest,
    }));
    return {
      path: path.length >= 2 ? path : [origin, dest],
      steps,
      distanceM: leg.distance?.value ?? 0,
      durationS: leg.duration?.value ?? 0,
    };
  } catch {
    return null;
  }
}

function osrmInstruction(step: {
  maneuver?: { type?: string; modifier?: string };
  name?: string;
}): string {
  const type = step.maneuver?.type ?? "continue";
  const modifier = step.maneuver?.modifier ?? "";
  const road = step.name?.trim();
  const onto = road ? ` onto ${road}` : "";
  if (type === "depart") {
    return road ? `Head toward ${road}` : "Start";
  }
  if (type === "arrive") {
    return "Arrive at the stop";
  }
  if (type === "roundabout" || type === "rotary") {
    return `Enter the roundabout${onto}`;
  }
  if (modifier.includes("left")) {
    return `Turn left${onto}`;
  }
  if (modifier.includes("right")) {
    return `Turn right${onto}`;
  }
  if (modifier.includes("uturn")) {
    return `Make a U-turn${onto}`;
  }
  return road ? `Continue on ${road}` : "Continue";
}

async function osrmRoute(
  origin: GeoPoint,
  dest: GeoPoint,
  mode: TravelMode,
): Promise<NavRoute | null> {
  const { base, profile } = osmProfile(mode);
  try {
    const response = await fetch(
      `${base}/route/v1/${profile}/${origin.lng},${origin.lat};${dest.lng},${dest.lat}?overview=full&geometries=geojson&steps=true`,
    );
    if (!response.ok) {
      return null;
    }
    const body = (await response.json()) as {
      routes?: Array<{
        distance?: number;
        duration?: number;
        geometry?: { coordinates?: Array<[number, number]> };
        legs?: Array<{
          steps?: Array<{
            distance?: number;
            duration?: number;
            name?: string;
            maneuver?: { type?: string; modifier?: string; location?: [number, number] };
          }>;
        }>;
      }>;
    };
    const route = body.routes?.[0];
    const coordinates = route?.geometry?.coordinates;
    if (!route || !coordinates || coordinates.length < 2) {
      return null;
    }
    const steps = (route.legs?.[0]?.steps ?? []).map((step) => {
      const location = step.maneuver?.location;
      return {
        instruction: osrmInstruction(step),
        distanceM: step.distance ?? 0,
        durationS: step.duration ?? 0,
        end: location ? { lat: location[1], lng: location[0] } : dest,
      };
    });
    return {
      path: coordinates.map(([lng, lat]) => ({ lat, lng })),
      steps,
      distanceM: route.distance ?? 0,
      durationS: route.duration ?? 0,
    };
  } catch {
    return null;
  }
}

export async function fetchNavRoute(
  origin: GeoPoint,
  dest: GeoPoint,
  mode: TravelMode = "drive",
): Promise<NavRoute> {
  const google = await googleRoute(origin, dest, mode);
  if (google) {
    return google;
  }
  const osrm = await osrmRoute(origin, dest, mode);
  if (osrm) {
    return osrm;
  }
  return {
    path: [origin, dest],
    steps: [
      {
        instruction: "Head to the stop",
        distanceM: 0,
        durationS: 0,
        end: dest,
      },
    ],
    distanceM: 0,
    durationS: 0,
  };
}

export function currentStepIndex(steps: NavStep[], here: GeoPoint, distanceMeters: (a: GeoPoint, b: GeoPoint) => number): number {
  if (steps.length === 0) {
    return 0;
  }
  for (let index = 0; index < steps.length; index += 1) {
    if (distanceMeters(here, steps[index].end) > 35) {
      return index;
    }
  }
  return steps.length - 1;
}
