import { fill, strings } from "../copy/strings";
import { formatClock } from "../features/time";

interface DriveChipProps {
  driveMin: number;
  leaveBy: string;
  timezone: string;
  waitMin?: number;
  late?: boolean;
  reason?: string | null;
}

export function DriveChip({
  driveMin,
  leaveBy,
  timezone,
  waitMin = 0,
  late = false,
  reason = null,
}: DriveChipProps) {
  return (
    <p className="drive-chip" data-late={late}>
      <span aria-hidden="true">▸</span>
      <span>
        {fill(strings.minDrive, { n: driveMin })}
        {" · "}
        {fill(strings.leaveAt, { time: formatClock(leaveBy, timezone) })}
        {waitMin > 0 ? ` · ${fill(strings.waitMin, { n: waitMin })}` : ""}
        {reason ? ` · ${reason}` : ""}
      </span>
    </p>
  );
}
