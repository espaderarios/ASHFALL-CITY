import { createRemoteJWKSet, jwtVerify } from "jose";
import { ApiError, handleApi } from "../../../_lib/http";
import {
  clearOAuthCookies,
  issueSession,
  prepareSession,
  readCookie,
  toPlayerProfile,
  type PlayerRow,
} from "../../../_lib/session";
import { normalizeEmail } from "../../../_lib/validation";
import type { PagesContext } from "../../../_lib/types";

const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_ENDPOINT =
  "https://openidconnect.googleapis.com/v1/userinfo";
const GOOGLE_JWKS = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);
const OAUTH_COOKIE_MAX_AGE_SECONDS = 10 * 60;

interface GoogleTokenResponse {
  access_token?: unknown;
  id_token?: unknown;
  token_type?: unknown;
}

interface GoogleIdentity {
  sub?: unknown;
  email?: unknown;
  email_verified?: unknown;
  name?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

async function exchangeCode(
  code: string,
  verifier: string,
  callbackUrl: string,
  clientId: string,
  clientSecret: string,
): Promise<GoogleTokenResponse> {
  const response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: callbackUrl,
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
  });

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError(502, "Google returned an invalid sign-in response.");
  }
  if (!response.ok || !isRecord(payload)) {
    throw new ApiError(401, "Google sign-in could not be completed.");
  }
  return payload as GoogleTokenResponse;
}

async function readGoogleIdentity(accessToken: string): Promise<GoogleIdentity> {
  const response = await fetch(GOOGLE_USERINFO_ENDPOINT, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) {
    throw new ApiError(401, "Google could not verify this account.");
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError(502, "Google returned an invalid profile response.");
  }
  if (!isRecord(payload)) {
    throw new ApiError(502, "Google returned an invalid profile response.");
  }
  return payload;
}

function googleDisplayName(name: unknown, email: string): string {
  const allowed = /^[\p{L}\p{N} _'-]+$/u;
  if (
    typeof name === "string" &&
    name.trim().length >= 2 &&
    name.trim().length <= 24 &&
    allowed.test(name.trim())
  ) {
    return name.trim();
  }

  const emailName = email
    .split("@")[0]
    .replace(/[^\p{L}\p{N} _'-]/gu, "")
    .trim()
    .slice(0, 24);
  return emailName.length >= 2 ? emailName : "New Player";
}

async function findGooglePlayer(
  request: Request,
  env: PagesContext["env"],
  googleId: string,
): Promise<{ player: PlayerRow; cookie: string } | null> {
  const player = await env.DB.prepare(
    `SELECT players.id, players.display_name, players.email
     FROM players
     INNER JOIN player_auth ON player_auth.player_id = players.id
     WHERE player_auth.provider = 'google'
       AND player_auth.provider_user_id = ?`,
  )
    .bind(googleId)
    .first<PlayerRow>();
  if (!player) return null;
  return {
    player,
    cookie: await issueSession(request, env, player.id),
  };
}

async function createGooglePlayer(
  request: Request,
  env: PagesContext["env"],
  googleId: string,
  email: string,
  displayName: string,
): Promise<{ player: PlayerRow; cookie: string }> {
  const existingEmail = await env.DB.prepare(
    "SELECT id FROM players WHERE email = ?",
  )
    .bind(email)
    .first<{ id: string }>();
  if (existingEmail) {
    throw new ApiError(
      409,
      "An account already uses this email. Sign in with email first; accounts are not automatically linked.",
    );
  }

  const player: PlayerRow = {
    id: crypto.randomUUID(),
    display_name: displayName,
    email,
  };
  const now = new Date().toISOString();
  const session = await prepareSession(request, env, player.id);
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO players (id, display_name, email, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    ).bind(player.id, player.display_name, player.email, now, now),
    env.DB.prepare(
      "INSERT INTO player_auth (id, player_id, provider, provider_user_id, created_at) VALUES (?, ?, 'google', ?, ?)",
    ).bind(crypto.randomUUID(), player.id, googleId, now),
    session.statement,
  ]);
  return { player, cookie: session.cookie };
}

function accountRedirect(request: Request, error?: string): Response {
  const target = new URL("/", request.url);
  target.searchParams.set("account", "1");
  if (error) target.searchParams.set("accountError", error);
  return Response.redirect(target.toString(), 302);
}

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const { request } = context;
  let response = await handleApi(context, async (callbackRequest, env) => {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
      throw new ApiError(503, "Google sign-in is not configured.");
    }

    const url = new URL(callbackRequest.url);
    const requestState = url.searchParams.get("state");
    const stateCookie = readCookie(callbackRequest, "ashfall_google_state");
    const verifier = readCookie(callbackRequest, "ashfall_google_verifier");
    const nonce = readCookie(callbackRequest, "ashfall_google_nonce");
    if (
      !requestState ||
      !stateCookie ||
      requestState !== stateCookie ||
      !/^[A-Za-z0-9_-]{43}$/.test(stateCookie) ||
      !verifier ||
      !nonce ||
      !/^[A-Za-z0-9_-]{43}$/.test(verifier) ||
      !/^[A-Za-z0-9_-]{43}$/.test(nonce)
    ) {
      throw new ApiError(400, "The Google sign-in request expired. Please try again.");
    }

    const providerError = url.searchParams.get("error");
    if (providerError) {
      throw new ApiError(
        401,
        providerError === "access_denied"
          ? "Google sign-in was cancelled."
          : "Google sign-in could not be completed.",
      );
    }
    const code = url.searchParams.get("code");
    if (!code || code.length > 2048) {
      throw new ApiError(400, "Google did not return a valid sign-in code.");
    }

    const callbackUrl = new URL("/api/auth/google/callback", callbackRequest.url);
    const tokens = await exchangeCode(
      code,
      verifier,
      callbackUrl.toString(),
      env.GOOGLE_CLIENT_ID,
      env.GOOGLE_CLIENT_SECRET,
    );
    if (
      typeof tokens.access_token !== "string" ||
      typeof tokens.id_token !== "string" ||
      tokens.token_type !== "Bearer"
    ) {
      throw new ApiError(401, "Google returned an incomplete sign-in response.");
    }

    const { payload } = await jwtVerify(tokens.id_token, GOOGLE_JWKS, {
      audience: env.GOOGLE_CLIENT_ID,
      issuer: ["https://accounts.google.com", "accounts.google.com"],
    });
    if (payload.nonce !== nonce) {
      throw new ApiError(401, "The Google sign-in response could not be verified.");
    }
    const identity = await readGoogleIdentity(tokens.access_token);
    if (
      typeof payload.sub !== "string" ||
      typeof identity.sub !== "string" ||
      payload.sub !== identity.sub ||
      payload.email_verified !== true ||
      typeof payload.email !== "string" ||
      identity.email_verified !== true
    ) {
      throw new ApiError(
        401,
        "Google must provide a verified email address for this account.",
      );
    }
    const email = normalizeEmail(identity.email);
    if (normalizeEmail(payload.email) !== email) {
      throw new ApiError(401, "Google returned inconsistent account details.");
    }

    const existing = await findGooglePlayer(
      callbackRequest,
      env,
      identity.sub,
    );
    const signedIn = existing ?? await createGooglePlayer(
      callbackRequest,
      env,
      identity.sub,
      email,
      googleDisplayName(identity.name, email),
    );

    return new Response(null, {
      status: 302,
      headers: {
        Location: new URL("/?account=1", callbackRequest.url).toString(),
        "Set-Cookie": signedIn.cookie,
        "Cache-Control": "no-store",
      },
    });
  });

  const responseHeaders = new Headers(response.headers);
  for (const cookie of clearOAuthCookies(request)) {
    responseHeaders.append("Set-Cookie", cookie);
  }

  if (response.status >= 400) {
    const responseMessage = await response.clone().json().catch(() => null) as
      | { error?: unknown }
      | null;
    const errorCode =
      response.status === 503
        ? "google_unavailable"
        : response.status === 409
          ? "google_email_exists"
          : responseMessage?.error === "Google sign-in was cancelled."
            ? "google_cancelled"
            : "google_failed";
    const redirect = accountRedirect(request, errorCode);
    const redirectHeaders = new Headers(redirect.headers);
    for (const cookie of clearOAuthCookies(request)) {
      redirectHeaders.append("Set-Cookie", cookie);
    }
    response = new Response(redirect.body, {
      status: redirect.status,
      statusText: redirect.statusText,
      headers: redirectHeaders,
    });
  } else {
    response = new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders,
    });
  }

  return response;
}
