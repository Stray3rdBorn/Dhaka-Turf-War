// the live fight, a best of three between two fighters, the browsers and the match room run this same code step by step

// one step lasts 20 milliseconds, 50 steps a second
export const TICK_MS = 20;
// the stage is 1000 units wide, the screen only scales it
export const STAGE = 1000;
// life of a fighter at the start of every round
export const HP = 1000;
// steps in a round, 30 seconds
export const ROUND_TICKS = 1500;
// steps of the "round n" intro and of the pause after a knockout
export const INTRO_TICKS = 90;
export const KO_TICKS = 100;
// rounds in a fight
export const ROUNDS = 3;
// wins needed to take the fight
export const WINS = 2;

// button bits of one input state
export const LEFT = 1;
export const RIGHT = 2;
export const PUNCH = 4;
export const KICK = 8;
export const BLOCK = 16;
export const DODGE = 32;
// every bit that exists, anything else in a message is refused
export const ALL_BITS = 63;

// the rules of a fight, the daily twist changes some of them, damage is in percent
export type Rules = {
  walk: number;
  dmg: number;
  punch: boolean;
  kick: boolean;
  dodge: boolean;
};
// the normal rules
export const STANDARD: Rules = {
  walk: 6,
  dmg: 100,
  punch: true,
  kick: true,
  dodge: true,
};

// one twist per day, the day number picks one
export const TWISTS: { id: string; rules: Rules }[] = [
  { id: "glass", rules: { ...STANDARD, dmg: 200 } },
  { id: "sprint", rules: { ...STANDARD, walk: 12 } },
  { id: "legday", rules: { ...STANDARD, punch: false } },
  { id: "fistday", rules: { ...STANDARD, kick: false } },
  { id: "noescape", rules: { ...STANDARD, dodge: false } },
  { id: "feather", rules: { ...STANDARD, dmg: 50 } },
  { id: "rush", rules: { ...STANDARD, walk: 9, dmg: 150 } },
];
// the twist of a day, the day is counted in whole days since 1970 in Dhaka time
export const twistOf = (day: number) =>
  TWISTS[((day % TWISTS.length) + TWISTS.length) % TWISTS.length];

// the moves, startup then active then recovery steps, damage before the rules, reach in stage units and how far the hit pushes
const MOVES = {
  punch: {
    start: 3,
    active: 2,
    rec: 6,
    dmg: 70,
    reach: 105,
    push: 14,
    stun: 10,
  },
  kick: {
    start: 7,
    active: 2,
    rec: 11,
    dmg: 120,
    reach: 135,
    push: 30,
    stun: 14,
  },
} as const;
// the dodge, invincible steps, steps in total and the distance it slides
const DODGE_MOVE = { start: 1, safe: 8, total: 20, slide: 9 };
// a block needs two steps to come up and takes this share of a punch
const GUARD_UP = 2;
const BLOCKED_PCT = 20;
// a broken guard leaves the blocker helpless this long
const BREAK_STUN = 16;
// the attacker of a blocked punch is stuck a little longer
const BLOCKED_LAG = 5;
// the closest two fighters can stand
const MIN_SEP = 70;
// the walls
const WALL = 40;

// what a fighter is doing
export type Act = "idle" | "punch" | "kick" | "block" | "dodge" | "hit" | "ko";

// one fighter
export type Fighter = {
  // place on the stage
  x: number;
  // life left
  hp: number;
  // current action and the steps spent in it
  act: Act;
  t: number;
  // buttons of the step before, an attack needs a fresh press
  prev: number;
  // true once the current attack has landed so it cannot hit twice
  landed: boolean;
  // steps left in a stun
  stun: number;
  // which way the fighter looks, 1 right, -1 left
  face: 1 | -1;
};

// the whole fight
export type Fight = {
  rules: Rules;
  tick: number;
  // intro, fight, ko, over
  phase: "intro" | "fight" | "ko" | "over";
  // steps spent in the phase
  clock: number;
  // index of the round, 0 to 2
  round: number;
  f: [Fighter, Fighter];
  // rounds won by each fighter
  wins: [number, number];
  // winner of every finished round, 0 or 1, or -1 for a draw, with the life the winner had left
  log: { winner: -1 | 0 | 1; hp: [number, number] }[];
  // the winner of the fight once it is over, -1 for a draw
  winner: -1 | 0 | 1;
  // things that happened in the last step, for sound and effects
  ev: string[];
};

// a fighter standing at the start of a round
const fresh = (x: number, face: 1 | -1): Fighter => ({
  x,
  hp: HP,
  act: "idle",
  t: 0,
  prev: 0,
  landed: false,
  stun: 0,
  face,
});

// the start of a fight
export function newFight(rules: Rules = STANDARD): Fight {
  return {
    rules,
    tick: 0,
    phase: "intro",
    clock: 0,
    round: 0,
    f: [fresh(330, 1), fresh(670, -1)],
    wins: [0, 0],
    log: [],
    winner: -1,
    ev: [],
  };
}

// true when a fighter may start something new
const free = (a: Fighter) =>
  a.stun === 0 && (a.act === "idle" || a.act === "block");

// moves a fighter one step along the stage
function walk(a: Fighter, dir: number, speed: number) {
  a.x = Math.min(STAGE - WALL, Math.max(WALL, a.x + dir * speed));
}

// the attack a fighter is in the active frames of, or null
function strike(a: Fighter): keyof typeof MOVES | null {
  if (a.act !== "punch" && a.act !== "kick") return null;
  const m = MOVES[a.act];
  return a.t >= m.start && a.t < m.start + m.active && !a.landed ? a.act : null;
}

// moves the fight forward one step, m0 and m1 are the buttons of the two fighters
export function step(g: Fight, m0: number, m1: number): void {
  // nothing is left to do once the fight is over
  g.ev = [];
  if (g.phase === "over") return;
  g.tick++;
  g.clock++;
  const [a, b] = g.f;
  // the intro and the knockout pause only count steps
  if (g.phase === "intro") {
    a.prev = m0;
    b.prev = m1;
    if (g.clock >= INTRO_TICKS) {
      g.phase = "fight";
      g.clock = 0;
      g.ev.push("fight");
    }
    return;
  }
  if (g.phase === "ko") {
    // the loser keeps falling, nothing else happens
    for (const p of g.f) if (p.act === "ko") p.t++;
    if (g.clock >= KO_TICKS) next(g);
    return;
  }
  // ---- the fight phase ----
  const r = g.rules;
  const masks = [m0, m1];
  g.f.forEach((p, i) => {
    const m = masks[i];
    const foe = g.f[1 - i];
    // always look at the opponent
    p.face = foe.x >= p.x ? 1 : -1;
    // timers of the action in progress
    if (p.stun > 0) {
      p.stun--;
      if (p.stun === 0 && p.act === "hit") p.act = "idle";
    } else if (p.act === "punch" || p.act === "kick") {
      p.t++;
      const mv = MOVES[p.act];
      if (p.t >= mv.start + mv.active + mv.rec) {
        p.act = "idle";
        p.t = 0;
      }
    } else if (p.act === "dodge") {
      p.t++;
      // slides away from the opponent while it lasts
      if (p.t <= DODGE_MOVE.safe) walk(p, -p.face, DODGE_MOVE.slide);
      if (p.t >= DODGE_MOVE.total) {
        p.act = "idle";
        p.t = 0;
      }
    }
    // free fighters may begin something new
    if (free(p)) {
      const press = m & ~p.prev;
      if (r.dodge && press & DODGE) {
        p.act = "dodge";
        p.t = 0;
      } else if (r.kick && press & KICK) {
        p.act = "kick";
        p.t = 0;
        p.landed = false;
      } else if (r.punch && press & PUNCH) {
        p.act = "punch";
        p.t = 0;
        p.landed = false;
      } else if (m & BLOCK) {
        // holding the button raises the guard, the guard counts its steps
        if (p.act !== "block") {
          p.act = "block";
          p.t = 0;
        } else p.t++;
        return;
      } else {
        // walking, and a lowered guard goes back to idle
        if (p.act === "block") {
          p.act = "idle";
          p.t = 0;
        }
        const dir = (m & RIGHT ? 1 : 0) - (m & LEFT ? 1 : 0);
        if (dir) walk(p, dir, r.walk);
      }
    }
  });
  // the fighters cannot walk through each other
  const gap = b.x - a.x;
  if (Math.abs(gap) < MIN_SEP) {
    const mid = Math.floor((a.x + b.x) / 2);
    const left = gap >= 0 ? a : b;
    const right = gap >= 0 ? b : a;
    left.x = Math.max(WALL, mid - MIN_SEP / 2);
    right.x = Math.min(STAGE - WALL, left.x + MIN_SEP);
    left.x = right.x - MIN_SEP;
  }
  // hits are worked out for both sides from the same picture, so the order never matters
  const hitOn: (null | {
    move: keyof typeof MOVES;
    mode: "hit" | "blocked" | "broken";
  })[] = [null, null];
  g.f.forEach((p, i) => {
    const move = strike(p);
    if (!move) return;
    const foe = g.f[1 - i];
    // out of reach
    if (Math.abs(foe.x - p.x) > MOVES[move].reach) return;
    // a dodge in its safe steps takes no hit at all
    if (foe.act === "dodge" && foe.t <= DODGE_MOVE.safe) {
      g.ev.push("whiff");
      return;
    }
    // a raised guard stops a punch almost completely and breaks under a kick
    if (foe.act === "block" && foe.t >= GUARD_UP)
      hitOn[1 - i] = { move, mode: move === "kick" ? "broken" : "blocked" };
    else hitOn[1 - i] = { move, mode: "hit" };
    p.landed = true;
  });
  hitOn.forEach((h, i) => {
    if (!h) return;
    const target = g.f[i];
    const attacker = g.f[1 - i];
    const mv = MOVES[h.move];
    // damage in whole points, scaled by the rules and the guard
    let dmg = Math.floor((mv.dmg * r.dmg) / 100);
    if (h.mode === "blocked") dmg = Math.floor((dmg * BLOCKED_PCT) / 100);
    target.hp = Math.max(0, target.hp - dmg);
    // the push sends the target away from the attacker
    walk(target, attacker.face, h.mode === "blocked" ? mv.push / 2 : mv.push);
    if (h.mode === "blocked") {
      // the guard holds and the attacker is stuck for a moment
      attacker.stun = BLOCKED_LAG;
      g.ev.push("block");
    } else {
      // the target is knocked out of whatever it was doing
      target.act = "hit";
      target.t = 0;
      target.stun = h.mode === "broken" ? BREAK_STUN : mv.stun;
      g.ev.push(h.mode === "broken" ? "break" : "hit");
    }
  });
  // remember the buttons for the next step
  a.prev = m0;
  b.prev = m1;
  // a round ends when a fighter has no life left or the clock runs out
  if (a.hp === 0 || b.hp === 0 || g.clock >= ROUND_TICKS) endRound(g);
}

// closes the round and starts the pause
function endRound(g: Fight) {
  const [a, b] = g.f;
  // the one with more life wins the round, equal life is a draw
  const winner: -1 | 0 | 1 = a.hp > b.hp ? 0 : b.hp > a.hp ? 1 : -1;
  if (winner === 0) g.wins[0]++;
  else if (winner === 1) g.wins[1]++;
  g.log.push({ winner, hp: [a.hp, b.hp] });
  // a fighter with no life falls
  for (const p of g.f)
    if (p.hp === 0) ((p.act = "ko"), (p.t = 0), (p.stun = 0));
  g.phase = "ko";
  g.clock = 0;
  g.ev.push("ko");
}

// after the pause either the next round starts or the fight ends
function next(g: Fight) {
  g.round++;
  if (g.wins[0] >= WINS || g.wins[1] >= WINS || g.round >= ROUNDS) {
    g.phase = "over";
    g.winner = g.wins[0] > g.wins[1] ? 0 : g.wins[1] > g.wins[0] ? 1 : -1;
    g.ev.push("over");
    return;
  }
  g.f = [fresh(330, 1), fresh(670, -1)];
  g.phase = "intro";
  g.clock = 0;
  g.ev.push("round");
}

// the life left of the winner in percent of a full bar, 0 for a draw
export function winnerHpPct(g: Fight): number {
  if (g.winner < 0) return 0;
  // best of the rounds this fighter won
  const best = g.log
    .filter((r) => r.winner === g.winner)
    .reduce((m, r) => Math.max(m, r.hp[g.winner as 0 | 1]), 0);
  return Math.round((best / HP) * 100);
}

// one change of buttons, seat, tick, buttons
export type Change = [0 | 1, number, number];

// plays a whole recorded fight and returns it, null when the record is not valid, used for replays
export function replay(
  rules: Rules,
  log: unknown,
  maxTicks = 20_000,
): Fight | null {
  if (!Array.isArray(log) || log.length > 4000) return null;
  // per seat queues of changes
  const q: [number, number][][] = [[], []];
  let last = [-1, -1];
  for (const c of log) {
    if (!Array.isArray(c) || c.length !== 3) return null;
    const [s, t, m] = c;
    if (
      (s !== 0 && s !== 1) ||
      !Number.isInteger(t) ||
      !Number.isInteger(m) ||
      t <= last[s] ||
      t > maxTicks ||
      m < 0 ||
      m > ALL_BITS
    )
      return null;
    last[s] = t;
    q[s].push([t, m]);
  }
  const g = newFight(rules);
  const cur = [0, 0];
  const at = [0, 0];
  while (g.phase !== "over" && g.tick < maxTicks) {
    const t = g.tick + 1;
    for (const s of [0, 1])
      while (at[s] < q[s].length && q[s][at[s]][0] <= t)
        cur[s] = q[s][at[s]++][1];
    step(g, cur[0], cur[1]);
  }
  return g.phase === "over" ? g : null;
}

// a recorded fight played one step at a time, for the replay page
export function tape(rules: Rules, log: [number, number, number][]) {
  // per seat queues of changes
  const q: [number, number][][] = [[], []];
  for (const [s, t, m] of log) q[s === 1 ? 1 : 0].push([t, m]);
  const g = newFight(rules);
  const cur = [0, 0];
  return {
    g,
    // moves one step, false when the fight is over
    next(): boolean {
      if (g.phase === "over") return false;
      const t = g.tick + 1;
      for (const s of [0, 1])
        while (q[s].length && q[s][0][0] <= t) cur[s] = q[s].shift()![1];
      step(g, cur[0], cur[1]);
      return true;
    },
  };
}
