import type { Stop } from "../api/types";
import { fill, strings } from "../copy/strings";
import { formatClock } from "../features/time";

interface StopRowProps {
  stop: Stop;
  index: number;
  selected: boolean;
  undo: boolean;
  timezone: string;
  error?: string | null;
  onOpen: () => void;
  onUndo?: () => void;
}

export function StopRow({ stop, index, selected, undo, timezone, error = null, onOpen, onUndo }: StopRowProps) {
  const meta =
    stop.kind === "fixed" && stop.fixed_start
      ? fill(strings.fixedStay, { time: formatClock(stop.fixed_start, timezone), n: stop.duration_min })
      : fill(strings.stayMin, { n: stop.duration_min });
  return (
    <div className="stop-row-wrap" data-error={error ? "true" : "false"}>
      <button
        type="button"
        className="stop-row"
        data-selected={selected}
        data-done={stop.status === "done"}
        onClick={onOpen}
      >
        <span className="stop-index" aria-hidden="true">
          {stop.status === "done" ? "✓" : index + 1}
        </span>
        <span className="stop-copy">
          <strong>{stop.title || stop.location.label}</strong>
          <span className="muted">{stop.location.address}</span>
          {error ? <span className="field-error">{error}</span> : null}
        </span>
        <span className="stop-meta">
          {stop.kind === "fixed" ? <span className="fixed-dot" aria-hidden="true" /> : null}
          {meta}
        </span>
      </button>
      {undo && onUndo ? (
        <button type="button" className="btn btn-quiet undo-chip" onClick={onUndo}>
          {strings.undo}
        </button>
      ) : null}
    </div>
  );
}
