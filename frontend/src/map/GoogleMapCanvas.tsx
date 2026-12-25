import { useEffect, useRef, useState } from "react";
import { strings } from "../copy/strings";
import { NYC_LAT, NYC_LNG } from "../features/mode";
import { fetchDriveRoute } from "../features/route";
import {
  loadGoogleMaps,
  type GoogleMapInstance,
  type GoogleMapsApi,
  type GoogleMarker,
  type GooglePolyline,
} from "../features/maps";
import { markerColors, pinSize, stopMarkerSvg, type PinSpec } from "./pins";
import { googleMapStyles, mapScheme } from "./mapStyle";
import type { MapPadding } from "./MapCanvas";
import type { GeoPoint } from "../features/geo";
import type { LiveFix } from "../features/watchLocation";
import type { TravelMode } from "../api/types";

interface GoogleMapCanvasProps {
  pins: PinSpec[];
  selectedId: string | null;
  travelledUntil: number | null;
  padding: MapPadding;
  fitKey: string;
  userFix: LiveFix | null;
  followUser: boolean;
  navPath: GeoPoint[] | null;
  travelMode: TravelMode;
  onSelect: (id: string) => void;
  onFail: () => void;
}

function colorScheme(): "LIGHT" | "DARK" {
  return mapScheme() === "dark" ? "DARK" : "LIGHT";
}

export function GoogleMapCanvas({
  pins,
  selectedId,
  travelledUntil,
  padding,
  fitKey,
  userFix,
  followUser,
  navPath,
  travelMode,
  onSelect,
  onFail,
}: GoogleMapCanvasProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapsRef = useRef<GoogleMapsApi | null>(null);
  const mapInstance = useRef<GoogleMapInstance | null>(null);
  const markersRef = useRef<GoogleMarker[]>([]);
  const linesRef = useRef<GooglePolyline[]>([]);
  const [route, setRoute] = useState<Array<{ lat: number; lng: number }>>([]);
  const [ready, setReady] = useState(false);
  const lastFit = useRef("");

  useEffect(() => {
    let cancelled = false;
    if (navPath && navPath.length >= 2) {
      return;
    }
    const points = pins.filter((pin) => pin.kind !== "user").map((pin) => ({ lat: pin.lat, lng: pin.lng }));
    void fetchDriveRoute(points, travelMode).then((next) => {
      if (!cancelled) {
        setRoute(next);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [pins, navPath, travelMode]);

  useEffect(() => {
    let cancelled = false;
    let cleanupScheme: () => void = () => undefined;
    let cleanupResize: () => void = () => undefined;
    void loadGoogleMaps()
      .then((maps) => {
        if (cancelled || !mapRef.current) {
          return;
        }
        mapsRef.current = maps;
        const map = new maps.Map(mapRef.current, {
          center: { lat: NYC_LAT, lng: NYC_LNG },
          zoom: 12,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          clickableIcons: false,
          zoomControl: true,
          zoomControlOptions: { position: maps.ControlPosition.RIGHT_BOTTOM },
          colorScheme: colorScheme(),
          backgroundColor: mapScheme() === "dark" ? "#1c1c1c" : "#e8eaed",
          styles: googleMapStyles(),
        });
        mapInstance.current = map;
        setReady(true);
        const schemeMedia = window.matchMedia("(prefers-color-scheme: dark)");
        const onScheme = () => {
          map.setOptions({
            colorScheme: colorScheme(),
            backgroundColor: mapScheme() === "dark" ? "#1c1c1c" : "#e8eaed",
            styles: googleMapStyles(),
          });
        };
        schemeMedia.addEventListener("change", onScheme);
        cleanupScheme = () => schemeMedia.removeEventListener("change", onScheme);
        const resize = () => maps.event.trigger(map, "resize");
        const observer = new ResizeObserver(resize);
        observer.observe(mapRef.current);
        window.addEventListener("resize", resize);
        requestAnimationFrame(resize);
        cleanupResize = () => {
          observer.disconnect();
          window.removeEventListener("resize", resize);
        };
      })
      .catch(() => {
        if (!cancelled) {
          onFail();
        }
      });
    return () => {
      cancelled = true;
      cleanupScheme();
      cleanupResize();
      for (const marker of markersRef.current) {
        marker.setMap(null);
      }
      for (const line of linesRef.current) {
        line.setMap(null);
      }
      markersRef.current = [];
      linesRef.current = [];
      mapInstance.current = null;
      mapsRef.current = null;
      setReady(false);
    };
  }, [onFail]);

  useEffect(() => {
    const maps = mapsRef.current;
    const map = mapInstance.current;
    if (!ready || !maps || !map) {
      return;
    }
    for (const marker of markersRef.current) {
      marker.setMap(null);
    }
    for (const line of linesRef.current) {
      line.setMap(null);
    }
    markersRef.current = [];
    linesRef.current = [];

    const drawn = navPath && navPath.length >= 2 ? navPath : route;
    const lineSource = drawn.length >= 2 ? drawn : pins.filter((pin) => pin.kind !== "user");
    const linePoints = lineSource.map((point) => ({
      lat: point.lat,
      lng: point.lng,
    }));
    const colors = markerColors();
    const addLine = (path: Array<{ lat: number; lng: number }>, color: string, weight: number) => {
      if (path.length < 2) {
        return;
      }
      linesRef.current.push(
        new maps.Polyline({
          map,
          path,
          strokeColor: color,
          strokeOpacity: 0.95,
          strokeWeight: weight,
        }),
      );
    };
    addLine(linePoints, colors.casing, 10);
    if (travelledUntil != null && travelledUntil > 0 && linePoints.length >= 2) {
      const split = Math.min(linePoints.length - 1, Math.max(1, travelledUntil));
      addLine(linePoints.slice(0, split + 1), colors.travelled, 5);
      addLine(linePoints.slice(split), colors.line, 5);
    } else {
      addLine(linePoints, colors.line, 5);
    }

    for (const pin of pins) {
      const spec = { ...pin, selected: selectedId === pin.id };
      const size = pinSize(spec);
      const marker = new maps.Marker({
        map,
        position: { lat: pin.lat, lng: pin.lng },
        title: pin.title,
        icon: {
          url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(stopMarkerSvg(spec))}`,
          scaledSize: new maps.Size(size, size),
          anchor: new maps.Point(size / 2, size / 2),
        },
        zIndex: spec.selected ? 10 : 1,
      });
      marker.addListener("click", () => onSelect(pin.id === "return" ? "start" : pin.id));
      markersRef.current.push(marker);
    }

    if (userFix) {
      const userPin: PinSpec = {
        id: "user",
        label: "",
        title: "You",
        lat: userFix.lat,
        lng: userFix.lng,
        kind: "user",
        selected: false,
      };
      const size = pinSize(userPin);
      markersRef.current.push(
        new maps.Marker({
          map,
          position: { lat: userFix.lat, lng: userFix.lng },
          title: userPin.title,
          icon: {
            url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(stopMarkerSvg(userPin))}`,
            scaledSize: new maps.Size(size, size),
            anchor: new maps.Point(size / 2, size / 2),
          },
          zIndex: 20,
        }),
      );
    }
  }, [pins, route, navPath, selectedId, travelledUntil, onSelect, ready, userFix]);

  useEffect(() => {
    const maps = mapsRef.current;
    const map = mapInstance.current;
    if (!ready || !maps || !map || lastFit.current === fitKey) {
      return;
    }
    lastFit.current = fitKey;
    maps.event.trigger(map, "resize");
    if (followUser && userFix) {
      map.setCenter({ lat: userFix.lat, lng: userFix.lng });
      map.setZoom(16);
      return;
    }
    if (pins.length === 0) {
      map.setCenter({ lat: NYC_LAT, lng: NYC_LNG });
      map.setZoom(12);
      return;
    }
    if (pins.length === 1) {
      map.setCenter({ lat: pins[0].lat, lng: pins[0].lng });
      map.setZoom(14);
      return;
    }
    const bounds = new maps.LatLngBounds();
    for (const pin of pins) {
      bounds.extend({ lat: pin.lat, lng: pin.lng });
    }
    map.fitBounds(bounds, padding);
  }, [fitKey, pins, padding, ready, followUser, userFix]);

  useEffect(() => {
    const map = mapInstance.current;
    if (!ready || !map || !followUser || !userFix) {
      return;
    }
    map.panTo({ lat: userFix.lat, lng: userFix.lng });
  }, [followUser, userFix, ready]);

  return <div ref={mapRef} className="map-canvas google-map" aria-label={strings.mapLabel} />;
}
