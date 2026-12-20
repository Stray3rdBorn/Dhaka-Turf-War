// the three solo challenges, each one is built from a seed and checked by the server from the player's own record

// seeded random numbers
import { makeRng } from "./rng";

// the four kinds of challenge a player can ask for
export type Kind = "duel" | "easy" | "moderate" | "hard";

// splash percent and score points for a win in each solo tier
export const SOLO_REWARD = {
  easy: { splash: 3, points: 30 },
  moderate: { splash: 5, points: 50 },
  hard: { splash: 10, points: 100 },
} as const;

// a spot in the 100 by 100 play square
export type Spot = { x: number; y: number };

// picks n spots that are at least minGap apart, tries a limited number of times so it can never hang
function spots(rng: () => number, n: number, minGap: number): Spot[] {
  // spots chosen so far
  const out: Spot[] = [];
  // safety counter
  let tries = 0;
  // keep going until there are enough, or the tries run out
  while (out.length < n && tries++ < 500) {
    // random candidate away from the edges
    const p = { x: 12 + rng() * 76, y: 12 + rng() * 76 };
    // accept it only if far enough from every earlier spot
    if (
      out.every((q) => (q.x - p.x) ** 2 + (q.y - p.y) ** 2 >= minGap * minGap)
    )
      out.push(p);
  }
  // return what was found
  return out;
}

// true when two points are within a distance of each other
const near = (a: Spot, x: number, y: number, r: number) =>
  (a.x - x) ** 2 + (a.y - y) ** 2 <= r * r;

// checks that a value is a finite number
const num = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);

// ---------- easy: Rhythm Tap ----------

// tap radius allowed around each spray target
export const TAP_R = 9;
// how long each target waits for a tap
export const TAP_WINDOW = 1500;
// pause before the first target shows
export const TAP_FIRST = 600;

// the four targets of a Rhythm Tap round
export const tapTargets = (seed: number): Spot[] => spots(makeRng(seed), 4, 28);

// taps are [time, x, y], time counted from the go signal
export function checkTap(seed: number, data: unknown): boolean {
  // the layout for this seed
  const targets = tapTargets(seed);
  // exactly four taps
  if (!Array.isArray(data) || data.length !== 4 || targets.length !== 4)
    return false;
  // the moment the current target appeared
  let shownAt = TAP_FIRST;
  // check each tap in order
  for (let i = 0; i < 4; i++) {
    // pull out the tap
    const tap = data[i];
    if (!Array.isArray(tap) || tap.length !== 3 || !tap.every(num))
      return false;
    const [t, x, y] = tap as number[];
    // a human cannot tap earlier than 120 ms after it appears, or later than the window
    if (t < shownAt + 120 || t > shownAt + TAP_WINDOW) return false;
    // it must land on the right target
    if (!near(targets[i], x, y, TAP_R)) return false;
    // the next target appears right after this tap
    shownAt = t;
  }
  // all four passed
  return true;
}

// ---------- moderate: Needle Stop ----------

// the half width of the green zone in percent of the bar
export const ZONE_HALF = 9;
// pause after the first stop before the second bar starts
export const NEEDLE_PAUSE = 500;

// the setup of a Needle Stop round, two rounds each with a swing time, a start offset and a green zone centre
export function needleSetup(seed: number) {
  // seeded numbers
  const rng = makeRng(seed);
  // build two rounds, the second one swings a bit faster
  return [0, 1].map((i) => ({
    // time of one full swing back and forth in milliseconds
    period: (1800 - i * 300) * (0.9 + rng() * 0.2),
    // where in the swing the needle starts
    offset: rng() * 1000,
    // middle of the green zone
    centre: 25 + rng() * 50,
  }));
}

// where the needle is, 0 to 100, at a time since its round began
export function needleAt(period: number, offset: number, t: number): number {
  // how far through one swing we are, 0 to 1
  const u = ((t + offset) % period) / period;
  // up on the first half, down on the second
  return (u < 0.5 ? u * 2 : 2 - u * 2) * 100;
}

// stops are [firstStopTime, secondStopTime], times counted from the go signal, the second round starts NEEDLE_PAUSE after the first stop
export function checkNeedle(seed: number, data: unknown): boolean {
  // two numbers needed
  if (!Array.isArray(data) || data.length !== 2 || !data.every(num))
    return false;
  const [t1, t2] = data as number[];
  // the setup for both rounds
  const [a, b] = needleSetup(seed);
  // first stop must be human fast at the earliest and inside twelve seconds
  if (t1 < 250 || t1 > 12_000) return false;
  // the second round clock starts after the pause
  const start2 = t1 + NEEDLE_PAUSE;
  // second stop needs a human gap and a limit
  if (t2 < start2 + 250 || t2 > start2 + 12_000) return false;
  // both needles must be inside their green zones
  const p1 = needleAt(a.period, a.offset, t1);
  const p2 = needleAt(b.period, b.offset, t2 - start2);
  // check both
  return (
    Math.abs(p1 - a.centre) <= ZONE_HALF && Math.abs(p2 - b.centre) <= ZONE_HALF
  );
}

// ---------- hard: Stencil Trace ----------

// how close a finger must get to a node
export const NODE_R = 8;
// time allowed for the whole trace
export const TRACE_MS = 9000;

// the six nodes of a Stencil Trace
export const traceNodes = (seed: number): Spot[] => spots(makeRng(seed), 6, 22);

// the path is a list of [time, x, y] points of one unbroken swipe
export function checkTrace(seed: number, data: unknown): boolean {
  // the nodes of this seed
  const nodes = traceNodes(seed);
  // a sane list of points
  if (
    !Array.isArray(data) ||
    data.length < 6 ||
    data.length > 700 ||
    nodes.length !== 6
  )
    return false;
  // the next node waiting to be reached
  let next = 0;
  // previous point for speed and gap checks
  let prev: number[] | null = null;
  // walk through the path
  for (const p of data) {
    // three finite numbers each
    if (!Array.isArray(p) || p.length !== 3 || !p.every(num)) return false;
    const [t, x, y] = p as number[];
    // inside the time limit and the square
    if (t < 0 || t > TRACE_MS || x < 0 || x > 100 || y < 0 || y > 100)
      return false;
    // times must not go backwards
    if (prev) {
      // gap since the last point
      const dt = t - prev[0];
      if (dt < 0 || dt > 400) return false;
      // top finger speed, about 0.6 units per millisecond, a longer jump than that in one gap is a teleport, tiny gaps count as 30 ms because timers are not exact
      const dist2 = (x - prev[1]) ** 2 + (y - prev[2]) ** 2;
      if (dist2 > (0.6 * Math.max(dt, 30)) ** 2) return false;
    }
    // reaching the waiting node moves the target on
    if (next < 6 && near(nodes[next], x, y, NODE_R)) next++;
    // remember this point
    prev = [t, x, y];
  }
  // every node must have been reached in order
  return next === 6;
}

// ---------- one door for all three ----------

// runs the right check for the kind, true means the player won
export function checkSolo(
  kind: "easy" | "moderate" | "hard",
  seed: number,
  data: unknown,
): boolean {
  // pick by kind
  if (kind === "easy") return checkTap(seed, data);
  if (kind === "moderate") return checkNeedle(seed, data);
  return checkTrace(seed, data);
}
