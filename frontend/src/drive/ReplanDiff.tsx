import type { ChangeSet, DayRequest, Plan } from "../api/types";
import { reasonText } from "../copy/codes";
import { fill, strings } from "../copy/strings";
import { formatClock } from "../features/time";
import { Button } from "../ui/Button";

interface ReplanDiffProps {
  day: DayRequest;
  proposal: Plan;
  changes: ChangeSet;
  onAccept: () => void;
  onReject: () => void;
}

export function ReplanDiff({ day, proposal, changes, onAccept, onReject }: ReplanDiffProps) {
  const titleFor = (id: string) => day.stops.find((stop) => stop.id === id)?.title || id;
  const rows = [
    ...changes.moved.map((item) => ({
      key: `moved-${item.stop_id}`,
      text: fill(strings.movesTo, {
        title: titleFor(item.stop_id),
        time: formatClock(item.new_start_at, day.timezone),
      }),
      old: formatClock(item.previous_start_at, day.timezone),
      tone: "moved" as const,
    })),
    ...changes.dropped.map((item) => ({
      key: `dropped-${item.stop_id}`,
      text: fill(strings.wontFit, { title: titleFor(item.stop_id) }),
      old: reasonText(item.reason),
      tone: "dropped" as const,
    })),
    ...changes.late.map((item) => ({
      key: `late-${item.stop_id}`,
      text: fill(strings.isLate, { title: titleFor(item.stop_id), n: item.late_min }),
      old: "",
      tone: "late" as const,
    })),
  ];

  return (
    <div className="replan-diff decision-card stack">
      <h1>{strings.replanTitle}</h1>
      <ul>
        {rows.map((row, index) => (
          <li key={row.key} className="replan-row" data-tone={row.tone} style={{ animationDelay: `${Math.min(index, 5) * 40}ms` }}>
            <span>{row.text}</span>
            {row.old ? <s>{row.old}</s> : null}
          </li>
        ))}
      </ul>
      <p className="muted">
        {fill(proposal.items.length === 1 ? strings.summaryOne : strings.summary, {
          n: proposal.items.length,
          drive: `${proposal.total_drive_min}m`,
          time: formatClock(proposal.finish_at, day.timezone),
        })}
      </p>
      <Button variant="primary" onClick={onAccept}>
        {strings.useThisPlan}
      </Button>
      <Button variant="secondary" onClick={onReject}>
        {strings.keepOldPlan}
      </Button>
    </div>
  );
}
