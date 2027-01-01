// the eight fighters, their stats, their unique move and their perk, every number a fight needs comes from here

// one move, times are in steps, distances in stage units
export type Move = {
  // strike hurts, flinch freezes the foe, hop is a dodge that moves, feint baits a block
  kind: "strike" | "flinch" | "hop" | "feint";
  // steps before the move can hit, steps it can hit, steps of recovery
  start: number;
  active: number;
  rec: number;
  // damage before the rules, how far it reaches, how far it pushes, how long the foe is stunned
  dmg: number;
  reach: number;
  push: number;
  stun: number;
  // steps before the unique move can be used again
  cool: number;
  // a guard cannot stop this move from hurting
  breaks?: boolean;
  // steps between the first and the second hit of a double hit
  again?: number;
  // distance moved every step while the move runs, forward for a strike, backward for a hop
  lunge?: number;
};

// stats on a scale of 1 to 5, 3 is average
export type Stats = {
  speed: number;
  damage: number;
  reach: number;
  block: number;
  dodge: number;
};

// the unique moves
export type UniqueId =
  | "honk"
  | "reverse"
  | "lathi"
  | "wheelie"
  | "slap"
  | "overtime"
  | "feint"
  | "buyout";

// the perks
export type PerkId =
  | "shell"
  | "tricky"
  | "sway"
  | "reckless"
  | "book"
  | "tired"
  | "annoying"
  | "gear";

// one fighter as it is written down
export type Fighter = {
  id: string;
  stats: Stats;
  unique: UniqueId;
  perk: PerkId;
};

// the roster, the position in this list is the number sent over the wire
export const FIGHTERS: Fighter[] = [
  {
    id: "cng",
    stats: { speed: 2, damage: 4, reach: 3, block: 5, dodge: 2 },
    unique: "honk",
    perk: "shell",
  },
  {
    id: "rickshaw",
    stats: { speed: 4, damage: 3, reach: 3, block: 3, dodge: 3 },
    unique: "reverse",
    perk: "tricky",
  },
  {
    id: "mama",
    stats: { speed: 3, damage: 5, reach: 5, block: 2, dodge: 2 },
    unique: "lathi",
    perk: "sway",
  },
  {
    id: "biker",
    stats: { speed: 5, damage: 3, reach: 2, block: 1, dodge: 5 },
    unique: "wheelie",
    perk: "reckless",
  },
  {
    id: "student",
    stats: { speed: 5, damage: 2, reach: 3, block: 2, dodge: 5 },
    unique: "slap",
    perk: "book",
  },
  {
    id: "slave",
    stats: { speed: 2, damage: 3, reach: 3, block: 5, dodge: 2 },
    unique: "overtime",
    perk: "tired",
  },
  {
    id: "lompot",
    stats: { speed: 4, damage: 2, reach: 2, block: 1, dodge: 5 },
    unique: "feint",
    perk: "annoying",
  },
  {
    id: "rich",
    stats: { speed: 3, damage: 3, reach: 3, block: 4, dodge: 2 },
    unique: "buyout",
    perk: "gear",
  },
];

// how many fighters exist
export const FIGHTER_COUNT = FIGHTERS.length;

// true for two different fighter numbers, no mirror matches
export const validPicks = (x: unknown): x is [number, number] =>
  Array.isArray(x) &&
  x.length === 2 &&
  x.every(
    (n) => Number.isInteger(n) && n >= 0 && n < FIGHTER_COUNT,
  ) &&
  x[0] !== x[1];

// the plain punch and kick before any stats are applied
const PUNCH: Move = {
  kind: "strike",
  start: 3,
  active: 2,
  rec: 6,
  dmg: 70,
  reach: 105,
  push: 14,
  stun: 10,
  cool: 0,
};
const KICK: Move = {
  kind: "strike",
  start: 7,
  active: 2,
  rec: 11,
  dmg: 120,
  reach: 135,
  push: 30,
  stun: 14,
  cool: 0,
  breaks: true,
};

// the unique moves, damage and recovery are scaled by the stats of the owner, reach is not
const UNIQUES: Record<UniqueId, Move> = {
  // a loud horn, the foe flinches, no damage
  honk: {
    kind: "flinch",
    start: 4,
    active: 2,
    rec: 14,
    dmg: 0,
    reach: 170,
    push: 0,
    stun: 20,
    cool: 150,
  },
  // a hop backwards that cannot be hit, the way back is its own dodge
  reverse: {
    kind: "hop",
    start: 0,
    active: 8,
    rec: 14,
    dmg: 0,
    reach: 0,
    push: 0,
    stun: 0,
    cool: 100,
    lunge: 15,
  },
  // the longest reach in the game
  lathi: {
    kind: "strike",
    start: 9,
    active: 2,
    rec: 16,
    dmg: 110,
    reach: 240,
    push: 30,
    stun: 14,
    cool: 100,
  },
  // a lunge that hits on arrival
  wheelie: {
    kind: "strike",
    start: 5,
    active: 3,
    rec: 14,
    dmg: 90,
    reach: 115,
    push: 20,
    stun: 12,
    cool: 120,
    lunge: 20,
  },
  // two quick weak hits
  slap: {
    kind: "strike",
    start: 2,
    active: 2,
    rec: 10,
    dmg: 35,
    reach: 105,
    push: 6,
    stun: 9,
    cool: 60,
    again: 4,
  },
  // slow, late, heavy and it breaks a guard
  overtime: {
    kind: "strike",
    start: 16,
    active: 3,
    rec: 20,
    dmg: 220,
    reach: 115,
    push: 40,
    stun: 22,
    cool: 100,
    breaks: true,
  },
  // a fake that only works on a foe who blocks
  feint: {
    kind: "feint",
    start: 2,
    active: 8,
    rec: 6,
    dmg: 0,
    reach: 200,
    push: 0,
    stun: 10,
    cool: 100,
  },
  // thrown money, the foe hesitates from far away
  buyout: {
    kind: "flinch",
    start: 6,
    active: 2,
    rec: 16,
    dmg: 0,
    reach: 260,
    push: 0,
    stun: 18,
    cool: 150,
  },
};

// what each stat from 1 to 5 means in numbers
// units walked per step
const WALK = [4, 5, 6, 7, 8];
// percent of the normal recovery time, lower is faster
const RECOVERY = [125, 112, 100, 90, 80];
// percent of the normal damage
const DAMAGE = [70, 85, 100, 115, 130];
// percent of the normal reach of a punch and a kick
const REACH = [80, 90, 100, 115, 130];
// percent of a punch that still gets through a guard
const BLOCKED = [35, 28, 20, 14, 8];
// percent of a kick that still gets through when it breaks the guard
const BROKEN = [100, 100, 100, 85, 70];
// steps of the dodge that cannot be hit, steps in total and the distance slid
const SAFE = [7, 7, 8, 8, 8];
const TOTAL = [26, 23, 20, 18, 16];
const SLIDE = [6, 7, 9, 11, 13];

// a number from a table by stat
const at = (table: number[], stat: number) => table[stat - 1];

// the numbers a fight uses, worked out once for every fighter
export type Spec = {
  walk: number;
  dodge: { safe: number; total: number; slide: number };
  blockedPct: number;
  brokenPct: number;
  punch: Move;
  kick: Move;
  unique: Move;
  perk: PerkId;
};

// applies damage and recovery stats to a move, reach only when asked
function scale(m: Move, s: Stats, withReach: boolean): Move {
  return {
    ...m,
    dmg: Math.floor((m.dmg * at(DAMAGE, s.damage)) / 100),
    rec: Math.ceil((m.rec * at(RECOVERY, s.speed)) / 100),
    reach: withReach
      ? Math.floor((m.reach * at(REACH, s.reach)) / 100)
      : m.reach,
  };
}

// the spec of every fighter, same order as the roster
export const SPECS: Spec[] = FIGHTERS.map((f) => ({
  walk: at(WALK, f.stats.speed),
  dodge: {
    safe: at(SAFE, f.stats.dodge),
    total: at(TOTAL, f.stats.dodge),
    slide: at(SLIDE, f.stats.dodge),
  },
  blockedPct: at(BLOCKED, f.stats.block),
  brokenPct: at(BROKEN, f.stats.block),
  punch: scale(PUNCH, f.stats, true),
  kick: scale(KICK, f.stats, true),
  unique: scale(UNIQUES[f.unique], f.stats, false),
  perk: f.perk,
}));
