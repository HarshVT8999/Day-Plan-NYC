import { useMemo, useState } from "react";
import { ApiError, planDay, replanDay } from "./api/client";
import type { DayRequest, Plan, ReplanResponse } from "./api/types";
import { createDefaultDay } from "./features/defaults";
import { currentLocation } from "./features/locationNow";
import { NowScreen } from "./features/NowScreen";
import { PlanScreen } from "./features/PlanScreen";
import { SetupScreen } from "./features/SetupScreen";
import { nowIso } from "./features/time";
import { loadStoredDay, saveStoredDay } from "./storage/dayStore";
import "./App.css";

function missingCoordinates(day: DayRequest): string | null {
  if (day.start_location.lat == null || day.start_location.lng == null) {
    return "Start point needs latitude and longitude.";
  }
  for (const stop of day.stops) {
    if (stop.location.lat == null || stop.location.lng == null) {
      return `${stop.title || "A stop"} needs latitude and longitude.`;
    }
  }
  return null;
}

type Screen = "setup" | "plan" | "now";

function persist(day: DayRequest | null, plan: Plan | null, lastReplan: ReplanResponse | null) {
  saveStoredDay({ day, plan, last_replan: lastReplan });
}

export default function App() {
  const stored = useMemo(() => loadStoredDay(), []);
  const [screen, setScreen] = useState<Screen>(stored.plan ? "plan" : "setup");
  const [day, setDay] = useState<DayRequest>(stored.day ?? createDefaultDay());
  const [plan, setPlan] = useState<Plan | null>(stored.plan);
  const [lastReplan, setLastReplan] = useState<ReplanResponse | null>(stored.last_replan);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const updateDay = (next: DayRequest) => {
    setDay(next);
    persist(next, plan, lastReplan);
  };

  const handlePlan = async () => {
    const coordinateError = missingCoordinates(day);
    if (coordinateError) {
      setError(coordinateError);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const nextPlan = await planDay(day);
      setPlan(nextPlan);
      setLastReplan(null);
      persist(day, nextPlan, null);
      setScreen("plan");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not plan the day.");
    } finally {
      setBusy(false);
    }
  };

  const handleDone = () => {
    if (!plan) {
      return;
    }
    const nextItem = plan.items.find((item) => {
      const stop = day.stops.find((candidate) => candidate.id === item.stop_id);
      return stop?.status !== "done";
    });
    if (!nextItem) {
      return;
    }
    const nextDay = {
      ...day,
      stops: day.stops.map((stop) =>
        stop.id === nextItem.stop_id ? { ...stop, status: "done" as const } : stop,
      ),
    };
    setDay(nextDay);
    persist(nextDay, plan, lastReplan);
  };

  const handleReplan = async () => {
    if (!plan) {
      return;
    }
    const now = nowIso(day.timezone);
    if (!now.startsWith(day.date)) {
      setError("Replan only works on the planned date.");
      return;
    }
    if (now >= day.end_time) {
      setError("The day window has ended. Extend the end time to replan.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const location = await currentLocation(day);
      const response = await replanDay({
        day,
        current_location: location,
        now,
        previous_plan: plan,
      });
      setPlan(response.plan);
      setLastReplan(response);
      persist(day, response.plan, response);
      setScreen("plan");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not replan from now.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="app-shell">
      {screen === "setup" ? (
        <SetupScreen day={day} error={error} planning={busy} onChange={updateDay} onPlan={handlePlan} />
      ) : null}
      {screen === "plan" && plan ? (
        <PlanScreen
          day={day}
          plan={plan}
          lastReplan={lastReplan}
          onEdit={() => {
            setError(null);
            setScreen("setup");
          }}
          onStart={() => {
            setError(null);
            setScreen("now");
          }}
        />
      ) : null}
      {screen === "now" && plan ? (
        <NowScreen
          day={day}
          plan={plan}
          error={error}
          busy={busy}
          onDone={handleDone}
          onReplan={handleReplan}
          onBack={() => {
            setError(null);
            setScreen("plan");
          }}
        />
      ) : null}
    </main>
  );
}
