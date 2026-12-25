import { strings } from "../copy/strings";
import { formatClock } from "../features/time";

interface HeroTimeProps {
  time: string;
  timezone: string;
  status?: "ontime" | "soon" | "late";
}

export function HeroTime({ time, timezone, status = "ontime" }: HeroTimeProps) {
  return (
    <div className="hero-card" data-status={status}>
      <p className="eyebrow">{strings.leaveBy}</p>
      <p className="leave-by">{formatClock(time, timezone)}</p>
    </div>
  );
}
