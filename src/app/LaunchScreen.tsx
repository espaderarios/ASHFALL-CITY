import { useEffect, useState } from "react";

type LaunchStage = "loading" | "intro" | "menu";
type MenuPanel = "main" | "settings" | "exit";

const FIRST_LAUNCH_STORAGE_KEY = "ashfall-city:first-launch-intro-seen";

function readLaunchState() {
  try {
    return {
      stage: window.localStorage.getItem(FIRST_LAUNCH_STORAGE_KEY) === "seen"
        ? "menu" as const
        : "loading" as const,
      notice: "",
    };
  } catch (error) {
    return {
      stage: "loading" as const,
      notice: error instanceof Error
        ? `Could not read the launch preference: ${error.message}`
        : "Could not read the launch preference.",
    };
  }
}

interface LaunchScreenProps {
  onNewGame: () => void;
}

export function LaunchScreen({ onNewGame }: LaunchScreenProps) {
  const [initialState] = useState(readLaunchState);
  const [stage, setStage] = useState<LaunchStage>(initialState.stage);
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [menuPanel, setMenuPanel] = useState<MenuPanel>("main");
  const [storageNotice, setStorageNotice] = useState(initialState.notice);

  useEffect(() => {
    if (stage !== "loading") return;

    const startedAt = performance.now();
    const timer = window.setInterval(() => {
      const progress = Math.min(
        100,
        Math.floor(((performance.now() - startedAt) / 2200) * 100),
      );
      setLoadingProgress(progress);
      if (progress === 100) {
        window.clearInterval(timer);
        setStage("intro");
      }
    }, 40);

    return () => window.clearInterval(timer);
  }, [stage]);

  const finishIntroduction = () => {
    try {
      window.localStorage.setItem(FIRST_LAUNCH_STORAGE_KEY, "seen");
      setStorageNotice("");
    } catch (error) {
      setStorageNotice(
        error instanceof Error
          ? `Could not save the launch preference: ${error.message}`
          : "Could not save the launch preference.",
      );
    }
    setStage("menu");
  };

  if (stage !== "menu") {
    return (
      <main className="title-screen launch-screen">
        <div className="launch-grain" aria-hidden="true" />

        {stage === "loading" ? (
          <section className="launch-loading" aria-live="polite">
            <div className="launch-emblem" aria-hidden="true">3RC Games</div>
            <span className="title-kicker">A NEW LIFE STARTS HERE</span>
            <h1 className="launch-logo">
              ASHFALL
              <span>CITY</span>
            </h1>
            <div
              className="launch-progress"
              role="progressbar"
              aria-label="Loading Ashfall City"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={loadingProgress}
            >
              <span style={{ width: `${loadingProgress}%` }} />
            </div>
            <div className="launch-loading-caption">
              <span>INITIALIZING ASHFALL CITY</span>
              <span>{loadingProgress}%</span>
            </div>
          </section>
        ) : (
          <section className="launch-intro" aria-labelledby="launch-intro-title">
            <div className="launch-wordmark">
              <span className="wordmark-mark">3RC Games</span>
              <span>
                <strong>ASHFALL</strong>
                <small>CITY</small>
              </span>
            </div>
            <h1 id="launch-intro-title">A city that never waits.</h1>
            <p>
              Old Town waits beneath tired streetlights. The bus terminal is quiet,
              and the ruined city stretches beyond it.
            </p>
            <p>
              You begin at the bus stop with $250, nowhere to stay, and one contact
              waiting nearby.
            </p>
            <div className="launch-intro-actions">
              <button
                className="menu-button menu-button--primary"
                onClick={finishIntroduction}
                autoFocus
              >
                CONTINUE
              </button>
              <button className="launch-skip" onClick={finishIntroduction}>
                SKIP INTRO
              </button>
            </div>
          </section>
        )}

        {storageNotice && (
          <p className="account-error" role="status">{storageNotice}</p>
        )}
        <footer className="title-footer">
          <span>ASHFALL CITY</span>
          <span>All rights reserved. 2026</span>
        </footer>
      </main>
    );
  }

  return (
    <main className="title-screen">
      <div className="title-layout">
        <section className="title-copy" aria-label="Ashfall City">
          <span className="title-kicker">A NEW LIFE STARTS HERE</span>
          <h1>
            ASHFALL
            <span>CITY</span>
          </h1>
        </section>

        <section className="title-menu" aria-label="Game menu">
          {menuPanel === "main" && (
            <>
              <h2>MAIN MENU</h2>
              <p className="menu-description">
                Start at the Old Town bus stop and meet the contact waiting nearby.
              </p>
              <div className="menu-actions">
                <button
                  className="menu-button menu-button--primary"
                  onClick={onNewGame}
                >
                  START OFFLINE
                </button>
                <button
                  className="menu-button"
                  disabled
                  aria-describedby="continue-note"
                >
                  CONTINUE <span>COMING SOON</span>
                </button>
                <p className="continue-note" id="continue-note">
                  Save support is coming soon.
                </p>
                <button
                  className="menu-button"
                  onClick={() => setMenuPanel("settings")}
                >
                  SETTINGS
                </button>
                <button
                  className="menu-button menu-button--quiet"
                  onClick={() => setMenuPanel("exit")}
                >
                  EXIT
                </button>
              </div>
            </>
          )}

          {menuPanel === "settings" && (
            <>
              <span className="menu-eyebrow">PLAYER SETTINGS</span>
              <h2>CONTROLS</h2>
              <dl className="control-list">
                <div><dt>Move forward / back</dt><dd>W / S</dd></div>
                <div><dt>Turn</dt><dd>A / D</dd></div>
                <div><dt>Run</dt><dd>SHIFT + W / S</dd></div>
                <div><dt>Jump</dt><dd>SPACE</dd></div>
                <div><dt>Enter / exit car</dt><dd>E</dd></div>
                <div><dt>Drive / steer</dt><dd>W / S · A / D</dd></div>
                <div><dt>Close dialogue</dt><dd>ESC</dd></div>
              </dl>
              <p className="menu-description">
                Swimming starts automatically in the flooded road section.
              </p>
              <button
                className="menu-button menu-button--primary"
                onClick={() => setMenuPanel("main")}
              >
                BACK TO MENU
              </button>
            </>
          )}

          {menuPanel === "exit" && (
            <>
              <h2>EXIT GAME</h2>
              <p className="menu-description">
                This browser build cannot close its own tab. Close the tab to exit.
              </p>
              <button
                className="menu-button menu-button--primary"
                onClick={() => setMenuPanel("main")}
              >
                BACK TO MENU
              </button>
            </>
          )}
        </section>
      </div>

      <footer className="title-footer">
        <span>ASHFALL CITY</span>
        <span>All rights reserved. 2026</span>
      </footer>
    </main>
  );
}


