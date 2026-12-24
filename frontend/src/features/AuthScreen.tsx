import { FormEvent, useEffect, useState } from "react";
import {
  ApiError,
  authMethods,
  loginAccount,
  registerAccount,
  requestMagicLink,
} from "../api/client";
import type { AuthMethods, UserAccount } from "../api/types";

interface AuthScreenProps {
  onSignedIn: (user: UserAccount) => void;
}

const defaultMethods: AuthMethods = {
  password: true,
  google: false,
  github: false,
  magic_link: true,
  magic_link_dev: true,
};

export function AuthScreen({ onSignedIn }: AuthScreenProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [methods, setMethods] = useState<AuthMethods>(defaultMethods);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [devLink, setDevLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const authError = params.get("auth_error");
    if (authError) {
      setError(authError);
      window.history.replaceState({}, "", "/");
    }
    void authMethods()
      .then(setMethods)
      .catch(() => {
        setMethods(defaultMethods);
      });
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const user =
        mode === "login"
          ? await loginAccount(email, password)
          : await registerAccount(email, password);
      onSignedIn(user);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  };

  const sendLink = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    setDevLink(null);
    try {
      const response = await requestMagicLink(email);
      setNotice(
        response.dev_link
          ? "No mail server is configured, so use the local sign-in link below."
          : "Check your email for a sign-in link.",
      );
      setDevLink(response.dev_link);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not send a sign-in link.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="stack">
      <header>
        <p className="eyebrow">Day planner</p>
        <h1>{mode === "login" ? "Sign in" : "Create an account"}</h1>
        <p className="muted">
          Use a real email, including Gmail, or continue with Google to sign in and connect Calendar.
        </p>
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {notice ? <p className="banner">{notice}</p> : null}
      <div className="stack">
        {methods.google ? (
          <a className="primary link-button" href="/api/auth/google">
            Continue with Google
          </a>
        ) : (
          <p className="muted">Google sign-in turns on after OAuth client keys are added.</p>
        )}
        {methods.github ? (
          <a className="ghost link-button" href="/api/auth/github">
            Continue with GitHub
          </a>
        ) : (
          <p className="muted">GitHub sign-in turns on after OAuth client keys are added.</p>
        )}
      </div>
      <form className="card stack" onSubmit={submit}>
        <label>
          Email
          <input
            type="email"
            autoComplete="username"
            placeholder="you@gmail.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <button type="submit" className="primary" disabled={busy}>
          {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}
        </button>
        <button type="button" className="ghost" disabled={busy || !email} onClick={() => void sendLink()}>
          Email me a sign-in link
        </button>
      </form>
      {devLink ? (
        <p className="banner">
          Local sign-in link: <a href={devLink}>{devLink}</a>
        </p>
      ) : null}
      <p className="muted">Demo account: demo@dayplanner.local / planner-demo</p>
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
    </section>
  );
}
