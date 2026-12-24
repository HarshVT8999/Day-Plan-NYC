import { FormEvent, useEffect, useId, useRef, useState } from "react";
import {
  ApiError,
  authMethods,
  loginAccount,
  registerAccount,
} from "../api/client";
import type { AuthMethods, UserAccount } from "../api/types";

interface AccountMenuProps {
  user: UserAccount | null;
  calendarConnected: boolean;
  onSignedIn: (user: UserAccount) => void;
  onSignOut: () => void;
  onCalendar: () => void;
  onSample: () => void;
}

const defaultMethods: AuthMethods = {
  password: true,
  google: false,
  github: false,
  magic_link: true,
  magic_link_dev: true,
};

export function AccountMenu({
  user,
  calendarConnected,
  onSignedIn,
  onSignOut,
  onCalendar,
  onSample,
}: AccountMenuProps) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [methods, setMethods] = useState<AuthMethods>(defaultMethods);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const userId = user?.id ?? null;
  const lastUserId = useRef(userId);

  useEffect(() => {
    if (lastUserId.current !== userId) {
      lastUserId.current = userId;
      setOpen(false);
      setPassword("");
      if (!userId) {
        setMode("login");
        setEmail("");
        setError(null);
      }
    }
  }, [userId]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const authError = params.get("auth_error");
    if (authError) {
      setError(authError);
      setOpen(true);
      window.history.replaceState({}, "", "/");
    }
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
    try {
      const account =
        mode === "login"
          ? await loginAccount(email, password)
          : await registerAccount(email, password);
      onSignedIn(account);
      setOpen(false);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  };

  const continueWithGoogle = () => {
    if (!methods.google) {
      setError("Google sign-in needs OAuth client keys in the server .env file.");
      return;
    }
    window.location.assign("/api/auth/google");
  };

  return (
    <div className="account-menu" ref={rootRef}>
      <button
        type="button"
        className={user ? "account-avatar" : "account-signin"}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={user ? `Account: ${user.email}` : "Sign in"}
        onClick={() => setOpen((value) => !value)}
      >
        {user ? user.email.slice(0, 1).toUpperCase() : "Sign in"}
      </button>
      {open ? (
        <div id={panelId} className="account-panel panel-surface" role="dialog" aria-label="Account">
          {user ? (
            <>
              <p className="muted">
                Signed in as <strong>{user.email}</strong>
              </p>
              {error ? <p className="banner error">{error}</p> : null}
              <section className="stack">
                <h2>Google Calendar</h2>
                <p className="muted">
                  {calendarConnected
                    ? "Today’s events can be added as fixed stops. The planner does not change your calendar."
                    : "Connect Google to bring today’s events into the driving day."}
                </p>
                <button type="button" className="primary" onClick={onCalendar}>
                  {calendarConnected ? "Add today’s calendar" : "Connect Google Calendar"}
                </button>
              </section>
              <button type="button" className="ghost" onClick={onSignOut}>
                Sign out
              </button>
            </>
          ) : (
            <>
              <h2>Sign in</h2>
              <p className="muted">Save the day to your account, or keep planning in this browser.</p>
              {error ? <p className="banner error">{error}</p> : null}
              <button type="button" className="google-continue" onClick={continueWithGoogle}>
                <span className="google-mark" aria-hidden="true">
                  G
                </span>
                Continue with Google
              </button>
              <p className="account-or">or</p>
              <form className="stack" onSubmit={submit}>
                <label>
                  Email
                  <input
                    type="email"
                    autoComplete="username"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                  />
                </label>
                <label>
                  Password
                  <input
                    type="password"
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    minLength={8}
                  />
                </label>
                <button type="submit" className="primary" disabled={busy}>
                  {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}
                </button>
              </form>
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  setMode(mode === "login" ? "register" : "login");
                  setError(null);
                }}
              >
                {mode === "login" ? "Need an account? Register" : "Have an account? Sign in"}
              </button>
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  onSample();
                  setOpen(false);
                }}
              >
                Load sample day
              </button>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
