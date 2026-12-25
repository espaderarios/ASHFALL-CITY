import { ApiError, handleApi } from "../../_lib/http";
import type { PagesContext } from "../../_lib/types";

export function onRequestPost(context: PagesContext): Promise<Response> {
  return handleApi(context, async () => {
    throw new ApiError(
      501,
      "Email/password registration is unavailable on this deployment. Use Google sign-in or an offline profile.",
    );
  });
}
