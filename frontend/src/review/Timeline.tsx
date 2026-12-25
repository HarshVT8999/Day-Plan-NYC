import type { DayRequest, Plan } from "../api/types";
import { warningText } from "../copy/codes";
import { strings } from "../copy/strings";
import { fill } from "../copy/strings";
import { formatClock, minutesBetween } from "../features/time";
import { Skeleton } from "../ui/Skeleton";
import { DriveChip } from "./DriveChip";

interface TimelineProps {
  day: DayRequest;
  plan: Plan | null;
  selectedId: string | null;
  loading: boolean;
  onSelect: (id: string) => void;
}

export function Timeline({ day, plan, selectedId, loading, onSelect }: TimelineProps) {
  if (loading) {
    return <Skeleton rows={3} />;
  }
  if (!plan) {
    return null;
  }
  const stopById = new Map(day.stops.map((stop) => [stop.id, stop]));
  const firstLeave = plan.items[0]?.leave_by ?? day.start_time;

  return (
    <ol className="timeline">
      <li>
        <button
          type="button"
          className="stop-row"
          data-selected={selectedId === "start"}
          onClick={() => onSelect("start")}
        >
          <span className="stop-index">{strings.startBadge}</span>
          <span className="stop-copy">
            <strong>{day.start_location.label || day.start_location.address}</strong>
            <span className="muted">{day.start_location.address}</span>
          </span>
          <strong>{formatClock(firstLeave, day.timezone)}</strong>
        </button>
      </li>
      {plan.items.map((item, index) => {
        const stop = stopById.get(item.stop_id);
        const previousEnd = index === 0 ? day.start_time : plan.items[index - 1].end_at;
        const waitMin = minutesBetween(previousEnd, item.leave_by);
        const warning = plan.warnings.find((entry) => entry.stop_ids.includes(item.stop_id));
        return (
          <li key={item.stop_id}>
            <DriveChip
              driveMin={item.drive_min}
              leaveBy={item.leave_by}
              timezone={day.timezone}
              waitMin={waitMin}
              late={item.late_min > 0}
              reason={
                item.late_min > 0
                  ? warningText(warning?.code ?? "FIXED_LATE", {
                      title: stop?.title,
                      n: item.late_min,
                    })
                  : warning
                    ? warningText(warning.code, { title: stop?.title, n: waitMin })
                    : null
              }
            />
            <button
              type="button"
              className="stop-row"
              data-selected={selectedId === item.stop_id}
              data-done={stop?.status === "done"}
              onClick={() => onSelect(item.stop_id)}
            >
              <span className="stop-index">{stop?.status === "done" ? "✓" : index + 1}</span>
              <span className="stop-copy">
                <strong>{stop?.title || item.stop_id}</strong>
                <span className="muted">
                  {fill(strings.stayBlock, {
                    arrive: formatClock(item.arrive_at, day.timezone),
                    n: stop?.duration_min ?? minutesBetween(item.start_at, item.end_at),
                    leave: formatClock(item.end_at, day.timezone),
                  })}
                </span>
              </span>
              <strong>{formatClock(item.arrive_at, day.timezone)}</strong>
            </button>
          </li>
        );
      })}
      {plan.return_leg ? (
        <li>
          <DriveChip
            driveMin={plan.return_leg.drive_min}
            leaveBy={plan.return_leg.leave_by}
            timezone={day.timezone}
            late={plan.warnings.some((warning) => warning.code === "RETURN_TIGHT")}
            reason={
              plan.warnings.some((warning) => warning.code === "RETURN_TIGHT")
                ? warningText("RETURN_TIGHT")
                : null
            }
          />
          <button
            type="button"
            className="stop-row"
            data-selected={selectedId === "start"}
            onClick={() => onSelect("start")}
          >
            <span className="stop-index">{strings.startBadge}</span>
            <span className="stop-copy">
              <strong>{day.start_location.label || day.start_location.address}</strong>
              <span className="muted">
                {fill(strings.backHomeAt, { time: formatClock(plan.return_leg.arrive_at, day.timezone) })}
              </span>
            </span>
            <strong>{formatClock(plan.return_leg.arrive_at, day.timezone)}</strong>
          </button>
        </li>
      ) : null}
    </ol>
  );
}
