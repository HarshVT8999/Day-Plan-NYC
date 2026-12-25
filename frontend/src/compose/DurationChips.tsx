import { fill, strings } from "../copy/strings";
import { Button } from "../ui/Button";

interface DurationChipsProps {
  value: number;
  onChange: (value: number) => void;
}

const PRESETS = [15, 20, 30, 60, 120];

export function DurationChips({ value, onChange }: DurationChipsProps) {
  return (
    <div className="duration-chips">
      <p className="field-label">{strings.duration}</p>
      <div className="chip-row">
        {PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            className="chip"
            data-active={value === preset}
            onClick={() => onChange(preset)}
          >
            {preset === 60 ? strings.hour : preset === 120 ? strings.twoHours : fill(strings.minutes, { n: preset })}
          </button>
        ))}
      </div>
      <div className="stepper">
        <Button
          variant="secondary"
          aria-label={strings.decreaseDuration}
          onClick={() => onChange(Math.max(5, value - 5))}
        >
          −
        </Button>
        <strong>{fill(strings.minutes, { n: value })}</strong>
        <Button
          variant="secondary"
          aria-label={strings.increaseDuration}
          onClick={() => onChange(value + 5)}
        >
          +
        </Button>
      </div>
    </div>
  );
}
