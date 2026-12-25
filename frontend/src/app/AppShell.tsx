import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
} from "../api/client";
import type { DayRequest, PlaceHit, Plan, ReplanResponse, Stop, UserAccount } from "../api/types";
import { DayList } from "../compose/DayList";
import { StopSheet } from "../compose/StopSheet";
import { fill, strings } from "../copy/strings";
import { NextStopCard } from "../drive/NextStopCard";
import { ReplanDiff } from "../drive/ReplanDiff";
import {
  createDefaultDay,
  createSampleDay,
  hasPlace,
  locationFromPlace,
  planningDay,
  stopFromCalendar,
  withTravelMode,
} from "../features/defaults";
import { modeLabel, modeMetric, travelMode } from "../features/mode";
import {
  currentLocation,
  locationFailMessage,
  locationFailReason,
  locationOrFallback,
} from "../features/locationNow";
import { currentStepIndex, fetchNavRoute, type NavRoute } from "../features/directions";
import { distanceMeters, distanceToPath, isNear, OFF_ROUTE_M } from "../features/geo";
import { formatClock, formatDrive, nowIso, todayIsoDate } from "../features/time";
import { locationFromFix, watchLocation, type LiveFix } from "../features/watchLocation";
import { MapCanvas, type MapPadding } from "../map/MapCanvas";
import type { PinSpec } from "../map/pins";
import { HeroTime } from "../review/HeroTime";
import { MetricStrip } from "../review/MetricStrip";
import { Timeline } from "../review/Timeline";
import { UnscheduledList } from "../review/UnscheduledList";
import { Sheet } from "../sheet/Sheet";
import { useSnap } from "../sheet/useSnap";
import { loadStoredDay, saveStoredDay } from "../storage/dayStore";
import { loadFlags, loadHome, saveFlags, saveHome } from "../storage/prefs";
import { AccountSheet } from "../ui/AccountSheet";
import { Banner } from "../ui/Banner";
import { Button } from "../ui/Button";
import { EmptyState } from "../ui/EmptyState";
import { navigateTo, parseRoute, type Mode } from "./routes";

function persistLocal(day: DayRequest | null, plan: Plan | null, lastReplan: ReplanResponse | null) {
  saveStoredDay({ day, plan, last_replan: lastReplan });
}

function preferLocalToday(
  remoteDay: DayRequest | null,
  storedDay: DayRequest | null,
): boolean {
  return Boolean(
    storedDay &&
      storedDay.date === todayIsoDate() &&
      hasPlace(storedDay.start_location) &&
      (!remoteDay || remoteDay.date !== todayIsoDate()),
  );
}

function withCompletedDrive(previous: Plan, nextDay: DayRequest, nextPlan: Plan): Plan {
  const pendingIds = new Set(
    nextDay.stops.filter((stop) => stop.status !== "done").map((stop) => stop.id),
  );
  const pendingDrive = previous.items
    .filter((item) => pendingIds.has(item.stop_id))
    .reduce((sum, item) => sum + item.drive_min, 0);
  const returnDrive = previous.return_leg?.drive_min ?? 0;
  const completedDrive = Math.max(0, previous.total_drive_min - pendingDrive - returnDrive);
  return { ...nextPlan, total_drive_min: nextPlan.total_drive_min + completedDrive };
}

function pinsFor(day: DayRequest, plan: Plan | null, selectedId: string | null): PinSpec[] {
  const pins: PinSpec[] = [];
  if (hasPlace(day.start_location) && day.start_location.lat != null && day.start_location.lng != null) {
    pins.push({
      id: "start",
      label: "S",
      title: day.start_location.label || day.start_location.address,
      lat: day.start_location.lat,
      lng: day.start_location.lng,
      kind: "start",
      selected: selectedId === "start",
    });
  }
  const ordered = [
    ...(plan ? plan.items.map((item) => item.stop_id) : []),
    ...day.stops.map((stop) => stop.id),
  ].filter((stopId, index, all) => all.indexOf(stopId) === index);
  ordered.forEach((stopId, index) => {
    const stop = day.stops.find((candidate) => candidate.id === stopId);
    if (!stop || stop.location.lat == null || stop.location.lng == null) {
      return;
    }
    pins.push({
      id: stop.id,
      label: String(index + 1),
      title: stop.title || stop.location.label,
      lat: stop.location.lat,
      lng: stop.location.lng,
      kind: stop.status === "done" ? "done" : stop.kind,
      selected: selectedId === stop.id,
    });
  });
  const lastStop = [...pins].reverse().find((pin) => pin.kind !== "start" && pin.kind !== "user");
  if (lastStop) {
    lastStop.dropoff = true;
  }
  return pins;
}

export function AppShell() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<UserAccount | null>(null);
  const [day, setDay] = useState<DayRequest>(createDefaultDay());
  const [plan, setPlan] = useState<Plan | null>(null);
  const [proposal, setProposal] = useState<ReplanResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [calendarConnected, setCalendarConnected] = useState(false);
  const [route, setRoute] = useState(() => parseRoute(window.location.pathname));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [undoStop, setUndoStop] = useState<Stop | null>(null);
  const [askingHome, setAskingHome] = useState(false);
  const [focusSearch, setFocusSearch] = useState(false);
  const [composeStarted, setComposeStarted] = useState(false);
  const [heroHint, setHeroHint] = useState(() => !loadFlags().heroHintDismissed);
  const [calendarOffer, setCalendarOffer] = useState(false);
  const [forceSignIn, setForceSignIn] = useState(false);
  const [locationPrompt, setLocationPrompt] = useState(false);
  const [locationDenied, setLocationDenied] = useState(false);
  const [locatingHome, setLocatingHome] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [liveFix, setLiveFix] = useState<LiveFix | null>(null);
  const [navRoute, setNavRoute] = useState<NavRoute | null>(null);
  const [navLoading, setNavLoading] = useState(false);
  const [returnDone, setReturnDone] = useState(false);
  const [confirmedByLocation, setConfirmedByLocation] = useState(true);
  const navDestKey = useRef("");
  const { snap, setSnap, mobile } = useSnap("half");

  const persist = useCallback(
    (nextDay: DayRequest | null, nextPlan: Plan | null, nextReplan: ReplanResponse | null) => {
      persistLocal(nextDay, nextPlan, nextReplan);
      if (!user) {
        return;
      }
      if (nextDay && !hasPlace(nextDay.start_location)) {
        return;
      }
      void saveSavedDay({ day: nextDay, plan: nextPlan, last_replan: nextReplan }).catch(() => {
        setError(strings.saveFailed);
      });
    },
    [user],
  );

  const applySaved = useCallback(
    (nextDay: DayRequest | null, nextPlan: Plan | null, nextReplan: ReplanResponse | null) => {
      const home = loadHome();
      const fallback = createDefaultDay();
      const resolved = withTravelMode(
        nextDay ?? { ...fallback, start_location: home ?? fallback.start_location },
      );
      setDay(resolved);
      setPlan(nextPlan);
      setProposal(nextReplan);
      persistLocal(resolved, nextPlan, nextReplan);
      if (nextPlan && parseRoute(window.location.pathname).mode === "compose") {
        navigateTo("review", null, true);
      }
    },
    [],
  );

  useEffect(() => {
    const onPop = () => setRoute(parseRoute(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    const onOnline = () => setOffline(!navigator.onLine);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOnline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOnline);
    };
  }, []);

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
        const stored = loadStoredDay();
        if (preferLocalToday(remote.day, stored.day)) {
          applySaved(stored.day, stored.plan, stored.last_replan);
          void saveSavedDay({ day: stored.day, plan: stored.plan, last_replan: stored.last_replan }).catch(() => {
            setError(strings.saveFailed);
          });
        } else if (remote.day || remote.plan) {
          applySaved(remote.day, remote.plan, remote.last_replan);
        } else {
          applySaved(stored.day, stored.plan, stored.last_replan);
        }
      } catch {
        if (!cancelled) {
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
  }, [applySaved]);

  useEffect(() => {
    if (!undoStop) {
      return;
    }
    const timer = window.setTimeout(() => setUndoStop(null), 4000);
    return () => window.clearTimeout(timer);
  }, [undoStop]);

  const mode: Mode = route.mode === "review" && !plan ? "compose" : route.mode === "drive" && !plan ? "compose" : route.mode;
  const firstRun = day.stops.length === 0 && !plan && !composeStarted && !hasPlace(day.start_location);
  const editingStop = route.stopId ? day.stops.find((stop) => stop.id === route.stopId) ?? null : null;

  const updateDay = (next: DayRequest) => {
    const previousIds = new Set(day.stops.map((stop) => stop.id));
    const added = next.stops.find((stop) => !previousIds.has(stop.id)) ?? null;
    const modeChanged = travelMode(next.travel_mode) !== travelMode(day.travel_mode);
    setDay(next);
    if (modeChanged) {
      setPlan(null);
      persist(next, null, null);
    } else {
      persist(next, plan, proposal);
    }
    if (added) {
      setUndoStop(added);
      if (next.stops.length === day.stops.length + 1) {
        setSnap("full");
        navigateTo("review", added.id);
      }
    }
  };

  const planCurrent = async (nextDay: DayRequest) => {
    if (nextDay.stops.length === 0) {
      return;
    }
    const missing = nextDay.stops.find((stop) => !hasPlace(stop.location));
    if (!hasPlace(nextDay.start_location) || missing) {
      setAskingHome(!hasPlace(nextDay.start_location));
      setError(!hasPlace(nextDay.start_location) ? strings.needHome : fill(strings.needsPlace, { title: missing?.title || strings.addStop }));
      return;
    }
    let plannedDay = nextDay;
    const requestDay = planningDay(plannedDay);
    if (plannedDay.date === todayIsoDate()) {
      const now = nowIso(plannedDay.timezone);
      if (plannedDay.start_time < now) {
        if (requestDay.end_time <= now) {
          setError(fill(strings.dayEnded, { time: formatClock(requestDay.end_time, plannedDay.timezone) }));
          return;
        }
        plannedDay = { ...plannedDay, start_time: now };
      }
    }
    setBusy(true);
    setError(null);
    try {
      const nextPlan = await planDay(planningDay(plannedDay));
      nextDay = plannedDay;
      setDay(nextDay);
      setPlan(nextPlan);
      setProposal(null);
      persist(nextDay, nextPlan, null);
      navigateTo("review");
      setSnap(mobile ? "full" : "half");
      if (!loadFlags().calendarOfferDismissed) {
        setCalendarOffer(true);
      }
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : strings.planFailed);
    } finally {
      setBusy(false);
    }
  };

  const handleCalendar = async () => {
    if (!user) {
      setError(null);
      setForceSignIn(true);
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
        setError(strings.nothingScheduled);
        return;
      }
      const imported = calendar.events.slice(0, 12).map(stopFromCalendar);
      const existing = new Set(
        day.stops.map((stop) => `${stop.title}|${stop.fixed_start ?? ""}|${stop.location.address}`),
      );
      const merged = [
        ...day.stops,
        ...imported.filter(
          (stop) => !existing.has(`${stop.title}|${stop.fixed_start ?? ""}|${stop.location.address}`),
        ),
      ].slice(0, 12);
      const nextDay = { ...day, stops: merged };
      setDay(nextDay);
      persist(nextDay, null, null);
      setPlan(null);
      navigateTo("compose");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : strings.calendarFailed);
    } finally {
      setBusy(false);
    }
  };

  const startDrive = () => {
    setLocationPrompt(true);
  };

  const confirmLocation = async () => {
    setLocationPrompt(false);
    navigateTo("drive");
    setSnap("full");
    setReturnDone(false);
    setConfirmedByLocation(true);
    try {
      await currentLocation();
      setLocationDenied(false);
    } catch (caught) {
      setLocationDenied(locationFailReason(caught) === "denied");
    }
  };

  const skipLocation = () => {
    setLocationPrompt(false);
    setLocationDenied(true);
    setReturnDone(false);
    setConfirmedByLocation(false);
    navigateTo("drive");
    setSnap("full");
  };

  const refreshPlan = async (nextDay: DayRequest, previous: Plan) => {
    const location = liveFix ? locationFromFix(liveFix) : await locationOrFallback(nextDay);
    return replanDay({
      day: planningDay(nextDay),
      current_location: location,
      now: nowIso(nextDay.timezone),
      previous_plan: previous,
    });
  };

  const handleArrived = () => {
    if (!plan) {
      return;
    }
    const pending = day.stops.some((stop) => stop.status !== "done");
    if (!pending && day.return_to_start && plan.return_leg && !returnDone) {
      const dest = day.start_location;
      const near =
        liveFix != null &&
        dest.lat != null &&
        dest.lng != null &&
        isNear(liveFix, { lat: dest.lat, lng: dest.lng }, liveFix.accuracy);
      setReturnDone(true);
      if (!near) {
        setConfirmedByLocation(false);
      }
      return;
    }
    const nextItem = plan.items.find((item) => day.stops.find((stop) => stop.id === item.stop_id)?.status !== "done");
    if (!nextItem) {
      return;
    }
    const arrivedStop = day.stops.find((stop) => stop.id === nextItem.stop_id);
    const near =
      liveFix != null &&
      arrivedStop?.location.lat != null &&
      arrivedStop.location.lng != null &&
      isNear(liveFix, { lat: arrivedStop.location.lat, lng: arrivedStop.location.lng }, liveFix.accuracy);
    if (!near) {
      setConfirmedByLocation(false);
    }
    const nextDay = {
      ...day,
      stops: day.stops.map((stop) => (stop.id === nextItem.stop_id ? { ...stop, status: "done" as const } : stop)),
    };
    setDay(nextDay);
    persist(nextDay, plan, proposal);
    const remaining = nextDay.stops.some((stop) => stop.status !== "done");
    if (!remaining) {
      return;
    }
    setBusy(true);
    void refreshPlan(nextDay, plan)
      .then((response) => {
        const pending = nextDay.stops.filter((stop) => stop.status !== "done");
        const scheduled = new Set(response.plan.items.map((item) => item.stop_id));
        const dropped = pending.some((stop) => !scheduled.has(stop.id));
        if (dropped) {
          setProposal(response);
          persist(nextDay, plan, response);
          return;
        }
        const nextPlan = withCompletedDrive(plan, nextDay, response.plan);
        setPlan(nextPlan);
        persist(nextDay, nextPlan, null);
      })
      .catch((caught: unknown) => {
        setError(caught instanceof ApiError ? caught.message : strings.replanFailed);
      })
      .finally(() => setBusy(false));
  };

  const handleReplan = async () => {
    if (!plan) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const location = liveFix ? locationFromFix(liveFix) : await locationOrFallback(day);
      const response = await replanDay({
        day: planningDay(day),
        current_location: location,
        now: nowIso(day.timezone),
        previous_plan: plan,
      });
      setProposal(response);
      setLocationDenied(false);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : strings.replanFailed);
    } finally {
      setBusy(false);
    }
  };

  const handleSetLocation = async () => {
    try {
      await currentLocation();
      setLocationDenied(false);
      setError(null);
    } catch (caught) {
      setLocationDenied(locationFailReason(caught) === "denied");
      setError(locationFailMessage(caught, "drive"));
    }
  };

  const handleSignedIn = async (account: UserAccount) => {
    setUser(account);
    setError(null);
    setForceSignIn(false);
    try {
      const calendar = await calendarStatus().catch(() => ({ connected: false }));
      setCalendarConnected(calendar.connected);
      const remote = await loadSavedDay();
      const stored = loadStoredDay();
      if (preferLocalToday(remote.day, stored.day ?? day)) {
        const localDay = stored.day ?? day;
        applySaved(localDay, stored.plan ?? plan, stored.last_replan ?? proposal);
        if (hasPlace(localDay.start_location)) {
          await saveSavedDay({
            day: localDay,
            plan: stored.plan ?? plan,
            last_replan: stored.last_replan ?? proposal,
          });
        }
        return;
      }
      if (remote.day || remote.plan) {
        applySaved(remote.day, remote.plan, remote.last_replan);
        return;
      }
      persistLocal(day, plan, proposal);
      if (hasPlace(day.start_location)) {
        await saveSavedDay({ day, plan, last_replan: proposal });
      }
    } catch {
      setError(strings.saveFailed);
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) {
        return;
      }
      if (event.key === "a" || event.key === "A" || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k")) {
        event.preventDefault();
        navigateTo("compose");
        setFocusSearch(true);
      }
      if ((event.key === "p" || event.key === "P") && day.stops.length > 0) {
        event.preventDefault();
        void planCurrent(day);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const pins = useMemo(() => pinsFor(day, plan, selectedId), [day, plan, selectedId]);
  const padding: MapPadding = mobile
    ? { top: 80, right: 24, bottom: snap === "peek" ? 160 : snap === "half" ? Math.round(window.innerHeight * 0.54) : Math.round(window.innerHeight * 0.9), left: 24 }
    : { top: 80, right: 48, bottom: 48, left: 440 };
  const nextItem = plan?.items.find((item) => day.stops.find((stop) => stop.id === item.stop_id)?.status !== "done") ?? null;
  const nextStop = nextItem ? day.stops.find((stop) => stop.id === nextItem.stop_id) ?? null : null;
  const pendingCount = day.stops.filter((stop) => stop.status !== "done").length;
  const returningHome = Boolean(
    mode === "drive" && plan && pendingCount === 0 && day.return_to_start && plan.return_leg && !returnDone,
  );
  const dest = returningHome
    ? day.start_location
    : nextStop?.location ?? null;
  const destLat = dest?.lat ?? null;
  const destLng = dest?.lng ?? null;
  const destPoint = useMemo(
    () => (destLat != null && destLng != null ? { lat: destLat, lng: destLng } : null),
    [destLat, destLng],
  );
  const distanceM = liveFix && destPoint ? distanceMeters(liveFix, destPoint) : null;
  const nearStop = Boolean(liveFix && destPoint && isNear(liveFix, destPoint, liveFix.accuracy));
  const remainingM = distanceM;
  const remainingMin =
    navRoute && navRoute.durationS > 0 && navRoute.distanceM > 0 && remainingM != null
      ? Math.max(1, Math.round((navRoute.durationS / 60) * Math.min(1, remainingM / navRoute.distanceM)))
      : nextItem?.drive_min ?? plan?.return_leg?.drive_min ?? null;
  const navStep = liveFix && navRoute ? currentStepIndex(navRoute.steps, liveFix, distanceMeters) : 0;
  const navigating = mode === "drive" && (nextStop != null || returningHome);
  const followUser = mode === "drive" && navigating && liveFix != null;
  const fitKey = `${mode}-${snap}-${mobile ? "m" : "d"}-${pins.map((pin) => pin.id).join(",")}-${followUser ? "follow" : "fit"}-${liveFix ? "gps" : "nogps"}`;
  const doneCount = day.stops.filter((stop) => stop.status === "done").length;
  const travelledUntil = mode === "drive" && !navigating ? Math.max(0, doneCount) : null;

  useEffect(() => {
    if (mode !== "drive" || locationDenied) {
      return;
    }
    return watchLocation(
      (fix) => {
        setLiveFix(fix);
        setLocationDenied(false);
      },
      (reason) => {
        if (reason === "denied") {
          setLocationDenied(true);
        }
      },
    );
  }, [mode, locationDenied]);

  useEffect(() => {
    if (mode !== "drive" || !navigating || !destPoint) {
      navDestKey.current = "";
      return;
    }
    const origin = liveFix ?? (hasPlace(day.start_location) && day.start_location.lat != null && day.start_location.lng != null
      ? { lat: day.start_location.lat, lng: day.start_location.lng }
      : null);
    if (!origin) {
      return;
    }
    const destKey = `${destPoint.lat.toFixed(5)},${destPoint.lng.toFixed(5)}`;
    const destChanged = navDestKey.current !== destKey;
    const offRoute = liveFix && navRoute ? distanceToPath(liveFix, navRoute.path) > OFF_ROUTE_M : false;
    if (!destChanged && navRoute && !offRoute) {
      return;
    }
    navDestKey.current = destKey;
    let cancelled = false;
    setNavLoading(true);
    void fetchNavRoute(origin, destPoint, travelMode(day.travel_mode))
      .then((route) => {
        if (!cancelled) {
          setNavRoute(route);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setNavLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [mode, navigating, destPoint, liveFix, day.start_location, day.travel_mode, navRoute]);

  if (booting) {
    return (
      <main className="workspace">
        <div className="boot-panel">
          <p className="muted">{strings.loading}</p>
        </div>
      </main>
    );
  }

  const footer =
    firstRun || locationPrompt || editingStop || proposal ? null : mode === "compose" ? (
      <Button
        variant="primary"
        disabled={day.stops.length === 0 || busy || !hasPlace(day.start_location)}
        loading={busy}
        onClick={() => void planCurrent(day)}
      >
        {day.stops.length === 0 ? strings.addStopToPlan : busy ? strings.planning : strings.planMyDay}
      </Button>
    ) : mode === "review" && !proposal && !locationPrompt ? (
      <>
        <Button variant="quiet" onClick={() => navigateTo("compose")}>
          {strings.editDay}
        </Button>
        <Button variant="primary" onClick={startDrive}>
          {strings.startDay}
        </Button>
      </>
    ) : null;

  return (
    <main className="workspace" data-mode={mode}>
      <header className="workspace-header">
        <strong>{strings.appName}</strong>
        {offline ? <span className="offline-strip">{strings.offline}</span> : null}
        <AccountSheet
          user={user}
          calendarConnected={calendarConnected}
          onSignedIn={(account) => {
            void handleSignedIn(account);
          }}
          onSignOut={() => {
            void logoutAccount();
            setUser(null);
            setCalendarConnected(false);
          }}
          forceOpen={forceSignIn}
          onCalendar={() => void handleCalendar()}
        />
      </header>
      <div className="workspace-map">
        <MapCanvas
          pins={pins}
          selectedId={selectedId}
          travelledUntil={travelledUntil}
          padding={padding}
          fitKey={fitKey}
          userFix={liveFix}
          followUser={followUser}
          navPath={navigating && navRoute ? navRoute.path : null}
          travelMode={travelMode(day.travel_mode)}
          onSelect={setSelectedId}
        />
        {firstRun ? <div className="map-dim" /> : null}
      </div>
      <Sheet snap={snap} mobile={mobile} onSnapChange={setSnap} footer={footer}>
        {error ? <Banner tone="error" message={error} /> : null}
        {locationPrompt ? (
          <EmptyState
            title={strings.startDay}
            body={strings.locationPrime}
            action={
              <Button variant="primary" onClick={() => void confirmLocation()}>
                {strings.allowLocation}
              </Button>
            }
            quiet={
              <Button variant="quiet" onClick={skipLocation}>
                {strings.skipLocation}
              </Button>
            }
          />
        ) : proposal && plan ? (
          <ReplanDiff
            day={day}
            proposal={proposal.plan}
            changes={proposal.changes}
            onAccept={() => {
              const nextPlan = withCompletedDrive(plan, day, proposal.plan);
              setPlan(nextPlan);
              persist(day, nextPlan, proposal);
              setProposal(null);
              if (mode !== "drive") {
                navigateTo("review");
              }
            }}
            onReject={() => setProposal(null)}
          />
        ) : editingStop ? (
          <StopSheet
            stop={editingStop}
            date={day.date}
            timezone={day.timezone}
            onSave={(stop) => {
              const next = { ...day, stops: day.stops.map((item) => (item.id === stop.id ? stop : item)) };
              setDay(next);
              persist(next, plan, proposal);
              navigateTo(plan ? "review" : "compose");
              if (plan) {
                void planCurrent(next);
              }
            }}
            onDelete={() => {
              const next = { ...day, stops: day.stops.filter((item) => item.id !== editingStop.id) };
              setDay(next);
              persist(next, null, null);
              setPlan(null);
              navigateTo(plan ? "review" : "compose");
            }}
            onClose={() => navigateTo(plan ? "review" : "compose")}
          />
        ) : mode === "drive" ? (
          <NextStopCard
            day={day}
            item={nextItem}
            stop={nextStop}
            returningHome={returningHome}
            returnArriveAt={plan?.return_leg?.arrive_at ?? null}
            returnDriveMin={plan?.return_leg?.drive_min ?? 0}
            doneCount={doneCount}
            pendingCount={pendingCount}
            driveMin={plan?.total_drive_min ?? 0}
            locating={busy}
            locationDenied={locationDenied}
            tripConfirmed={confirmedByLocation && !locationDenied}
            navigating={navigating}
            nearStop={nearStop}
            distanceM={distanceM}
            navRoute={navRoute}
            navStep={navStep}
            navLoading={navLoading}
            remainingM={remainingM}
            remainingMin={remainingMin}
            onNavigate={() => undefined}
            onArrived={handleArrived}
            onReplan={() => void handleReplan()}
            onSetLocation={() => void handleSetLocation()}
            onEditDay={() => navigateTo("compose")}
            onPlanTomorrow={() => {
              const next = createDefaultDay();
              next.date = todayIsoDate();
              setDay({ ...next, start_location: day.start_location });
              setPlan(null);
              setReturnDone(false);
              persist(next, null, null);
              navigateTo("compose");
            }}
          />
        ) : mode === "review" && plan ? (
          <div className="stack">
            {plan.items.length === 0 ? (
              <EmptyState
                title={strings.nothingFits}
                body={strings.editStops}
                action={
                  <Button variant="primary" onClick={() => navigateTo("compose")}>
                    {strings.editStops}
                  </Button>
                }
              />
            ) : (
              <>
                <MetricStrip
                  metrics={[
                    { label: strings.metricStops, value: String(plan.items.length) },
                    { label: modeMetric(travelMode(day.travel_mode)), value: formatDrive(plan.total_drive_min) },
                    { label: strings.metricDone, value: formatClock(plan.finish_at, day.timezone) },
                  ]}
                />
                <HeroTime time={plan.items[0].leave_by} timezone={day.timezone} />
                <p className="muted">
                  {modeLabel(travelMode(day.travel_mode))} · {strings.planOrderHint}
                </p>
                {heroHint ? (
                  <button
                    type="button"
                    className="hero-hint"
                    onClick={() => {
                      setHeroHint(false);
                      saveFlags({ ...loadFlags(), heroHintDismissed: true });
                    }}
                  >
                    {strings.startDayHint}
                  </button>
                ) : null}
                <Timeline
                  day={day}
                  plan={plan}
                  selectedId={selectedId}
                  loading={busy}
                  onSelect={(id) => {
                    setSelectedId(id);
                    if (id !== "start") {
                      navigateTo("review", id);
                    }
                  }}
                />
                <UnscheduledList day={day} items={plan.unscheduled} onEditStop={(id) => navigateTo("review", id)} />
                {calendarOffer ? (
                  <div className="offer decision-card stack">
                    <p>{strings.calendarOffer}</p>
                    {!user ? (
                      <Button variant="secondary" onClick={() => setForceSignIn(true)}>
                        {strings.signIn}
                      </Button>
                    ) : (
                      <Button variant="secondary" onClick={() => void handleCalendar()}>
                        {strings.useCalendar}
                      </Button>
                    )}
                    <Button
                      variant="quiet"
                      onClick={() => {
                        setCalendarOffer(false);
                        saveFlags({ ...loadFlags(), calendarOfferDismissed: true });
                      }}
                    >
                      {strings.notNow}
                    </Button>
                  </div>
                ) : null}
              </>
            )}
          </div>
        ) : firstRun ? (
          <EmptyState
            title={strings.firstRunTitle}
            body={strings.firstRunBody}
            action={
              <Button
                variant="primary"
                loading={locatingHome}
                disabled={locatingHome}
                onClick={() => {
                  setLocatingHome(true);
                  void currentLocation()
                    .then((location) => {
                      saveHome(location);
                      const next = { ...day, start_location: location };
                      setDay(next);
                      persist(next, plan, proposal);
                      setComposeStarted(true);
                      setAskingHome(false);
                      setFocusSearch(true);
                      setError(null);
                    })
                    .catch((caught: unknown) => {
                      setComposeStarted(true);
                      setAskingHome(true);
                      setError(locationFailMessage(caught, "start"));
                    })
                    .finally(() => setLocatingHome(false));
                }}
              >
                {locatingHome ? strings.findingLocation : strings.startFromLocation}
              </Button>
            }
            secondary={
              <Button
                variant="secondary"
                onClick={() => {
                  setComposeStarted(true);
                  setAskingHome(true);
                  navigateTo("compose");
                }}
              >
                {strings.searchStart}
              </Button>
            }
            quiet={
              <Button
                variant="quiet"
                onClick={() => {
                  const sample = createSampleDay();
                  setDay(sample);
                  persist(sample, null, null);
                  void planCurrent(sample);
                }}
              >
                {strings.seeSample}
              </Button>
            }
          />
        ) : (
          <DayList
            day={day}
            selectedId={selectedId}
            undoId={undoStop?.id ?? null}
            focusSearch={focusSearch}
            askingHome={askingHome}
            locating={locatingHome}
            lastHome={(() => {
              const home = loadHome();
              return home && hasPlace(home) ? home : null;
            })()}
            onChange={updateDay}
            onOpenStop={(id) => navigateTo("review", id)}
            onUndo={() => {
              if (!undoStop) {
                return;
              }
              const next = { ...day, stops: day.stops.filter((stop) => stop.id !== undoStop.id) };
              setDay(next);
              persist(next, plan, proposal);
              setUndoStop(null);
            }}
            onNeedHome={() => setAskingHome(true)}
            onHomePicked={(place: PlaceHit) => {
              const location = locationFromPlace(place);
              saveHome(location);
              const next = { ...day, start_location: location };
              setDay(next);
              persist(next, plan, proposal);
              setAskingHome(false);
            }}
            onUseLocation={() => {
              setLocatingHome(true);
              void currentLocation()
                .then((location) => {
                  saveHome(location);
                  const next = { ...day, start_location: location };
                  setDay(next);
                  persist(next, plan, proposal);
                  setAskingHome(false);
                  setError(null);
                })
                .catch((caught: unknown) => {
                  setError(locationFailMessage(caught, "start"));
                })
                .finally(() => setLocatingHome(false));
            }}
            onUseLastHome={() => {
              const home = loadHome();
              if (!home || !hasPlace(home)) {
                return;
              }
              const next = { ...day, start_location: home };
              setDay(next);
              persist(next, plan, proposal);
              setAskingHome(false);
              setError(null);
            }}
          />
        )}
      </Sheet>
    </main>
  );
}
