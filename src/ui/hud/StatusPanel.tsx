import type { PlayerProfile } from "../../services/authService";
import { isDeveloperProfile } from "../../game/systems/developer/developerAccess";

export function StatusPanel({ profile }: { profile: PlayerProfile }) {
  return (
    <section className="status-panel" aria-label="Player status">
      <div className="panel-heading">
        <span>FIELD STATUS</span>
        <span className="online-indicator">LIVE</span>
      </div>
      <StatusBar label="LIFE" value={100} color="life" />
      <StatusBar label="ENERGY" value={100} color="energy" />
      <StatusBar label="GRIT" value={10} max={10} color="grit" />
      <div className="player-tag">
        <span className="player-rank">01</span>
        <span>
          <strong>{isDeveloperProfile(profile) ? "DEVELOPER" : "OUTSIDER"}</strong>
          <small>{profile.name}</small>
        </span>
      </div>
    </section>
  );
}

interface StatusBarProps {
  label: string;
  value: number;
  max?: number;
  color: "life" | "energy" | "grit";
}

function StatusBar({ label, value, max = 100, color }: StatusBarProps) {
  const percentage = Math.min(100, Math.max(0, (value / max) * 100));

  return (
    <div className="status-row">
      <div className="status-row-label">
        <span>{label}</span>
        <strong>
          {value}<small>/{max}</small>
        </strong>
      </div>
      <div
        className={`status-track status-track--${color}`}
        role="progressbar"
        aria-label={label}
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={max}
      >
        <span style={{ width: `${percentage}%` }} />
      </div>
    </div>
  );
}
