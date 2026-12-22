import type { User } from "@supabase/supabase-js";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import {
  accountName,
  forgetAccount,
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
  type AuthResult,
} from "../auth";
import {
  cloudDeleteAccount,
  cloudName,
  cloudRegister,
  cloudRename,
  cloudRequestReset,
  cloudSetPassword,
  cloudSignIn,
  cloudSignOut,
  type RenameOutcome,
  type SignInOutcome,
} from "../cloudAuth";
import { getSupabase } from "../supabase";
import { forgetSyncBases, type CloudAccount } from "../useFridgeSync";
import { AuthBackdrop } from "./AuthBackdrop";
import { Icon } from "./Icon";
import { LoadingPage } from "./LoadingPage";

export interface Account {
  email: string;
  /** First name for the greeting, or "" for accounts made before names were asked for. */
  name: string;
  /** Set for online accounts, whose fridge is synced between devices. */
  cloud?: CloudAccount;
  onRename: (name: string) => Promise<RenameOutcome>;
  onSignOut: () => void;
  /** Deletes the account and everything saved to it, then signs out. False if it couldn't. Online accounts only. */
  onDelete?: () => Promise<boolean>;
}

interface AuthGateProps {
  children: (account: Account) => ReactNode;
}

/** Shows the sign-in screen until someone is signed in, then the app for their account. */
export function AuthGate({ children }: AuthGateProps) {
  const client = getSupabase();
  return client ? <CloudAuthGate client={client}>{children}</CloudAuthGate> : <DeviceAuthGate>{children}</DeviceAuthGate>;
}

function fromDevice(result: AuthResult): SignInOutcome {
  return result.ok ? { kind: "signedIn", email: result.email } : { kind: "error", error: result.error };
}

/** Accounts kept in this browser only, for when Homely has no Supabase project. */
function DeviceAuthGate({ children }: AuthGateProps) {
  const [email, setEmail] = useState<string | null>(() => {
    const session = readSession();
    if (!session || !sessionIsCurrent(session)) return null;
    keepSignedIn(session.email);
    return session.email;
  });
  // Bumped after a rename so the new name is read back from storage.
  const [, setNameVersion] = useState(0);

  if (!email) {
    return (
      <SignInScreen
        lastEmail={rememberedEmail()}
        note="For now, accounts are saved on this device only."
        onRegister={async (address, password, name) => fromDevice(await register(address, password, name))}
        onSignIn={async (address, password) => fromDevice(await signIn(address, password))}
        onSignedIn={setEmail}
      />
    );
  }
  return children({
    email,
    name: accountName(email),
    onRename: async (name) => {
      if (!setAccountName(email, name)) return "invalid";
      setNameVersion((version) => version + 1);
      return "saved";
    },
    onSignOut: () => {
      signOut();
      setEmail(null);
    },
  });
}

/** Set once someone has used an online account in this browser. */
const USED_CLOUD_KEY = "homely.usedCloud.v1";

/** What an emailed link left in the address: a sign-in, a password reset, a problem such as an expired link, or nothing. */
function readEmailLink(): "signIn" | "newPassword" | "problem" | null {
  const hash = new URLSearchParams(window.location.hash.slice(1));
  if (hash.has("access_token")) return hash.get("type") === "recovery" ? "newPassword" : "signIn";
  return hash.has("error_code") || hash.has("error_description") ? "problem" : null;
}

/** Online accounts, kept by Supabase. */
function CloudAuthGate({ client, children }: AuthGateProps & { client: CloudAccount["client"] }) {
  /** undefined while Supabase checks for a saved session. */
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [emailLink] = useState(readEmailLink);
  /** True from opening a password reset link until a new password is saved. */
  const [choosingPassword, setChoosingPassword] = useState(emailLink === "newPassword");

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};
    async function start() {
      const visit = readSession();
      // Supabase would stay signed in for good; Homely asks again after a week away.
      if (visit && !sessionIsCurrent(visit) && emailLink !== "signIn" && emailLink !== "newPassword") await cloudSignOut(client);
      if (!active) return;
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        const email = session?.user.email;
        if (email) {
          keepSignedIn(email);
          localStorage.setItem(USED_CLOUD_KEY, "yes");
        }
        setUser(session?.user ?? null);
      });
      unsubscribe = () => data.subscription.unsubscribe();
    }
    start().catch(() => active && setUser(null));
    if (emailLink === "problem") window.history.replaceState(null, "", window.location.pathname);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [client, emailLink]);

  if (user === undefined) return <LoadingPage message="Opening Homely…" />;
  if (!user?.email) {
    const lastEmail = rememberedEmail();
    // Someone with an account from when they were kept on this device needs to make an online one.
    const upgrading = lastEmail !== "" && localStorage.getItem(USED_CLOUD_KEY) === null;
    return (
      <SignInScreen
        lastEmail={lastEmail}
        lastName={accountName(lastEmail)}
        upgrading={upgrading}
        initialError={emailLink === "problem" ? "That email link has expired or was already used. Try signing in, or ask for a new one." : ""}
        note="Your fridge and preferences are saved to your account. Everything else stays on this device for now."
        onRegister={(email, password, name) => cloudRegister(client, email, password, name)}
        onSignIn={(email, password) => cloudSignIn(client, email, password)}
        // Supabase announces the sign-in itself (onAuthStateChange above).
        onSignedIn={() => undefined}
        onForgotPassword={(email) => cloudRequestReset(client, email)}
      />
    );
  }
  if (choosingPassword) {
    return <NewPasswordScreen email={user.email} onSave={(password) => cloudSetPassword(client, password)} onDone={() => setChoosingPassword(false)} />;
  }
  const email = user.email;
  return children({
    email,
    name: cloudName(user),
    cloud: { client, userId: user.id },
    onRename: (name) => cloudRename(client, name),
    onSignOut: () => {
      signOut();
      void cloudSignOut(client).then(() => setUser(null));
    },
    onDelete: async () => {
      if (!(await cloudDeleteAccount(client))) return false;
      const forget = () => {
        forgetAccount(email);
        forgetSyncBases(user.id);
      };
      // Before signing out, so the sign-in screen doesn't greet a deleted account. Again after the app has closed,
      // in case a sync that was under way saved something in between.
      forget();
      await cloudSignOut(client);
      flushSync(() => setUser(null));
      forget();
      return true;
    },
  });
}

/** The card every account screen sits in. */
function AuthCard({ children }: { children: ReactNode }) {
  return (
    <main className="auth-page">
      <AuthBackdrop />
      <div className="auth-card">
        <div className="auth-brand">
          <Icon name="leaf" size={24} />
          <div className="brand-name">Homely</div>
        </div>
        {children}
      </div>
    </main>
  );
}

const DEVICE_PROBLEM = "Something went wrong on this device. Try again, or try another browser.";

/** Asks where to send a password reset link. */
function ForgotPasswordScreen({ initialEmail, onSend, onBack }: { initialEmail: string; onSend: (email: string) => Promise<string | null>; onBack: () => void }) {
  const [email, setEmail] = useState(initialEmail);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setSentTo(null);
    const problem = await onSend(email).catch(() => DEVICE_PROBLEM);
    setError(problem ?? "");
    if (problem === null) setSentTo(email.trim());
    setBusy(false);
  }

  return (
    <AuthCard>
      <form className="auth-form" onSubmit={submit} noValidate>
        <h1>Forgot your password?</h1>
        <p className="auth-hint">Homely will email you a link to choose a new one. Everything in your account stays as it is.</p>
        <label className="field">
          <span>Email</span>
          <input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </label>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        {sentTo && (
          <p className="auth-hint" role="status">
            If there's an account for {sentTo}, a link is on its way. It can take a few minutes; check your spam folder too.
          </p>
        )}
        <button type="submit" className="btn btn-primary auth-submit" disabled={busy}>
          {busy ? "One moment…" : sentTo ? "Send it again" : "Email me a link"}
        </button>
      </form>
      <p className="auth-switch">
        <button type="button" className="link-button" onClick={onBack}>
          Back to sign in
        </button>
      </p>
    </AuthCard>
  );
}

/** Where a password reset link leads. */
function NewPasswordScreen({ email, onSave, onDone }: { email: string; onSave: (password: string) => Promise<string | null>; onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const problem = await onSave(password).catch(() => DEVICE_PROBLEM);
    setBusy(false);
    if (problem === null) onDone();
    else setError(problem);
  }

  return (
    <AuthCard>
      <form className="auth-form" onSubmit={submit} noValidate>
        <h1>Choose a new password</h1>
        <p className="auth-hint">For {email}. Your other devices will need it to sign in again.</p>
        {/* Lets password managers update the right account. */}
        <input type="email" autoComplete="username" value={email} readOnly hidden />
        <label className="field">
          <span>New password</span>
          <input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
        </label>
        <p className="auth-hint">At least {MIN_PASSWORD_LENGTH} characters.</p>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary auth-submit" disabled={busy}>
          {busy ? "One moment…" : "Save new password"}
        </button>
      </form>
    </AuthCard>
  );
}

type Mode = "signIn" | "register" | "forgot";

interface SignInScreenProps {
  lastEmail: string;
  lastName?: string;
  /** True for someone whose old account was on this device only. */
  upgrading?: boolean;
  initialError?: string;
  /** Small print about where data is kept. */
  note: string;
  onRegister: (email: string, password: string, name: string) => Promise<SignInOutcome>;
  onSignIn: (email: string, password: string) => Promise<SignInOutcome>;
  onSignedIn: (email: string) => void;
  /** Emails a reset link; returns a message if it couldn't. Missing where accounts have no email behind them. */
  onForgotPassword?: (email: string) => Promise<string | null>;
}

function SignInScreen({ lastEmail, lastName = "", upgrading = false, initialError = "", note, onRegister, onSignIn, onSignedIn, onForgotPassword }: SignInScreenProps) {
  const [mode, setMode] = useState<Mode>(lastEmail && !upgrading ? "signIn" : "register");
  /** The address a confirmation email was just sent to. */
  const [confirming, setConfirming] = useState<string | null>(null);
  const [name, setName] = useState(lastName);
  const [email, setEmail] = useState(lastEmail);
  const [password, setPassword] = useState("");
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);
  const registering = mode === "register";

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await (registering ? onRegister(email, password, name) : onSignIn(email, password));
      if (result.kind === "signedIn") onSignedIn(result.email);
      else if (result.kind === "confirmEmail") {
        setConfirming(result.email);
        setMode("signIn");
        setPassword("");
      } else setError(result.error);
    } catch {
      // Never leave the button stuck on "One moment…".
      setError(DEVICE_PROBLEM);
    } finally {
      setBusy(false);
    }
  }

  function changeMode(next: Mode) {
    setMode(next);
    setError("");
    setPassword("");
  }

  if (mode === "forgot" && onForgotPassword) {
    return <ForgotPasswordScreen initialEmail={email} onSend={onForgotPassword} onBack={() => changeMode("signIn")} />;
  }

  return (
    <AuthCard>
      {/* noValidate: our own checks explain problems in Homely's words. */}
      <form className="auth-form" onSubmit={submit} noValidate>
        <h1>{registering ? "Create your account" : "Welcome back"}</h1>
        <p className="auth-hint">
          {registering
            ? upgrading
              ? "Homely accounts now work on all your devices. Create one with the same email to keep what's saved here."
              : "Your fridge, recipes, and preferences are kept under your account."
            : "Sign in to pick up where you left off."}
        </p>
        {confirming && !registering && (
          <p className="auth-hint" role="status">
            Check {confirming} for a link to confirm your account, then sign in here.
          </p>
        )}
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
      {!registering && onForgotPassword && (
        <p className="auth-switch">
          <button type="button" className="link-button" onClick={() => changeMode("forgot")}>
            Forgot password?
          </button>
        </p>
      )}
      <p className="auth-switch">
        {registering ? "Already have an account?" : "New to Homely?"}{" "}
        <button type="button" className="link-button" onClick={() => changeMode(registering ? "signIn" : "register")}>
          {registering ? "Sign in" : "Create an account"}
        </button>
      </p>
      <p className="auth-note">{note}</p>
    </AuthCard>
  );
}
