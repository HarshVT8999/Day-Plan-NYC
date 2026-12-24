import { useState } from "react";
import type { DayRequest, Plan, ReplanResponse } from "../api/types";
import { PlanMap } from "../components/PlanMap";
import { formatClock } from "./time";

interface PlanScreenProps {
  day: DayRequest;
  plan: Plan;
  lastReplan: ReplanResponse | null;
  error: string | null;
  onEdit: () => void;
  onStart: () => void;
}

export function PlanScreen({ day, plan, lastReplan, error, onEdit, onStart }: PlanScreenProps) {
  const stopById = new Map(day.stops.map((stop) => [stop.id, stop]));
  const [selectedId, setSelectedId] = useState<string | null>(plan.items[0]?.stop_id ?? "start");

  return (
    <>
      <div className="workspace-map">
        <PlanMap day={day} plan={plan} selectedId={selectedId} onSelect={setSelectedId} />
        <p className="map-caption panel-surface">Tap a pin or a stop to highlight it.</p>
      </div>
      <aside className="planner-panel panel-surface stack">
        <header>
          <p className="eyebrow">Plan</p>
          <h1>Driving order</h1>
          <p className="muted">
            Drive {plan.total_drive_min} min · Finish {formatClock(plan.finish_at, day.timezone)}
          </p>
        </header>
        {error ? <p className="banner error">{error}</p> : null}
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
        <ol className="stop-list">
          <li>
            <button
              type="button"
              className="stop-row"
              data-selected={selectedId === "start"}
              onClick={() => setSelectedId("start")}
            >
              <span className="stop-index">S</span>
              <span>
                <strong>Leave {day.start_location.label}</strong>
                <p className="muted">{day.start_location.address}</p>
              </span>
              <strong>
                {plan.items[0]
                  ? formatClock(plan.items[0].leave_by, day.timezone)
                  : formatClock(day.start_time, day.timezone)}
              </strong>
            </button>
          </li>
          {plan.items.map((item, index) => {
            const stop = stopById.get(item.stop_id);
            const previousEnd = index === 0 ? day.start_time : plan.items[index - 1].end_at;
            const wait = new Date(item.leave_by).getTime() > new Date(previousEnd).getTime();
            return (
              <li key={item.stop_id}>
                <div className="drive-leg">
                  <span className="drive-leg-rule" aria-hidden="true" />
                  <span>
                    Drive {item.drive_min} min · Leave by {formatClock(item.leave_by, day.timezone)}
                    {wait ? ` · Wait until ${formatClock(item.leave_by, day.timezone)}` : ""}
                  </span>
                </div>
                <button
                  type="button"
                  className="stop-row"
                  data-selected={selectedId === item.stop_id}
                  onClick={() => setSelectedId(item.stop_id)}
                >
                  <span className="stop-index">{index + 1}</span>
                  <span>
                    <strong>{stop?.title || item.stop_id}</strong>
                    <p className="muted">
                      {formatClock(item.start_at, day.timezone)}–{formatClock(item.end_at, day.timezone)}
                      {" · "}
                      Arrive {formatClock(item.arrive_at, day.timezone)}
                      {item.late_min > 0 ? ` · Late ${item.late_min} min` : ""}
                    </p>
                  </span>
                  <strong>{formatClock(item.start_at, day.timezone)}</strong>
                </button>
              </li>
            );
          })}
          {plan.return_leg ? (
            <li>
              <div className="drive-leg">
                <span className="drive-leg-rule" aria-hidden="true" />
                <span>
                  Drive {plan.return_leg.drive_min} min · Leave by{" "}
                  {formatClock(plan.return_leg.leave_by, day.timezone)}
                </span>
              </div>
              <button
                type="button"
                className="stop-row"
                data-selected={selectedId === "start"}
                onClick={() => setSelectedId("start")}
              >
                <span className="stop-index">S</span>
                <span>
                  <strong>Return to {day.start_location.label}</strong>
                </span>
                <strong>{formatClock(plan.return_leg.arrive_at, day.timezone)}</strong>
              </button>
            </li>
          ) : null}
        </ol>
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
      </aside>
    </>
  );
}
