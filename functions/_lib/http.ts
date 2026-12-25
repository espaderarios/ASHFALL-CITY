import type { Env, PagesContext } from "./types";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function json(
  body: unknown,
  status = 200,
  extraHeaders?: HeadersInit,
): Response {
  const headers = new Headers(extraHeaders);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(JSON.stringify(body), { status, headers });
}

export async function handleApi(
  context: PagesContext,
  handler: (request: Request, env: Env) => Promise<Response>,
): Promise<Response> {
  const { request, env } = context;
  const method = request.method.toUpperCase();
  if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    const requestOrigin = request.headers.get("Origin");
    const expectedOrigin = new URL(request.url).origin;
    if (!requestOrigin || requestOrigin !== expectedOrigin) {
      return json({ error: "This request origin is not allowed." }, 403);
    }
  }

  try {
    return await handler(request, env);
  } catch (error) {
    if (error instanceof ApiError) {
      return json({ error: error.message }, error.status);
    }

    if (
      error instanceof Error &&
      /UNIQUE constraint failed: players\.email/i.test(error.message)
    ) {
      return json({ error: "An account with that email already exists." }, 409);
    }

    console.error("Unhandled API request error", {
      path: new URL(request.url).pathname,
      error,
    });
    return json({ error: "The server could not complete the request." }, 500);
  }
}

export async function parseJsonObject(
  request: Request,
  maximumBytes = 16_384,
): Promise<Record<string, unknown>> {
  const contentType = request.headers.get("Content-Type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    throw new ApiError(415, "Send this request as JSON.");
  }

  const contentLength = Number(request.headers.get("Content-Length") ?? 0);
  if (contentLength > maximumBytes) {
    throw new ApiError(413, "This request is too large.");
  }

  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, "The request body is empty.");
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maximumBytes) {
        await reader.cancel();
        throw new ApiError(413, "This request is too large.");
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, "Could not read the request body.");
  }

  const bodyBytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bodyBytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const bodyText = new TextDecoder().decode(bodyBytes);

  let value: unknown;
  try {
    value = JSON.parse(bodyText);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new ApiError(400, "The request body contains invalid JSON.");
    }
    throw error;
  }

  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ApiError(400, "The request body must be a JSON object.");
  }
  return value as Record<string, unknown>;
}
