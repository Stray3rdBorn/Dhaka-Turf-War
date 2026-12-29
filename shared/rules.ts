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
// how long defenders have to accept a raid, after that it lands unopposed
export const CALL_MS = 60_000;
// an unopposed raid pushes this share of the normal gain
export const UNOPPOSED = 0.5;
// points an unopposed raid earns the attacker
export const UNOPPOSED_POINTS = 50;
// points for winning a fight, the life left in percent comes on top
export const FIGHT_POINTS = 100;
// a live fight that never reported back is settled as unopposed after this long
export const LIVE_GRACE_MS = 180_000;

// the evening war hours in Dhaka time, 6 to 8 pm
export const WAR_START = 18;
export const WAR_END = 20;
// hits are this much stronger during the war hours
export const WAR_BONUS = 1.5;
// after losing a duel on a block the attacker cannot hit it for six hours
export const LOCKOUT_MS = 21_600_000;
// points a defender earns for holding a block
export const DEFEND_POINTS = 100;

// true when the given moment, in milliseconds, falls inside the war hours in Dhaka (UTC+6)
export const isWar = (now: number): boolean => {
  // hour of the day in Dhaka
  const hour = ((now + 6 * 3_600_000) % 86_400_000) / 3_600_000;
  return hour >= WAR_START && hour < WAR_END;
};

// one week in milliseconds
export const WEEK_MS = 7 * 86_400_000;
// a reference Friday at 11:59 PM in Dhaka (17:59 UTC), every week starts on one of these
const WEEK_REF = Date.UTC(2026, 11, 18, 17, 59);

// when the week that contains a moment began, the weekly reset happens at this time
export const weekStart = (now: number): number =>
  WEEK_REF + Math.floor((now - WEEK_REF) / WEEK_MS) * WEEK_MS;

// true when two blocks touch
export const touches = (a: string, b: string): boolean =>
  BORDER_LIST.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

// the strength factor for an attack by a team on a block, before the cooldown factor
export function strength(
  team: string,
  area: string,
  ownerIsHome: boolean,
  war = false,
): number {
  // neighbour bonus
  let factor = team === area || touches(team, area) ? NEAR_BONUS : 1;
  // home defence
  if (ownerIsHome && team !== area) factor *= HOME_DEFENCE;
  // war hours make every hit stronger
  if (war) factor *= WAR_BONUS;
  // done
  return factor;
}
