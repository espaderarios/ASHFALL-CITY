import { ApiError, handleApi, json } from "../../_lib/http";
import { getSessionPlayer, toPlayerProfile } from "../../_lib/session";
import type { PagesContext } from "../../_lib/types";

export function onRequestGet(context: PagesContext): Promise<Response> {
  return handleApi(context, async (request, env) => {
    const player = await getSessionPlayer({ request, env });
    if (!player) throw new ApiError(401, "No active account session.");
    return json({ player: toPlayerProfile(player) });
  });
}
