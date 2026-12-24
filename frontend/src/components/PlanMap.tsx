import { useEffect, useRef } from "react";
import type { DayRequest, Plan } from "../api/types";
import { loadGoogleMaps } from "../features/maps";
import { hasBrowserMapsKey } from "../features/places";

interface PlanMapProps {
  day: DayRequest;
  plan: Plan;
}

export function PlanMap({ day, plan }: PlanMapProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const stops = plan.items
    .map((item, index) => {
      const stop = day.stops.find((candidate) => candidate.id === item.stop_id);
      return stop ? { index: index + 1, stop } : null;
    })
    .filter((entry): entry is { index: number; stop: DayRequest["stops"][number] } => entry !== null);

  useEffect(() => {
    if (!hasBrowserMapsKey() || !mapRef.current) {
      return;
    }
    let cancelled = false;
    const markers: Array<{ setMap: (map: null) => void }> = [];
    void loadGoogleMaps()
      .then(() => {
        if (cancelled || !mapRef.current || !window.google) {
          return;
        }
        const map = new window.google.maps.Map(mapRef.current, {
          center: { lat: day.start_location.lat, lng: day.start_location.lng },
          zoom: 12,
        });
        const bounds = new window.google.maps.LatLngBounds();
        const points = [
          { lat: day.start_location.lat, lng: day.start_location.lng, label: "S" },
          ...stops.map(({ index, stop }) => ({
            lat: stop.location.lat,
            lng: stop.location.lng,
            label: String(index),
          })),
        ];
        for (const point of points) {
          if (point.lat == null || point.lng == null) {
            continue;
          }
          const position = { lat: point.lat, lng: point.lng };
          bounds.extend(position);
          markers.push(
            new window.google.maps.Marker({
              map,
              position,
              label: point.label,
            }),
          );
        }
        map.fitBounds(bounds);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      for (const marker of markers) {
        marker.setMap(null);
      }
    };
  }, [day, plan]);

  if (hasBrowserMapsKey()) {
    return <div ref={mapRef} className="map-canvas" aria-label="Plan map" />;
  }

  return (
    <ol className="pin-list">
      <li>
        <strong>S</strong> {day.start_location.label}
      </li>
      {stops.map(({ index, stop }) => (
        <li key={stop.id}>
          <strong>{index}</strong> {stop.title || stop.location.label}
        </li>
      ))}
    </ol>
  );
}
