import { useEffect, useState, type FormEvent } from "react";
import {
  getCurrentPlayer,
  type PlayerProfile,
} from "../services/authService";
import { DEVELOPER_TEST_PROFILE } from "../game/systems/developer/developerAccess";

const LOCAL_PROFILES_STORAGE_KEY = "ashfall-city:local-profiles";

interface AccountScreenProps {
  initialError?: string | null;
  /** True only after the online sign-in provider redirects back to the app. */
  checkOnlineSession: boolean;
  onBack: () => void;
  onProfileSelected: (profile: PlayerProfile) => void;
}

type AccountMode = "google" | "offline";

interface StoredLocalProfile {
  id: string;
  name: string;
}

function isStoredLocalProfile(value: unknown): value is StoredLocalProfile {
  if (!value || typeof value !== "object") return false;
  const profile = value as Partial<StoredLocalProfile>;
  return (
    typeof profile.id === "string" &&
    typeof profile.name === "string" &&
    profile.name.trim().length > 0 &&
    profile.id === profile.name.trim().toLowerCase()
  );
}

function readLocalProfiles(): PlayerProfile[] {
  const storedProfiles = window.localStorage.getItem(LOCAL_PROFILES_STORAGE_KEY);
  if (!storedProfiles) return [];

  const parsed: unknown = JSON.parse(storedProfiles);
  if (!Array.isArray(parsed) || !parsed.every(isStoredLocalProfile)) {
    throw new Error("Saved local profile data is invalid.");
  }
  return parsed.map(({ id, name }) => ({ id, name, email: null }));
}

function readProfilesOnOpen() {
  try {
    return { profiles: readLocalProfiles(), error: "", storageReady: true };
  } catch (error) {
    return {
      profiles: [],
      error: error instanceof Error
        ? `Could not load local profiles: ${error.message}`
        : "Could not load local profiles.",
      storageReady: false,
    };
  }
}

function accountErrorFromCode(code: string | null | undefined): string {
  switch (code) {
    case "google_cancelled":
      return "Google sign-in was cancelled.";
    case "google_email_exists":
      return "An account already uses this email, but automatic account linking is not available. Contact support for help.";
    case "google_unavailable":
      return "Google sign-in is not configured for this environment.";
    case "google_failed":
      return "Google sign-in could not be completed. Please try again.";
    default:
      return "";
  }
}

export function AccountScreen({
  initialError,
  checkOnlineSession,
  onBack,
  onProfileSelected,
}: AccountScreenProps) {
  const [initialProfiles] = useState(readProfilesOnOpen);
  const [accountMode, setAccountMode] = useState<AccountMode>(
    checkOnlineSession ? "google" : "offline",
  );
  const [localProfiles, setLocalProfiles] = useState(initialProfiles.profiles);
  const [storageReady, setStorageReady] = useState(
    initialProfiles.storageReady,
  );
  const [profileName, setProfileName] = useState("");
  const [accountError, setAccountError] = useState(
    initialProfiles.error || accountErrorFromCode(initialError),
  );

  useEffect(() => {
    // Offline play should not contact the account API. Only confirm a session
    // when the OAuth provider has redirected back to this screen.
    if (!checkOnlineSession) return;
    let active = true;
    getCurrentPlayer()
      .then((player) => {
        if (active && player) onProfileSelected(player);
      })
      .catch((error: unknown) => {
        if (active) {
          setAccountError(
            error instanceof Error
              ? error.message
              : "Could not check the online account session.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [checkOnlineSession, onProfileSelected]);

  const createOfflineProfile = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = profileName.trim();
    if (name.length < 2) {
      setAccountError("Profile names must be at least 2 characters.");
      return;
    }

    const id = name.toLowerCase();
    if (localProfiles.some((profile) => profile.id === id)) {
      setAccountError("A local profile with that name already exists.");
      return;
    }

    const profile: PlayerProfile = { id, name, email: null };
    const updatedProfiles = [...localProfiles, profile];
    try {
      window.localStorage.setItem(
        LOCAL_PROFILES_STORAGE_KEY,
        JSON.stringify(
          updatedProfiles.map(({ id: profileId, name: storedName }) => ({
            id: profileId,
            name: storedName,
          })),
        ),
      );
      setLocalProfiles(updatedProfiles);
      onProfileSelected(profile);
    } catch (error) {
      setAccountError(
        error instanceof Error
          ? `Could not save this local profile: ${error.message}`
          : "Could not save this local profile.",
      );
    }
  };

  const resetLocalProfiles = () => {
    if (
      !window.confirm(
        "Delete saved offline profiles from this browser? This cannot be undone.",
      )
    ) {
      return;
    }

    try {
      window.localStorage.removeItem(LOCAL_PROFILES_STORAGE_KEY);
      setLocalProfiles([]);
      setStorageReady(true);
      setAccountError("");
    } catch (error) {
      setAccountError(
        error instanceof Error
          ? `Could not reset local profiles: ${error.message}`
          : "Could not reset local profiles.",
      );
    }
  };

  const switchMode = (mode: AccountMode) => {
    setAccountMode(mode);
    setAccountError("");
  };

  return (
    <main className="title-screen">
      <div className="title-layout">
        <section className="title-copy" aria-label="Ashfall City">
          <span className="title-kicker">A NEW LIFE STARTS HERE</span>
          <h1>
            ASHFALL
            <span>CITY</span>
          </h1>
          <p>Welcome to the city of Ashfall</p>
        </section>

        <section className="title-menu" aria-label="Player account">
          <h2>PLAYER ACCOUNT</h2>
          <div className="account-tabs" aria-label="Account options">
            <button
              className={`account-tab${accountMode === "google" ? " account-tab--active" : ""}`}
              aria-pressed={accountMode === "google"}
              onClick={() => switchMode("google")}
              type="button"
            >
              GOOGLE SIGN-IN
            </button>
            <button
              className={`account-tab${accountMode === "offline" ? " account-tab--active" : ""}`}
              aria-pressed={accountMode === "offline"}
              onClick={() => switchMode("offline")}
              type="button"
            >
              PLAY OFFLINE
            </button>
          </div>

          {accountError && (
            <p className="account-error" role="alert">{accountError}</p>
          )}

          {accountMode === "google" ? (
            <div className="account-create-form">
              <p className="account-note">
                Use your Google account for online play, or choose an offline
                profile that stays in this browser.
              </p>
              <a
                className="menu-button menu-button--primary account-google-button"
                href="/api/auth/google/start"
              >
                CONTINUE WITH GOOGLE
              </a>
            </div>
          ) : (
            <div className="account-create-form">
              <p className="account-note">
                Offline profiles stay in this browser and do not sync to the cloud.
              </p>
              <button
                className="menu-button menu-button--primary"
                onClick={() => onProfileSelected({ id: "guest", name: "Guest", email: null })}
                type="button"
              >
                PLAY AS GUEST
              </button>
              <p className="account-note">Or create a local profile to use your own name.</p>
              {import.meta.env.DEV && (
                <button
                  className="developer-profile-button"
                  onClick={() => onProfileSelected(DEVELOPER_TEST_PROFILE)}
                  type="button"
                >
                  <span className="developer-profile-copy">
                    <strong>DEVELOPER TEST ACCOUNT</strong>
                    <small>UNLIMITED CASH · FREE PURCHASES · ALL CONTENT</small>
                  </span>
                  <span className="developer-profile-tag">DEV MODE</span>
                </button>
              )}
              {localProfiles.length > 0 && (
                <div className="local-profile-list" aria-label="Local profiles">
                  {localProfiles.map((profile) => (
                    <button
                      className="local-profile-button"
                      key={profile.id}
                      onClick={() => onProfileSelected(profile)}
                      type="button"
                    >
                      <span>{profile.name}</span>
                      <small>PLAY OFFLINE</small>
                    </button>
                  ))}
                </div>
              )}
              {storageReady ? (
                <form className="account-create-form" onSubmit={createOfflineProfile}>
                  <label className="account-field">
                    LOCAL PROFILE NAME
                    <input
                      autoComplete="nickname"
                      autoFocus
                      maxLength={24}
                      minLength={2}
                      onChange={(event) => {
                        setProfileName(event.target.value);
                        setAccountError("");
                      }}
                      placeholder="Enter a name"
                      required
                      value={profileName}
                    />
                  </label>
                  <button
                    className="menu-button menu-button--primary"
                    type="submit"
                  >
                    CREATE OFFLINE PROFILE
                  </button>
                </form>
              ) : (
                <>
                  <p className="account-error" role="alert">
                    Local profiles could not be read. Resetting them deletes
                    saved offline profiles from this browser.
                  </p>
                  <button
                    className="menu-button"
                    onClick={resetLocalProfiles}
                    type="button"
                  >
                    RESET OFFLINE PROFILES
                  </button>
                </>
              )}
            </div>
          )}

          <button
            className="menu-button menu-button--quiet account-back"
            onClick={onBack}
            type="button"
          >
            BACK TO MENU
          </button>
        </section>
      </div>

      <footer className="title-footer">
        <span>ASHFALL CITY</span>
        <span>All rights reserved. 2026</span>
      </footer>
    </main>
  );
}
