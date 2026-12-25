import type { D1PreparedStatement, Env, PagesContext } from "./types";
import { ApiError } from "./http";
import { secureToken, sha256Hex } from "./crypto";

const SESSION_COOKIE = "ashfall_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
const OAUTH_COOKIE_PATH = "/api/auth/google";

export interface PlayerRow {
  id: string;
  display_name: string;
  email: string;
}

export interface PlayerProfile {
  id: string;
  name: string;
  email: string;
}

export interface PreparedSession {
  cookie: string;
  statement: D1PreparedStatement;
}

export function toPlayerProfile(row: PlayerRow): PlayerProfile {
  return { id: row.id, name: row.display_name, email: row.email };
}

function sessionCookie(request: Request, token: string, maxAge: number): string {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`;
}

export function clearSessionCookie(request: Request): string {
  return sessionCookie(request, "", 0);
}

export function oauthCookie(
  request: Request,
  name: string,
  value: string,
  maxAge: number,
): string {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${name}=${value}; HttpOnly; SameSite=Lax; Path=${OAUTH_COOKIE_PATH}; Max-Age=${maxAge}${secure}`;
}

export function clearOAuthCookies(request: Request): string[] {
  return ["ashfall_google_state", "ashfall_google_verifier", "ashfall_google_nonce"]
    .map((name) => oauthCookie(request, name, "", 0));
}

export function readCookie(request: Request, name: string): string | null {
  const cookieHeader = request.headers.get("Cookie");
  if (!cookieHeader) return null;
  const cookie = cookieHeader.split(";").map((part) => part.trim()).find((part) =>
    part.startsWith(`${name}=`),
  );
  return cookie?.slice(name.length + 1) ?? null;
}

function readSessionToken(request: Request): string | null {
  const token = readCookie(request, SESSION_COOKIE);
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

export async function prepareSession(
  request: Request,
  env: Env,
  playerId: string,
): Promise<PreparedSession> {
  const token = secureToken();
  const tokenHash = await sha256Hex(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_MAX_AGE_SECONDS * 1000);
  return {
    cookie: sessionCookie(request, token, SESSION_MAX_AGE_SECONDS),
    statement: env.DB.prepare(
      "INSERT INTO player_sessions (session_token_hash, player_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
    ).bind(tokenHash, playerId, now.toISOString(), expiresAt.toISOString()),
  };
}

export async function issueSession(
  request: Request,
  env: Env,
  playerId: string,
): Promise<string> {
  const session = await prepareSession(request, env, playerId);
  await env.DB.batch([session.statement]);
  return session.cookie;
}

export async function revokeSession(request: Request, env: Env): Promise<void> {
  const token = readSessionToken(request);
  if (!token) return;
  await env.DB.prepare("DELETE FROM player_sessions WHERE session_token_hash = ?")
    .bind(await sha256Hex(token))
    .run();
}

export async function getSessionPlayer(
  context: PagesContext,
): Promise<PlayerRow | null> {
  const token = readSessionToken(context.request);
  if (!token) return null;
  const now = new Date().toISOString();
  return context.env.DB.prepare(
    `SELECT players.id, players.display_name, players.email
     FROM player_sessions
     INNER JOIN players ON players.id = player_sessions.player_id
     WHERE player_sessions.session_token_hash = ?
       AND player_sessions.expires_at > ?`,
  )
    .bind(await sha256Hex(token), now)
    .first<PlayerRow>();
}

export async function requireSession(context: PagesContext): Promise<PlayerRow> {
  const player = await getSessionPlayer(context);
  if (!player) throw new ApiError(401, "Sign in to continue.");
  return player;
}
