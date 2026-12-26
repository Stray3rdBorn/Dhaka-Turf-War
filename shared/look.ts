// how a fighter looks, two colours and a headband style that opens up with win streaks

// the best win streak needed for each headband style
export const STYLE_UNLOCK = [0, 3, 6, 10, 20];
// names of the styles in the same order
export const STYLE_IDS = ["plain", "stripe", "flame", "glitch", "gold"];

// a look
export type Look = { body: string; band: string; style: number };

// the look of a new player
export const DEFAULT_LOOK: Look = {
  body: "#bd6707",
  band: "#f9c043",
  style: 0,
};

// true for a colour written as # and six lowercase hex digits
export const isColour = (s: unknown): s is string =>
  typeof s === "string" && /^#[0-9a-f]{6}$/.test(s);

// the highest style a best streak has opened
export const unlockedStyles = (best: number): number =>
  STYLE_UNLOCK.filter((n) => best >= n).length;
