import { useCallback, useEffect, useState } from "react";

export type Snap = "peek" | "half" | "full";

const ORDER: Snap[] = ["peek", "half", "full"];

export function snapHeight(snap: Snap, viewport: number): number {
  if (snap === "peek") {
    return 136;
  }
  if (snap === "half") {
    return Math.round(viewport * 0.52);
  }
  return Math.round(viewport * 0.88);
}

export function useSnap(initial: Snap) {
  const [snap, setSnap] = useState<Snap>(initial);
  const [mobile, setMobile] = useState(() => window.innerWidth <= 800);

  useEffect(() => {
    const onResize = () => setMobile(window.innerWidth <= 800);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const cycle = useCallback(() => {
    setSnap((current) => ORDER[(ORDER.indexOf(current) + 1) % ORDER.length]);
  }, []);

  return { snap, setSnap, cycle, mobile };
}
