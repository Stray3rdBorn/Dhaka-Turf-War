// the 5 moving target shooting round, the browser plays it and the server replays it to check the score

// seeded random numbers
import { makeRng } from "./rng";

// one round lasts thirty seconds
export const DUEL_MS = 30_000;
// the world moves in 20 millisecond steps on both the phone and the server
export const STEP = 20;
// the arena is a 100 by 100 square, the screen just scales it
export const ARENA = 100;
// radius of a target in arena units
export const RADIUS = 7;
// squared ring limits as a share of the radius, squared so no square roots are ever needed
const RING_SQ: [number, number][] = [
  // bullseye, 100 points
  [(RADIUS * 0.25) ** 2, 100],
  // middle ring, 50 points
  [(RADIUS * 0.6) ** 2, 50],
  // outer ring, 20 points
  [RADIUS ** 2, 20],
];
// target speed in arena units per step, stays the same all round
const SPEED = (30 * STEP) / 1000;
// the most targets that can ever be on screen
const MAX_TARGETS = 8;
// the shortest gap allowed between two shots, faster than this is not a human hand
export const MIN_GAP = 80;
// the most shots a round can hold
export const MAX_SHOTS = 300;

// one shot as sent to the server: milliseconds since the start, x, y
export type Shot = [number, number, number];

// one moving target
export type Target = { x: number; y: number; vx: number; vy: number };

// the round engine
export class DuelSim {
  // random numbers for spawning
  private rng: () => number;
  // targets on screen right now
  targets: Target[] = [];
  // the engine clock in milliseconds, always a multiple of STEP
  time = 0;
  // points so far
  score = 0;
  // shots that hit
  hits = 0;
  // all shots fired
  shots = 0;
  // the next moment the slow refill may add a target
  private refillAt = 0;

  // starts a round from a seed and drops the first targets
  constructor(seed: number) {
    // set up the random numbers
    this.rng = makeRng(seed);
    // two targets to begin with
    this.spawn();
    this.spawn();
  }

  // how many targets the arena wants at this moment, it grows as the round goes on
  private cap(): number {
    // starts at 2, one more every 6 seconds, never above the limit
    return Math.min(MAX_TARGETS - 2, 2 + Math.floor(this.time / 6000));
  }

  // adds one target at a random spot with a random direction
  private spawn(): void {
    // keep the centre away from the walls
    const x = 10 + this.rng() * 80;
    const y = 10 + this.rng() * 80;
    // a random direction as two numbers
    const dx = this.rng() * 2 - 1;
    const dy = this.rng() * 2 - 1;
    // length of that direction, a tiny floor stops division by zero
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    // store it with the fixed speed
    this.targets.push({ x, y, vx: (dx / len) * SPEED, vy: (dy / len) * SPEED });
  }

  // moves the world forward to a moment in time, partial steps are ignored
  advanceTo(ms: number): void {
    // run whole steps until the clock reaches the moment
    while (this.time + STEP <= ms) this.step();
  }

  // one 20 millisecond step
  private step(): void {
    // every target moves and bounces off the walls
    for (const t of this.targets) {
      // move
      t.x += t.vx;
      t.y += t.vy;
      // bounce on the left and right walls
      if (t.x < RADIUS || t.x > ARENA - RADIUS) {
        t.vx = -t.vx;
        t.x = Math.min(ARENA - RADIUS, Math.max(RADIUS, t.x));
      }
      // bounce on the top and bottom walls
      if (t.y < RADIUS || t.y > ARENA - RADIUS) {
        t.vy = -t.vy;
        t.y = Math.min(ARENA - RADIUS, Math.max(RADIUS, t.y));
      }
    }
    // the clock moves on
    this.time += STEP;
    // if the arena has fewer targets than it wants, one is added every half second
    if (this.targets.length < this.cap() && this.time >= this.refillAt) {
      this.spawn();
      this.refillAt = this.time + 500;
    }
  }

  // fires at a spot, returns the points it earned
  shoot(x: number, y: number): number {
    // count the shot
    this.shots++;
    // find the target the shot landed on with the best ring
    let best = -1;
    let bestPoints = 0;
    let bestDist = Infinity;
    // check every target
    this.targets.forEach((t, i) => {
      // squared distance from the shot to the target centre
      const d = (t.x - x) ** 2 + (t.y - y) ** 2;
      // work out the ring this distance falls in
      for (const [limit, points] of RING_SQ) {
        // the first ring that fits is the best one, rings are ordered from the centre out
        if (d <= limit) {
          // keep it if it beats the others
          if (points > bestPoints || (points === bestPoints && d < bestDist)) {
            best = i;
            bestPoints = points;
            bestDist = d;
          }
          break;
        }
      }
    });
    // a miss earns nothing
    if (best < 0) return 0;
    // remove the target that was hit
    this.targets.splice(best, 1);
    // count and score the hit
    this.hits++;
    this.score += bestPoints;
    // a kill brings a fresh target straight away
    this.spawn();
    // and a bonus one if there is room, so fast shooters get more to shoot at
    if (this.targets.length < MAX_TARGETS) this.spawn();
    // tell the caller what the shot was worth
    return bestPoints;
  }
}

// what the server learns from a replay
export type DuelResult = { score: number; hits: number; shots: number };

// replays a whole round from the seed and the shot list, returns null when the list is not humanly possible
export function replayDuel(seed: number, shots: unknown): DuelResult | null {
  // must be a list with a sane length
  if (!Array.isArray(shots) || shots.length > MAX_SHOTS) return null;
  // fresh engine
  const sim = new DuelSim(seed);
  // the time of the last shot, to enforce the order and the gap
  let last = -Infinity;
  // gaps between shots and the number of bullseyes, used to spot aim bots
  const gaps: number[] = [];
  let bullseyes = 0;
  // go through every shot
  for (const s of shots) {
    // each shot is three numbers
    if (!Array.isArray(s) || s.length !== 3) return null;
    // pull them out
    const [t, x, y] = s;
    // all must be real numbers, the time a whole number
    if (
      !Number.isInteger(t) ||
      typeof x !== "number" ||
      typeof y !== "number" ||
      !Number.isFinite(x) ||
      !Number.isFinite(y)
    )
      return null;
    // inside the round and the arena
    if (t < 0 || t >= DUEL_MS || x < 0 || x > ARENA || y < 0 || y > ARENA)
      return null;
    // no machine gun clicking
    if (t - last < MIN_GAP) return null;
    // keep the gap for the rhythm check, the first shot has no gap
    if (last >= 0) gaps.push(t - last);
    // remember this time
    last = t;
    // bring the world to this moment and fire
    sim.advanceTo(t);
    // a hundred point shot counts as a bullseye
    if (sim.shoot(x, y) === 100) bullseyes++;
  }
  // a long record that is almost all bullseyes is not a human hand
  if (shots.length >= 20 && bullseyes / shots.length > 0.8) return null;
  // a long record with a machine steady rhythm is not a human hand either
  if (gaps.length >= 20) {
    // average gap
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    // how far gaps usually stray from the average
    const spread = Math.sqrt(
      gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length,
    );
    // humans vary by far more than 12 milliseconds
    if (spread < 12) return null;
  }
  // hand back the totals
  return { score: sim.score, hits: sim.hits, shots: sim.shots };
}
