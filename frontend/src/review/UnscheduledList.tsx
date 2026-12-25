import { useState } from "react";
import type { DayRequest, UnscheduledStop } from "../api/types";
import { reasonText, unscheduledLabel } from "../copy/codes";
import { strings } from "../copy/strings";
import { Button } from "../ui/Button";

interface UnscheduledListProps {
  day: DayRequest;
  items: UnscheduledStop[];
  onEditStop: (id: string) => void;
}

export function UnscheduledList({ day, items, onEditStop }: UnscheduledListProps) {
  const [open, setOpen] = useState(false);
  if (items.length === 0) {
    return null;
  }
  return (
    <section className="unscheduled">
      <button type="button" className="btn btn-quiet unscheduled-toggle" onClick={() => setOpen((value) => !value)}>
        {unscheduledLabel(items.length)}
      </button>
      {open
        ? items.map((item) => {
            const stop = day.stops.find((candidate) => candidate.id === item.stop_id);
            return (
              <div key={item.stop_id} className="unscheduled-row">
                <div>
                  <strong>{stop?.title || item.stop_id}</strong>
                  <p className="muted">{reasonText(item.reason)}</p>
                </div>
                <Button variant="secondary" onClick={() => onEditStop(item.stop_id)}>
                  {strings.editStop}
                </Button>
              </div>
            );
          })
        : null}
    </section>
  );
}
