import L from "leaflet";
import { mapScheme } from "./mapStyle";

export type PinKind = "flexible" | "fixed" | "start" | "done" | "user";

export interface PinSpec {
  id: string;
  label: string;
  title: string;
  lat: number;
  lng: number;
  kind: PinKind;
  selected: boolean;
  dropoff?: boolean;
}

export function pinSize(spec: PinSpec): number {
  if (spec.kind === "user") {
    return 28;
  }
  if (spec.kind === "start") {
    return spec.selected ? 22 : 18;
  }
  return spec.selected ? 32 : 26;
}

export function stopMarkerSvg(spec: PinSpec): string {
  const size = pinSize(spec);
  if (spec.kind === "user") {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
      <circle cx="${size / 2}" cy="${size / 2}" r="12" fill="#276ef1" fill-opacity="0.18"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="7" fill="#276ef1" stroke="#ffffff" stroke-width="3"/>
    </svg>`;
  }

  const dark = mapScheme() === "dark";
  const fill = spec.kind === "done" ? "#6b6b6b" : dark ? "#f6f6f6" : "#111111";
  const text = spec.kind === "done" ? "#ffffff" : dark ? "#111111" : "#ffffff";
  const ring = dark ? "#111111" : "#ffffff";
  const label = spec.kind === "done" ? "✓" : spec.kind === "start" ? "" : spec.label;

  if (spec.kind === "start") {
    const cx = size / 2;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
      <circle cx="${cx}" cy="${cx}" r="${cx - 2}" fill="${fill}" stroke="${ring}" stroke-width="3"/>
      <circle cx="${cx}" cy="${cx}" r="3.5" fill="${ring}"/>
    </svg>`;
  }

  if (spec.dropoff) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
      <rect x="2" y="2" width="${size - 4}" height="${size - 4}" rx="3" fill="${fill}" stroke="${ring}" stroke-width="3"/>
      <text x="50%" y="54%" text-anchor="middle" dominant-baseline="middle" fill="${text}" font-size="12" font-weight="700" font-family="Inter, sans-serif">${label}</text>
    </svg>`;
  }

  const cx = size / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
    <circle cx="${cx}" cy="${cx}" r="${cx - 2}" fill="${fill}" stroke="${ring}" stroke-width="3"/>
    <text x="50%" y="54%" text-anchor="middle" dominant-baseline="middle" fill="${text}" font-size="12" font-weight="700" font-family="Inter, sans-serif">${label}</text>
  </svg>`;
}

export function pinIcon(spec: PinSpec): L.DivIcon {
  const size = pinSize(spec);
  return L.divIcon({
    className: spec.selected ? "map-pin is-selected" : "map-pin",
    html: stopMarkerSvg(spec),
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

export function markerColors(): { line: string; casing: string; travelled: string } {
  const dark = mapScheme() === "dark";
  return {
    line: dark ? "#f6f6f6" : "#111111",
    casing: dark ? "#111111" : "#ffffff",
    travelled: dark ? "#6b6b6b" : "#b3b3b3",
  };
}
