import { useState } from "react";
import type { DayRequest, Plan } from "../api/types";
import { PlanMap } from "../components/PlanMap";
import { formatClock } from "./time";

interface NowScreenProps {
  day: DayRequest;
  plan: Plan;
  error: string | null;
  busy: boolean;
  onDone: () => void;
  onReplan: () => void;
  onBack: () => void;
}

export function NowScreen({ day, plan, error, busy, onDone, onReplan, onBack }: NowScreenProps) {
  const nextItem = plan.items.find((item) => {
    const stop = day.stops.find((candidate) => candidate.id === item.stop_id);
    return stop?.status !== "done";
  });
  const nextStop = nextItem ? day.stops.find((stop) => stop.id === nextItem.stop_id) : undefined;
  const previousStop = [...day.stops].reverse().find((stop) => stop.status === "done");
  const fromId = previousStop?.id ?? "start";
  const [navigating, setNavigating] = useState(false);

  return (
    <>
      <div className="workspace-map">
        <PlanMap
          day={day}
          plan={plan}
          selectedId={nextStop?.id ?? "start"}
          onSelect={() => undefined}
          focusStopIds={navigating && nextStop ? [fromId, nextStop.id] : null}
        />
        {navigating && nextStop ? (
          <p className="map-caption panel-surface">
            Route to {nextStop.title || nextStop.location.label} is on the map.
          </p>
        ) : null}
      </div>
      <section className="now-dock panel-surface stack">
        <header>
          <p className="eyebrow">Now</p>
          <h1>{nextStop ? nextStop.title || nextStop.location.label : "Day complete"}</h1>
        </header>
        {error ? <p className="banner error">{error}</p> : null}
        {nextItem && nextStop ? (
          <div className="stack">
            <p className="leave-by">Leave by {formatClock(nextItem.leave_by, day.timezone)}</p>
            <p className="muted">
              Arrive {formatClock(nextItem.arrive_at, day.timezone)} · Drive {nextItem.drive_min} min
            </p>
            <button type="button" className="primary" onClick={() => setNavigating(true)}>
              {navigating ? "Route shown on map" : "Navigate"}
            </button>
            <button type="button" onClick={onDone} disabled={busy}>
              Done
            </button>
          </div>
        ) : (
          <p className="banner">All planned stops are done.</p>
        )}
        <button type="button" className="primary" onClick={onReplan} disabled={busy}>
          {busy ? "Replanning…" : "Replan from now"}
        </button>
        <button type="button" className="ghost" onClick={onBack}>
          Back to plan
        </button>
      </section>
    </>
  );
}
