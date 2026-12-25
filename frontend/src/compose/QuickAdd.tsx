import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { searchPlaces } from "../api/client";
import type { PlaceHit } from "../api/types";
import { strings } from "../copy/strings";

interface QuickAddProps {
  placeholder: string;
  near?: string;
  autoFocus?: boolean;
  onPick: (place: PlaceHit) => void;
}

export function QuickAdd({ placeholder, near, autoFocus = false, onPick }: QuickAddProps) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [session] = useState(() => crypto.randomUUID());

  useEffect(() => {
    if (autoFocus) {
      inputRef.current?.focus();
    }
  }, [autoFocus]);

  useEffect(() => {
    const needle = query.trim();
    if (needle.length < 1) {
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void searchPlaces(needle, { near, session, signal: controller.signal })
        .then((results) => {
          setHits(results);
          setActive(0);
          setOpen(true);
          setError(null);
        })
        .catch((caught: unknown) => {
          if (caught instanceof DOMException && caught.name === "AbortError") {
            return;
          }
          setHits([]);
          setOpen(true);
          setError(strings.searchFailed);
        });
    }, 250);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query, near, session]);

  const pick = (place: PlaceHit) => {
    onPick(place);
    setQuery("");
    setHits([]);
    setOpen(false);
    inputRef.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!open) {
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((value) => Math.min(hits.length - 1, value + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((value) => Math.max(0, value - 1));
    } else if (event.key === "Enter" && hits[active]) {
      event.preventDefault();
      pick(hits[active]);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div className="quick-add">
      <label className="sr-only" htmlFor={listId}>
        {placeholder}
      </label>
      <input
        id={listId}
        ref={inputRef}
        value={query}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${listId}-list`}
        aria-autocomplete="list"
        onChange={(event) => {
          const next = event.target.value;
          setQuery(next);
          if (!next.trim()) {
            setHits([]);
            setOpen(false);
            setError(null);
          }
        }}
        onKeyDown={onKeyDown}
        onFocus={() => {
          if (hits.length > 0 || error) {
            setOpen(true);
          }
        }}
      />
      {open ? (
        <ul id={`${listId}-list`} className="suggest-list" role="listbox">
          {error ? <li className="suggest-empty">{error}</li> : null}
          {!error && hits.length === 0 ? <li className="suggest-empty">{strings.noResults}</li> : null}
          {hits.map((hit, index) => (
            <li key={hit.place_id} role="option" aria-selected={index === active}>
              <button type="button" className="suggest-item" onClick={() => pick(hit)}>
                <strong>{hit.name}</strong>
                <span>{hit.address}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
