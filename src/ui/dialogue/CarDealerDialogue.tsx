import { useState } from "react";
import { carDealerDialogue } from "../../data/dialogue/carDealerDialogue";
import { CAR_DEALERSHIP_STOCK } from "../../data/vehicles/dealershipStock";
import type { DialogueChoice } from "../../game/systems/dialogue/dialogueTypes";
import {
  canAffordPurchase,
  formatPlayerCash,
  isDeveloperProfile,
} from "../../game/systems/developer/developerAccess";
import type { PlayerProfile } from "../../services/authService";

export interface CarDealerPurchaseResult {
  ok: boolean;
  message: string;
}

interface CarDealerDialogueProps {
  profile: PlayerProfile;
  balance: number;
  ownedVehicleIds: string[];
  onPurchase: (vehicleId: string) => CarDealerPurchaseResult;
  onClose: () => void;
}

const money = (amount: number) => `$${Math.floor(amount).toLocaleString("en-US")}`;

export function CarDealerDialogue({
  profile,
  balance,
  ownedVehicleIds,
  onPurchase,
  onClose,
}: CarDealerDialogueProps) {
  const [nodeId, setNodeId] = useState(carDealerDialogue.startNodeId);
  const [showStock, setShowStock] = useState(false);
  const [notice, setNotice] = useState("");
  const [buyingId, setBuyingId] = useState<string | null>(null);
  const node = carDealerDialogue.nodes[nodeId];
  const developer = isDeveloperProfile(profile);

  const choose = (choice: DialogueChoice) => {
    setNotice("");
    if (choice.action?.type === "close_dialogue") {
      onClose();
      return;
    }
    if (choice.action?.type === "open_dealership") {
      setShowStock(true);
      return;
    }
    if (choice.nextNodeId) {
      setNodeId(choice.nextNodeId);
      return;
    }
    onClose();
  };

  const buy = (vehicleId: string) => {
    if (buyingId) return;
    setBuyingId(vehicleId);
    const result = onPurchase(vehicleId);
    setBuyingId(null);
    setNotice(result.message);
    if (result.ok) onClose();
  };

  if (!node) {
    return (
      <section className="dialogue-card car-dealer-dialogue" role="dialog" aria-modal="true">
        <strong>MAREK VOSS</strong>
        <p>This conversation is unavailable.</p>
        <button className="dialogue-continue" onClick={onClose} type="button">
          CLOSE <span>ESC</span>
        </button>
      </section>
    );
  }

  return (
    <section className="dialogue-card car-dealer-dialogue" aria-live="polite" role="dialog" aria-modal="true">
      <div className="dialogue-speaker">
        <span className="speaker-avatar">M</span>
        <span>
          <strong>MAREK VOSS</strong>
          <small>INDEPENDENT VEHICLE DEALER</small>
        </span>
        <span className="dialogue-tag">RUINED CITY</span>
      </div>

      {!showStock ? (
        <>
          <p>{node.text}</p>
          <div className="dialogue-choices">
            {node.choices.map((choice) => (
              <button
                className="dialogue-choice"
                key={choice.id}
                onClick={() => choose(choice)}
                type="button"
              >
                {choice.text}
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="dealer-stock-panel">
          <div className="dealer-stock-heading">
            <div>
              <strong>VEHICLES FOR SALE</strong>
              <small>Pick a vehicle. Payment is taken when you confirm a purchase.</small>
            </div>
            <div className="dealer-wallet">
              <small>{developer ? "DEVELOPER FUNDS" : "YOUR CASH"}</small>
              <strong>{formatPlayerCash(profile, balance)}</strong>
            </div>
          </div>

          <div className="dealer-stock-list">
            {CAR_DEALERSHIP_STOCK.map((vehicle, index) => {
              const owned = ownedVehicleIds.includes(vehicle.id);
              const affordable = canAffordPurchase(profile, balance, vehicle.price);
              return (
                <article className="dealer-stock-item" key={vehicle.id}>
                  <div className="dealer-stock-index">0{index + 1}</div>
                  <div className="dealer-stock-copy">
                    <div className="dealer-stock-title-row">
                      <strong>{vehicle.name}</strong>
                      <span>{vehicle.condition}</span>
                    </div>
                    <p>{vehicle.description}</p>
                    <strong className="dealer-stock-price">{money(vehicle.price)}</strong>
                  </div>
                  <button
                    className="dealer-buy-button"
                    type="button"
                    disabled={owned || !affordable || buyingId !== null}
                    onClick={() => buy(vehicle.id)}
                    title={owned ? "Already owned" : !affordable ? "Not enough cash" : `Buy for ${money(vehicle.price)}`}
                  >
                    {owned ? "OWNED" : buyingId === vehicle.id ? "BUYING…" : affordable ? "BUY" : "NEED CASH"}
                  </button>
                </article>
              );
            })}
          </div>

          <p className="dealer-stock-footnote">
            Once purchased, your car will be marked with an amber beacon. Walk to the driver's door and press E to enter.
          </p>
          <button className="dialogue-choice dealer-back-button" type="button" onClick={() => setShowStock(false)}>
            BACK TO CONVERSATION
          </button>
        </div>
      )}

      {notice && <p className="dialogue-notice" role="status">{notice}</p>}
      <button className="dialogue-continue" onClick={onClose} type="button">
        END CONVERSATION <span>ESC</span>
      </button>
    </section>
  );
}
