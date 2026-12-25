/**
 * Prototype dealership progress storage.
 * This is browser-local per player profile. Replace with the authenticated
 * Cloudflare save API when the server-side save schema is finalized.
 */
export interface DealershipProgress {
  balance: number;
  ownedVehicleIds: string[];
}

const STARTING_BALANCE = 250;
const STORAGE_PREFIX = "ashfall:dealership-progress:v1:";

function storageKey(playerId: string) {
  return `${STORAGE_PREFIX}${encodeURIComponent(playerId)}`;
}

function isProgress(value: unknown): value is DealershipProgress {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<DealershipProgress>;
  return (
    typeof candidate.balance === "number" &&
    Number.isFinite(candidate.balance) &&
    candidate.balance >= 0 &&
    Array.isArray(candidate.ownedVehicleIds) &&
    candidate.ownedVehicleIds.every((id) => typeof id === "string")
  );
}

export function loadDealershipProgress(playerId: string): DealershipProgress {
  const fallback: DealershipProgress = {
    balance: STARTING_BALANCE,
    ownedVehicleIds: [],
  };
  try {
    const raw = window.localStorage.getItem(storageKey(playerId));
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (!isProgress(parsed)) return fallback;
    return {
      balance: Math.floor(parsed.balance),
      ownedVehicleIds: [...new Set(parsed.ownedVehicleIds)],
    };
  } catch (error) {
    console.warn("[dealership] Could not read local dealership progress.", error);
    return fallback;
  }
}

export function saveDealershipProgress(
  playerId: string,
  progress: DealershipProgress,
): boolean {
  try {
    window.localStorage.setItem(storageKey(playerId), JSON.stringify(progress));
    return true;
  } catch (error) {
    console.error("[dealership] Could not save dealership progress.", error);
    return false;
  }
}
