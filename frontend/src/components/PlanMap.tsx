import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { DayRequest, Plan } from "../api/types";
import { loadGoogleMaps } from "../features/maps";
import { hasBrowserMapsKey } from "../features/places";
import { fetchDriveRoute } from "../features/route";

export interface MapStop {
  id: string;
  label: string;
  title: string;
  lat: number;
  lng: number;
}

interface PlanMapProps {
  day: DayRequest;
  plan: Plan;
  selectedId: string | null;
  onSelect: (id: string) => void;
  focusStopIds?: string[] | null;
}

export function PlanMap({ day, plan, selectedId, onSelect, focusStopIds = null }: PlanMapProps) {
  const stops = useMemo(() => plannedStops(day, plan), [day, plan]);
  const [googleFailed, setGoogleFailed] = useState(false);
  const handleGoogleFail = useCallback(() => setGoogleFailed(true), []);

  if (hasBrowserMapsKey() && !googleFailed) {
    return (
      <GooglePlanMap
        stops={stops}
        selectedId={selectedId}
        onSelect={onSelect}
        focusStopIds={focusStopIds}
        onFail={handleGoogleFail}
      />
    );
  }

  return (
    <OsmPlanMap stops={stops} selectedId={selectedId} onSelect={onSelect} focusStopIds={focusStopIds} />
  );
}

function plannedStops(day: DayRequest, plan: Plan): MapStop[] {
  const start =
    day.start_location.lat != null && day.start_location.lng != null
      ? [
          {
            id: "start",
            label: "S",
            title: day.start_location.label,
            lat: day.start_location.lat,
            lng: day.start_location.lng,
          },
        ]
      : [];
  const planned = plan.items.flatMap((item, index) => {
    const stop = day.stops.find((candidate) => candidate.id === item.stop_id);
    if (!stop || stop.location.lat == null || stop.location.lng == null) {
      return [];
    }
    return [
      {
        id: stop.id,
        label: String(index + 1),
        title: stop.title || stop.location.label,
        lat: stop.location.lat,
        lng: stop.location.lng,
      },
    ];
  });
  const end =
    plan.return_leg && day.start_location.lat != null && day.start_location.lng != null
      ? [
          {
            id: "return",
            label: "S",
            title: `Return to ${day.start_location.label}`,
            lat: day.start_location.lat,
            lng: day.start_location.lng,
          },
        ]
      : [];
  return [...start, ...planned, ...end];
}

function OsmPlanMap({
  stops,
  selectedId,
  onSelect,
  focusStopIds,
}: {
  stops: MapStop[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  focusStopIds: string[] | null;
}) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const [route, setRoute] = useState<Array<{ lat: number; lng: number }>>([]);
  const [mapSize, setMapSize] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void fetchDriveRoute(stops).then((points) => {
      if (!cancelled) {
        setRoute(points);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [stops]);

  useEffect(() => {
    if (!mapRef.current || mapInstance.current) {
      return;
    }
    const map = L.map(mapRef.current, { zoomControl: false, attributionControl: true });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap",
      maxZoom: 19,
    }).addTo(map);
    L.control.zoom({ position: "bottomright" }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapInstance.current = map;
    const resize = () => {
      map.invalidateSize();
      setMapSize(map.getSize().x + map.getSize().y);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(mapRef.current);
    window.addEventListener("resize", resize);
    requestAnimationFrame(resize);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", resize);
      map.remove();
      mapInstance.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapInstance.current;
    const layers = layerRef.current;
    if (!map || !layers) {
      return;
    }
    layers.clearLayers();
    const line = (route.length >= 2 ? route : stops).map((point) => [point.lat, point.lng] as [number, number]);
    if (line.length >= 2) {
      L.polyline(line, { color: "#b85a32", weight: 5, opacity: 0.9 }).addTo(layers);
    }
    for (const stop of stops) {
      const selected = selectedId === stop.id || (stop.id === "return" && selectedId === "start");
      const marker = L.marker([stop.lat, stop.lng], {
        icon: pinIcon(stop.label, selected),
        title: stop.title,
      });
      marker.on("click", () => onSelect(stop.id === "return" ? "start" : stop.id));
      marker.addTo(layers);
    }
  }, [stops, route, selectedId, onSelect]);

  useEffect(() => {
    const map = mapInstance.current;
    if (!map) {
      return;
    }
    fitMap(map, stops, focusStopIds);
  }, [stops, route, focusStopIds, mapSize]);

  return <div ref={mapRef} className="map-canvas osm-map" aria-label="Plan map" />;
}

function GooglePlanMap({
  stops,
  selectedId,
  onSelect,
  focusStopIds,
  onFail,
}: {
  stops: MapStop[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  focusStopIds: string[] | null;
  onFail: () => void;
}) {
  const mapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!mapRef.current) {
      return;
    }
    let cancelled = false;
    const markers: Array<{ setMap: (map: null) => void }> = [];
    let directionsRenderer: { setMap: (map: null) => void } | null = null;
    let fallbackLine: { setMap: (map: null) => void } | null = null;
    void loadGoogleMaps()
      .then(() => {
        if (cancelled || !mapRef.current || !window.google) {
          return;
        }
        const first = stops[0];
        const map = new window.google.maps.Map(mapRef.current, {
          center: first ? { lat: first.lat, lng: first.lng } : { lat: 40.7, lng: -74.01 },
          zoom: 12,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        });
        const bounds = new window.google.maps.LatLngBounds();
        for (const stop of stops) {
          const position = { lat: stop.lat, lng: stop.lng };
          bounds.extend(position);
          const selected = selectedId === stop.id || (stop.id === "return" && selectedId === "start");
          const marker = new window.google.maps.Marker({
            map,
            position,
            label: stop.label,
            opacity: selected ? 1 : 0.9,
          });
          marker.addListener("click", () => onSelect(stop.id === "return" ? "start" : stop.id));
          markers.push(marker);
        }
        const focus = focusStops(stops, selectedId, focusStopIds);
        const routeStops = focus.length >= 2 ? focus : stops;
        if (routeStops.length >= 2 && window.google.maps.DirectionsService) {
          const service = new window.google.maps.DirectionsService();
          directionsRenderer = new window.google.maps.DirectionsRenderer({
            map,
            suppressMarkers: true,
            polylineOptions: { strokeColor: "#b85a32", strokeWeight: 5 },
          });
          service.route(
            {
              origin: { lat: routeStops[0].lat, lng: routeStops[0].lng },
              destination: {
                lat: routeStops[routeStops.length - 1].lat,
                lng: routeStops[routeStops.length - 1].lng,
              },
              waypoints: routeStops.slice(1, -1).map((stop) => ({
                location: { lat: stop.lat, lng: stop.lng },
                stopover: true,
              })),
              travelMode: "DRIVING",
            },
            (result, status) => {
              if (cancelled) {
                return;
              }
              if (status === "OK" && result && directionsRenderer && "setDirections" in directionsRenderer) {
                directionsRenderer.setDirections(result);
                return;
              }
              fallbackLine = new window.google.maps.Polyline({
                map,
                path: routeStops.map((stop) => ({ lat: stop.lat, lng: stop.lng })),
                strokeColor: "#b85a32",
                strokeWeight: 5,
              });
            },
          );
        } else if (stops.length >= 2) {
          fallbackLine = new window.google.maps.Polyline({
            map,
            path: stops.map((stop) => ({ lat: stop.lat, lng: stop.lng })),
            strokeColor: "#b85a32",
            strokeWeight: 5,
          });
        }
        map.fitBounds(bounds);
        if (focus.length === 1) {
          map.panTo({ lat: focus[0].lat, lng: focus[0].lng });
        }
        window.setTimeout(() => {
          if (!cancelled && mapRef.current?.querySelector(".gm-err-container")) {
            onFail();
          }
        }, 800);
      })
      .catch(() => {
        if (!cancelled) {
          onFail();
        }
      });
    return () => {
      cancelled = true;
      directionsRenderer?.setMap(null);
      fallbackLine?.setMap(null);
      for (const marker of markers) {
        marker.setMap(null);
      }
    };
  }, [stops, selectedId, onSelect, focusStopIds, onFail]);

  return <div ref={mapRef} className="map-canvas" aria-label="Plan map" />;
}

function pinIcon(label: string, selected: boolean): L.DivIcon {
  return L.divIcon({
    className: selected ? "map-pin is-selected" : "map-pin",
    html: `<span>${label}</span>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });
}

function fitMap(map: L.Map, stops: MapStop[], focusStopIds: string[] | null) {
  const focus = focusStops(stops, null, focusStopIds);
  const points = (focus.length > 0 ? focus : stops).map((stop) => [stop.lat, stop.lng] as [number, number]);
  if (points.length === 0) {
    map.setView([40.7, -74.01], 12);
    return;
  }
  if (points.length === 1) {
    map.setView(points[0], 15);
    return;
  }
  map.invalidateSize();
  const mobile = map.getSize().x <= 800;
  const left = mobile ? 24 : Math.min(420, Math.max(24, map.getSize().x - 280));
  const bottom = mobile ? Math.round(map.getSize().y * 0.56) : 48;
  map.fitBounds(L.latLngBounds(points), {
    paddingTopLeft: [left, 88],
    paddingBottomRight: [mobile ? 24 : 48, bottom],
  });
}

function focusStops(stops: MapStop[], selectedId: string | null, focusStopIds: string[] | null): MapStop[] {
  if (focusStopIds && focusStopIds.length > 0) {
    return stops.filter((stop) => focusStopIds.includes(stop.id) || (stop.id === "return" && focusStopIds.includes("start")));
  }
  if (!selectedId) {
    return [];
  }
  return stops.filter((stop) => stop.id === selectedId || (stop.id === "return" && selectedId === "start"));
}
