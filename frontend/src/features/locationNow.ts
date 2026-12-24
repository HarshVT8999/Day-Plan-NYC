import type { DayRequest, Location } from "../api/types";

export async function currentLocation(day: DayRequest): Promise<Location> {
  const fallback = fallbackLocation(day);
  if (!navigator.geolocation) {
    return fallback;
  }
  try {
    const position = await new Promise<GeolocationPosition>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        timeout: 5000,
      });
    });
    return {
      label: "Current location",
      address: "Current location",
      lat: position.coords.latitude,
      lng: position.coords.longitude,
    };
  } catch {
    return fallback;
  }
}

function fallbackLocation(day: DayRequest): Location {
  const done = [...day.stops].reverse().find((stop) => stop.status === "done");
  return done?.location ?? day.start_location;
}
