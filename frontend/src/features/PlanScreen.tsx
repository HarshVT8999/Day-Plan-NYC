import type { DayRequest, Plan, ReplanResponse } from "../api/types";
import { PlanMap } from "../components/PlanMap";
import { formatClock } from "./time";

interface PlanScreenProps {
  day: DayRequest;
  plan: Plan;
  lastReplan: ReplanResponse | null;
  onEdit: () => void;
  onStart: () => void;
}

export function PlanScreen({ day, plan, lastReplan, onEdit, onStart }: PlanScreenProps) {
  const stopById = new Map(day.stops.map((stop) => [stop.id, stop]));

  return (
    <section className="stack">
      <header>
        <p className="eyebrow">Plan</p>
        <h1>Today’s order</h1>
        <p className="muted">
          Drive {plan.total_drive_min} min · Finish {formatClock(plan.finish_at, day.timezone)}
        </p>
      </header>
      {lastReplan ? (
        <div className="banner">
          <strong>Replan changes</strong>
          <p>
            Moved:{" "}
            {lastReplan.changes.moved
              .map((item) => stopById.get(item.stop_id)?.title || item.stop_id)
              .join(", ") || "none"}
          </p>
          <p>
            Dropped:{" "}
            {lastReplan.changes.dropped
              .map((item) => stopById.get(item.stop_id)?.title || item.stop_id)
              .join(", ") || "none"}
          </p>
          <p>
            Late:{" "}
            {lastReplan.changes.late
              .map(
                (item) =>
                  `${stopById.get(item.stop_id)?.title || item.stop_id} by ${item.late_min} min`,
              )
              .join(", ") || "none"}
          </p>
        </div>
      ) : null}
      {plan.warnings.map((warning) => (
        <p key={`${warning.code}-${warning.stop_ids.join("-")}`} className="banner warn">
          {warning.message}
        </p>
      ))}
      <ol className="timeline">
        <li>
          <span>Leave {day.start_location.label}</span>
          <strong>
            {plan.items[0] ? formatClock(plan.items[0].leave_by, day.timezone) : formatClock(day.start_time, day.timezone)}
          </strong>
        </li>
        {plan.items.map((item, index) => {
          const stop = stopById.get(item.stop_id);
          const previousEnd = index === 0 ? day.start_time : plan.items[index - 1].end_at;
          const wait = new Date(item.leave_by).getTime() > new Date(previousEnd).getTime();
          return (
            <li key={item.stop_id}>
              {wait ? (
                <p className="muted">Wait until {formatClock(item.leave_by, day.timezone)}</p>
              ) : null}
              <span>
                {index + 1}. {stop?.title || item.stop_id}
              </span>
              <strong>
                {formatClock(item.start_at, day.timezone)}–{formatClock(item.end_at, day.timezone)}
              </strong>
              <p className="muted">
                Leave by {formatClock(item.leave_by, day.timezone)} · Arrive{" "}
                {formatClock(item.arrive_at, day.timezone)} · Drive {item.drive_min} min
                {item.late_min > 0 ? ` · Late ${item.late_min} min` : ""}
              </p>
            </li>
          );
        })}
        {plan.return_leg ? (
          <li>
            <span>Return to {day.start_location.label}</span>
            <strong>{formatClock(plan.return_leg.arrive_at, day.timezone)}</strong>
          </li>
        ) : null}
      </ol>
      <PlanMap day={day} plan={plan} />
      {plan.unscheduled.length > 0 ? (
        <div className="card stack">
          <h2>Doesn’t fit</h2>
          {plan.unscheduled.map((item) => (
            <p key={item.stop_id}>
              <strong>{stopById.get(item.stop_id)?.title || item.stop_id}</strong>: {item.message}
            </p>
          ))}
        </div>
      ) : null}
      <div className="coord-row">
        <button type="button" className="ghost" onClick={onEdit}>
          Edit day
        </button>
        <button type="button" className="primary" onClick={onStart}>
          Start day
        </button>
      </div>
    </section>
  );
}
