import type {
  ApiErrorBody,
  AuthMethods,
  CalendarDay,
  DayRequest,
  MagicLinkResponse,
  PlaceHit,
  Plan,
  ReplanRequest,
  ReplanResponse,
  SavedDay,
  UserAccount,
} from "./types";

const API_BASE = import.meta.env.VITE_API_BASE ?? "";

export class ApiError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      ...init,
    });
  } catch {
    throw new ApiError("NETWORK", "Could not reach the planner. Is the API running?");
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const errorBody = body as ApiErrorBody | null;
    throw new ApiError(
      errorBody?.error.code ?? "REQUEST_FAILED",
      errorBody?.error.message ?? "The planner request failed.",
    );
  }
  return body as T;
}

export function registerAccount(email: string, password: string): Promise<UserAccount> {
  return request<UserAccount>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export function loginAccount(email: string, password: string): Promise<UserAccount> {
  return request<UserAccount>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export function logoutAccount(): Promise<{ status: string }> {
  return request<{ status: string }>("/api/auth/logout", { method: "POST" });
}

export function currentAccount(): Promise<UserAccount> {
  return request<UserAccount>("/api/auth/me");
}

export function authMethods(): Promise<AuthMethods> {
  return request<AuthMethods>("/api/auth/methods");
}

export function requestMagicLink(email: string): Promise<MagicLinkResponse> {
  return request<MagicLinkResponse>("/api/auth/magic-link", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export function loadSavedDay(): Promise<SavedDay> {
  return request<SavedDay>("/api/day");
}

export function saveSavedDay(payload: SavedDay): Promise<SavedDay> {
  return request<SavedDay>("/api/day", { method: "PUT", body: JSON.stringify(payload) });
}

export function planDay(day: DayRequest): Promise<Plan> {
  return request<Plan>("/api/plan", { method: "POST", body: JSON.stringify(day) });
}

export function replanDay(payload: ReplanRequest): Promise<ReplanResponse> {
  return request<ReplanResponse>("/api/replan", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function calendarStatus(): Promise<{ connected: boolean }> {
  return request<{ connected: boolean }>("/api/calendar/status");
}

export function loadCalendarEvents(date: string, timezone: string): Promise<CalendarDay> {
  const query = new URLSearchParams({ date, timezone });
  return request<CalendarDay>(`/api/calendar/events?${query.toString()}`);
}

export function searchPlaces(
  query: string,
  options: { near?: string; session?: string; signal?: AbortSignal } = {},
): Promise<PlaceHit[]> {
  const params = new URLSearchParams({ q: query });
  if (options.near) {
    params.set("near", options.near);
  }
  if (options.session) {
    params.set("session", options.session);
  }
  return request<PlaceHit[]>(`/api/places/search?${params.toString()}`, {
    signal: options.signal,
  });
}
