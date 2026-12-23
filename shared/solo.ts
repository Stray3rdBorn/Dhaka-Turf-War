// the three solo challenges, Traffic Run (easy), Watchman Run (moderate) and Getaway Run (hard)

// seeded random numbers
import { makeRng } from "./rng";
// the two live chase games live in their own file
import { TICK_MS, replay } from "./chase";

// the four kinds of challenge a player can ask for
export type Kind = "duel" | "easy" | "moderate" | "hard";

// splash percent and base points for a win in each solo tier, the time left adds a bonus on top of the points
export const SOLO_REWARD = {
  easy: { splash: 3, points: 30 },
  moderate: { splash: 5, points: 50 },
  hard: { splash: 10, points: 100 },
} as const;

// the bonus for a win is one point per second left, never more than the base points
export const bonusFor = (
  kind: "easy" | "moderate" | "hard",
  secondsLeft: number,
): number =>
  Math.max(0, Math.min(SOLO_REWARD[kind].points, Math.floor(secondsLeft)));

// ---------- easy: Traffic Run ----------

// the clock, the driving time of one junction and the number of junctions and lanes
export const TRAFFIC = { clock: 60000, drive: 10000, junctions: 5, lanes: 3 };

// what a lane looks like from far away, cars is how many cars are in it (minus one means fog, too far to see) and light is true when a traffic light stands there
export type Cue = { cars: number; light: boolean };

// what a lane turned out to be, shown to the player after the pick
export type What =
  | "clear"
  | "jam"
  | "open"
  | "part"
  | "red"
  | "fogGood"
  | "fogBad"
  | "fogWorse";

// a lane with its hidden answer, only the server ever holds this
export type Lane = { cue: Cue; delta: number; what: What };

// picks one of the values by weights that add up to one
function weighted<T>(rng: () => number, items: [T, number][]): T {
  // a roll between zero and one
  let r = rng();
  // walk down the list until the roll runs out
  for (const [v, w] of items) {
    if (r < w) return v;
    r -= w;
  }
  // rounding left over, the last one
  return items[items.length - 1][0];
}

// builds the whole road for a hidden seed, five junctions with three lanes each, only three of the four lane types show at each junction
export function trafficGen(seed: number): Lane[][] {
  // seeded numbers
  const rng = makeRng(seed);
  // five junctions
  return Array.from({ length: TRAFFIC.junctions }, () => {
    // shuffle the four types and keep three
    const types = ["clear", "busy", "signal", "unknown"];
    for (let i = 3; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [types[i], types[j]] = [types[j], types[i]];
    }
    // build the lanes
    return types.slice(0, 3).map((type): Lane => {
      // an open road, few cars
      if (type === "clear")
        return {
          cue: {
            cars: weighted(rng, [
              [0, 0.45],
              [1, 0.4],
              [2, 0.15],
            ]),
            light: false,
          },
          delta: 2000,
          what: "clear",
        };
      // a red light waiting, cars piled up behind it
      if (type === "signal")
        return {
          cue: {
            cars: weighted(rng, [
              [0, 0.2],
              [1, 0.4],
              [2, 0.3],
              [3, 0.1],
            ]),
            light: true,
          },
          delta: -6000,
          what: "red",
        };
      // too far to read, the result is a gamble
      if (type === "unknown") {
        const pick = weighted<[number, What]>(rng, [
          [[2000, "fogGood"], 0.4],
          [[-3000, "fogBad"], 0.4],
          [[-6000, "fogWorse"], 0.2],
        ]);
        return {
          cue: { cars: -1, light: false },
          delta: pick[0],
          what: pick[1],
        };
      }
      // busy, four in ten are a lie, a lie either opens up or is only slow, it is never a red light
      if (rng() < 0.4) {
        const open = rng() < 0.5;
        return {
          cue: {
            cars: weighted(rng, [
              [1, 0.2],
              [2, 0.4],
              [3, 0.4],
            ]),
            light: false,
          },
          delta: open ? 4000 : 0,
          what: open ? "open" : "part",
        };
      }
      // honestly busy
      return {
        cue: {
          cars: weighted(rng, [
            [2, 0.25],
            [3, 0.4],
            [4, 0.35],
          ]),
          light: false,
        },
        delta: -4000,
        what: "jam",
      };
    });
  });
}

// what the player may see of the road
export const cuesOf = (lanes: Lane[][]): Cue[][] =>
  lanes.map((j) => j.map((l) => l.cue));

// the result of a traffic run after a number of milliseconds, picks holds the lane chosen at each junction, a missing pick means the middle lane
export function trafficRun(
  seed: number,
  picks: (number | null)[],
  elapsed: number,
): { done: boolean; won: boolean; left: number } {
  // the road
  const road = trafficGen(seed);
  // seconds gained or lost so far, in milliseconds
  let sum = 0;
  // each junction is crossed at the end of its driving time
  for (let j = 0; j < TRAFFIC.junctions; j++) {
    // the moment the car crosses it
    const at = (j + 1) * TRAFFIC.drive;
    // not reached yet
    if (at > elapsed) break;
    // the clock just before crossing, zero or less means the time ran out on the way
    if (TRAFFIC.clock - at + sum <= 0)
      return { done: true, won: false, left: 0 };
    // the lane taken
    const lane = picks[j] ?? 1;
    // the lane decides the change
    sum += road[j][lane].delta;
    // the clock just after
    if (TRAFFIC.clock - at + sum <= 0)
      return { done: true, won: false, left: 0 };
  }
  // the clock right now, if it hit zero between junctions the run is over too
  if (TRAFFIC.clock - elapsed + sum <= 0)
    return { done: true, won: false, left: 0 };
  // the finish is the end of the last junction
  const end = TRAFFIC.junctions * TRAFFIC.drive;
  // not there yet
  if (elapsed < end) return { done: false, won: false, left: 0 };
  // won, with this many seconds left
  return {
    done: true,
    won: true,
    left: Math.floor((TRAFFIC.clock - end + sum) / 1000),
  };
}

// ---------- moderate and hard: live chases ----------

// the result of a chase record, seconds left counted from the clock of the mode
export function chaseRun(
  kind: "moderate" | "hard",
  seed: number,
  data: unknown,
): { won: boolean; left: number; tick: number } | null {
  // play the record
  const r = replay(kind, seed, data);
  if (!r) return null;
  // the clock of the mode in ticks
  const max = kind === "moderate" ? 3000 : 6000;
  // seconds left when it ended
  return {
    won: r.won,
    tick: r.tick,
    left: Math.floor(((max - r.tick) * TICK_MS) / 1000),
  };
}
