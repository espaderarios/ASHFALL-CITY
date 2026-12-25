import { ApiError, handleApi } from "../../../_lib/http";
import { secureToken } from "../../../_lib/crypto";
import { oauthCookie } from "../../../_lib/session";
import type { PagesContext } from "../../../_lib/types";

const GOOGLE_AUTHORIZATION_ENDPOINT =
  "https://accounts.google.com/o/oauth2/v2/auth";
const OAUTH_COOKIE_MAX_AGE_SECONDS = 10 * 60;

async function createCodeChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier),
  );
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export function onRequestGet(context: PagesContext): Promise<Response> {
  return handleApi(context, async (request, env) => {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
      throw new ApiError(503, "Google sign-in is not configured on this deployment.");
    }

    const state = secureToken();
    const verifier = secureToken();
    const nonce = secureToken();
    const callbackUrl = new URL("/api/auth/google/callback", request.url);
    const authorizationUrl = new URL(GOOGLE_AUTHORIZATION_ENDPOINT);
    authorizationUrl.search = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: callbackUrl.toString(),
      response_type: "code",
      scope: "openid email profile",
      state,
      nonce,
      code_challenge: await createCodeChallenge(verifier),
      code_challenge_method: "S256",
      prompt: "select_account",
    }).toString();

    const headers = new Headers({ Location: authorizationUrl.toString() });
    headers.append(
      "Set-Cookie",
      oauthCookie(request, "ashfall_google_state", state, OAUTH_COOKIE_MAX_AGE_SECONDS),
    );
    headers.append(
      "Set-Cookie",
      oauthCookie(request, "ashfall_google_verifier", verifier, OAUTH_COOKIE_MAX_AGE_SECONDS),
    );
    headers.append(
      "Set-Cookie",
      oauthCookie(request, "ashfall_google_nonce", nonce, OAUTH_COOKIE_MAX_AGE_SECONDS),
    );
    headers.set("Cache-Control", "no-store");
    headers.set("Referrer-Policy", "no-referrer");
    return new Response(null, { status: 302, headers });
  }).then((response) => {
    if (response.status < 400) return response;
    const target = new URL("/", context.request.url);
    target.searchParams.set("account", "1");
    target.searchParams.set(
      "accountError",
      response.status === 503 ? "google_unavailable" : "google_failed",
    );
    return Response.redirect(target.toString(), 302);
  });
}
