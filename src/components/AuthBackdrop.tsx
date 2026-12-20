/**
 * The sign-in screen's abstract background: Dev's "Homely" wordmark design
 * (public/login-wordmark.png). Wide screens show the whole design; tall phone screens show its
 * left half above its right half, so every letter stays whole. Styles are in index.css.
 */
export function AuthBackdrop() {
  return (
    <div className="auth-backdrop" aria-hidden="true">
      <div className="auth-backdrop-wide" />
      <div className="auth-backdrop-tall">
        <div className="auth-backdrop-half auth-backdrop-left" />
        <div className="auth-backdrop-half auth-backdrop-right" />
      </div>
    </div>
  );
}
