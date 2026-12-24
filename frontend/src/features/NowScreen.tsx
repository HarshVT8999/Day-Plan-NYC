import type { DayRequest, Plan } from "../api/types";
import { navigateUrl } from "./defaults";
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

  return (
    <section className="stack">
      <header>
        <p className="eyebrow">Now</p>
        <h1>{nextStop ? nextStop.title || nextStop.location.label : "Day complete"}</h1>
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {nextItem && nextStop ? (
        <div className="card stack">
          <p className="leave-by">Leave by {formatClock(nextItem.leave_by, day.timezone)}</p>
          <p className="muted">
            Arrive {formatClock(nextItem.arrive_at, day.timezone)} · Drive {nextItem.drive_min} min
          </p>
          <a className="primary link-button" href={navigateUrl(nextStop.location)} target="_blank" rel="noreferrer">
            Navigate
          </a>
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
  );
}
