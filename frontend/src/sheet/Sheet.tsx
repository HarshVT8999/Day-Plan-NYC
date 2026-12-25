import { useRef, type PointerEvent, type ReactNode } from "react";
import { strings } from "../copy/strings";
import { snapHeight, type Snap } from "./useSnap";

interface SheetProps {
  snap: Snap;
  mobile: boolean;
  onSnapChange: (snap: Snap) => void;
  children: ReactNode;
  footer?: ReactNode;
}

export function Sheet({ snap, mobile, onSnapChange, children, footer }: SheetProps) {
  const drag = useRef<{ startY: number; startSnap: Snap } | null>(null);

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (!mobile) {
      return;
    }
    drag.current = { startY: event.clientY, startSnap: snap };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    if (!drag.current) {
      return;
    }
    const delta = event.clientY - drag.current.startY;
    const order: Snap[] = ["full", "half", "peek"];
    const index = order.indexOf(drag.current.startSnap);
    if (delta > 48 && index < order.length - 1) {
      onSnapChange(order[index + 1]);
    } else if (delta < -48 && index > 0) {
      onSnapChange(order[index - 1]);
    }
    drag.current = null;
  };

  const height = mobile ? snapHeight(snap, window.innerHeight) : undefined;

  return (
    <section
      className="sheet"
      data-snap={mobile ? snap : "rail"}
      style={height ? { height } : undefined}
    >
      {mobile ? (
        <button
          type="button"
          className="sheet-handle"
          aria-label={strings.sheetHandle}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
        >
          <span />
        </button>
      ) : null}
      <div className="sheet-body">{children}</div>
      {footer ? <div className="sheet-footer">{footer}</div> : null}
    </section>
  );
}
