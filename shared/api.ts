// the shapes of what the browser and the server send each other

// the four kinds of challenge
import type { Kind } from "./solo";

// the player as the browser sees them
export type Me = {
  // chosen nickname, null until claimed
  nickname: string | null;
  // home area id, null until claimed
  home: string | null;
  // total score points
  points: number;
  // the team, the id of the home block, null until claimed
  team: string | null;
  // bullets in hand
  bullets: number;
  // when the next bullet arrives in milliseconds, null when full
  nextBullet: number | null;
  // true when the weekly reset lets this player change the home area once
  homeOpen: boolean;
  // when this player last hit each block, by area id
  hits: Record<string, number>;
};

// what the server sends when a challenge starts
export type Challenge = {
  // one use ticket for this challenge
  nonce: string;
  // seed that builds the layout
  seed: number;
  // which kind it is
  kind: Kind;
};

// what the browser asks for when starting a solo challenge
export type ChallengeRequest = {
  // the kind
  kind: Kind;
  // the block to attack, left out for practice
  block?: string;
};

// a live fight the browser wants to open, a raid on a block, accepting a call, or a friendly arena fight
export type FightRequest =
  | { mode: "raid"; block: string }
  | { mode: "defend"; fight: number }
  | { mode: "arena" };

// the player's fighter
export type FighterInfo = {
  body: string;
  band: string;
  style: number;
  streak: number;
  best: number;
  unlocked: number;
};

// how a live fight ended for one side
export type FightEnd = {
  // true won, false lost, null draw
  won: boolean | null;
  // battle points earned
  points: number;
  // paint pushed in percent, raids only
  splash: number;
  // true when the block fell
  flipped: boolean;
  // the block of a raid
  area: string | null;
  // win streak now and best
  streak: number;
  best: number;
  // a headband style that just opened
  unlocked: number | null;
  // fights won and lost against this opponent
  h2h: { won: number; lost: number };
  // id of the replay
  replay: string;
  // new total points
  total: number;
};

// where a raid waiting for a defender stands
export type FightState =
  | { state: "none" }
  | { state: "calling"; left: number }
  | { state: "live"; match: string }
  | { state: "landed"; splash: number; flipped: boolean; points: number }
  | { state: "void" }
  | { state: "ended" };

// the arena queue
export type ArenaState =
  | { state: "waiting" }
  | { state: "matched"; match: string }
  | { state: "none" };

// a saved fight for the replay page
export type ReplayData = {
  rules: string;
  picks: [number, number];
  players: { nick: string; body: string; band: string; style: number }[];
  log: [number, number, number][];
  wins: number[];
  winner: number;
  at: number;
};

// what the server sends back after a challenge
export type Outcome = {
  // true when the player won (solo) or finished (duel)
  won: boolean;
  // points earned
  points: number;
  // splash percent earned, solo wins only
  splash: number;
  // new total points
  total: number;
  // the block that was attacked, if this was an attack
  area?: string;
  // true when this hit made the block fall
  flipped?: boolean;
  // solo wins, seconds left on the clock and the points that came from it
  left?: number;
  bonus?: number;
};
