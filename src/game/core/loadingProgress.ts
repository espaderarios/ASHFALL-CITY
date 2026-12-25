import * as THREE from "three";

/**
 * Turns per-asset download fractions into the loading bar's 25–95% range. The
 * reported value never goes backwards, even when more assets are added late.
 */
export function createLoadingProgress(
  initialAssets: string[],
  onProgress: (progress: number, label: string) => void,
) {
  const assets = new Map<string, number>(initialAssets.map((url) => [url, 0]));
  let highest = 0;
  const report = (progress: number, label: string) => {
    highest = Math.max(highest, progress);
    onProgress(highest, label);
  };

  return {
    report,
    reportAsset(url: string, fraction: number) {
      const currentFraction = THREE.MathUtils.clamp(fraction, 0, 1);
      assets.set(
        url,
        Math.max(assets.get(url) ?? 0, currentFraction),
      );
      const values = [...assets.values()];
      const total = values.reduce((sum, value) => sum + value, 0);
      const completed = values.filter((value) => value === 1).length;
      const assetName = url
        .split("/")
        .pop()
        ?.replace(/\.glb$/i, "")
        .replace(/[_-]+/g, " ") ?? "world asset";
      report(
        25 + (total / assets.size) * 70,
        completed === assets.size
          ? "Finalizing Ashfall City"
          : currentFraction < 1
            ? `Loading ${assetName} · ${completed}/${assets.size}`
            : `Loaded ${assetName} · ${completed}/${assets.size}`,
      );
    },
  };
}
