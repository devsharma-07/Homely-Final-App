import { useState, type FormEvent, type ReactNode } from "react";
import {
  accountName,
  keepSignedIn,
  MAX_NAME_LENGTH,
  MIN_PASSWORD_LENGTH,
  readSession,
  register,
  rememberedEmail,
  sessionIsCurrent,
  setAccountName,
  signIn,
  signOut,
} from "../auth";
import { AuthBackdrop } from "./AuthBackdrop";
import { Icon } from "./Icon";

export interface Account {
  email: string;
  /** First name for the greeting, or "" for accounts made before names were asked for. */
  name: string;
  /** Saves a new first name; false if it's empty or too long. */
  onRename: (name: string) => boolean;
  onSignOut: () => void;
}

/** Shows the sign-in screen until someone is signed in, then the app for their account. */
export function AuthGate({ children }: { children: (account: Account) => ReactNode }) {
  const [email, setEmail] = useState<string | null>(() => {
    const session = readSession();
    if (!session || !sessionIsCurrent(session)) return null;
    keepSignedIn(session.email);
    return session.email;
  });
  // Bumped after a rename so the new name is read back from storage.
  const [, setNameVersion] = useState(0);

  if (!email) return <SignInScreen lastEmail={rememberedEmail()} onSignedIn={setEmail} />;
  return children({
    email,
    name: accountName(email),
    onRename: (name) => {
      const saved = setAccountName(email, name);
      if (saved) setNameVersion((version) => version + 1);
      return saved;
    },
    onSignOut: () => {
      signOut();
      setEmail(null);
    },
  });
}

type Mode = "signIn" | "register";

function SignInScreen({ lastEmail, onSignedIn }: { lastEmail: string; onSignedIn: (email: string) => void }) {
  const [mode, setMode] = useState<Mode>(lastEmail ? "signIn" : "register");
  const [name, setName] = useState("");
  const [email, setEmail] = useState(lastEmail);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const registering = mode === "register";

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = registering ? await register(email, password, name) : await signIn(email, password);
      if (result.ok) onSignedIn(result.email);
      else setError(result.error);
    } catch {
      // Never leave the button stuck on "One moment…".
      setError("Something went wrong on this device. Try again, or try another browser.");
    } finally {
      setBusy(false);
    }
  }

  function switchMode() {
    setMode(registering ? "signIn" : "register");
    setError("");
    setPassword("");
  }

  return (
    <main className="auth-page">
      <AuthBackdrop />
      <div className="auth-card">
        <div className="auth-brand">
          <Icon name="leaf" size={24} />
          <div className="brand-name">Homely</div>
        </div>
        {/* noValidate: our own checks explain problems in Homely's words. */}
        <form className="auth-form" onSubmit={submit} noValidate>
          <h1>{registering ? "Create your account" : "Welcome back"}</h1>
          <p className="auth-hint">
            {registering
              ? "Your fridge, recipes, and preferences are kept under your account."
              : "Sign in to pick up where you left off."}
          </p>
          {registering && (
            <label className="field">
              <span>First name</span>
              <input
                type="text"
                autoComplete="given-name"
                maxLength={MAX_NAME_LENGTH}
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
              />
            </label>
          )}
          <label className="field">
            <span>Email</span>
            <input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              autoComplete={registering ? "new-password" : "current-password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
          {registering && <p className="auth-hint">At least {MIN_PASSWORD_LENGTH} characters.</p>}
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn btn-primary auth-submit" disabled={busy}>
            {busy ? "One moment…" : registering ? "Create account" : "Sign in"}
          </button>
        </form>
        <p className="auth-switch">
          {registering ? "Already have an account?" : "New to Homely?"}{" "}
          <button type="button" className="link-button" onClick={switchMode}>
            {registering ? "Sign in" : "Create an account"}
          </button>
        </p>
        <p className="auth-note">For now, accounts are saved on this device only.</p>
      </div>
    </main>
  );
}
