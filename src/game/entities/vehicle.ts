/** Vehicle movement values use metre-like world units and seconds. */
export const VEHICLE_MAX_SPEED = 42; // about 151 km/h
export const VEHICLE_REVERSE_SPEED = 10; // about 36 km/h
export const VEHICLE_ACCELERATION = 7.5;
export const VEHICLE_TURN_SPEED = 0.72;
export const VEHICLE_BRAKING_DECELERATION = 12;
export const VEHICLE_ROLLING_RESISTANCE = 0.22;
export const VEHICLE_AIR_DRAG = 0.0009;
export const VEHICLE_WHEELBASE = 2.65;
export const VEHICLE_MAX_STEER_ANGLE = 0.55;
export const VEHICLE_LATERAL_GRIP = 4.5;

export interface VehicleDriveState {
  speed: number;
  lateralSpeed: number;
  heading: number;
}

export interface VehicleDriveInput {
  throttle: number;
  steering: number;
  delta: number;
}

export interface VehicleDriveResult extends VehicleDriveState {
  displacementX: number;
  displacementZ: number;
  yawRate: number;
  braking: boolean;
}

function moveTowards(current: number, target: number, maxDelta: number) {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

/**
 * Lightweight arcade-simulation vehicle model. It keeps longitudinal and
 * lateral velocity separately, so the car coasts through a turn instead of
 * instantly travelling in the direction its nose points.
 */
export function stepVehicleDrive(
  state: VehicleDriveState,
  input: VehicleDriveInput,
): VehicleDriveResult {
  const delta = Math.min(Math.max(input.delta, 0), 1 / 20);
  const throttle = Math.max(-1, Math.min(1, input.throttle));
  const steering = Math.max(-1, Math.min(1, input.steering));

  const speedRatio = Math.min(Math.abs(state.speed) / VEHICLE_MAX_SPEED, 1);
  const steeringFade = 1 - speedRatio * 0.72;
  const steerAngle = steering * VEHICLE_MAX_STEER_ANGLE * steeringFade;
  const requestedYawRate =
    (state.speed / VEHICLE_WHEELBASE) * Math.tan(steerAngle);
  const yawRate = Math.max(
    -VEHICLE_TURN_SPEED,
    Math.min(VEHICLE_TURN_SPEED, requestedYawRate),
  );
  const heading = state.heading + yawRate * delta;

  // Preserve the previous world-space velocity while the vehicle rotates.
  const previousForwardX = -Math.cos(state.heading);
  const previousForwardZ = Math.sin(state.heading);
  const previousRightX = Math.sin(state.heading);
  const previousRightZ = Math.cos(state.heading);
  const worldVelocityX =
    previousForwardX * state.speed + previousRightX * state.lateralSpeed;
  const worldVelocityZ =
    previousForwardZ * state.speed + previousRightZ * state.lateralSpeed;

  const forwardX = -Math.cos(heading);
  const forwardZ = Math.sin(heading);
  const rightX = Math.sin(heading);
  const rightZ = Math.cos(heading);
  let speed = worldVelocityX * forwardX + worldVelocityZ * forwardZ;
  let lateralSpeed = worldVelocityX * rightX + worldVelocityZ * rightZ;

  const braking =
    throttle !== 0 && Math.abs(speed) > 0.08 && Math.sign(throttle) !== Math.sign(speed);
  if (braking) {
    speed = moveTowards(
      speed,
      0,
      VEHICLE_BRAKING_DECELERATION * Math.abs(throttle) * delta,
    );
  } else if (throttle !== 0) {
    speed = Math.max(
      -VEHICLE_REVERSE_SPEED,
      Math.min(
        VEHICLE_MAX_SPEED,
        speed + throttle * VEHICLE_ACCELERATION * delta,
      ),
    );
  } else {
    const drag =
      VEHICLE_ROLLING_RESISTANCE +
      VEHICLE_AIR_DRAG * speed * speed;
    speed = moveTowards(speed, 0, drag * delta);
  }

  if (Math.abs(speed) < 0.035) speed = 0;

  // Tyre grip removes sideways velocity over time. At high speed this is
  // deliberately not instantaneous, producing a small, controllable drift.
  lateralSpeed *= Math.exp(-VEHICLE_LATERAL_GRIP * delta);
  if (Math.abs(lateralSpeed) < 0.025) lateralSpeed = 0;

  return {
    speed,
    lateralSpeed,
    heading,
    yawRate,
    braking,
    displacementX: (forwardX * speed + rightX * lateralSpeed) * delta,
    displacementZ: (forwardZ * speed + rightZ * lateralSpeed) * delta,
  };
}
