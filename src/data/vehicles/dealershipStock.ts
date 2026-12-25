/**
 * Ruined City dealership inventory.
 * IDs must match the IDs passed by displayVehicles.ts:
 *   `${buildingId}:${slotId}`
 * Prices are prototype values and can be balanced here without changing UI code.
 */
export interface DealershipVehicleStockItem {
  id: string;
  slotId: string;
  name: string;
  condition: string;
  description: string;
  price: number;
}

export const CAR_DEALERSHIP_ID = "car-dealership";

export const CAR_DEALERSHIP_STOCK: DealershipVehicleStockItem[] = [
  {
    id: `${CAR_DEALERSHIP_ID}:slot-1`,
    slotId: "slot-1",
    name: "Daewoo Matiz",
    condition: "USED · COMPACT",
    description: "Small, cheap to maintain, and useful for getting around the ruined districts.",
    price: 180,
  },
  {
    id: `${CAR_DEALERSHIP_ID}:slot-2`,
    slotId: "slot-2",
    name: "Old Sedan",
    condition: "USED · SEDAN",
    description: "A heavier four-door car with more room, but it needs more money to keep running.",
    price: 400,
  },
  {
    id: `${CAR_DEALERSHIP_ID}:slot-3`,
    slotId: "slot-3",
    name: "Old Compact",
    condition: "USED · COMPACT",
    description: "An aging compact with a little more power. Parts are harder to find.",
    price: 550,
  },
];

export function getDealershipVehicle(vehicleId: string) {
  return CAR_DEALERSHIP_STOCK.find((vehicle) => vehicle.id === vehicleId) ?? null;
}
