export type Mode = "compose" | "review" | "drive";

export interface AppRoute {
  mode: Mode;
  stopId: string | null;
}

export function parseRoute(pathname: string): AppRoute {
  const stopMatch = pathname.match(/^\/plan\/stop\/([^/]+)\/?$/);
  if (stopMatch) {
    return { mode: "review", stopId: decodeURIComponent(stopMatch[1]) };
  }
  if (pathname === "/plan" || pathname === "/plan/") {
    return { mode: "review", stopId: null };
  }
  if (pathname === "/drive" || pathname === "/drive/") {
    return { mode: "drive", stopId: null };
  }
  return { mode: "compose", stopId: null };
}

export function pathFor(mode: Mode, stopId: string | null = null): string {
  if (mode === "review" && stopId) {
    return `/plan/stop/${encodeURIComponent(stopId)}`;
  }
  if (mode === "review") {
    return "/plan";
  }
  if (mode === "drive") {
    return "/drive";
  }
  return "/";
}

export function navigateTo(mode: Mode, stopId: string | null = null, replace = false): void {
  const path = pathFor(mode, stopId);
  if (replace) {
    window.history.replaceState({}, "", path);
  } else if (window.location.pathname !== path) {
    window.history.pushState({}, "", path);
  }
  window.dispatchEvent(new PopStateEvent("popstate"));
}
