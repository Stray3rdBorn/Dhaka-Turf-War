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
};
