// the live fight, a best of three between two fighters, the browsers and the match room run this same code step by step

// the numbers of every fighter
import { SPECS, type Move, type Spec } from "./fighters";

// one step lasts 20 milliseconds, 50 steps a second
export const TICK_MS = 20;
// the stage is 1000 units wide, the screen only scales it
export const STAGE = 1000;
// life of a fighter at the start of every round
export const HP = 1000;
// steps in a round, 30 seconds
export const ROUND_TICKS = 1500;
// steps of the round intro and of the pause after a knockout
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
export const UNIQUE = 64;
// every bit that exists, anything else in a message is refused
export const ALL_BITS = 127;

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

// a block needs two steps to come up
const GUARD_UP = 2;
// a broken guard leaves the blocker helpless this long
const BREAK_STUN = 16;
// the attacker of a blocked hit is stuck a little longer
const BLOCKED_LAG = 5;
// the closest two fighters can stand
const MIN_SEP = 70;
// the walls
const WALL = 40;
// below this life the low life perks wake up
const LOW_HP = 300;
// life the hard shell perk takes off every hit
const SHELL = 5;
// chance in percent that a hit on the swaying fighter glances off
const SWAY_PCT = 20;
// steps a slowed fighter stays slow and steps before the slowing can happen again
const SLOW_TICKS = 100;
const BOOK_COOL = 400;
// steps a fighter who blocked a feint cannot raise a guard
const NO_BLOCK_TICKS = 45;
// steps the counter after a feint stays ready
const AMP_TICKS = 60;
// impenetrable blocks the gear perk gives at the start of a round
const GEAR_CHARGES = 2;

// what a fighter is doing
export type Act =
  | "idle"
  | "punch"
  | "kick"
  | "unique"
  | "block"
  | "dodge"
  | "hit"
  | "ko";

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
  // which hits of the current attack already landed, one bit per hit
  landed: number;
  // steps left in a stun
  stun: number;
  // which way the fighter looks, 1 right, -1 left
  face: 1 | -1;
  // steps until the unique move can be used again
  ucool: number;
  // steps left of being slowed
  slow: number;
  // steps left of not being able to block
  noBlock: number;
  // steps left of a ready counter, the next hit does double
  amp: number;
  // steps until the book smart perk can slow someone again
  bookCool: number;
  // impenetrable blocks left
  gear: number;
};

// the whole fight
export type Fight = {
  rules: Rules;
  // which fighter each seat plays, numbers from the roster
  pick: [number, number];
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
const fresh = (x: number, face: 1 | -1, sp: Spec): Fighter => ({
  x,
  hp: HP,
  act: "idle",
  t: 0,
  prev: 0,
  landed: 0,
  stun: 0,
  face,
  ucool: 0,
  slow: 0,
  noBlock: 0,
  amp: 0,
  bookCool: 0,
  gear: sp.perk === "gear" ? GEAR_CHARGES : 0,
});

// the start of a fight, the picks must be two different roster numbers
export function newFight(rules: Rules, picks: [number, number]): Fight {
  return {
    rules,
    pick: picks,
    tick: 0,
    phase: "intro",
    clock: 0,
    round: 0,
    f: [fresh(330, 1, SPECS[picks[0]]), fresh(670, -1, SPECS[picks[1]])],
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

// the move a fighter is in the middle of, null for anything that is not a move
function moveOf(a: Fighter, sp: Spec): Move | null {
  if (a.act === "punch") return sp.punch;
  if (a.act === "kick") return sp.kick;
  if (a.act === "unique") return sp.unique;
  return null;
}

// steps a move takes from start to finish, a slowed fighter recovers half again as slowly
const duration = (m: Move, slowed: boolean) =>
  m.start + (m.again ?? 0) + m.active + Math.ceil(m.rec * (slowed ? 1.5 : 1));

// the number of the hit a move can land right now, or -1 when none is live
function liveHit(a: Fighter, m: Move): number {
  // a double hit has a second window after the first
  for (let k = 0; k < (m.again ? 2 : 1); k++) {
    const from = m.start + k * (m.again ?? 0);
    if (a.t >= from && a.t < from + m.active && !(a.landed & (1 << k)))
      return k;
  }
  return -1;
}

// true while a fighter cannot be hit because of a dodge or a hop
function untouchable(a: Fighter, sp: Spec): boolean {
  if (a.act === "dodge") return a.t <= sp.dodge.safe;
  if (a.act === "unique" && sp.unique.kind === "hop")
    return a.t <= sp.unique.active;
  return false;
}

// the same roll on every screen and on the server, it only depends on the step and the seat
const glance = (tick: number, seat: number) =>
  (Math.imul(tick * 2 + seat + 1, 2654435761) >>> 0) % 100 < SWAY_PCT;

// what a hit did to its target
type Hit = {
  move: Move;
  mode: "hit" | "blocked" | "broken" | "gear";
};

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
    const sp = SPECS[g.pick[i]];
    // always look at the opponent
    p.face = foe.x >= p.x ? 1 : -1;
    // the timers of effects and cooldowns run down
    if (p.ucool > 0) p.ucool--;
    if (p.slow > 0) p.slow--;
    if (p.noBlock > 0) p.noBlock--;
    if (p.amp > 0) p.amp--;
    if (p.bookCool > 0) p.bookCool--;
    // the direction held on the pad
    const held = (m & RIGHT ? 1 : 0) - (m & LEFT ? 1 : 0);
    // an escape goes away from the foe, the tricky fighter may steer it
    const escape = sp.perk === "tricky" && held ? held : -p.face;
    // timers of the action in progress
    const mv = moveOf(p, sp);
    if (p.stun > 0) {
      p.stun--;
      if (p.stun === 0 && p.act === "hit") p.act = "idle";
    } else if (mv) {
      p.t++;
      // a lunge carries the fighter along, forward for a strike and backward for a hop
      if (mv.lunge) {
        if (mv.kind === "hop" && p.t <= mv.active) walk(p, escape, mv.lunge);
        if (mv.kind === "strike" && p.t <= mv.start) walk(p, p.face, mv.lunge);
      }
      if (p.t >= duration(mv, p.slow > 0)) {
        p.act = "idle";
        p.t = 0;
      }
    } else if (p.act === "dodge") {
      p.t++;
      // slides away from the opponent while it lasts
      if (p.t <= sp.dodge.safe) walk(p, escape, sp.dodge.slide);
      if (p.t >= sp.dodge.total) {
        p.act = "idle";
        p.t = 0;
      }
    }
    // free fighters may begin something new
    if (free(p)) {
      const press = m & ~p.prev;
      // a ready counter skips the first steps of the next attack
      const jump = p.amp > 0 ? 2 : 0;
      if (r.dodge && press & DODGE) {
        p.act = "dodge";
        p.t = 0;
      } else if (press & UNIQUE && p.ucool === 0) {
        p.act = "unique";
        p.t = 0;
        p.landed = 0;
        p.ucool = sp.unique.cool;
      } else if (r.kick && press & KICK) {
        p.act = "kick";
        p.t = jump;
        p.landed = 0;
      } else if (r.punch && press & PUNCH) {
        p.act = "punch";
        p.t = jump;
        p.landed = 0;
      } else if (m & BLOCK && p.noBlock === 0) {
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
        if (held) {
          // the speed of the fighter, scaled by the daily rules
          let speed = Math.round((sp.walk * r.walk) / 6);
          // the reckless perk adds a third when life is low
          if (sp.perk === "reckless" && p.hp < LOW_HP)
            speed = Math.round((speed * 4) / 3);
          // a slowed fighter walks at half speed
          if (p.slow > 0) speed = Math.floor(speed / 2);
          walk(p, held, speed);
        }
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
  const hitOn: (Hit | null)[] = [null, null];
  g.f.forEach((p, i) => {
    const mv = moveOf(p, SPECS[g.pick[i]]);
    if (!mv || mv.kind === "hop") return;
    const k = liveHit(p, mv);
    if (k < 0) return;
    const foe = g.f[1 - i];
    // out of reach
    if (Math.abs(foe.x - p.x) > mv.reach) return;
    // a raised guard, a guard that is still coming up does not count
    const guarded = foe.act === "block" && foe.t >= GUARD_UP;
    // a feint only works on a foe who blocks
    if (mv.kind === "feint" && !guarded) return;
    // a dodge in its safe steps takes no hit at all
    if (untouchable(foe, SPECS[g.pick[1 - i]])) {
      g.ev.push("whiff");
      return;
    }
    let mode: Hit["mode"] = "hit";
    if (guarded) {
      // an impenetrable block cancels anything, otherwise only strikes are stopped
      if (foe.gear > 0) mode = "gear";
      else if (mv.kind === "strike") mode = mv.breaks ? "broken" : "blocked";
    }
    hitOn[1 - i] = { move: mv, mode };
    p.landed |= 1 << k;
  });
  hitOn.forEach((h, i) => {
    if (!h) return;
    const target = g.f[i];
    const attacker = g.f[1 - i];
    const ts = SPECS[g.pick[i]];
    const as = SPECS[g.pick[1 - i]];
    const mv = h.move;
    // the gear perk eats the hit and the attacker is stuck for a moment
    if (h.mode === "gear") {
      target.gear--;
      attacker.stun = BLOCKED_LAG;
      g.ev.push("gear");
      return;
    }
    // a flinch freezes the target, a feint breaks its guard and arms the counter
    if (mv.kind === "flinch" || mv.kind === "feint") {
      target.act = "hit";
      target.t = 0;
      target.stun = mv.stun;
      if (mv.kind === "feint") {
        target.noBlock = NO_BLOCK_TICKS;
        attacker.amp = AMP_TICKS;
      }
      g.ev.push(mv.kind === "feint" ? "feint" : "honk");
      return;
    }
    // damage in whole points, scaled by the rules and the guard
    let dmg = Math.floor((mv.dmg * g.rules.dmg) / 100);
    // a ready counter doubles the hit and is used up
    if (attacker.amp > 0) {
      dmg *= 2;
      attacker.amp = 0;
    }
    if (h.mode === "blocked") dmg = Math.floor((dmg * ts.blockedPct) / 100);
    if (h.mode === "broken") dmg = Math.floor((dmg * ts.brokenPct) / 100);
    // the perks of the target
    if (ts.perk === "sway" && glance(g.tick, i)) dmg = Math.floor(dmg / 2);
    if (ts.perk === "tired" && target.hp < LOW_HP)
      dmg = Math.floor((dmg * 3) / 4);
    if (ts.perk === "shell" && dmg > 0) dmg = Math.max(1, dmg - SHELL);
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
      // the book smart perk slows the target for a while
      if (as.perk === "book" && dmg > 0 && attacker.bookCool === 0) {
        target.slow = SLOW_TICKS;
        attacker.bookCool = BOOK_COOL;
      }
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
    if (p.hp === 0) {
      p.act = "ko";
      p.t = 0;
      p.stun = 0;
    }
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
  g.f = [fresh(330, 1, SPECS[g.pick[0]]), fresh(670, -1, SPECS[g.pick[1]])];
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
  picks: [number, number],
  log: unknown,
  maxTicks = 20_000,
): Fight | null {
  if (!Array.isArray(log) || log.length > 4000) return null;
  // per seat queues of changes
  const q: [number, number][][] = [[], []];
  const last = [-1, -1];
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
  const g = newFight(rules, picks);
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
export function tape(
  rules: Rules,
  picks: [number, number],
  log: [number, number, number][],
) {
  // per seat queues of changes
  const q: [number, number][][] = [[], []];
  for (const [s, t, m] of log) q[s === 1 ? 1 : 0].push([t, m]);
  const g = newFight(rules, picks);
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
