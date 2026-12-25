import { handleApi, json } from "../../_lib/http";
import { clearSessionCookie, revokeSession } from "../../_lib/session";
import type { PagesContext } from "../../_lib/types";

export function onRequestPost(context: PagesContext): Promise<Response> {
  return handleApi(context, async (request, env) => {
    await revokeSession(request, env);
    return json({ success: true }, 200, {
      "Set-Cookie": clearSessionCookie(request),
    });
  });
}
