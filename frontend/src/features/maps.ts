import type { Location } from "../api/types";
import { hasBrowserMapsKey } from "./places";

let mapsLoader: Promise<void> | null = null;

export function loadGoogleMaps(): Promise<void> {
  if (!hasBrowserMapsKey()) {
    return Promise.reject(new Error("No browser maps key"));
  }
  if (window.google?.maps) {
    return Promise.resolve();
  }
  if (!mapsLoader) {
    mapsLoader = new Promise((resolve, reject) => {
      const fail = () => reject(new Error("Google Maps failed to load"));
      window.gm_authFailure = fail;
      const script = document.createElement("script");
      script.src = `https://maps.googleapis.com/maps/api/js?key=${import.meta.env.VITE_GOOGLE_MAPS_BROWSER_KEY}&libraries=places`;
      script.async = true;
      script.onload = () => {
        if (!window.google?.maps) {
          fail();
          return;
        }
        resolve();
      };
      script.onerror = fail;
      document.head.appendChild(script);
    });
  }
  return mapsLoader;
}

export function bindAutocomplete(
  input: HTMLInputElement,
  onPlace: (location: Location) => void,
): () => void {
  if (!window.google?.maps?.places) {
    return () => undefined;
  }
  const autocomplete = new window.google.maps.places.Autocomplete(input, {
    fields: ["name", "formatted_address", "geometry"],
  });
  const listener = autocomplete.addListener("place_changed", () => {
    const place = autocomplete.getPlace();
    const lat = place.geometry?.location?.lat();
    const lng = place.geometry?.location?.lng();
    if (lat == null || lng == null) {
      return;
    }
    onPlace({
      label: place.name || input.value,
      address: place.formatted_address || input.value,
      lat,
      lng,
    });
  });
  return () => listener.remove();
}

declare global {
  interface Window {
    gm_authFailure?: () => void;
    google?: {
      maps: {
        Map: new (element: HTMLElement, options: Record<string, unknown>) => GoogleMap;
        Marker: new (options: Record<string, unknown>) => {
          setMap: (map: GoogleMap | null) => void;
          addListener: (event: string, handler: () => void) => void;
        };
        LatLngBounds: new () => { extend: (point: { lat: number; lng: number }) => void };
        Polyline: new (options: Record<string, unknown>) => { setMap: (map: GoogleMap | null) => void };
        DirectionsService: new () => {
          route: (
            request: Record<string, unknown>,
            callback: (result: unknown, status: string) => void,
          ) => void;
        };
        DirectionsRenderer: new (options: Record<string, unknown>) => {
          setMap: (map: GoogleMap | null) => void;
          setDirections: (result: unknown) => void;
        };
        places: {
          Autocomplete: new (
            input: HTMLInputElement,
            options: Record<string, unknown>,
          ) => {
            addListener: (event: string, handler: () => void) => { remove: () => void };
            getPlace: () => {
              name?: string;
              formatted_address?: string;
              geometry?: { location?: { lat: () => number; lng: () => number } };
            };
          };
        };
      };
    };
  }
}

interface GoogleMap {
  fitBounds: (bounds: { extend: (point: { lat: number; lng: number }) => void }) => void;
  panTo: (point: { lat: number; lng: number }) => void;
}
