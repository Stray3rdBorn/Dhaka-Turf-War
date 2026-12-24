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

// ---------- easy: The Departure ----------

// the round clock in milliseconds, the speed of the rickshaw in map units per second on a green and an amber light, and how long a light stays in each state of its bounce
export const DEPART = {
  deadline: 45000,
  green: 13,
  amber: 6,
  cycle: [3000, 5000, 2000, 5000],
};

// the whole bounce cycle, green then amber then red then amber again
const CYCLE = 15000;

// the light of a road at a moment, 0 green, 1 amber, 2 red, off is where the road starts inside the cycle
export function lightAt(off: number, t: number): number {
  // the place inside the cycle
  const p = (t + off) % CYCLE;
  // green first, then amber, red, and amber again on the way back
  return p < 3000 ? 0 : p < 8000 ? 1 : p < 10000 ? 2 : 1;
}

// one road between two junctions, len is its length, off is where its light starts inside the cycle, the light stands at the a end and rules both directions
export type Road = { a: number; b: number; len: number; off: number };

// the small city of a round
export type City = {
  x: number[];
  y: number[];
  roads: Road[];
  adj: number[][];
  start: number;
  end: number;
};

// true when every junction can still be reached from the start while one road is closed, minus one closes nothing
function reach(
  n: number,
  roads: Road[],
  skip: number,
  from: number,
): boolean[] {
  // junctions reached so far
  const seen: boolean[] = Array(n).fill(false);
  seen[from] = true;
  const todo = [from];
  while (todo.length) {
    const c = todo.pop()!;
    roads.forEach((r, i) => {
      if (i === skip) return;
      const o = r.a === c ? r.b : r.b === c ? r.a : -1;
      if (o >= 0 && !seen[o]) {
        seen[o] = true;
        todo.push(o);
      }
    });
  }
  return seen;
}

// the ride along one road when the tap comes at a moment, a red light makes it wait until the light leaves red
function ride(
  r: Road,
  from: number,
  tap: number,
): { enter: number; speed: number; arrive: number } {
  // the light of the road
  const off = r.off;
  // waiting out a red light in steps of a tenth of a second
  let enter = tap;
  for (let g = 0; g < 200 && lightAt(off, enter) === 2; g++) enter += 100;
  // the speed of the light colour at that moment, and so the time the road takes
  const speed = lightAt(off, enter) === 0 ? DEPART.green : DEPART.amber;
  return { enter, speed, arrive: enter + Math.ceil((r.len * 1000) / speed) };
}

// the earliest the rickshaw can reach the end when it picks the best road and the best moment at every junction
function bestArrival(city: City): number {
  // earliest arrival at every junction, found like a shortest path
  const best: number[] = Array(city.x.length).fill(Infinity);
  best[city.start] = 0;
  const done: boolean[] = Array(city.x.length).fill(false);
  for (let k = 0; k < city.x.length; k++) {
    // the closest junction not done yet
    let u = -1;
    for (let i = 0; i < best.length; i++)
      if (!done[i] && (u < 0 || best[i] < best[u])) u = i;
    if (u < 0 || best[u] === Infinity) break;
    done[u] = true;
    for (const ri of city.adj[u]) {
      const r = city.roads[ri];
      const v = r.a === u ? r.b : r.a;
      // waiting at the junction is allowed, so try every moment of one whole cycle
      for (let w = 0; w <= CYCLE; w += 100)
        best[v] = Math.min(best[v], ride(r, u, best[u] + w).arrive);
    }
  }
  return best[city.end];
}

// the arrival of a driver who always takes the fewest roads and taps the moment the rickshaw is free
function plainArrival(city: City, hops: number[]): number {
  // walk back from the end, always stepping to a junction one road closer to the start
  const path = [city.end];
  while (path[0] !== city.start) {
    const c = path[0];
    // the first neighbour one road closer
    const r = city.adj[c]
      .map((i) => city.roads[i])
      .find((r) => hops[r.a === c ? r.b : r.a] === hops[c] - 1)!;
    path.unshift(r.a === c ? r.b : r.a);
  }
  // drive it
  let t = 0;
  for (let i = 1; i < path.length; i++) {
    const r =
      city.roads[
        city.adj[path[i - 1]].find(
          (k) => city.roads[k].a === path[i] || city.roads[k].b === path[i],
        )!
      ];
    t = ride(r, path[i - 1], t).arrive;
  }
  return t;
}

// builds the city of a seed, twenty junctions on a loose grid, roads between neighbours, a start on the left and an end on the right
export function buildCity(seed: number): City {
  // a few tries, a layout is thrown away when it is not good enough
  for (let attempt = 0; attempt < 700; attempt++) {
    // seeded numbers, each try gets its own
    const rng = makeRng((seed + attempt * 7919) >>> 0);
    const cols = 5;
    const rows = 4;
    // junction positions, a grid with a little wobble
    const x: number[] = [];
    const y: number[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        x.push(Math.round(30 + c * 60 + (rng() - 0.5) * 24));
        y.push(Math.round(30 + r * 47 + (rng() - 0.5) * 20));
      }
    }
    // candidate roads, sideways and up and down, each kept most of the time
    const pairs: number[][] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (c + 1 < cols && rng() < 0.82) pairs.push([i, i + 1]);
        if (r + 1 < rows && rng() < 0.82) pairs.push([i, i + cols]);
        // one diagonal in a cell now and then
        if (c + 1 < cols && r + 1 < rows && rng() < 0.22)
          pairs.push(rng() < 0.5 ? [i, i + cols + 1] : [i + 1, i + cols]);
      }
    }
    // the roads with lengths and the cycle start of the light at each end
    const roads: Road[] = pairs.map(([a, b]) => ({
      a,
      b,
      len: Math.max(
        20,
        Math.round(Math.sqrt((x[a] - x[b]) ** 2 + (y[a] - y[b]) ** 2)),
      ),
      off: Math.floor(rng() * 150) * 100,
    }));
    // every junction must be connected
    if (!reach(cols * rows, roads, -1, 0).every(Boolean)) continue;
    // a start in the two left columns and an end in the two right columns
    const start = Math.floor(rng() * rows) * cols + Math.floor(rng() * 2);
    const end = Math.floor(rng() * rows) * cols + 3 + Math.floor(rng() * 2);
    // the fewest roads between them, found with a plain wave
    const hops: number[] = Array(cols * rows).fill(-1);
    hops[start] = 0;
    const q = [start];
    for (let i = 0; i < q.length; i++) {
      for (const r of roads) {
        const o = r.a === q[i] ? r.b : r.b === q[i] ? r.a : -1;
        if (o >= 0 && hops[o] < 0) {
          hops[o] = hops[q[i]] + 1;
          q.push(o);
        }
      }
    }
    // far enough apart but not too far
    if (hops[end] < 5 || hops[end] > 6) continue;
    // a road that cannot be closed without cutting the start from the end is a bridge, a city with more than two of them has too few ways around
    let bridges = 0;
    for (let i = 0; i < roads.length; i++)
      if (!reach(cols * rows, roads, i, start)[end]) bridges++;
    if (bridges > 2) continue;
    // the roads of each junction
    const adj: number[][] = Array.from({ length: cols * rows }, () => []);
    roads.forEach((r, i) => {
      adj[r.a].push(i);
      adj[r.b].push(i);
    });
    const city: City = { x, y, roads, adj, start, end };
    // every round must be a similar fight, the perfect drive takes 26 to 31 seconds and the plain shortest road 42 to 49
    // a seed that finds nothing within the bands gets wider bands as the tries go on, so a city is always found
    const wide = attempt < 250 ? 0 : attempt < 450 ? 3000 : 9000;
    const best = bestArrival(city);
    if (best < 26000 - wide || best > 31000 + wide) continue;
    const plain = plainArrival(city, hops);
    if (plain < 42000 - wide || plain > 49000 + wide) continue;
    return city;
  }
  // not reachable in practice, the last layout of the seed is simply built plain
  throw new Error("no city");
}

// one stretch of the drive
export type Leg = {
  from: number;
  to: number;
  road: number;
  tap: number;
  enter: number;
  arrive: number;
  speed: number;
};

// the drive that follows from the taps, each tap is [time, junction], null when the list is not a valid drive
export function drive(city: City, moves: unknown): Leg[] | null {
  // a short list of pairs
  if (!Array.isArray(moves) || moves.length > 80) return null;
  const legs: Leg[] = [];
  // where the rickshaw is and when it is free to be told where to go
  let at = city.start;
  let free = 0;
  for (const m of moves) {
    // two whole numbers
    if (
      !Array.isArray(m) ||
      m.length !== 2 ||
      !Number.isInteger(m[0]) ||
      !Number.isInteger(m[1])
    )
      return null;
    const [tap, to] = m as number[];
    // nothing is accepted after the end, nor before the rickshaw has arrived
    if (at === city.end || tap < free || tap < 0) return null;
    // the road between the two junctions
    const road = city.adj[at].find(
      (i) => city.roads[i].a === to || city.roads[i].b === to,
    );
    if (road === undefined) return null;
    const r = city.roads[road];
    // the ride along it
    const { enter, speed, arrive } = ride(r, at, tap);
    legs.push({ from: at, to, road, tap, enter, arrive, speed });
    at = to;
    free = arrive;
  }
  return legs;
}

// the result of a round, arrival is when the rickshaw got to the end (infinity when it never did)
export function departRun(
  seed: number,
  moves: unknown,
): { won: boolean; left: number; arrive: number; lastTap: number } | null {
  // the city and the drive
  const city = buildCity(seed);
  const legs = drive(city, moves);
  if (!legs) return null;
  // the end reached or not
  const last = legs[legs.length - 1];
  const arrive = last && last.to === city.end ? last.arrive : Infinity;
  const won = arrive <= DEPART.deadline;
  return {
    won,
    left: won ? Math.floor((DEPART.deadline - arrive) / 1000) : 0,
    arrive,
    lastTap: last ? last.tap : 0,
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
