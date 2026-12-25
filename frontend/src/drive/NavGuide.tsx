import { fill, strings } from "../copy/strings";
import type { NavRoute } from "../features/directions";
import { formatDistance } from "../features/geo";

interface NavGuideProps {
  route: NavRoute | null;
  stepIndex: number;
  remainingM: number | null;
  remainingMin: number | null;
  loading: boolean;
}

export function NavGuide({ route, stepIndex, remainingM, remainingMin, loading }: NavGuideProps) {
  const step = route?.steps[stepIndex] ?? null;
  const next = route?.steps[stepIndex + 1] ?? null;
  return (
    <section className="nav-guide" aria-live="polite">
      <p className="eyebrow">{strings.navigating}</p>
      <p className="nav-instruction">
        {loading ? strings.findingRoute : step?.instruction || strings.driveToStop}
      </p>
      <p className="muted">
        {remainingM != null ? formatDistance(remainingM) : strings.locating}
        {remainingMin != null ? ` · ${fill(strings.minDrive, { n: remainingMin })}` : ""}
      </p>
      {next ? <p className="nav-then">{fill(strings.thenStep, { step: next.instruction })}</p> : null}
    </section>
  );
}
