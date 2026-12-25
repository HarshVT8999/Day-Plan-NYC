export type TravelMode = "drive" | "walk" | "bike";
export type StopKind = "fixed" | "flexible";
export type StopPriority = "must" | "optional";
export type StopStatus = "pending" | "done";

export type UnscheduledReason =
  | "WINDOW_SHORTER_THAN_DURATION"
  | "DOES_NOT_FIT"
  | "CONFLICTS_WITH_FIXED"
  | "UNREACHABLE"
  | "DROPPED_ON_REPLAN";

export type WarningCode =
  | "FIXED_OVERLAP"
  | "FIXED_UNREACHABLE"
  | "FIXED_LATE"
  | "WAIT_BEFORE_FIXED"
  | "RETURN_TIGHT";

export interface Location {
  label: string;
  address: string;
  lat: number | null;
  lng: number | null;
}

export interface Stop {
  id: string;
  title: string;
  location: Location;
  duration_min: number;
  kind: StopKind;
  priority: StopPriority;
  fixed_start: string | null;
  window_start: string | null;
  window_end: string | null;
  status: StopStatus;
}

export interface DayRequest {
  date: string;
  timezone: string;
  start_location: Location;
  start_time: string;
  end_time: string;
  return_to_start: boolean;
  return_deadline: boolean;
  buffer_min: number;
  travel_mode: TravelMode;
  stops: Stop[];
}

export interface PlanItem {
  stop_id: string;
  leave_by: string;
  arrive_at: string;
  start_at: string;
  end_at: string;
  drive_min: number;
  late_min: number;
}

export interface ReturnLeg {
  leave_by: string;
  arrive_at: string;
  drive_min: number;
}

export interface UnscheduledStop {
  stop_id: string;
  reason: UnscheduledReason;
  message: string;
}

export interface Warning {
  code: WarningCode;
  message: string;
  stop_ids: string[];
}

export interface Plan {
  items: PlanItem[];
  return_leg: ReturnLeg | null;
  unscheduled: UnscheduledStop[];
  warnings: Warning[];
  total_drive_min: number;
  finish_at: string;
}

export interface ReplanRequest {
  day: DayRequest;
  current_location: Location;
  now: string;
  previous_plan: Plan;
}

export interface ChangeSet {
  moved: Array<{
    stop_id: string;
    previous_leave_by: string;
    new_leave_by: string;
    previous_start_at: string;
    new_start_at: string;
  }>;
  dropped: Array<{
    stop_id: string;
    reason: UnscheduledReason;
    message: string;
  }>;
  late: Array<{
    stop_id: string;
    late_min: number;
    fixed_start: string;
    start_at: string;
  }>;
}

export interface ReplanResponse {
  plan: Plan;
  changes: ChangeSet;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details: unknown[];
  };
}

export interface UserAccount {
  id: string;
  email: string;
}

export interface AuthMethods {
  password: boolean;
  google: boolean;
  github: boolean;
  magic_link: boolean;
  magic_link_dev: boolean;
}

export interface MagicLinkResponse {
  status: string;
  dev_link: string | null;
}

export interface SavedDay {
  day: DayRequest | null;
  plan: Plan | null;
  last_replan: ReplanResponse | null;
}

export interface CalendarEvent {
  id: string;
  title: string;
  start_at: string;
  end_at: string;
  duration_min: number;
  location: Location;
}

export interface CalendarDay {
  connected: boolean;
  events: CalendarEvent[];
}

export interface PlaceHit {
  place_id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
}
