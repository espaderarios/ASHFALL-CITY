import type { PlayerProfile } from "../../../services/authService";

/**
 * A local-only account intended for development builds. It is deliberately
 * disabled in production builds and is not an authenticated server account.
 */
export const DEVELOPER_TEST_PROFILE: PlayerProfile = {
  id: "ashfall-developer",
  name: "Developer",
  email: null,
  role: "developer",
};

export interface DeveloperCapabilities {
  unlimitedMoney: boolean;
  bypassPurchaseCosts: boolean;
  unlockAllVehicles: boolean;
  unlockAllItems: boolean;
  unlockAllProperties: boolean;
}

const DEVELOPER_CAPABILITIES: DeveloperCapabilities = {
  unlimitedMoney: true,
  bypassPurchaseCosts: true,
  unlockAllVehicles: true,
  unlockAllItems: true,
  unlockAllProperties: true,
};

/** True only for the reserved local test profile in a Vite development build. */
export function isDeveloperProfile(
  profile: PlayerProfile | null | undefined,
): boolean {
  return Boolean(
    import.meta.env.DEV &&
      profile &&
      profile.id === DEVELOPER_TEST_PROFILE.id &&
      profile.name === DEVELOPER_TEST_PROFILE.name &&
      profile.email === null &&
      profile.role === "developer",
  );
}

export function getDeveloperCapabilities(
  profile: PlayerProfile | null | undefined,
): DeveloperCapabilities {
  if (isDeveloperProfile(profile)) return { ...DEVELOPER_CAPABILITIES };
  return {
    unlimitedMoney: false,
    bypassPurchaseCosts: false,
    unlockAllVehicles: false,
    unlockAllItems: false,
    unlockAllProperties: false,
  };
}

/** Use this check in every shop / dealership transaction before charging money. */
export function canAffordPurchase(
  profile: PlayerProfile | null | undefined,
  balance: number,
  price: number,
): boolean {
  if (!Number.isFinite(price) || price < 0) return false;
  if (getDeveloperCapabilities(profile).bypassPurchaseCosts) return true;
  return Number.isFinite(balance) && balance >= price;
}

/**
 * Returns the balance after a purchase, or null when the purchase is denied.
 * Developer purchases succeed without reducing the stored wallet balance.
 */
export function getBalanceAfterPurchase(
  profile: PlayerProfile | null | undefined,
  balance: number,
  price: number,
): number | null {
  if (!Number.isFinite(price) || price < 0) return null;
  if (getDeveloperCapabilities(profile).unlimitedMoney) {
    return Number.isFinite(balance) ? balance : 0;
  }
  if (!Number.isFinite(balance) || balance < price) return null;
  return balance - price;
}

/** Use this check for locked vehicles, items, properties, and other gated content. */
export function canAccessOwnedContent(
  profile: PlayerProfile | null | undefined,
  isOwned: boolean,
  category: "vehicle" | "item" | "property",
): boolean {
  const capabilities = getDeveloperCapabilities(profile);
  if (category === "vehicle" && capabilities.unlockAllVehicles) return true;
  if (category === "item" && capabilities.unlockAllItems) return true;
  if (category === "property" && capabilities.unlockAllProperties) return true;
  return isOwned;
}

export function formatPlayerCash(
  profile: PlayerProfile | null | undefined,
  balance: number,
): string {
  if (getDeveloperCapabilities(profile).unlimitedMoney) return "UNLIMITED";
  const safeBalance = Number.isFinite(balance) ? Math.max(0, balance) : 0;
  return `$${Math.floor(safeBalance).toLocaleString("en-US")}`;
}
