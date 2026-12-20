// the shape of the live map data that the server sends and the browser draws

// one block of the map
export type BlockState = {
  // how much of the block each team holds in percent, the numbers add up to 100, a team id is the id of its home block
  shares: Record<string, number>;
  // the team that controls the block right now
  owner: string;
  // time in milliseconds until which the block cannot be attacked after a takeover, 0 when open
  lockedUntil: number;
};

// a duel waiting for a defender
export type DuelAlert = {
  // number of the duel
  id: number;
  // the block under attack
  area: string;
  // the attacking team
  team: string;
  // the attacker's score the defender has to beat
  score: number;
  // when the attack lands if nobody defends, in milliseconds
  expires: number;
};

// a line in the news feed
export type FeedLine = {
  // when it happened
  at: number;
  // the text
  text: string;
};

// what the server says the map looks like right now
export type MapState = {
  // every block by area id
  blocks: Record<string, BlockState>;
  // duels waiting for defenders
  duels: DuelAlert[];
  // the latest takeovers, newest first
  feed: FeedLine[];
};
