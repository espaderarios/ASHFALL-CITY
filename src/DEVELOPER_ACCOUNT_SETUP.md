# Ashfall City Developer Test Account

## Open the account
1. Run the project with the Vite development server (`npm run dev`).
2. Open the Player Account screen.
3. Select **PLAY OFFLINE**.
4. Select **DEVELOPER TEST ACCOUNT**.

The account is local to the development build. It is hidden automatically when `import.meta.env.DEV` is false, and it does not create an online Google/Cloudflare account.

## Developer permissions
- Unlimited cash display.
- Purchase costs are bypassed.
- All vehicles, items, and properties pass the ownership/unlock check.
- Developer purchases do not reduce the saved wallet balance.

## Connect future purchase systems
The current source does not yet contain a wallet transaction service or an implemented shop/dealership purchase action. Use the shared helpers in `src/game/systems/developer/developerAccess.ts` when those systems are added.

```ts
import {
  canAffordPurchase,
  getBalanceAfterPurchase,
  canAccessOwnedContent,
} from "../developer/developerAccess";

// Before a shop or dealership purchase:
if (!canAffordPurchase(profile, cashBalance, vehicle.price)) {
  return; // Show the insufficient-funds message.
}

const nextBalance = getBalanceAfterPurchase(
  profile,
  cashBalance,
  vehicle.price,
);
if (nextBalance === null) return;

// Save nextBalance and grant ownership. For the developer account,
// nextBalance equals the previous balance, so no money is deducted.

// When checking a vehicle's ownership:
const canSpawnVehicle = canAccessOwnedContent(
  profile,
  ownedVehicleIds.includes(vehicle.id),
  "vehicle",
);
```

For an online economy, the server must independently validate prices, balances, ownership, and developer permissions. A browser-side developer flag must never grant privileges to production accounts.
