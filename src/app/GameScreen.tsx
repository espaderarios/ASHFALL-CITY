import { useEffect, useState } from "react";
import { AshfallScene } from "../game/scenes/AshfallScene";
import type { SwimStatus } from "../game/player/swimming";
import type { VehicleMode } from "../game/systems/vehicles/characterState";
import { signOutPlayer, type PlayerProfile } from "../services/authService";
import { ContactDialogue } from "../ui/dialogue/ContactDialogue";
import { CarDealerDialogue, type CarDealerPurchaseResult } from "../ui/dialogue/CarDealerDialogue";
import { carDealerNpc } from "../data/npcs/carDealer";
import type { NearbyNpcTarget } from "../game/systems/npc/npcTypes";
import { CameraHint } from "../ui/hud/CameraHint";
import { ControlHints } from "../ui/hud/ControlHints";
import { ObjectivePanel } from "../ui/hud/ObjectivePanel";
import { StatusPanel } from "../ui/hud/StatusPanel";
import { TopBar } from "../ui/hud/TopBar";
import { UnderwaterStatus } from "../ui/hud/UnderwaterStatus";
import { Minimap } from "../ui/map/Minimap";
import { GameLoadingScreen } from "../ui/menus/GameLoadingScreen";
import { getDealershipVehicle } from "../data/vehicles/dealershipStock";
import { getBalanceAfterPurchase } from "../game/systems/developer/developerAccess";
import { loadDealershipProgress, saveDealershipProgress } from "../services/dealershipProgressService";

interface GameScreenProps {
  profile: PlayerProfile;
  onSignOut: () => void;
}

export function GameScreen({ profile, onSignOut }: GameScreenProps) {
  const [sceneReady, setSceneReady] = useState(false);
  const [sceneProgress, setSceneProgress] = useState(0);
  const [sceneLoadingLabel, setSceneLoadingLabel] = useState("Preparing Ashfall City");
  const [sceneError, setSceneError] = useState("");
  const [sceneAttempt, setSceneAttempt] = useState(0);
  const [nearContact, setNearContact] = useState(false);
  const [nearbyNpc, setNearbyNpc] = useState<NearbyNpcTarget | null>(null);
  const [activeDialogueNpcId, setActiveDialogueNpcId] = useState<string | null>(null);
  const [contactMet, setContactMet] = useState(false);
  const [vehicleMode, setVehicleMode] = useState<VehicleMode>("onFoot");
  const [contactOpen, setContactOpen] = useState(false);
  const [vehicleNotice, setVehicleNotice] = useState("");
  const [dealerProgress, setDealerProgress] = useState(() => loadDealershipProgress(profile.id));
  const [guidedVehicleId, setGuidedVehicleId] = useState<string | null>(null);
  const [swimStatus, setSwimStatus] = useState<SwimStatus | null>(null);
  const [accountNotice, setAccountNotice] = useState("");
  const [isSigningOut, setIsSigningOut] = useState(false);

  useEffect(() => {
    if (!vehicleNotice) return;
    const timeout = window.setTimeout(() => setVehicleNotice(""), 2600);
    return () => window.clearTimeout(timeout);
  }, [vehicleNotice]);

  const retrySceneLoading = () => {
    setSceneReady(false);
    setSceneProgress(0);
    setSceneLoadingLabel("Preparing Ashfall City");
    setSceneError("");
    setSceneAttempt((attempt) => attempt + 1);
  };

  const handleDealerPurchase = (vehicleId: string): CarDealerPurchaseResult => {
    const vehicle = getDealershipVehicle(vehicleId);
    if (!vehicle) return { ok: false, message: "Marek cannot find that vehicle in his stock." };
    if (dealerProgress.ownedVehicleIds.includes(vehicleId)) {
      return { ok: false, message: "You already own this vehicle." };
    }

    const nextBalance = getBalanceAfterPurchase(profile, dealerProgress.balance, vehicle.price);
    if (nextBalance === null) {
      return { ok: false, message: "You don't have enough cash for this vehicle." };
    }

    const nextProgress = {
      balance: nextBalance,
      ownedVehicleIds: [...dealerProgress.ownedVehicleIds, vehicleId],
    };
    if (!saveDealershipProgress(profile.id, nextProgress)) {
      return { ok: false, message: "Your purchase could not be saved. Please check browser storage and try again." };
    }

    setDealerProgress(nextProgress);
    setGuidedVehicleId(vehicleId);
    setVehicleNotice(`${vehicle.name} purchased. Follow the amber marker to your vehicle.`);
    return { ok: true, message: `${vehicle.name} purchased successfully.` };
  };

  const handleSignOut = async () => {
    setAccountNotice("");
    setIsSigningOut(true);
    try {
      if (profile.email !== null) await signOutPlayer();
      onSignOut();
    } catch (error) {
      setAccountNotice(
        error instanceof Error ? error.message : "Could not sign out.",
      );
    } finally {
      setIsSigningOut(false);
    }
  };

  return (
    <main className="game-shell">
      <AshfallScene
        key={sceneAttempt}
        onNearbyContact={setNearContact}
        onNearbyNpc={setNearbyNpc}
        onNpcInteract={(npcId) => {
          if (npcId === carDealerNpc.id) setActiveDialogueNpcId(npcId);
        }}
        activeDialogueNpcId={activeDialogueNpcId}
        getOwnedVehicleIds={() => dealerProgress.ownedVehicleIds}
        guidedVehicleId={guidedVehicleId}
        onVehicleStateChange={setVehicleMode}
        onVehicleNotice={setVehicleNotice}
        onContact={() => {
          setContactMet(true);
          setContactOpen(true);
        }}
        onLeaveContact={() => {
          setContactOpen(false);
          setActiveDialogueNpcId(null);
        }}
        onLoadingProgress={(progress, label) => {
          setSceneProgress(progress);
          setSceneLoadingLabel(label);
        }}
        onSceneReady={() => {
          setSceneProgress(100);
          setSceneReady(true);
          setSceneError("");
        }}
        onSceneError={setSceneError}
        onSwimStatusChange={setSwimStatus}
      />
      <CameraHint />
      {!sceneReady && (
        <GameLoadingScreen
          progress={sceneProgress}
          label={sceneLoadingLabel}
          error={sceneError}
          onRetry={retrySceneLoading}
        />
      )}

      {sceneReady && <Minimap />}

      <TopBar profile={profile} balance={dealerProgress.balance} isSigningOut={isSigningOut} onSignOut={handleSignOut} />

      {accountNotice && (
        <p className="account-error game-account-error" role="alert">
          {accountNotice}
        </p>
      )}

      <StatusPanel profile={profile} />
      <ObjectivePanel completed={contactMet} />

      {nearbyNpc && vehicleMode === "onFoot" && !contactOpen && !activeDialogueNpcId && (
        <div className="interaction-prompt">
          <kbd>E</kbd>
          <span>{nearbyNpc.prompt}</span>
        </div>
      )}

      {!nearbyNpc && nearContact && vehicleMode === "onFoot" && !contactOpen && !activeDialogueNpcId && (
        <div className="interaction-prompt">
          <kbd>E</kbd>
          <span>Talk to the contact</span>
        </div>
      )}

      {vehicleNotice && (
        <div className="vehicle-notice" role="status" aria-live="polite">
          {vehicleNotice}
        </div>
      )}

      {swimStatus && <UnderwaterStatus status={swimStatus} />}

      {contactOpen && <ContactDialogue onClose={() => setContactOpen(false)} />}
      {activeDialogueNpcId === carDealerNpc.id && (
        <CarDealerDialogue
          profile={profile}
          balance={dealerProgress.balance}
          ownedVehicleIds={dealerProgress.ownedVehicleIds}
          onPurchase={handleDealerPurchase}
          onClose={() => setActiveDialogueNpcId(null)}
        />
      )}

      <ControlHints vehicleMode={vehicleMode} swimming={swimStatus !== null} />
    </main>
  );
}
