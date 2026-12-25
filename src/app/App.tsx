import { useCallback, useEffect, useState } from "react";
import { AccountScreen } from "./AccountScreen";
import { GameScreen } from "./GameScreen";
import { LaunchScreen } from "./LaunchScreen";
import type { PlayerProfile } from "../services/authService";
// @ts-ignore: Vite provides CSS import types through the app environment.
import "./App.css";

type AppScreen = "launch" | "account" | "game";

export function App() {
  const [checkOnlineSession] = useState(
    () => new URLSearchParams(window.location.search).get("account") === "1",
  );
  const [screen, setScreen] = useState<AppScreen>(() =>
    checkOnlineSession
      ? "account"
      : "launch",
  );
  const [activeProfile, setActiveProfile] = useState<PlayerProfile | null>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("account") !== "1") return;
    url.searchParams.delete("account");
    url.searchParams.delete("accountError");
    window.history.replaceState(
      null,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }, []);

  const startGame = useCallback((profile: PlayerProfile) => {
    setActiveProfile(profile);
    setScreen("game");
  }, []);

  if (screen === "account") {
    return (
      <AccountScreen
        initialError={new URLSearchParams(window.location.search).get("accountError")}
        checkOnlineSession={checkOnlineSession}
        onBack={() => setScreen("launch")}
        onProfileSelected={startGame}
      />
    );
  }

  if (screen === "game" && activeProfile) {
    return (
      <GameScreen
        profile={activeProfile}
        onSignOut={() => {
          setActiveProfile(null);
          setScreen("account");
        }}
      />
    );
  }

  return <LaunchScreen onNewGame={() => setScreen("account")} />;
}
