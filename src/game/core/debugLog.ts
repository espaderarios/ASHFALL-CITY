/**
 * Diagnostic messages, silent by default. To see them, run
 * `localStorage.setItem("ashfall:debug", "1")` in the browser console and reload.
 * Warnings and errors still go straight to `console`.
 */
function isEnabled() {
  try {
    return localStorage.getItem("ashfall:debug") === "1";
  } catch {
    return false;
  }
}

export const debugLog: (...data: unknown[]) => void = isEnabled()
  ? console.info.bind(console)
  : () => {};
