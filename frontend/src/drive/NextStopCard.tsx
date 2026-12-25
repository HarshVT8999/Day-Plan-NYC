import { useEffect, useState } from "react";
import type { DayRequest, PlanItem, Stop } from "../api/types";
import { fill, strings } from "../copy/strings";
import type { NavRoute } from "../features/directions";
import { FAR_ARRIVE_M, formatDistance } from "../features/geo";
import { formatClock, formatDrive } from "../features/time";
import { Button } from "../ui/Button";
import { HeroTime } from "../review/HeroTime";
import { NavGuide } from "./NavGuide";
import { StatusBand } from "./StatusBand";

interface NextStopCardProps {
  day: DayRequest;
  item: PlanItem | null;
  stop: Stop | null;
  returningHome: boolean;
  returnArriveAt: string | null;
  returnDriveMin: number;
  doneCount: number;
  pendingCount: number;
  driveMin: number;
  locating: boolean;
  locationDenied: boolean;
  tripConfirmed: boolean;
  navigating: boolean;
  nearStop: boolean;
  distanceM: number | null;
  navRoute: NavRoute | null;
  navStep: number;
  navLoading: boolean;
  remainingM: number | null;
  remainingMin: number | null;
  onNavigate: () => void;
  onArrived: () => void;
  onReplan: () => void;
  onSetLocation: () => void;
  onPlanTomorrow: () => void;
  onEditDay: () => void;
}

export function NextStopCard({
  day,
  item,
  stop,
  returningHome,
  returnArriveAt,
  returnDriveMin,
  doneCount,
  pendingCount,
  driveMin,
  locating,
  locationDenied,
  tripConfirmed,
  navigating,
  nearStop,
  distanceM,
  navRoute,
  navStep,
  navLoading,
  remainingM,
  remainingMin,
  onNavigate,
  onArrived,
  onReplan,
  onSetLocation,
  onPlanTomorrow,
  onEditDay,
}: NextStopCardProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const arriveKey = `${stop?.id ?? ""}:${returningHome ? "home" : "stop"}`;
  const [farConfirm, setFarConfirm] = useState(false);
  const [farKey, setFarKey] = useState(arriveKey);
  if (farKey !== arriveKey) {
    setFarKey(arriveKey);
    setFarConfirm(false);
  }

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  if (!item && !returningHome) {
    if (pendingCount > 0) {
      return (
        <div className="stack">
          <h1>{strings.nothingFits}</h1>
          <p className="muted">{strings.remainingDontFit}</p>
          <Button variant="primary" onClick={onEditDay}>
            {strings.editDay}
          </Button>
          <Button variant="secondary" onClick={onReplan} loading={locating}>
            {strings.replan}
          </Button>
        </div>
      );
    }
    return (
      <div className="stack">
        <h1>{tripConfirmed ? strings.tripComplete : strings.dayDone}</h1>
        <p className="muted">
          {tripConfirmed
            ? strings.tripCompleteBody
            : fill(doneCount === 1 ? strings.dayTotalsOne : strings.dayTotals, {
                n: doneCount,
                drive: formatDrive(driveMin),
              })}
        </p>
        <Button variant="primary" onClick={onPlanTomorrow}>
          {strings.planTomorrow}
        </Button>
      </div>
    );
  }

  const title = returningHome
    ? day.start_location.label || day.start_location.address
    : stop?.title || stop?.location.label || "";
  const address = returningHome ? day.start_location.address : stop?.location.address || "";
  const leaveBy = returningHome ? null : item?.leave_by ?? null;
  const arriveAt = returningHome ? returnArriveAt : item?.arrive_at ?? null;
  const drive = returningHome ? returnDriveMin : item?.drive_min ?? 0;
  const late = !returningHome && (item?.late_min ?? 0) > 0;
  const soon = !returningHome && !late && item != null && new Date(item.leave_by).getTime() - nowMs <= 5 * 60000;
  const tone = late ? "late" : soon ? "soon" : "ontime";
  const label = late
    ? fill(strings.lateMin, { n: item?.late_min ?? 0 })
    : soon
      ? strings.leaveNow
      : strings.onTime;

  const requestArrive = () => {
    if (!locationDenied && distanceM != null && distanceM > FAR_ARRIVE_M && !nearStop) {
      setFarConfirm(true);
      return;
    }
    onArrived();
  };

  if (farConfirm) {
    return (
      <div className="stack">
        <h1>{fill(strings.farArrival, { distance: formatDistance(distanceM ?? 0), title })}</h1>
        <Button variant="primary" onClick={onArrived}>
          {strings.markAnyway}
        </Button>
        <Button variant="secondary" onClick={() => setFarConfirm(false)}>
          {strings.keepNavigating}
        </Button>
      </div>
    );
  }

  return (
    <div className="next-stop stack">
      {nearStop ? (
        <StatusBand
          tone="ontime"
          label={returningHome ? strings.confirmReturn : fill(strings.confirmArrival, { title })}
          detail={strings.confirmArrivalBody}
        />
      ) : (
        <StatusBand
          tone={tone}
          label={returningHome ? strings.headingHome : label}
          detail={arriveAt ? fill(strings.arriveAt, { time: formatClock(arriveAt, day.timezone) }) : ""}
        />
      )}
      <header>
        <h1>{title}</h1>
        <p className="muted">{address}</p>
      </header>
      {navigating && !nearStop ? (
        <NavGuide
          route={navRoute}
          stepIndex={navStep}
          remainingM={remainingM}
          remainingMin={remainingMin}
          loading={navLoading}
        />
      ) : leaveBy ? (
        <HeroTime time={leaveBy} timezone={day.timezone} status={tone} />
      ) : null}
      {arriveAt ? (
        <p className="muted">
          {fill(strings.arriveDrive, {
            time: formatClock(arriveAt, day.timezone),
            n: drive,
          })}
        </p>
      ) : null}
      {nearStop ? (
        <Button variant="primary" size="lg" onClick={onArrived}>
          {strings.arrived}
        </Button>
      ) : navigating ? (
        <Button variant="secondary" onClick={requestArrive}>
          {strings.arrived}
        </Button>
      ) : (
        <Button variant="primary" size="lg" onClick={onNavigate}>
          {strings.navigate}
        </Button>
      )}
      {!nearStop && !navigating ? (
        <Button variant="secondary" onClick={requestArrive}>
          {strings.arrived}
        </Button>
      ) : null}
      {locationDenied ? (
        <Button variant="quiet" onClick={onSetLocation}>
          {strings.setWhereIAm}
        </Button>
      ) : (
        <Button variant="quiet" onClick={onReplan} loading={locating}>
          {strings.replan}
        </Button>
      )}
    </div>
  );
}
