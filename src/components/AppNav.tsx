import { Fragment } from "react";
import type { Settings } from "../types";
import { goalsSummary } from "../nutrition";
import { Icon, type IconName } from "./Icon";

export type Tab = "dashboard" | "recipes" | "fridge" | "grocery" | "nutrition" | "settings";

const TABS: { id: Tab; label: string; shortLabel: string; icon: IconName }[] = [
  { id: "dashboard", label: "Dashboard", shortLabel: "Home", icon: "dashboard" },
  { id: "recipes", label: "My Recipes", shortLabel: "Recipes", icon: "book" },
  { id: "fridge", label: "My Fridge", shortLabel: "Fridge", icon: "fridge" },
  { id: "grocery", label: "Grocery list", shortLabel: "Grocery", icon: "cart" },
  { id: "nutrition", label: "My Nutrition", shortLabel: "Nutrition", icon: "chart" },
  { id: "settings", label: "Preferences", shortLabel: "Settings", icon: "settings" },
];

interface AppNavProps {
  tab: Tab;
  onTabChange: (tab: Tab) => void;
  onScan: () => void;
  /** Items expiring or expired, shown on My Fridge. */
  alertCount: number;
  /** Groceries to buy, shown on Grocery list when a shopping trip is suggested. */
  groceryCount: number;
  settings: Settings;
  /** Logs out of the account; left out when Homely runs without accounts (tests). */
  onSignOut?: () => void;
}

/** On phones, Preferences lives in the header's top-right corner rather than the bottom bar. */
const BOTTOM_TABS = TABS.filter((item) => item.id !== "settings");
/** The scan button goes after this many tabs: as close to the middle as 5 tabs allow. */
const SCAN_BUTTON_POSITION = 3;

/** A sidebar on wide screens, and a header plus a bottom tab bar on phones. */
export function AppNav({ tab, onTabChange, onScan, alertCount, groceryCount, settings, onSignOut }: AppNavProps) {
  const badges: Partial<Record<Tab, { count: number; label: string }>> = {
    fridge: { count: alertCount, label: "items expiring or expired" },
    grocery: { count: groceryCount, label: "groceries to buy" },
  };
  const badge = (id: Tab) => {
    const info = badges[id];
    return info && info.count > 0 ? (
      <span className="nav-badge" aria-label={`${info.count} ${info.label}`}>
        {info.count}
      </span>
    ) : null;
  };

  return (
    <>
      <aside className="sidebar">
        <div className="brand">
          <Icon name="leaf" size={22} />
          <div className="brand-name">Homely</div>
        </div>
        <button className="sidebar-scan" onClick={onScan}>
          <Icon name="camera" /> Scan groceries
        </button>
        <nav className="sidebar-nav" aria-label="Main">
          {TABS.map((item) => (
            <button
              key={item.id}
              className={`nav-button ${tab === item.id ? "active" : ""}`}
              aria-current={tab === item.id ? "page" : undefined}
              onClick={() => onTabChange(item.id)}
            >
              <Icon name={item.icon} size={17} />
              <span>{item.label}</span>
              {badge(item.id)}
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="sidebar-foot-label">Your profile</div>
          <div className="profile-chip">
            <span className="profile-dot" />
            {settings.diet} · {goalsSummary(settings.goals)}
          </div>
          {onSignOut && (
            <button className="nav-button sidebar-logout" onClick={onSignOut}>
              <Icon name="logout" size={17} />
              <span>Log out</span>
            </button>
          )}
        </div>
      </aside>

      <header className="mobile-header">
        <Icon name="leaf" size={20} />
        <span className="brand-name">Homely</span>
        <button
          className={`mobile-settings ${tab === "settings" ? "active" : ""}`}
          aria-label="Preferences"
          aria-current={tab === "settings" ? "page" : undefined}
          onClick={() => onTabChange("settings")}
        >
          <Icon name="settings" size={20} />
        </button>
      </header>

      <nav className="bottom-nav" aria-label="Main">
        {BOTTOM_TABS.map((item, index) => (
          <Fragment key={item.id}>
            {/* The scan button sits in the middle, within easy reach of a thumb. */}
            {index === SCAN_BUTTON_POSITION && (
              <button className="bottom-nav-scan" onClick={onScan} aria-label="Scan groceries">
                <Icon name="camera" size={24} />
              </button>
            )}
            <button
              className={`bottom-nav-button ${tab === item.id ? "active" : ""}`}
              aria-current={tab === item.id ? "page" : undefined}
              onClick={() => onTabChange(item.id)}
            >
              <Icon name={item.icon} size={20} />
              <span>{item.shortLabel}</span>
              {badge(item.id)}
            </button>
          </Fragment>
        ))}
      </nav>
    </>
  );
}
