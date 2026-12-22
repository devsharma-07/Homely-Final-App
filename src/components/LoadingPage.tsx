import { AuthBackdrop } from "./AuthBackdrop";
import { Icon } from "./Icon";

interface LoadingPageProps {
  message: string;
  /** Shows a way out instead of waiting forever. */
  failed?: boolean;
  onRetry?: () => void;
  onSignOut?: () => void;
}

/** Shown while Homely checks who's signed in, and while a new device gets its fridge. */
export function LoadingPage({ message, failed = false, onRetry, onSignOut }: LoadingPageProps) {
  return (
    <main className="auth-page">
      <AuthBackdrop />
      <div className="auth-card">
        <div className="auth-brand">
          <Icon name="leaf" size={24} />
          <div className="brand-name">Homely</div>
        </div>
        <div className="auth-loading">
          {failed ? (
            <>
              <p role="alert">Couldn't reach your fridge. Check your connection and try again.</p>
              <button type="button" className="btn btn-primary" onClick={onRetry}>
                Try again
              </button>
              <button type="button" className="btn btn-ghost" onClick={onSignOut}>
                Log out
              </button>
            </>
          ) : (
            <p role="status">{message}</p>
          )}
        </div>
      </div>
    </main>
  );
}
