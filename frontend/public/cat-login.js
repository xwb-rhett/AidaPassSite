(() => {
  // Remove the one-time local pairing key before booting the site.
  function captureCatLogin() {
    if (
      location.pathname !== "/compute" ||
      !location.hash.startsWith("#cat-login=")
    )
      return;
    const match = /^#cat-login=(\d{4,5})\.([0-9a-f]{64})$/.exec(location.hash);
    history.replaceState(
      history.state,
      "",
      location.pathname + location.search,
    );
    if (location.origin !== "http://127.0.0.1:3107" || window.top !== window)
      return;
    try {
      sessionStorage.removeItem("aidapass.cat.pending");
      if (!match || +match[1] < 1024 || +match[1] > 65535) return;
      sessionStorage.setItem(
        "aidapass.cat.pending",
        JSON.stringify({
          port: +match[1],
          secret: match[2],
          expires: Date.now() + 300000,
        }),
      );
      window.dispatchEvent(new Event("aidapass:cat-login"));
    } catch {
      window.catStorageBlocked = true;
    }
  }
  captureCatLogin();
  window.addEventListener("hashchange", captureCatLogin);
})();
