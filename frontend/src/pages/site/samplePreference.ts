const key = "aidapass:columns:samples";

export function showSamples(fallback = true): boolean {
  try {
    return localStorage.getItem(key) !== "off";
  } catch {
    return fallback;
  }
}

export function setSamples(on: boolean) {
  try {
    localStorage.setItem(key, on ? "on" : "off");
  } catch {
    // The active view still works with browser storage disabled.
  }
}
