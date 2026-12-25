// Empty in local dev, so files come from public/. Set for production builds.
const BASE = (import.meta.env.VITE_ASSET_BASE_URL ?? "").replace(/\/+$/, "");

export const assetUrl = (url: string) =>
  url.startsWith("/assets/") ? BASE + url : url;
