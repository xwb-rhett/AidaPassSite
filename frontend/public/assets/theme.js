// Both the app and the standalone login page load this before first paint.
(() => {
  const key = "aidapass.theme";
  const root = document.documentElement;
  const system = window.matchMedia("(prefers-color-scheme: dark)");
  const color = document.querySelector('meta[name="theme-color"]');
  const subscribers = new Set();

  function apply(value) {
    const mode = value === "light" || value === "dark" ? value : "system";
    const theme =
      mode === "system" ? (system.matches ? "dark" : "light") : mode;
    root.dataset.themeMode = mode;
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
    if (color) color.content = theme === "dark" ? "#10141b" : "#1d4ed8";
    subscribers.forEach((notify) => notify());
  }

  function read() {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  apply(read());
  system.addEventListener("change", () => {
    if (root.dataset.themeMode === "system") apply("system");
  });
  window.addEventListener("storage", (event) => {
    if (event.key === key || event.key === null) apply(read());
  });

  window.aidaTheme = {
    subscribe(notify) {
      subscribers.add(notify);
      return () => subscribers.delete(notify);
    },
    set(mode) {
      apply(mode);
      try {
        localStorage.setItem(key, mode);
      } catch {
        // A storage restriction should only prevent persistence.
      }
    },
  };
})();
