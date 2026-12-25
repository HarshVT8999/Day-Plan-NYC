export interface GoogleLatLng {
  lat: number;
  lng: number;
}

export interface GoogleMapInstance {
  fitBounds: (bounds: GoogleLatLngBounds, padding?: GooglePadding) => void;
  panTo: (point: GoogleLatLng) => void;
  setCenter: (point: GoogleLatLng) => void;
  setZoom: (zoom: number) => void;
  setOptions: (options: Record<string, unknown>) => void;
}

export interface GoogleLatLngBounds {
  extend: (point: GoogleLatLng) => void;
}

export interface GooglePadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface GoogleMarker {
  setMap: (map: GoogleMapInstance | null) => void;
  addListener: (event: string, handler: () => void) => void;
}

export interface GooglePolyline {
  setMap: (map: GoogleMapInstance | null) => void;
}

export interface GoogleDirectionsRenderer {
  setMap: (map: GoogleMapInstance | null) => void;
  setDirections: (result: unknown) => void;
}

export interface GoogleMapsApi {
  Map: new (element: HTMLElement, options: Record<string, unknown>) => GoogleMapInstance;
  Marker: new (options: Record<string, unknown>) => GoogleMarker;
  LatLngBounds: new () => GoogleLatLngBounds;
  Polyline: new (options: Record<string, unknown>) => GooglePolyline;
  Size: new (width: number, height: number) => unknown;
  Point: new (x: number, y: number) => unknown;
  DirectionsService: new () => {
    route: (
      request: Record<string, unknown>,
      callback: (result: unknown, status: string) => void,
    ) => void;
  };
  DirectionsRenderer: new (options: Record<string, unknown>) => GoogleDirectionsRenderer;
  TravelMode: {
    DRIVING: string;
  };
  event: {
    trigger: (instance: GoogleMapInstance, eventName: string) => void;
  };
  ControlPosition: {
    RIGHT_BOTTOM: number;
  };
}

declare global {
  interface Window {
    gm_authFailure?: () => void;
    google?: {
      maps: GoogleMapsApi;
    };
  }
}

let mapsLoader: Promise<GoogleMapsApi> | null = null;

export function browserMapsKey(): string {
  return import.meta.env.VITE_GOOGLE_MAPS_BROWSER_KEY?.trim() ?? "";
}

export function hasBrowserMapsKey(): boolean {
  return browserMapsKey().length > 0;
}

export function loadGoogleMaps(): Promise<GoogleMapsApi> {
  const key = browserMapsKey();
  if (!key) {
    return Promise.reject(new Error("No browser maps key"));
  }
  if (window.google?.maps?.Map) {
    return Promise.resolve(window.google.maps);
  }
  if (!mapsLoader) {
    mapsLoader = new Promise((resolve, reject) => {
      const fail = () => {
        mapsLoader = null;
        reject(new Error("Google Maps failed to load"));
      };
      window.gm_authFailure = fail;
      const script = document.createElement("script");
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}`;
      script.async = true;
      script.onload = () => {
        if (!window.google?.maps?.Map) {
          fail();
          return;
        }
        resolve(window.google.maps);
      };
      script.onerror = fail;
      document.head.appendChild(script);
    });
  }
  return mapsLoader;
}
