// the player's settings, saved in this browser only

// React tool that re-renders when an outside value changes
import { useSyncExternalStore } from "react";

// the two languages
export type Lang = "en" | "bn";

// everything the settings window controls
export type Settings = {
  // music loudness, 0 to 1
  music: number;
  // effects and ambience loudness, 0 to 1
  sfx: number;
  // true silences everything
  muted: boolean;
  // true lets the phone vibrate
  vibrate: boolean;
  // the interface language
  lang: Lang;
  // true once the how to play screen was shown
  seenHelp: boolean;
};

// the values before the player changes anything
const DEFAULTS: Settings = {
  music: 0.6,
  sfx: 0.8,
  muted: false,
  vibrate: true,
  lang: "en",
  seenHelp: false,
};
// the storage key in the browser
const KEY = "dtw-settings";

// reads the saved settings, falls back to defaults when storage is empty or blocked
function load(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return { ...DEFAULTS };
  }
}

// the live copy
let current: Settings = load();
// everyone who wants to know about changes
const listeners = new Set<() => void>();

// the settings right now, for code outside React
export const getSettings = (): Settings => current;

// changes some settings, saves them and tells every listener
export function setSettings(patch: Partial<Settings>): void {
  // a new object so React sees the change
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // storage is blocked, the settings still work until the page closes
  }
  listeners.forEach((fn) => fn());
}

// lets code outside React listen, returns the way to stop listening
export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// the settings as a React hook
export const useSettings = (): Settings =>
  useSyncExternalStore(subscribe, getSettings);
