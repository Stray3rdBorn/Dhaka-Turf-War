// the two live chase games, Watchman Run and Getaway Run, one small world that runs the same on the phone and on the server

// seeded random numbers
import { makeRng } from "./rng";

// the two chase modes, moderate is Watchman Run and hard is Getaway Run
export type ChaseMode = "moderate" | "hard";

// size of one tile in world units, every position is a whole number of these units
export const TILE = 100;
// milliseconds per simulation tick, the phone and the server both count in these
export const TICK_MS = 20;
// the player is a small square, this is half of its side
export const HALF = 18;
// units the player moves each tick, straight, diagonals use about 70% of it on each axis
export const PLAYER_SPEED = 5;
// units a chaser moves each tick
export const CHASER_SPEED = 4;
// two bodies touch when both gaps are smaller than this
const TOUCH = 36;
// shortest allowed gap between two direction changes, in ticks, no thumb is faster than this
export const MIN_GAP = 2;
// most direction changes one record may hold
const MAX_INPUTS = 1500;

// watchman run numbers
export const CITY_W = 33;
export const CITY_H = 21;
export const CITY_TICKS = 3000;
// ticks a spot needs while the player stands still on it
export const PAINT_TICKS = 100;
// how far from a spot centre the player may stand to paint it
const PAINT_R = 45;
// ticks the chaser waits at the start so the player can move off
const CHASER_WAIT = 150;
// how fast the watcher walks his loop
const WATCHER_SPEED = 3;
// how far his light reaches
export const CONE_LEN = 400;

// getaway run numbers
export const MAZE_W = 59;
export const MAZE_H = 37;
export const MAZE_TICKS = 6000;
// the tick each of the five chasers arrives
const ARRIVE = [0, 0, 1500, 3000, 4500];
// how far from the player a late chaser appears, counted in tiles of path
const LATE_GAP = 30;
// bullet speeds, slow gun and fast gun, units per tick
const BULLET_SPEED = [0, 8, 11];
// ticks between two shots of each gun
const FIRE_EVERY = [0, 100, 80];
// longest shot, in units
const FIRE_RANGE = 1400;
// ticks the player is safe after a bullet hit
const HURT_TICKS = 50;

// eight directions plus standing still, direction 0 is still, 1 is up and it goes round clockwise
export const DIR_X = [0, 0, 1, 1, 1, 0, -1, -1, -1];
export const DIR_Y = [0, -1, -1, 0, 1, 1, 1, 0, -1];

// the walls of a world, 1 is wall and 0 is floor
export type Grid = { w: number; h: number; wall: Uint8Array };

// one chaser
export type Chaser = {
  // position
  x: number;
  y: number;
  // the tile centre it is walking to
  nx: number;
  ny: number;
  // 0 unarmed, 1 slow gun, 2 fast gun
  gun: number;
  // false until it arrives
  on: boolean;
  // ticks left before it starts moving
  wait: number;
  // ticks left before the next shot
  cool: number;
};

// one bullet in the air
export type Bullet = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gun: number;
};

// the watcher with his light
export type Watcher = {
  x: number;
  y: number;
  fx: number;
  fy: number;
  path: number[][];
  at: number;
};

// a paint spot
export type Spot = { tx: number; ty: number; p: number };

// everything that changes while a round runs
export type Sim = {
  mode: ChaseMode;
  g: Grid;
  // ticks done so far and the most ticks allowed
  tick: number;
  max: number;
  // player position and health
  x: number;
  y: number;
  hp: number;
  hurt: number;
  // run, won or lost
  state: "run" | "won" | "lost";
  // why the round was lost
  why: string;
  chasers: Chaser[];
  bullets: Bullet[];
  watcher: Watcher | null;
  spots: Spot[];
  // exit tile
  ex: number;
  ey: number;
  // distance in tiles from the player tile to every tile, kept up to date
  field: Int16Array;
  // the tile the field was built for
  ptile: number;
  // seeded numbers for spawns
  rng: () => number;
  // getaway only, which chaser carries which gun was set when they were made
  seed: number;
};

// ---------- grid helpers ----------

// true when a tile is wall, anything outside the grid counts as wall
const solid = (g: Grid, tx: number, ty: number) =>
  tx < 0 || ty < 0 || tx >= g.w || ty >= g.h || g.wall[ty * g.w + tx] === 1;

// the tile number of a position
const tileOf = (v: number) => Math.floor(v / TILE);

// the centre of a tile
const mid = (t: number) => t * TILE + TILE / 2;

// distance in tiles from one tile to every other, walking up down left right, minus one means not reachable
export function fieldFrom(g: Grid, tx: number, ty: number): Int16Array {
  // start with everything unreachable
  const out = new Int16Array(g.w * g.h).fill(-1);
  // a start inside a wall has no field
  if (solid(g, tx, ty)) return out;
  // the waiting line of tiles, a plain array with a read position is the cheapest queue
  const q: number[] = [ty * g.w + tx];
  out[q[0]] = 0;
  for (let i = 0; i < q.length; i++) {
    // the tile being looked at
    const c = q[i];
    const cx = c % g.w;
    const cy = (c - cx) / g.w;
    // the four neighbours
    for (let k = 0; k < 4; k++) {
      const nx = cx + (k === 1 ? 1 : k === 3 ? -1 : 0);
      const ny = cy + (k === 2 ? 1 : k === 0 ? -1 : 0);
      // skip walls and tiles already reached
      if (solid(g, nx, ny) || out[ny * g.w + nx] !== -1) continue;
      out[ny * g.w + nx] = out[c] + 1;
      q.push(ny * g.w + nx);
    }
  }
  return out;
}

// true when a square of half size HALF centred on x y touches a wall
function blocked(g: Grid, x: number, y: number): boolean {
  // the tile columns and rows the square covers
  const x0 = tileOf(x - HALF);
  const x1 = tileOf(x + HALF - 1);
  const y0 = tileOf(y - HALF);
  const y1 = tileOf(y + HALF - 1);
  // any wall tile among them blocks it
  return (
    solid(g, x0, y0) || solid(g, x1, y0) || solid(g, x0, y1) || solid(g, x1, y1)
  );
}

// moves the player one axis at a time, slides along walls, and nudges toward the corridor middle at corners
function slide(g: Grid, s: Sim, dx: number, dy: number): void {
  // sideways first
  if (dx) {
    // where the move would end
    const nx = s.x + dx;
    if (!blocked(g, nx, s.y)) s.x = nx;
    else {
      // blocked, if the middle of this row is free the player is just off line, nudge toward it
      const cy = mid(tileOf(s.y));
      if (s.y !== cy && !blocked(g, nx, cy))
        s.y += Math.sign(cy - s.y) * Math.min(Math.abs(dx), Math.abs(cy - s.y));
      else {
        // snap flat against the wall
        s.x =
          dx > 0
            ? tileOf(s.x + HALF + dx) * TILE - HALF
            : (tileOf(s.x - HALF + dx) + 1) * TILE + HALF;
      }
    }
  }
  // then up and down
  if (dy) {
    const ny = s.y + dy;
    if (!blocked(g, s.x, ny)) s.y = ny;
    else {
      const cx = mid(tileOf(s.x));
      if (s.x !== cx && !blocked(g, cx, ny))
        s.x += Math.sign(cx - s.x) * Math.min(Math.abs(dy), Math.abs(cx - s.x));
      else
        s.y =
          dy > 0
            ? tileOf(s.y + HALF + dy) * TILE - HALF
            : (tileOf(s.y - HALF + dy) + 1) * TILE + HALF;
    }
  }
}

// true when nothing solid sits on the straight line between two points
function seen(
  g: Grid,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): boolean {
  // how many small steps to take along the line
  const steps = Math.max(
    1,
    Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) / 20),
  );
  for (let i = 1; i < steps; i++) {
    // the point on the line, kept as a whole number
    const x = x0 + Math.trunc(((x1 - x0) * i) / steps);
    const y = y0 + Math.trunc(((y1 - y0) * i) / steps);
    if (solid(g, tileOf(x), tileOf(y))) return false;
  }
  return true;
}

// true when the player is touching a body at bx by
const touching = (s: Sim, bx: number, by: number) =>
  Math.abs(s.x - bx) < TOUCH && Math.abs(s.y - by) < TOUCH;

// ---------- building the worlds ----------

// counts floor tiles and checks that all of them can be reached from one tile
function connected(g: Grid, tx: number, ty: number): boolean {
  // distances from the tile
  const f = fieldFrom(g, tx, ty);
  // every floor tile needs a distance
  for (let i = 0; i < f.length; i++)
    if (g.wall[i] === 0 && f[i] === -1) return false;
  return true;
}

// builds a city block for Watchman Run, streets every fourth line and buildings in between
function buildCity(
  seed: number,
  rng: () => number,
): {
  g: Grid;
  sx: number;
  sy: number;
  ex: number;
  ey: number;
  blocks: number[][];
} {
  // an empty grid
  const g: Grid = {
    w: CITY_W,
    h: CITY_H,
    wall: new Uint8Array(CITY_W * CITY_H),
  };
  // the buildings that stayed full, remembered as block coordinates
  const blocks: number[][] = [];
  // fill each block
  for (let by = 0; by < (CITY_H - 1) / 4; by++) {
    for (let bx = 0; bx < (CITY_W - 1) / 4; bx++) {
      // top left tile of this block
      const x0 = 1 + bx * 4;
      const y0 = 1 + by * 4;
      // one roll decides what stands here
      const r = rng();
      // how many tiles wide and tall the wall is, and where it starts inside the block
      let w = 3;
      let h = 3;
      let ox = 0;
      let oy = 0;
      if (r >= 0.74 && r < 0.88) {
        // a thin bar, sideways or upright
        if (rng() < 0.5) {
          h = 1;
          oy = Math.floor(rng() * 3);
        } else {
          w = 1;
          ox = Math.floor(rng() * 3);
        }
      } else if (r >= 0.88) {
        // an open yard
        w = 0;
        h = 0;
      }
      // raise the walls
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++)
          g.wall[(y0 + oy + y) * CITY_W + x0 + ox + x] = 1;
      // only full buildings leave a clean loop of street around them
      if (w === 3 && h === 3) blocks.push([bx, by]);
    }
  }
  // the start and the opposite exit, in two far corners
  const corner = Math.floor(rng() * 4);
  const sx = corner % 2 ? CITY_W - 1 : 0;
  const sy = corner > 1 ? CITY_H - 1 : 0;
  const ex = CITY_W - 1 - sx;
  const ey = CITY_H - 1 - sy;
  // a few lone crates in the streets, each one is dropped again when it would cut the city in two
  for (let n = 0; n < 20; n++) {
    // a random street tile that is not a crossing
    const x = Math.floor(rng() * CITY_W);
    const y = Math.floor(rng() * CITY_H);
    if ((x % 4 === 0) === (y % 4 === 0)) continue;
    // keep the corners clear
    if (
      Math.abs(x - sx) + Math.abs(y - sy) < 4 ||
      Math.abs(x - ex) + Math.abs(y - ey) < 4
    )
      continue;
    g.wall[y * CITY_W + x] = 1;
    if (!connected(g, sx, sy)) g.wall[y * CITY_W + x] = 0;
  }
  // seed is only used by callers that want to remember it
  void seed;
  return { g, sx, sy, ex, ey, blocks };
}

// builds a maze for Getaway Run, rooms at odd tiles joined by a random walk, then a few walls knocked out so there are loops
function buildMaze(rng: () => number): {
  g: Grid;
  sx: number;
  sy: number;
  ex: number;
  ey: number;
} {
  // everything starts as wall
  const g: Grid = {
    w: MAZE_W,
    h: MAZE_H,
    wall: new Uint8Array(MAZE_W * MAZE_H).fill(1),
  };
  // open one tile
  const open = (x: number, y: number) => (g.wall[y * MAZE_W + x] = 0);
  // the walk starts from the middle room and keeps a stack to step back on
  const stack: number[][] = [
    [
      1 + 2 * Math.floor(rng() * ((MAZE_W - 1) / 2)),
      1 + 2 * Math.floor(rng() * ((MAZE_H - 1) / 2)),
    ],
  ];
  open(stack[0][0], stack[0][1]);
  while (stack.length) {
    // the room we stand in
    const [x, y] = stack[stack.length - 1];
    // rooms two tiles away that are still closed
    const next: number[][] = [];
    for (const [dx, dy] of [
      [0, -2],
      [2, 0],
      [0, 2],
      [-2, 0],
    ]) {
      const nx = x + dx;
      const ny = y + dy;
      if (
        nx > 0 &&
        ny > 0 &&
        nx < MAZE_W - 1 &&
        ny < MAZE_H - 1 &&
        g.wall[ny * MAZE_W + nx] === 1
      )
        next.push([nx, ny, dx / 2, dy / 2]);
    }
    // dead end, step back
    if (!next.length) {
      stack.pop();
      continue;
    }
    // pick one, open the wall between and the new room
    const pick = next[Math.floor(rng() * next.length)];
    open(x + pick[2], y + pick[3]);
    open(pick[0], pick[1]);
    stack.push([pick[0], pick[1]]);
  }
  // knock some walls out so a chaser can be dodged around a loop
  for (let y = 1; y < MAZE_H - 1; y++) {
    for (let x = 1; x < MAZE_W - 1; x++) {
      // only the wall tiles that sit between two rooms
      if (g.wall[y * MAZE_W + x] === 0 || x % 2 === y % 2) continue;
      if (rng() < 0.06) open(x, y);
    }
  }
  // a few open squares in the middle of the maze, room to run circles around a chaser
  for (let n = 0; n < 22; n++) {
    // the top left room of a square that covers four rooms and the gaps between them
    const x0 = 3 + 2 * Math.floor(rng() * ((MAZE_W - 7) / 2));
    const y0 = 3 + 2 * Math.floor(rng() * ((MAZE_H - 7) / 2));
    for (let y = y0; y < y0 + 3; y++)
      for (let x = x0; x < x0 + 3; x++) open(x, y);
  }
  // the player starts in a random room on the left edge
  const sy = 1 + 2 * Math.floor(rng() * ((MAZE_H - 1) / 2));
  // the exit is the room on the right edge that takes the longest walk to reach
  const walk = fieldFrom(g, 1, sy);
  let ey = 1;
  for (let y = 1; y < MAZE_H - 1; y += 2)
    if (walk[y * MAZE_W + MAZE_W - 2] > walk[ey * MAZE_W + MAZE_W - 2]) ey = y;
  return { g, sx: 1, sy, ex: MAZE_W - 2, ey };
}

// picks a random tile from a list, or null when the list is empty
const draw = (rng: () => number, list: number[]): number | null =>
  list.length ? list[Math.floor(rng() * list.length)] : null;

// makes a new round for a seed
export function newSim(mode: ChaseMode, seed: number): Sim {
  // seeded numbers
  const rng = makeRng(seed);
  // the world
  const city = mode === "moderate" ? buildCity(seed, rng) : null;
  const maze = mode === "hard" ? buildMaze(rng) : null;
  const base = (city ?? maze)!;
  const g = base.g;
  // the round itself
  const s: Sim = {
    mode,
    g,
    tick: 0,
    max: mode === "moderate" ? CITY_TICKS : MAZE_TICKS,
    x: mid(base.sx),
    y: mid(base.sy),
    hp: 2,
    hurt: 0,
    state: "run",
    why: "",
    chasers: [],
    bullets: [],
    watcher: null,
    spots: [],
    ex: base.ex,
    ey: base.ey,
    field: fieldFrom(g, base.sx, base.sy),
    ptile: base.sy * g.w + base.sx,
    rng,
    seed,
  };
  // distances from the start and from the exit, used to place things fairly
  const fromStart = s.field;
  const fromExit = fieldFrom(g, base.ex, base.ey);
  // every floor tile as a number
  const floor: number[] = [];
  for (let i = 0; i < g.wall.length; i++) if (g.wall[i] === 0) floor.push(i);

  if (mode === "moderate" && city) {
    // three paint spots, far from the start, far from the exit and far from each other
    const fields: Int16Array[] = [];
    for (let tries = 0; tries < 600 && s.spots.length < 3; tries++) {
      const t = floor[Math.floor(rng() * floor.length)];
      // far enough from the start and the exit
      if (fromStart[t] < 16 || fromExit[t] < 14) continue;
      // far enough from the spots picked already
      if (fields.some((f) => f[t] < 18)) continue;
      const tx = t % g.w;
      const ty = (t - tx) / g.w;
      s.spots.push({ tx, ty, p: 0 });
      fields.push(fieldFrom(g, tx, ty));
    }
    // one chaser, about twenty tiles of street from the start, standing still for a moment
    const far = floor.filter((t) => fromStart[t] >= 30 && fromStart[t] <= 40);
    const c = draw(rng, far) ?? floor[floor.length - 1];
    const cx = c % g.w;
    const cy = (c - cx) / g.w;
    s.chasers.push({
      x: mid(cx),
      y: mid(cy),
      nx: cx,
      ny: cy,
      gun: 0,
      on: true,
      wait: CHASER_WAIT,
      cool: 0,
    });
    // the watcher walks around a full building, the loop must be clear and not too close to the start
    const rings: number[][][] = [];
    for (const [bx, by] of city.blocks) {
      // the street tiles around the building, clockwise
      const x0 = bx * 4;
      const y0 = by * 4;
      const ring: number[][] = [];
      for (let x = x0; x < x0 + 4; x++) ring.push([x, y0]);
      for (let y = y0; y < y0 + 4; y++) ring.push([x0 + 4, y]);
      for (let x = x0 + 4; x > x0; x--) ring.push([x, y0 + 4]);
      for (let y = y0 + 4; y > y0; y--) ring.push([x0, y]);
      // all tiles must be floor and the loop must keep away from the start
      if (
        ring.every(([x, y]) => !solid(g, x, y) && fromStart[y * g.w + x] >= 8)
      )
        rings.push(ring);
    }
    // a random loop, or no watcher when the map has none
    const ring = rings.length ? rings[Math.floor(rng() * rings.length)] : null;
    if (ring)
      s.watcher = {
        x: mid(ring[0][0]),
        y: mid(ring[0][1]),
        fx: 1,
        fy: 0,
        path: ring,
        at: 1,
      };
  } else {
    // the five chasers, the first two appear at tick zero behind the player
    const onPath = (t: number) =>
      fromStart[t] + fromExit[t] === fromStart[mid2(g, base.ex, base.ey)];
    const behind = (lo: number, hi: number) =>
      floor.filter(
        (t) => fromStart[t] >= lo && fromStart[t] <= hi && !onPath(t),
      );
    // which of the third and fourth chaser has the slow gun
    const slow = 2 + Math.floor(rng() * 2);
    for (let i = 0; i < 5; i++)
      s.chasers.push({
        x: 0,
        y: 0,
        nx: 0,
        ny: 0,
        gun: i === slow ? 1 : i === 4 ? 2 : 0,
        on: false,
        wait: 0,
        cool: 0,
      });
    // place the first two now
    placeAt(s, 0, draw(rng, behind(10, 14)) ?? draw(rng, floor)!);
    placeAt(s, 1, draw(rng, behind(14, 22)) ?? draw(rng, floor)!);
  }
  return s;
}

// the tile number of a tile position
const mid2 = (g: Grid, tx: number, ty: number) => ty * g.w + tx;

// puts a chaser on a tile and switches it on
function placeAt(s: Sim, i: number, tile: number): void {
  // the tile position
  const tx = tile % s.g.w;
  const ty = (tile - tx) / s.g.w;
  const c = s.chasers[i];
  c.x = mid(tx);
  c.y = mid(ty);
  c.nx = tx;
  c.ny = ty;
  c.on = true;
  // a gun waits a moment before the first shot
  c.cool = c.gun ? 40 : 0;
}

// ---------- one tick ----------

// moves one chaser along the way to the player
function walk(s: Sim, c: Chaser): void {
  // the tile it stands in
  const tx = tileOf(c.x);
  const ty = tileOf(c.y);
  // same tile as the player, run straight at him
  if (tx === tileOf(s.x) && ty === tileOf(s.y)) {
    c.x += Math.sign(s.x - c.x) * Math.min(CHASER_SPEED, Math.abs(s.x - c.x));
    c.y += Math.sign(s.y - c.y) * Math.min(CHASER_SPEED, Math.abs(s.y - c.y));
    // forget the old target so it re centres when the player leaves
    c.nx = tx;
    c.ny = ty;
    return;
  }
  // speed left to spend this tick
  let left = CHASER_SPEED;
  // at most a few legs per tick, a corner can end one leg and start the next
  for (let leg = 0; leg < 3 && left > 0; leg++) {
    // where it is heading
    const gx = mid(c.nx);
    const gy = mid(c.ny);
    if (c.x === gx && c.y === gy) {
      // arrived, choose the neighbour that is closer to the player
      const here = s.field[c.ny * s.g.w + c.nx];
      let best = -1;
      let bx = c.nx;
      let by = c.ny;
      for (let k = 0; k < 4; k++) {
        const nx = c.nx + (k === 1 ? 1 : k === 3 ? -1 : 0);
        const ny = c.ny + (k === 2 ? 1 : k === 0 ? -1 : 0);
        if (solid(s.g, nx, ny)) continue;
        const d = s.field[ny * s.g.w + nx];
        if (d >= 0 && d < here && (best === -1 || d < best)) {
          best = d;
          bx = nx;
          by = ny;
        }
      }
      // nowhere closer, stay
      if (best === -1) return;
      c.nx = bx;
      c.ny = by;
      continue;
    }
    // step along the longer gap first, so it always walks along one line
    const dx = gx - c.x;
    const dy = gy - c.y;
    if (Math.abs(dx) >= Math.abs(dy)) {
      const m = Math.min(left, Math.abs(dx));
      c.x += Math.sign(dx) * m;
      left -= m;
    } else {
      const m = Math.min(left, Math.abs(dy));
      c.y += Math.sign(dy) * m;
      left -= m;
    }
  }
}

// advances the round by one tick with the direction the player is holding
export function step(s: Sim, dir: number): void {
  // finished rounds stay finished
  if (s.state !== "run") return;
  // the player moves, diagonals use a smaller step on each axis so they are not faster
  const diag = DIR_X[dir] !== 0 && DIR_Y[dir] !== 0;
  const v = diag ? Math.round(PLAYER_SPEED * 0.7) : PLAYER_SPEED;
  slide(s.g, s, DIR_X[dir] * v, DIR_Y[dir] * v);
  // the player may have stepped into a new tile, then the distances need a refresh
  const tile = tileOf(s.y) * s.g.w + tileOf(s.x);
  if (tile !== s.ptile) {
    s.ptile = tile;
    s.field = fieldFrom(s.g, tileOf(s.x), tileOf(s.y));
  }
  // safe time after a bullet runs out
  if (s.hurt > 0) s.hurt--;

  if (s.mode === "moderate") {
    // painting, standing still on a spot fills it
    for (const sp of s.spots) {
      if (
        sp.p < PAINT_TICKS &&
        dir === 0 &&
        Math.abs(s.x - mid(sp.tx)) <= PAINT_R &&
        Math.abs(s.y - mid(sp.ty)) <= PAINT_R
      )
        sp.p++;
    }
    // the watcher walks his loop
    const w = s.watcher;
    if (w) {
      // the tile centre he is walking to
      const gx = mid(w.path[w.at][0]);
      const gy = mid(w.path[w.at][1]);
      // move along the line, his light points the way he walks
      w.fx = Math.sign(gx - w.x);
      w.fy = Math.sign(gy - w.y);
      w.x += w.fx * Math.min(WATCHER_SPEED, Math.abs(gx - w.x));
      w.y += w.fy * Math.min(WATCHER_SPEED, Math.abs(gy - w.y));
      // arrived, aim for the next tile of the loop
      if (w.x === gx && w.y === gy) w.at = (w.at + 1) % w.path.length;
      // the light is a wedge in front of him, wider further out, and walls stop it
      const rx = s.x - w.x;
      const ry = s.y - w.y;
      const along = rx * w.fx + ry * w.fy;
      const side = Math.abs(rx * -w.fy + ry * w.fx);
      if (
        along > 0 &&
        along <= CONE_LEN &&
        side * 8 <= 320 + along * 3 &&
        seen(s.g, w.x, w.y, s.x, s.y)
      ) {
        s.state = "lost";
        s.why = "seen";
      }
    }
  } else {
    // late chasers arrive on their tick
    for (let i = 0; i < 5; i++) {
      if (!s.chasers[i].on && s.tick >= ARRIVE[i]) {
        // tiles that are exactly the gap away along the street, or the closest one if none is
        const want: number[] = [];
        let near = -1;
        let nearD = -1;
        for (let t = 0; t < s.field.length; t++) {
          const d = s.field[t];
          if (d === LATE_GAP) want.push(t);
          else if (d > nearD && d < LATE_GAP) {
            nearD = d;
            near = t;
          }
        }
        placeAt(s, i, draw(s.rng, want) ?? near);
      }
    }
    // bullets fly, a wall or the player ends them
    const live: Bullet[] = [];
    for (const b of s.bullets) {
      b.x += b.vx;
      b.y += b.vy;
      if (solid(s.g, tileOf(b.x), tileOf(b.y))) continue;
      if (Math.abs(b.x - s.x) < HALF + 8 && Math.abs(b.y - s.y) < HALF + 8) {
        // a hit counts only when the player is not in the safe time
        if (s.hurt === 0) {
          s.hp--;
          s.hurt = HURT_TICKS;
          if (s.hp <= 0) {
            s.state = "lost";
            s.why = "shot";
          }
        }
        continue;
      }
      live.push(b);
    }
    s.bullets = live;
  }

  // the chasers
  for (const c of s.chasers) {
    if (!c.on) continue;
    // a waiting chaser stands still
    if (c.wait > 0) {
      c.wait--;
      continue;
    }
    walk(s, c);
    // a gun fires when it can see the player
    if (c.gun && s.mode === "hard") {
      if (c.cool > 0) c.cool--;
      else {
        const dx = s.x - c.x;
        const dy = s.y - c.y;
        const m = Math.max(Math.abs(dx), Math.abs(dy));
        // in range and in the open
        if (m > 0 && m <= FIRE_RANGE && seen(s.g, c.x, c.y, s.x, s.y)) {
          const sp = BULLET_SPEED[c.gun];
          s.bullets.push({
            x: c.x,
            y: c.y,
            vx: Math.trunc((dx * sp) / m),
            vy: Math.trunc((dy * sp) / m),
            gun: c.gun,
          });
          c.cool = FIRE_EVERY[c.gun];
        }
      }
    }
    // touching any chaser ends the round
    if (s.state === "run" && touching(s, c.x, c.y)) {
      s.state = "lost";
      s.why = "caught";
    }
  }

  // the exit
  if (
    s.state === "run" &&
    Math.abs(s.x - mid(s.ex)) <= TOUCH &&
    Math.abs(s.y - mid(s.ey)) <= TOUCH &&
    s.spots.every((p) => p.p >= PAINT_TICKS)
  ) {
    s.state = "won";
  }
  // one more tick is done
  s.tick++;
  // the clock
  if (s.state === "run" && s.tick >= s.max) {
    s.state = "lost";
    s.why = "time";
  }
}

// ---------- the server check ----------

// a record is a list of [tick, direction] changes, this plays it and returns how it ended, null when the record is not even shaped right
export function replay(
  mode: ChaseMode,
  seed: number,
  data: unknown,
): { won: boolean; tick: number } | null {
  // a list of moderate size
  if (!Array.isArray(data) || data.length > MAX_INPUTS) return null;
  // check every entry before running anything
  let last = -MIN_GAP;
  for (const e of data) {
    // two whole numbers, a tick and a direction from 0 to 8
    if (
      !Array.isArray(e) ||
      e.length !== 2 ||
      !Number.isInteger(e[0]) ||
      !Number.isInteger(e[1])
    )
      return null;
    if (e[1] < 0 || e[1] > 8 || e[0] < 0) return null;
    // changes come in order and not faster than a thumb can
    if (e[0] - last < MIN_GAP) return null;
    last = e[0];
  }
  // run it
  const s = newSim(mode, seed);
  let dir = 0;
  let i = 0;
  while (s.state === "run") {
    // apply every change that is due
    while (i < data.length && data[i][0] <= s.tick) dir = data[i++][1];
    step(s, dir);
  }
  return { won: s.state === "won", tick: s.tick };
}
