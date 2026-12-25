import type { DayRequest, Location, PlaceHit, Stop, TravelMode } from "../api/types";
import { strings } from "../copy/strings";
import { hasPlace, stopFromPlace } from "../features/defaults";
import { NYC_CENTER, travelMode } from "../features/mode";
import { isoToLocalTime, shiftInstantToDate, zonedLocalToIso } from "../features/time";
import { Field } from "../ui/Field";
import { QuickAdd } from "./QuickAdd";
import { StopRow } from "./StopRow";

interface DayListProps {
  day: DayRequest;
  selectedId: string | null;
  undoId: string | null;
  focusSearch: boolean;
  askingHome: boolean;
  locating: boolean;
  lastHome: Location | null;
  onChange: (day: DayRequest) => void;
  onOpenStop: (id: string) => void;
  onUndo: () => void;
  onNeedHome: () => void;
  onHomePicked: (place: PlaceHit) => void;
  onUseLocation: () => void;
  onUseLastHome: () => void;
}

export function DayList({
  day,
  selectedId,
  undoId,
  focusSearch,
  askingHome,
  locating,
  lastHome,
  onChange,
  onOpenStop,
  onUndo,
  onNeedHome,
  onHomePicked,
  onUseLocation,
  onUseLastHome,
}: DayListProps) {
  const near =
    day.start_location.lat != null && day.start_location.lng != null
      ? `${day.start_location.lat},${day.start_location.lng}`
      : NYC_CENTER;
  const mode = travelMode(day.travel_mode);
  const setMode = (next: TravelMode) => onChange({ ...day, travel_mode: next });
  const needsStart = askingHome || !hasPlace(day.start_location);

  const addStop = (place: PlaceHit) => {
    if (!hasPlace(day.start_location)) {
      onNeedHome();
      return;
    }
    const stop = stopFromPlace(place);
    onChange({ ...day, stops: [...day.stops, stop] });
  };

  if (needsStart) {
    return (
      <div className="day-list stack">
        <section className="home-ask stack">
          <h2>{strings.homeTitle}</h2>
          <p className="muted">{strings.firstRunBody}</p>
          <button type="button" className="btn btn-primary" onClick={onUseLocation} disabled={locating}>
            {locating ? strings.findingLocation : strings.useCurrentLocation}
          </button>
          {lastHome ? (
            <button type="button" className="btn btn-secondary" onClick={onUseLastHome}>
              {strings.useLastStart}
            </button>
          ) : null}
          <QuickAdd placeholder={strings.searchHome} near={near} autoFocus onPick={onHomePicked} />
          <ModePicker mode={mode} onChange={setMode} />
        </section>
      </div>
    );
  }

  return (
    <div className="day-list stack">
      <p className="home-line">
        <span className="stop-index">{strings.startBadge}</span>
        <span className="stop-copy">
          <strong>{day.start_location.label || day.start_location.address}</strong>
          <span className="muted">{day.start_location.address}</span>
        </span>
        <button type="button" className="btn btn-quiet" onClick={onNeedHome}>
          {strings.changeStart}
        </button>
      </p>
      <ModePicker mode={mode} onChange={setMode} />
      <div>
        <h2>{strings.addStopsTitle}</h2>
        <p className="muted">{strings.addStopsBody}</p>
      </div>
      <QuickAdd
        placeholder={strings.quickAddPlaceholder}
        near={near}
        autoFocus={focusSearch}
        onPick={addStop}
      />
      <ol className="stop-list">
        {day.stops.map((stop, index) => (
          <li key={stop.id}>
            <StopRow
              stop={stop}
              index={index}
              selected={selectedId === stop.id}
              undo={undoId === stop.id}
              timezone={day.timezone}
              error={hasPlace(stop.location) ? null : strings.tryAnotherAddress}
              onOpen={() => onOpenStop(stop.id)}
              onUndo={onUndo}
            />
          </li>
        ))}
      </ol>
      <div className="coord-row">
        <Field label={strings.outFrom}>
          <input
            type="time"
            value={isoToLocalTime(day.start_time, day.timezone)}
            onChange={(event) =>
              onChange({
                ...day,
                start_time: zonedLocalToIso(day.date, event.target.value, day.timezone),
              })
            }
          />
        </Field>
        {day.return_deadline ? (
          <Field label={day.return_to_start ? strings.backBy : strings.doneBy}>
            <input
              type="time"
              value={isoToLocalTime(day.end_time, day.timezone)}
              onChange={(event) =>
                onChange({
                  ...day,
                  end_time: zonedLocalToIso(day.date, event.target.value, day.timezone),
                })
              }
            />
          </Field>
        ) : null}
      </div>
      <Field label={strings.date}>
        <input
          type="date"
          value={day.date}
          onChange={(event) => {
            const date = event.target.value;
            onChange({
              ...day,
              date,
              start_time: shiftInstantToDate(day.start_time, date, day.timezone),
              end_time: shiftInstantToDate(day.end_time, date, day.timezone),
              stops: day.stops.map((stop: Stop) => ({
                ...stop,
                fixed_start: stop.fixed_start
                  ? shiftInstantToDate(stop.fixed_start, date, day.timezone)
                  : null,
                window_start: stop.window_start
                  ? shiftInstantToDate(stop.window_start, date, day.timezone)
                  : null,
                window_end: stop.window_end
                  ? shiftInstantToDate(stop.window_end, date, day.timezone)
                  : null,
              })),
            });
          }}
        />
      </Field>
      <label className="check">
        <input
          type="checkbox"
          checked={day.return_to_start}
          onChange={(event) => onChange({ ...day, return_to_start: event.target.checked })}
        />
        {strings.endWhereStarted}
      </label>
      {day.return_to_start ? (
        <label className="check">
          <input
            type="checkbox"
            checked={!day.return_deadline}
            onChange={(event) => {
              onChange({
                ...day,
                return_deadline: !event.target.checked,
              });
            }}
          />
          {strings.noReturnDeadline}
        </label>
      ) : null}
    </div>
  );
}

function ModePicker({
  mode,
  onChange,
}: {
  mode: TravelMode;
  onChange: (mode: TravelMode) => void;
}) {
  const options: Array<{ id: TravelMode; label: string }> = [
    { id: "drive", label: strings.modeDrive },
    { id: "walk", label: strings.modeWalk },
    { id: "bike", label: strings.modeBike },
  ];
  return (
    <fieldset className="mode-picker">
      <legend>{strings.travelMode}</legend>
      <div className="chip-row" role="radiogroup" aria-label={strings.travelMode}>
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            className="chip"
            data-active={mode === option.id}
            aria-pressed={mode === option.id}
            onClick={() => onChange(option.id)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
