// the numbers that decide how a takeover works, used by the server and shown by the browser

// map adjacency, only used for the small neighbour bonus
import { BORDER_LIST } from "./mapGraph";

// the share the home team always keeps in its own block, the rebels
export const FLOOR = 5;
// bullets a player can hold
export const BULLET_MAX = 3;
// one bullet comes back every hour
export const BULLET_MS = 3_600_000;
// a player cannot hit the same block again for an hour
export const COOLDOWN_MS = 3_600_000;
// between one and six hours a hit on the same block is weaker
export const FULL_MS = 21_600_000;
// strength of a hit during that time
export const REDUCED = 0.5;
// small bonus for attacking your own block or a neighbour of it
export const NEAR_BONUS = 1.2;
// small defence bonus for a block still held by its own team
export const HOME_DEFENCE = 0.85;
// a fallen block cannot be attacked for two hours
export const SHIELD_MS = 7_200_000;
// a duel push in percent if nobody defends
export const DUEL_GAIN = 20;
// what a lost duel costs the attacker on that block in percent
export const DEFEND_LOSS = 5;
// how long defenders have to answer a duel
export const DUEL_WINDOW_MS = 3_600_000;

// true when two blocks touch
export const touches = (a: string, b: string): boolean =>
  BORDER_LIST.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

// the strength factor for an attack by a team on a block, before the cooldown factor
export function strength(
  team: string,
  area: string,
  ownerIsHome: boolean,
): number {
  // neighbour bonus
  let factor = team === area || touches(team, area) ? NEAR_BONUS : 1;
  // home defence
  if (ownerIsHome && team !== area) factor *= HOME_DEFENCE;
  // done
  return factor;
}
