import type { ReactNode } from "react";
import type { VehicleMode } from "../../game/systems/vehicles/characterState";

interface Hint {
  label: string;
  keys: ReactNode;
}

const DRIVING_HINTS: Hint[] = [
  { label: "DRIVE", keys: <><kbd>W</kbd><kbd>S</kbd></> },
  { label: "STEER", keys: <><kbd>A</kbd><kbd>D</kbd></> },
  { label: "EXIT", keys: <kbd>E</kbd> },
];

const SWIMMING_HINTS: Hint[] = [
  { label: "SWIM / TURN", keys: <><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></> },
  { label: "DIVE FORWARD", keys: <><kbd>X</kbd> + <kbd>W</kbd></> },
  { label: "TURN WHILE DIVING", keys: <><kbd>X</kbd> + <kbd>A</kbd>/<kbd>D</kbd></> },
  { label: "DIVE BACKWARD", keys: <><kbd>X</kbd> + <kbd>S</kbd></> },
  { label: "SURFACE", keys: <kbd>SPACE</kbd> },
  { label: "SWIM FASTER", keys: <kbd>SHIFT</kbd> },
];

const WALKING_HINTS: Hint[] = [
  { label: "MOVE", keys: <><kbd>W</kbd><kbd>S</kbd></> },
  { label: "TURN", keys: <><kbd>A</kbd><kbd>D</kbd></> },
  { label: "RUN", keys: <kbd>SHIFT</kbd> },
  { label: "JUMP", keys: <kbd>SPACE</kbd> },
  { label: "INTERACT", keys: <kbd>E</kbd> },
];

interface ControlHintsProps {
  vehicleMode: VehicleMode;
  swimming: boolean;
}

export function ControlHints({ vehicleMode, swimming }: ControlHintsProps) {
  const hints =
    vehicleMode === "driving"
      ? DRIVING_HINTS
      : vehicleMode === "onFoot"
        ? swimming ? SWIMMING_HINTS : WALKING_HINTS
        : null;

  return (
    <footer className="bottom-bar">
      {hints ? (
        hints.map(({ label, keys }) => (
          <div className="control-hint" key={label}>
            {keys}
            <span>{label}</span>
          </div>
        ))
      ) : (
        <div className="control-hint" role="status" aria-live="polite">
          <span>
            {vehicleMode === "entering" ? "ENTERING VEHICLE" : "EXITING VEHICLE"}
          </span>
        </div>
      )}
      <div className="bottom-note">PROTOTYPE BUILD <span>0.1.0</span></div>
    </footer>
  );
}
