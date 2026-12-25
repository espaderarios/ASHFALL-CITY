import type { RuinedCityBuildingDefinition } from "./types";
import carDealership from "./buildings/carDealership";
import hospital from "./buildings/hospital";
import policeStation from "./buildings/policeStation";
import bank from "./buildings/bank";
import casino from "./buildings/casino";
import pawnShop from "./buildings/pawnShop";
import gym from "./buildings/gym";
import warehouse from "./buildings/warehouse";
import abandonedHouse01 from "./buildings/abandonedHouse01";
import abandonedHouse02 from "./buildings/abandonedHouse02";
import apartmentBlock01 from "./buildings/apartmentBlock01";
import convenienceStore01 from "./buildings/convenienceStore01";

/**
 * Every Ruined City building has its own editable file under ./buildings/.
 * Add new imports here and append the config to this array.
 */
export const RUINED_CITY_BUILDINGS: RuinedCityBuildingDefinition[] = [
  carDealership,
  hospital,
  policeStation,
  bank,
  casino,
  pawnShop,
  gym,
  warehouse,
  abandonedHouse01,
  abandonedHouse02,
  apartmentBlock01,
  convenienceStore01,
];
