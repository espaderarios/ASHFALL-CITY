import { ApiError, handleApi, json, parseJsonObject } from "../_lib/http";
import { requireSession } from "../_lib/session";
import type { PagesContext } from "../_lib/types";

interface SaveRow {
  save_slot: number;
  save_data: string;
  updated_at: string;
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function onRequestGet(context: PagesContext): Promise<Response> {
  return handleApi(context, async (_request, env) => {
    const player = await requireSession(context);
    const result = await env.DB.prepare(
      "SELECT save_slot, save_data, updated_at FROM player_saves WHERE player_id = ? ORDER BY save_slot",
    )
      .bind(player.id)
      .all<SaveRow>();

    return json({
      saves: (result.results ?? []).map((save) => ({
        saveSlot: save.save_slot,
        saveData: JSON.parse(save.save_data) as Record<string, unknown>,
        updatedAt: save.updated_at,
      })),
    });
  });
}

export function onRequestPost(context: PagesContext): Promise<Response> {
  return handleApi(context, async (request, env) => {
    const player = await requireSession(context);
    const body = await parseJsonObject(request, 140_000);
    const saveSlot = body.saveSlot ?? 1;
    if (!Number.isInteger(saveSlot) || Number(saveSlot) < 1 || Number(saveSlot) > 3) {
      throw new ApiError(400, "Choose a save slot from 1 to 3.");
    }
    if (!isJsonObject(body.saveData)) {
      throw new ApiError(400, "Save data must be a JSON object.");
    }

    const serialized = JSON.stringify(body.saveData);
    if (new TextEncoder().encode(serialized).byteLength > 128 * 1024) {
      throw new ApiError(413, "Save data cannot exceed 128 KB.");
    }
    const updatedAt = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO player_saves (player_id, save_slot, save_data, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(player_id, save_slot) DO UPDATE SET
         save_data = excluded.save_data,
         updated_at = excluded.updated_at`,
    )
      .bind(player.id, Number(saveSlot), serialized, updatedAt)
      .run();

    return json(
      {
        save: {
          saveSlot: Number(saveSlot),
          saveData: body.saveData,
          updatedAt,
        },
      },
      201,
    );
  });
}
