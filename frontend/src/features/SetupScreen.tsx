import type { DayRequest, Stop } from "../api/types";
import { LocationFields } from "../components/LocationFields";
import { createStop } from "./defaults";
import { isoToLocalTime, shiftInstantToDate, zonedLocalToIso } from "./time";

interface SetupScreenProps {
  day: DayRequest;
  error: string | null;
  planning: boolean;
  onChange: (day: DayRequest) => void;
  onPlan: () => void;
  onSample: () => void;
  onCalendar: () => void;
  calendarConnected: boolean;
}

export function SetupScreen({
  day,
  error,
  planning,
  onChange,
  onPlan,
  onSample,
  onCalendar,
  calendarConnected,
}: SetupScreenProps) {
  const updateStop = (stopId: string, patch: Partial<Stop>) => {
    onChange({
      ...day,
      stops: day.stops.map((stop) => (stop.id === stopId ? { ...stop, ...patch } : stop)),
    });
  };

  return (
    <section className="stack">
      <header>
        <p className="eyebrow">Day setup</p>
        <h1>Plan the driving day</h1>
        <p className="muted">Add stops, or load a sample driving day to see the map and leave-by times.</p>
      </header>
      <button type="button" className="ghost" onClick={onSample} disabled={planning}>
        Load sample day
      </button>
      <button type="button" className="ghost" onClick={onCalendar} disabled={planning}>
        {calendarConnected ? "Add today’s calendar" : "Connect Google Calendar"}
      </button>
      <p className="muted">
        {calendarConnected
          ? "Calendar events become fixed stops. Add a place if an event has no map location."
          : "Sign in with Google to pull today’s events into the driving day."}
      </p>
      {error ? <p className="banner error">{error}</p> : null}
      <label>
        Date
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
              stops: day.stops.map((stop) => ({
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
      </label>
      <div className="coord-row">
        <label>
          Start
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
        </label>
        <label>
          End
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
        </label>
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={day.return_to_start}
          onChange={(event) => onChange({ ...day, return_to_start: event.target.checked })}
        />
        Return to start by the end of the day
      </label>
      <LocationFields
        legend="Start point"
        value={day.start_location}
        onChange={(start_location) => onChange({ ...day, start_location })}
      />
      <div className="section-head">
        <h2>Stops</h2>
        <button type="button" onClick={() => onChange({ ...day, stops: [...day.stops, createStop()] })}>
          Add stop
        </button>
      </div>
      {day.stops.map((stop, index) => (
        <article key={stop.id} className="card stack">
          <div className="section-head">
            <h3>Stop {index + 1}</h3>
            <button
              type="button"
              className="ghost"
              onClick={() =>
                onChange({ ...day, stops: day.stops.filter((candidate) => candidate.id !== stop.id) })
              }
            >
              Delete
            </button>
          </div>
          <label>
            Title
            <input
              value={stop.title}
              onChange={(event) => updateStop(stop.id, { title: event.target.value })}
            />
          </label>
          <div className="coord-row">
            <label>
              Kind
              <select
                value={stop.kind}
                onChange={(event) => {
                  const kind = event.target.value as Stop["kind"];
                  updateStop(stop.id, {
                    kind,
                    fixed_start:
                      kind === "fixed"
                        ? zonedLocalToIso(day.date, "10:00", day.timezone)
                        : null,
                    window_start: kind === "fixed" ? null : stop.window_start,
                    window_end: kind === "fixed" ? null : stop.window_end,
                  });
                }}
              >
                <option value="flexible">Flexible errand</option>
                <option value="fixed">Fixed appointment</option>
              </select>
            </label>
            <label>
              Priority
              <select
                value={stop.priority}
                onChange={(event) =>
                  updateStop(stop.id, { priority: event.target.value as Stop["priority"] })
                }
              >
                <option value="must">Must</option>
                <option value="optional">Optional</option>
              </select>
            </label>
          </div>
          <label>
            Duration (minutes)
            <input
              type="number"
              min={1}
              value={stop.duration_min}
              onChange={(event) => updateStop(stop.id, { duration_min: Number(event.target.value) })}
            />
          </label>
          {stop.kind === "fixed" ? (
            <label>
              Fixed start
              <input
                type="time"
                value={stop.fixed_start ? isoToLocalTime(stop.fixed_start, day.timezone) : "10:00"}
                onChange={(event) =>
                  updateStop(stop.id, {
                    fixed_start: zonedLocalToIso(day.date, event.target.value, day.timezone),
                  })
                }
              />
            </label>
          ) : (
            <div className="coord-row">
              <label>
                Window start
                <input
                  type="time"
                  value={stop.window_start ? isoToLocalTime(stop.window_start, day.timezone) : ""}
                  onChange={(event) =>
                    updateStop(stop.id, {
                      window_start: event.target.value
                        ? zonedLocalToIso(day.date, event.target.value, day.timezone)
                        : null,
                    })
                  }
                />
              </label>
              <label>
                Window end
                <input
                  type="time"
                  value={stop.window_end ? isoToLocalTime(stop.window_end, day.timezone) : ""}
                  onChange={(event) =>
                    updateStop(stop.id, {
                      window_end: event.target.value
                        ? zonedLocalToIso(day.date, event.target.value, day.timezone)
                        : null,
                    })
                  }
                />
              </label>
            </div>
          )}
          <LocationFields
            legend="Address"
            value={stop.location}
            onChange={(location) =>
              updateStop(stop.id, {
                location,
                title: stop.title || location.label,
              })
            }
          />
        </article>
      ))}
      <button type="button" className="primary" disabled={planning} onClick={onPlan}>
        {planning ? "Planning…" : "Plan my day"}
      </button>
    </section>
  );
}
