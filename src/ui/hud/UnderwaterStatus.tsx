import type { SwimStatus } from "../../game/player/swimming";

export function UnderwaterStatus({ status }: { status: SwimStatus }) {
  const { oxygenSeconds, maxOxygenSeconds, emergencyAscent } = status;

  return (
    <section
      className={`underwater-status${oxygenSeconds <= 10 ? " underwater-status--critical" : ""}`}
      aria-label="Underwater status"
      aria-live="polite"
    >
      <div className="underwater-status__heading">
        <span>{emergencyAscent ? "ASCEND NOW" : "OXYGEN"}</span>
        <strong>{Math.ceil(oxygenSeconds)}s</strong>
      </div>
      <div
        className="underwater-status__track"
        role="progressbar"
        aria-label="Oxygen remaining"
        aria-valuemin={0}
        aria-valuemax={maxOxygenSeconds}
        aria-valuenow={Math.ceil(oxygenSeconds)}
      >
        <span
          style={{
            width: `${Math.max(0, Math.min(100, (oxygenSeconds / maxOxygenSeconds) * 100))}%`,
          }}
        />
      </div>
      <div className="underwater-status__depth">
        DEPTH <strong>{status.depth.toFixed(1)}m</strong>
        {status.headSubmerged ? " · SUBMERGED" : " · BREATHING"}
      </div>
      {emergencyAscent && <p>OXYGEN DEPLETED — RETURN TO THE SURFACE</p>}
    </section>
  );
}
