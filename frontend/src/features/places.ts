import type { Location } from "../api/types";

export const FAKE_PLACES: Location[] = [
  { label: "Home", address: "12 Oak Street", lat: 40.7, lng: -74.01 },
  { label: "Pharmacy", address: "88 Market Street", lat: 40.73, lng: -73.99 },
  { label: "Client office", address: "200 Park Avenue", lat: 40.75, lng: -73.98 },
  { label: "Grocery", address: "45 Pine Street", lat: 40.72, lng: -74.00 },
  { label: "Bank", address: "9 Broad Street", lat: 40.71, lng: -74.015 },
  { label: "Clinic", address: "310 2nd Avenue", lat: 40.74, lng: -73.985 },
  { label: "Post office", address: "1 Main Street", lat: 40.715, lng: -74.005 },
  { label: "Hardware", address: "77 5th Street", lat: 40.735, lng: -73.995 },
];

export function hasBrowserMapsKey(): boolean {
  return Boolean(import.meta.env.VITE_GOOGLE_MAPS_BROWSER_KEY);
}
