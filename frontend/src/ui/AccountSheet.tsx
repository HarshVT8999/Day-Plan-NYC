import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ApiError, authMethods, loginAccount, registerAccount, requestMagicLink } from "../api/client";
import type { AuthMethods, UserAccount } from "../api/types";
import { strings } from "../copy/strings";
import { Banner } from "./Banner";
import { Button } from "./Button";
import { Field } from "./Field";

interface AccountSheetProps {
  user: UserAccount | null;
  calendarConnected: boolean;
  forceOpen?: boolean;
  onSignedIn: (user: UserAccount) => void;
  onSignOut: () => void;
  onCalendar: () => void;
}

const defaultMethods: AuthMethods = {
  password: true,
  google: false,
  github: false,
  magic_link: true,
  magic_link_dev: true,
};

function authErrorFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get("auth_error");
}

export function AccountSheet({
  user,
  calendarConnected,
  forceOpen = false,
  onSignedIn,
  onSignOut,
  onCalendar,
}: AccountSheetProps) {
  const [urlAuthError] = useState(authErrorFromUrl);
  const [open, setOpen] = useState(() => Boolean(authErrorFromUrl()));
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [methods, setMethods] = useState<AuthMethods>(defaultMethods);
  const [error, setError] = useState<string | null>(() => authErrorFromUrl());
  const [busy, setBusy] = useState(false);
  const [magicNote, setMagicNote] = useState<string | null>(null);
  const [devLink, setDevLink] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const userId = user?.id ?? null;
  const [sessionUserId, setSessionUserId] = useState(userId);

  if (forceOpen && !open) {
    setOpen(true);
  }

  if (sessionUserId !== userId) {
    setSessionUserId(userId);
    setOpen(false);
    setPassword("");
    if (!userId) {
      setMode("login");
      setEmail("");
      setError(null);
    }
  }

  useEffect(() => {
    if (urlAuthError) {
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, [urlAuthError]);

  useEffect(() => {
    void authMethods()
      .then(setMethods)
      .catch(() => setMethods(defaultMethods));
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setMagicNote(null);
    setDevLink(null);
    try {
      const account =
        mode === "login" ? await loginAccount(email, password) : await registerAccount(email, password);
      onSignedIn(account);
      setOpen(false);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : strings.signInFailed);
    } finally {
      setBusy(false);
    }
  };

  const sendMagicLink = async () => {
    if (!email.trim()) {
      setError(strings.needEmail);
      return;
    }
    setBusy(true);
    setError(null);
    setMagicNote(null);
    setDevLink(null);
    try {
      const response = await requestMagicLink(email.trim());
      setMagicNote(strings.magicSent);
      setDevLink(response.dev_link);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : strings.signInFailed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="account-menu" ref={rootRef}>
      <button
        type="button"
        className={user ? "account-avatar" : "account-signin"}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={user ? `${strings.account}: ${user.email}` : strings.signIn}
        onClick={() => setOpen((value) => !value)}
      >
        {user ? user.email.slice(0, 1).toUpperCase() : strings.signIn}
      </button>
      {open ? (
        <div id={panelId} className="account-panel panel-surface" role="dialog" aria-label={strings.account}>
          {user ? (
            <>
              <p className="muted">
                {strings.signedInAs} <strong>{user.email}</strong>
              </p>
              {error ? <Banner tone="error" message={error} /> : null}
              <section className="stack">
                <h2>{strings.calendarTitle}</h2>
                <p className="muted">
                  {calendarConnected ? strings.calendarConnectedHint : strings.calendarDisconnectedHint}
                </p>
                <Button variant="secondary" onClick={onCalendar}>
                  {calendarConnected ? strings.addCalendar : strings.connectCalendar}
                </Button>
              </section>
              <Button variant="quiet" onClick={onSignOut}>
                {strings.signOut}
              </Button>
            </>
          ) : (
            <>
              <h2>{strings.signIn}</h2>
              <p className="muted">{strings.saveDayHint}</p>
              {error ? <Banner tone="error" message={error} /> : null}
              <button
                type="button"
                className="google-continue"
                onClick={() => {
                  if (!methods.google) {
                    setError(strings.googleUnavailable);
                    return;
                  }
                  window.location.assign("/api/auth/google");
                }}
              >
                <span className="google-mark" aria-hidden="true">
                  G
                </span>
                {strings.continueGoogle}
              </button>
              {methods.github ? (
                <button
                  type="button"
                  className="google-continue"
                  onClick={() => window.location.assign("/api/auth/github")}
                >
                  {strings.continueGithub}
                </button>
              ) : null}
              <form className="stack" onSubmit={submit}>
                <Field label={strings.email}>
                  <input
                    type="email"
                    autoComplete="username"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                  />
                </Field>
                <Field label={strings.password}>
                  <input
                    type="password"
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    minLength={8}
                  />
                </Field>
                <Button type="submit" variant="primary" disabled={busy} loading={busy}>
                  {mode === "login" ? strings.signIn : strings.createAccount}
                </Button>
              </form>
              {methods.magic_link ? (
                <Button variant="secondary" disabled={busy} onClick={() => void sendMagicLink()}>
                  {strings.magicLink}
                </Button>
              ) : null}
              {magicNote ? <p className="muted">{magicNote}</p> : null}
              {devLink ? (
                <a className="dev-link" href={devLink}>
                  {strings.magicDevLink}
                </a>
              ) : null}
              <Button
                variant="quiet"
                onClick={() => {
                  setMode(mode === "login" ? "register" : "login");
                  setError(null);
                }}
              >
                {mode === "login" ? strings.needAccount : strings.haveAccount}
              </Button>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
