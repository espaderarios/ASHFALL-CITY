export interface PlayerProfile {
  id: string;
  name: string;
  email: string | null;
  /** Local development role; online profiles should receive this only from a trusted server. */
  role?: "player" | "developer";
}

interface ApiErrorBody {
  error?: unknown;
}

interface PlayerResponse {
  player?: unknown;
}

function isPlayerProfile(value: unknown): value is PlayerProfile {
  if (!value || typeof value !== "object") return false;
  const player = value as Partial<PlayerProfile>;
  return (
    typeof player.id === "string" &&
    typeof player.name === "string" &&
    (typeof player.email === "string" || player.email === null)
  );
}

async function readJson(response: Response): Promise<unknown> {
  const contentType = response.headers.get("Content-Type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    throw new Error("The account service returned an unexpected response.");
  }
  try {
    return await response.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error("The account service returned invalid data.");
    }
    throw error;
  }
}

async function requestPlayer(
  path: string,
): Promise<PlayerProfile | null> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: "GET",
      credentials: "same-origin",
    });
  } catch {
    throw new Error("The online account service could not be reached. Try again or play offline.");
  }

  if (response.status === 401 && path === "/api/auth/me") return null;
  const payload = await readJson(response);
  if (!response.ok) {
    const message =
      payload && typeof payload === "object" &&
      typeof (payload as ApiErrorBody).error === "string"
        ? (payload as ApiErrorBody).error as string
        : "The account request failed.";
    throw new Error(message);
  }

  if (
    !payload ||
    typeof payload !== "object" ||
    !isPlayerProfile((payload as PlayerResponse).player)
  ) {
    throw new Error("The account service returned an invalid player profile.");
  }
  return (payload as PlayerResponse).player as PlayerProfile;
}

export function getCurrentPlayer(): Promise<PlayerProfile | null> {
  return requestPlayer("/api/auth/me");
}

export async function signOutPlayer(): Promise<void> {
  let response: Response;
  try {
    response = await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "same-origin",
    });
  } catch {
    throw new Error("The online account service could not be reached. Try again.");
  }
  const payload = await readJson(response);
  if (!response.ok) {
    const message =
      payload && typeof payload === "object" &&
      typeof (payload as ApiErrorBody).error === "string"
        ? (payload as ApiErrorBody).error as string
        : "Could not sign out.";
    throw new Error(message);
  }
  if (!payload || typeof payload !== "object" || (payload as { success?: unknown }).success !== true) {
    throw new Error("The account service did not confirm sign-out.");
  }
}
