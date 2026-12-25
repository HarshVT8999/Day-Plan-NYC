import { useState } from "react";
import type { PlaceHit, Stop } from "../api/types";
import { fill, strings } from "../copy/strings";
import { locationFromPlace } from "../features/defaults";
import { Button } from "../ui/Button";
import { DurationChips } from "./DurationChips";
import { QuickAdd } from "./QuickAdd";
import { TimingSegment } from "./TimingSegment";

interface StopSheetProps {
  stop: Stop;
  date: string;
  timezone: string;
  near?: string;
  onSave: (stop: Stop) => void;
  onDelete: () => void;
  onClose: () => void;
}

export function StopSheet({ stop, date, timezone, near, onSave, onDelete, onClose }: StopSheetProps) {
  const [draft, setDraft] = useState(stop);
  const missingPlace = draft.location.lat == null || draft.location.lng == null;

  const patch = (next: Partial<Stop>) => setDraft((current) => ({ ...current, ...next }));

  const pickPlace = (place: PlaceHit) => {
    patch({
      location: locationFromPlace(place),
      title: draft.title || place.name,
    });
  };

  return (
    <div className="stop-sheet stack" role="dialog" aria-label={draft.title || strings.editStop}>
      <header className="stop-sheet-head">
        <h2>{draft.title || strings.editStop}</h2>
        <Button variant="quiet" onClick={onClose}>
          {strings.close}
        </Button>
      </header>
      <p className="muted">{draft.location.address}</p>
      {missingPlace ? (
        <div className="stack">
          <p className="field-error">{fill(strings.needsPlace, { title: draft.title || strings.addStop })}</p>
          <QuickAdd placeholder={strings.tryAnotherAddress} near={near} onPick={pickPlace} />
        </div>
      ) : (
        <QuickAdd placeholder={strings.tryAnotherAddress} near={near} onPick={pickPlace} />
      )}
      <DurationChips value={draft.duration_min} onChange={(duration_min) => patch({ duration_min })} />
      <TimingSegment stop={draft} date={date} timezone={timezone} onChange={patch} />
      <details className="disclosure">
        <summary>{strings.more}</summary>
        <div className="segment">
          <button
            type="button"
            data-active={draft.priority === "must"}
            onClick={() => patch({ priority: "must" })}
          >
            {strings.mustDo}
          </button>
          <button
            type="button"
            data-active={draft.priority === "optional"}
            onClick={() => patch({ priority: "optional" })}
          >
            {strings.optional}
          </button>
        </div>
      </details>
      <Button variant="primary" onClick={() => onSave(draft)}>
        {strings.save}
      </Button>
      <Button variant="danger" onClick={onDelete}>
        {strings.delete}
      </Button>
    </div>
  );
}
