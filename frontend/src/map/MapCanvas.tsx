import { useCallback, useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { NYC_LAT, NYC_LNG } from "../features/mode";
import { fetchDriveRoute } from "../features/route";
import { hasBrowserMapsKey } from "../features/maps";
import type { TravelMode } from "../api/types";
import type { GeoPoint } from "../features/geo";
import type { LiveFix } from "../features/watchLocation";
import { strings } from "../copy/strings";
import { GoogleMapCanvas } from "./GoogleMapCanvas";
import { pinIcon, type PinSpec } from "./pins";
import { drawRoute } from "./routeLine";
import { LEAFLET_ATTRIBUTION, leafletTileUrl } from "./mapStyle";

export interface MapPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface MapCanvasProps {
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
}

function tileUrl(): string {
  return leafletTileUrl();
}

export function MapCanvas(props: MapCanvasProps) {
  const [googleFailed, setGoogleFailed] = useState(false);
  const onGoogleFail = useCallback(() => setGoogleFailed(true), []);
  if (hasBrowserMapsKey() && !googleFailed) {
    return <GoogleMapCanvas {...props} onFail={onGoogleFail} />;
  }
  return <LeafletMapCanvas {...props} />;
}

function LeafletMapCanvas({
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
}: MapCanvasProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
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
    if (!mapRef.current || mapInstance.current) {
      return;
    }
    const map = L.map(mapRef.current, { zoomControl: false, attributionControl: true });
    tileRef.current = L.tileLayer(tileUrl(), {
      attribution: LEAFLET_ATTRIBUTION,
      maxZoom: 19,
    }).addTo(map);
    L.control.zoom({ position: "bottomright" }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapInstance.current = map;
    map.setView([NYC_LAT, NYC_LNG], 12);
    setReady(true);
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onScheme = () => {
      tileRef.current?.setUrl(tileUrl());
    };
    media.addEventListener("change", onScheme);
    const resize = () => map.invalidateSize();
    const observer = new ResizeObserver(resize);
    observer.observe(mapRef.current);
    window.addEventListener("resize", resize);
    requestAnimationFrame(resize);
    return () => {
      media.removeEventListener("change", onScheme);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      map.remove();
      mapInstance.current = null;
      layerRef.current = null;
      tileRef.current = null;
      setReady(false);
    };
  }, []);

  useEffect(() => {
    const layers = layerRef.current;
    if (!ready || !layers) {
      return;
    }
    layers.clearLayers();
    const drawn = navPath && navPath.length >= 2 ? navPath : route;
    const lineSource = drawn.length >= 2 ? drawn : pins.filter((pin) => pin.kind !== "user");
    const line = lineSource.map((point) => [point.lat, point.lng] as [number, number]);
    drawRoute(layers, line, travelledUntil);
    for (const pin of pins) {
      const marker = L.marker([pin.lat, pin.lng], {
        icon: pinIcon({ ...pin, selected: selectedId === pin.id }),
        title: pin.title,
        keyboard: true,
      });
      marker.on("click", () => onSelect(pin.id === "return" ? "start" : pin.id));
      marker.addTo(layers);
    }
    if (userFix) {
      L.marker([userFix.lat, userFix.lng], {
        icon: pinIcon({
          id: "user",
          label: "",
          title: "You",
          lat: userFix.lat,
          lng: userFix.lng,
          kind: "user",
          selected: false,
        }),
        title: "You",
        keyboard: false,
        zIndexOffset: 400,
      }).addTo(layers);
    }
  }, [pins, route, navPath, selectedId, travelledUntil, onSelect, ready, userFix]);

  useEffect(() => {
    const map = mapInstance.current;
    if (!ready || !map || lastFit.current === fitKey) {
      return;
    }
    lastFit.current = fitKey;
    map.invalidateSize();
    if (followUser && userFix) {
      map.setView([userFix.lat, userFix.lng], 16);
      return;
    }
    const points = pins.map((pin) => [pin.lat, pin.lng] as [number, number]);
    if (points.length === 0) {
      map.setView([NYC_LAT, NYC_LNG], 12);
      return;
    }
    if (points.length === 1) {
      map.setView(points[0], 14);
      return;
    }
    map.fitBounds(L.latLngBounds(points), {
      paddingTopLeft: [padding.left, padding.top],
      paddingBottomRight: [padding.right, padding.bottom],
    });
  }, [fitKey, pins, padding, ready, followUser, userFix]);

  useEffect(() => {
    const map = mapInstance.current;
    if (!ready || !map || !followUser || !userFix) {
      return;
    }
    map.panTo([userFix.lat, userFix.lng]);
  }, [followUser, userFix, ready]);

  return <div ref={mapRef} className="map-canvas" aria-label={strings.mapLabel} />;
}
