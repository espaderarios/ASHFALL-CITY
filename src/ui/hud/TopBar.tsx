import type { PlayerProfile } from "../../services/authService";
import { formatPlayerCash, isDeveloperProfile } from "../../game/systems/developer/developerAccess";

interface TopBarProps {
  profile: PlayerProfile;
  balance: number;
  isSigningOut: boolean;
  onSignOut: () => void;
}

export function TopBar({ profile, balance, isSigningOut, onSignOut }: TopBarProps) {
  const developerAccount = isDeveloperProfile(profile);

  return (
    <header className="top-bar">
      <a className="wordmark" href="#top" aria-label="Ashfall City">
        <span>
          <strong>ASHFALL</strong>
          <small>CITY</small>
        </span>
      </a>
      <div className="district-label">
        <span className="status-dot" />
      </div>
      <div className="top-bar-actions">
        <div className="cash-display">
          <span className="cash-caption">
            {developerAccount ? "DEVELOPER FUNDS" : "CASH ON HAND"}
          </span>
          <strong>{formatPlayerCash(profile, balance)}</strong>
          {developerAccount && (
            <span className="developer-mode-indicator">UNLIMITED · ALL PURCHASES BYPASSED</span>
          )}
        </div>
        <button
          className="sign-out-button"
          disabled={isSigningOut}
          onClick={onSignOut}
          type="button"
        >
          {isSigningOut
            ? "SIGNING OUT…"
            : profile.email === null
              ? "BACK TO ACCOUNT"
              : "SIGN OUT"}
        </button>
      </div>
    </header>
  );
}
