// Review decisions are private. Public profiles can span both sections, so
// revalidate the profile itself instead of opening two feed connections.
export function observeProfile(refresh: () => void, poll: boolean) {
  let timer: number | undefined;
  function schedule(delay: number) {
    window.clearTimeout(timer);
    if (document.hidden) return;
    timer = window.setTimeout(() => {
      if (document.hidden) return;
      refresh();
      if (poll) schedule(30_000);
    }, delay);
  }
  // Returning to a tab commonly fires visibilitychange and focus together.
  const check = () => schedule(100);
  if (poll) schedule(30_000);
  document.addEventListener("visibilitychange", check);
  window.addEventListener("focus", check);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", check);
    window.removeEventListener("focus", check);
  };
}
