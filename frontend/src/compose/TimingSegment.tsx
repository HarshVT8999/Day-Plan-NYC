import type { Stop } from "../api/types";
import { strings } from "../copy/strings";
import { isoToLocalTime, zonedLocalToIso } from "../features/time";
import { Field } from "../ui/Field";

interface TimingSegmentProps {
  stop: Stop;
  date: string;
  timezone: string;
  onChange: (patch: Partial<Stop>) => void;
}

export function TimingSegment({ stop, date, timezone, onChange }: TimingSegmentProps) {
  const fixed = stop.kind === "fixed";
  return (
    <div className="timing-segment">
      <div className="segment" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={!fixed}
          data-active={!fixed}
          onClick={() =>
            onChange({
              kind: "flexible",
              fixed_start: null,
            })
          }
        >
          {strings.anytime}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={fixed}
          data-active={fixed}
          onClick={() =>
            onChange({
              kind: "fixed",
              fixed_start: stop.fixed_start ?? zonedLocalToIso(date, "10:00", timezone),
              window_start: null,
              window_end: null,
            })
          }
        >
          {strings.fixedTime}
        </button>
      </div>
      {fixed ? (
        <Field label={strings.fixedTime}>
          <input
            type="time"
            value={stop.fixed_start ? isoToLocalTime(stop.fixed_start, timezone) : "10:00"}
            onChange={(event) =>
              onChange({ fixed_start: zonedLocalToIso(date, event.target.value, timezone) })
            }
          />
        </Field>
      ) : (
        <details className="disclosure">
          <summary>{strings.setWindow}</summary>
          <div className="coord-row">
            <Field label={strings.windowStart}>
              <input
                type="time"
                value={stop.window_start ? isoToLocalTime(stop.window_start, timezone) : ""}
                onChange={(event) =>
                  onChange({
                    window_start: event.target.value
                      ? zonedLocalToIso(date, event.target.value, timezone)
                      : null,
                  })
                }
              />
            </Field>
            <Field label={strings.windowEnd}>
              <input
                type="time"
                value={stop.window_end ? isoToLocalTime(stop.window_end, timezone) : ""}
                onChange={(event) =>
                  onChange({
                    window_end: event.target.value
                      ? zonedLocalToIso(date, event.target.value, timezone)
                      : null,
                  })
                }
              />
            </Field>
          </div>
        </details>
      )}
    </div>
  );
}
