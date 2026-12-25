import L from "leaflet";
import { markerColors } from "./pins";

export function drawRoute(
  layers: L.LayerGroup,
  points: Array<[number, number]>,
  travelledUntil: number | null,
): void {
  if (points.length < 2) {
    return;
  }
  const colors = markerColors();
  L.polyline(points, {
    color: colors.casing,
    weight: 10,
    opacity: 1,
    lineCap: "round",
    lineJoin: "round",
  }).addTo(layers);

  if (travelledUntil != null && travelledUntil > 0) {
    const split = Math.min(points.length - 1, Math.max(1, travelledUntil));
    L.polyline(points.slice(0, split + 1), {
      color: colors.travelled,
      weight: 5,
      opacity: 1,
      lineCap: "round",
      lineJoin: "round",
    }).addTo(layers);
    if (split < points.length - 1) {
      L.polyline(points.slice(split), {
        color: colors.line,
        weight: 5,
        opacity: 1,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(layers);
    }
    return;
  }

  L.polyline(points, {
    color: colors.line,
    weight: 5,
    opacity: 1,
    lineCap: "round",
    lineJoin: "round",
  }).addTo(layers);
}
