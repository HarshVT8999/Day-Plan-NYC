import { useEffect, useState } from "react";
import {
  ApiError,
  calendarStatus,
  currentAccount,
  loadCalendarEvents,
  loadSavedDay,
  logoutAccount,
  planDay,
  replanDay,
  saveSavedDay,
} from "./api/client";
import type { DayRequest, Plan, ReplanResponse, UserAccount } from "./api/types";
import { AccountMenu } from "./features/AccountMenu";
import { createDefaultDay, createSampleDay, stopFromCalendar } from "./features/defaults";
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

function persistLocal(day: DayRequest | null, plan: Plan | null, lastReplan: ReplanResponse | null) {
  saveStoredDay({ day, plan, last_replan: lastReplan });
}

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<UserAccount | null>(null);
  const [screen, setScreen] = useState<Screen>("setup");
  const [day, setDay] = useState<DayRequest>(createDefaultDay());
  const [plan, setPlan] = useState<Plan | null>(null);
  const [lastReplan, setLastReplan] = useState<ReplanResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [calendarConnected, setCalendarConnected] = useState(false);

  const applySaved = (
    nextDay: DayRequest | null,
    nextPlan: Plan | null,
    nextReplan: ReplanResponse | null,
  ) => {
    setDay(nextDay ?? createDefaultDay());
    setPlan(nextPlan);
    setLastReplan(nextReplan);
    setScreen(nextPlan ? "plan" : "setup");
    persistLocal(nextDay, nextPlan, nextReplan);
  };

  const persist = (nextDay: DayRequest | null, nextPlan: Plan | null, nextReplan: ReplanResponse | null) => {
    persistLocal(nextDay, nextPlan, nextReplan);
    if (!user) {
      return;
    }
    void saveSavedDay({ day: nextDay, plan: nextPlan, last_replan: nextReplan }).catch(() => {
      setError("Could not save the day to your account.");
    });
  };

  useEffect(() => {
    let cancelled = false;
    const boot = async () => {
      try {
        const account = await currentAccount();
        if (cancelled) {
          return;
        }
        setUser(account);
        const calendar = await calendarStatus().catch(() => ({ connected: false }));
        if (!cancelled) {
          setCalendarConnected(calendar.connected);
        }
        const remote = await loadSavedDay();
        if (cancelled) {
          return;
        }
        if (remote.day || remote.plan) {
          applySaved(remote.day, remote.plan, remote.last_replan);
        } else {
          const stored = loadStoredDay();
          if (stored.day || stored.plan) {
            applySaved(stored.day, stored.plan, stored.last_replan);
            void saveSavedDay({
              day: stored.day,
              plan: stored.plan,
              last_replan: stored.last_replan,
            }).catch(() => {
              setError("Could not save the day to your account.");
            });
          } else {
            applySaved(null, null, null);
          }
        }
      } catch {
        if (!cancelled) {
          setUser(null);
          const stored = loadStoredDay();
          applySaved(stored.day, stored.plan, stored.last_replan);
        }
      } finally {
        if (!cancelled) {
          setBooting(false);
        }
      }
    };
    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSignedIn = async (account: UserAccount) => {
    setUser(account);
    setError(null);
    const calendar = await calendarStatus().catch(() => ({ connected: false }));
    setCalendarConnected(calendar.connected);
    try {
      const remote = await loadSavedDay();
      if (remote.day || remote.plan) {
        applySaved(remote.day, remote.plan, remote.last_replan);
        return;
      }
    } catch {
      persistLocal(day, plan, lastReplan);
      return;
    }
    persistLocal(day, plan, lastReplan);
    void saveSavedDay({ day, plan, last_replan: lastReplan }).catch(() => {
      setError("Could not save the day to your account.");
    });
  };

  const handleLogout = async () => {
    await logoutAccount();
    setUser(null);
    setCalendarConnected(false);
    setError(null);
  };

  const updateDay = (next: DayRequest) => {
    setDay(next);
    persist(next, plan, lastReplan);
  };

  const planCurrent = async (nextDay: DayRequest) => {
    const coordinateError = missingCoordinates(nextDay);
    if (coordinateError) {
      setError(coordinateError);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const nextPlan = await planDay(nextDay);
      setDay(nextDay);
      setPlan(nextPlan);
      setLastReplan(null);
      persist(nextDay, nextPlan, null);
      setScreen("plan");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not plan the day.");
    } finally {
      setBusy(false);
    }
  };

  const handlePlan = async () => {
    await planCurrent(day);
  };

  const handleSample = async () => {
    await planCurrent(createSampleDay());
  };

  const handleCalendar = async () => {
    if (!user) {
      setError("Sign in with Google to use your calendar.");
      return;
    }
    if (!calendarConnected) {
      window.location.assign("/api/auth/google");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const calendar = await loadCalendarEvents(day.date, day.timezone);
      if (calendar.events.length === 0) {
        setError("No timed calendar events for this date.");
        return;
      }
      const imported = calendar.events.slice(0, 12).map(stopFromCalendar);
      const nextDay = { ...day, stops: imported };
      setDay(nextDay);
      persist(nextDay, null, null);
      setPlan(null);
      const missing = imported.find((stop) => stop.location.lat == null || stop.location.lng == null);
      if (missing) {
        setError(`${missing.title} needs a place before the day can be planned.`);
      }
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not load the calendar.");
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

  if (booting) {
    return (
      <main className="app-shell">
        <p className="muted">Loading…</p>
      </main>
    );
  }

  const mapFirst = screen === "plan" || screen === "now";
  const accountMenu = (
    <AccountMenu
      user={user}
      calendarConnected={calendarConnected}
      onSignedIn={(account) => void handleSignedIn(account)}
      onSignOut={() => void handleLogout()}
      onCalendar={() => void handleCalendar()}
      onSample={() => void handleSample()}
    />
  );

  return (
    <main className={mapFirst ? "workspace" : "app-shell"}>
      {mapFirst ? (
        <header className="workspace-header">
          <strong>Day planner</strong>
          {accountMenu}
        </header>
      ) : (
        <div className="account-bar">
          <strong>Day planner</strong>
          {accountMenu}
        </div>
      )}
      {screen === "setup" ? (
        <SetupScreen
          day={day}
          error={error}
          planning={busy}
          onChange={updateDay}
          onPlan={handlePlan}
          onSample={() => void handleSample()}
          onCalendar={() => void handleCalendar()}
          calendarConnected={calendarConnected}
        />
      ) : null}
      {screen === "plan" && plan ? (
        <PlanScreen
          day={day}
          plan={plan}
          lastReplan={lastReplan}
          error={error}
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
