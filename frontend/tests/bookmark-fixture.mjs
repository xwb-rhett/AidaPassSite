import { useSyncExternalStore as useStore } from "react";
export { useMemo } from "react";

// Server-render the two hooks with the same storage snapshot as the browser.
export const useSyncExternalStore = (subscribe, read) =>
  useStore(subscribe, read, read);
export const useCloudUser = () => window.identity;
export const useSite = () => ({ notice() {} });
