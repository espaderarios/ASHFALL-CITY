import { handleApi, json, parseJsonObject } from "../../_lib/http";
import { requireSession, toPlayerProfile } from "../../_lib/session";
import { validateDisplayName } from "../../_lib/validation";
import type { PagesContext } from "../../_lib/types";

export function onRequestGet(context: PagesContext): Promise<Response> {
  return handleApi(context, async (_request, env) => {
    const player = await requireSession(context);
    return json({ player: toPlayerProfile(player) });
  });
}

export function onRequestPut(context: PagesContext): Promise<Response> {
  return handleApi(context, async (request, env) => {
    const player = await requireSession(context);
    const body = await parseJsonObject(request);
    const displayName = validateDisplayName(body.displayName);
    const updatedAt = new Date().toISOString();
    await env.DB.prepare(
      "UPDATE players SET display_name = ?, updated_at = ? WHERE id = ?",
    )
      .bind(displayName, updatedAt, player.id)
      .run();
    return json({
      player: toPlayerProfile({
        ...player,
        display_name: displayName,
      }),
    });
  });
}
