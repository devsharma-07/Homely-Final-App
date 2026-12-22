import App from "./App";
import { accountDataKey } from "./auth";
import { AuthGate } from "./components/AuthGate";

/** Homely behind sign-in: each account gets its own saved data, so a new account starts with the welcome survey. */
export function Root() {
  return <AuthGate>{(account) => <App key={account.cloud?.userId ?? account.email} storageKey={accountDataKey(account.email)} account={account} />}</AuthGate>;
}
