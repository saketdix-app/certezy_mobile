import { useSyncExternalStore } from "react";
import * as SecureStore from "expo-secure-store";

/**
 * Design: "new" (default) or "classic" (the earlier screens), like the
 * website's switch. Kept on this phone; Profile → Design changes it.
 */
export type UiVersion = "new" | "classic";
const KEY = "certezy.ui";
let current: UiVersion = "new";
const listeners = new Set<() => void>();

// Read the saved choice once at start (the first frame uses the default)
SecureStore.getItemAsync(KEY)
  .then((v) => {
    if (v === "classic") {
      current = "classic";
      listeners.forEach((l) => l());
    }
  })
  .catch(() => {});

export function setUiVersion(v: UiVersion) {
  current = v;
  listeners.forEach((l) => l());
  SecureStore.setItemAsync(KEY, v).catch(() => {});
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

export const useUiVersion = () => useSyncExternalStore(subscribe, () => current);
export const useNewUi = () => useUiVersion() === "new";
