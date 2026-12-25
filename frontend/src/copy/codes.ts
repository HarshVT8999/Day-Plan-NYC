import type { UnscheduledReason, WarningCode } from "../api/types";
import { fill, strings } from "./strings";

const REASONS: Record<UnscheduledReason, string> = {
  WINDOW_SHORTER_THAN_DURATION: "The window is shorter than the visit.",
  DOES_NOT_FIT: "No room left in the day.",
  CONFLICTS_WITH_FIXED: "Clashes with a fixed appointment.",
  UNREACHABLE: "Too far to reach in time.",
  DROPPED_ON_REPLAN: "Dropped to keep the rest on time.",
};

export function reasonText(code: UnscheduledReason): string {
  return REASONS[code];
}

export function warningText(
  code: WarningCode,
  values: { title?: string; n?: number } = {},
): string {
  switch (code) {
    case "FIXED_OVERLAP":
      return "Two appointments overlap.";
    case "FIXED_UNREACHABLE":
      return fill("You can’t reach {title} in time.", { title: values.title ?? "" });
    case "FIXED_LATE":
      return fill("{title} starts before you can arrive.", { title: values.title ?? "" });
    case "WAIT_BEFORE_FIXED":
      return fill("{n} min of waiting before {title}.", {
        n: values.n ?? 0,
        title: values.title ?? "",
      });
    case "RETURN_TIGHT":
      return "Getting back is tight.";
  }
}

export function unscheduledLabel(count: number): string {
  return count === 1 ? strings.unscheduledCountOne : fill(strings.unscheduledCount, { n: count });
}
