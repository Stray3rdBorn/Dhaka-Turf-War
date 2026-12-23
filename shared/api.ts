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
  // Traffic Run only, what each lane looks like at each junction
  cues?: { cars: number; light: boolean }[][];
};

// what the browser asks for when starting a challenge
export type ChallengeRequest = {
  // the kind
  kind: Kind;
  // the block to attack, left out for practice
  block?: string;
  // the duel to defend, left out otherwise
  defend?: number;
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
  // duel details
  detail?: { score: number; hits: number; shots: number };
  // the block that was attacked, if this was an attack
  area?: string;
  // true when this hit made the block fall
  flipped?: boolean;
  // true when a duel attack is waiting for defenders
  pending?: boolean;
  // true when a defender beat the attacker
  defended?: boolean;
  // solo wins, seconds left on the clock and the points that came from it
  left?: number;
  bonus?: number;
};
