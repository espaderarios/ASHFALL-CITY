export interface PlayerSave<TData extends Record<string, unknown> = Record<string, unknown>> {
  saveSlot: number;
  saveData: TData;
  updatedAt: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

async function requestJson(
  method: "GET" | "POST",
  body?: Record<string, unknown>,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch("/api/saves", {
      method,
      credentials: "same-origin",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("The cloud save service could not be reached.");
  }

  const contentType = response.headers.get("Content-Type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    throw new Error("The cloud save service returned an unexpected response.");
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error("The cloud save service returned invalid data.");
    }
    throw error;
  }

  if (!response.ok) {
    const message =
      isRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : "The cloud save request failed.";
    throw new Error(message);
  }
  return payload;
}

export async function listPlayerSaves<
  TData extends Record<string, unknown> = Record<string, unknown>,
>(): Promise<PlayerSave<TData>[]> {
  const payload = await requestJson("GET");
  if (!isRecord(payload) || !Array.isArray(payload.saves)) {
    throw new Error("The cloud save service returned an invalid save list.");
  }
  const saves = payload.saves.filter((save): save is PlayerSave<TData> =>
    isRecord(save) &&
    typeof save.saveSlot === "number" &&
    isRecord(save.saveData) &&
    typeof save.updatedAt === "string",
  );
  if (saves.length !== payload.saves.length) {
    throw new Error("The cloud save service returned invalid save data.");
  }
  return saves;
}

export async function savePlayerData<TData extends Record<string, unknown>>(
  saveData: TData,
  saveSlot = 1,
): Promise<PlayerSave<TData>> {
  if (!Number.isInteger(saveSlot) || saveSlot < 1 || saveSlot > 3) {
    throw new Error("Choose a save slot from 1 to 3.");
  }
  const serialized = JSON.stringify(saveData);
  if (new TextEncoder().encode(serialized).byteLength > 128 * 1024) {
    throw new Error("Save data cannot exceed 128 KB.");
  }

  const payload = await requestJson("POST", { saveSlot, saveData });
  if (
    !isRecord(payload) ||
    !isRecord(payload.save) ||
    typeof payload.save.saveSlot !== "number" ||
    payload.save.saveSlot !== saveSlot ||
    !isRecord(payload.save.saveData) ||
    typeof payload.save.updatedAt !== "string"
  ) {
    throw new Error("The cloud save service returned an invalid save.");
  }
  return {
    saveSlot: payload.save.saveSlot,
    saveData: payload.save.saveData as TData,
    updatedAt: payload.save.updatedAt,
  };
}
