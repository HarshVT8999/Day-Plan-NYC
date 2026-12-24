import { useEffect, useRef } from "react";
import type { Location } from "../api/types";
import { bindAutocomplete, loadGoogleMaps } from "../features/maps";
import { FAKE_PLACES, hasBrowserMapsKey } from "../features/places";

interface LocationFieldsProps {
  legend: string;
  value: Location;
  onChange: (location: Location) => void;
}

export function LocationFields({ legend, value, onChange }: LocationFieldsProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const mapsEnabled = hasBrowserMapsKey();

  useEffect(() => {
    if (!mapsEnabled || !inputRef.current) {
      return;
    }
    let cleanup: () => void = () => undefined;
    void loadGoogleMaps()
      .then(() => {
        if (inputRef.current) {
          cleanup = bindAutocomplete(inputRef.current, onChange);
        }
      })
      .catch(() => undefined);
    return () => cleanup();
  }, [mapsEnabled, onChange]);

  return (
    <fieldset className="stack">
      <legend>{legend}</legend>
      {mapsEnabled ? (
        <label>
          Address
          <input
            ref={inputRef}
            value={value.address}
            onChange={(event) =>
              onChange({
                ...value,
                address: event.target.value,
                label: value.label || event.target.value,
              })
            }
          />
        </label>
      ) : (
        <label>
          Place
          <select
            value={FAKE_PLACES.some((place) => place.label === value.label) ? value.label : ""}
            onChange={(event) => {
              const place = FAKE_PLACES.find((item) => item.label === event.target.value);
              if (place) {
                onChange({ ...place });
              }
            }}
          >
            <option value="">Choose a sample place</option>
            {FAKE_PLACES.map((place) => (
              <option key={place.label} value={place.label}>
                {place.label} — {place.address}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Label
        <input
          value={value.label}
          onChange={(event) => onChange({ ...value, label: event.target.value })}
        />
      </label>
      {mapsEnabled ? null : (
        <label>
          Address
          <input
            value={value.address}
            onChange={(event) => onChange({ ...value, address: event.target.value })}
          />
        </label>
      )}
      <div className="coord-row">
        <label>
          Latitude
          <input
            type="number"
            step="0.000001"
            value={value.lat ?? ""}
            onChange={(event) =>
              onChange({
                ...value,
                lat: event.target.value === "" ? null : Number(event.target.value),
              })
            }
          />
        </label>
        <label>
          Longitude
          <input
            type="number"
            step="0.000001"
            value={value.lng ?? ""}
            onChange={(event) =>
              onChange({
                ...value,
                lng: event.target.value === "" ? null : Number(event.target.value),
              })
            }
          />
        </label>
      </div>
    </fieldset>
  );
}
