import type { ApiErrorBody, DayRequest, Plan, ReplanRequest, ReplanResponse } from "./types";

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

export function planDay(day: DayRequest): Promise<Plan> {
  return request<Plan>("/api/plan", { method: "POST", body: JSON.stringify(day) });
}

export function replanDay(payload: ReplanRequest): Promise<ReplanResponse> {
  return request<ReplanResponse>("/api/replan", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
