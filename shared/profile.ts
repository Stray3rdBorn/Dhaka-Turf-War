// the public profile of a player, built by the server from the battle log

// wins, draws and losses
export type Record3 = { won: number; draw: number; lost: number };

// one block in the contribution list
export type AreaStat = {
  // area id
  area: string;
  // attacks made on it
  attacks: number;
  // total percent this player pushed onto it
  splash: number;
  // share of all the paint this player has pushed, in percent
  share: number;
  // duels defended there
  defends: number;
};

// solo numbers for one difficulty
export type SoloStat = { played: number; won: number };

// the whole profile
export type Profile = {
  // chosen name
  nickname: string;
  // home area id
  home: string;
  // when the player joined, in milliseconds
  joined: number;
  // battle points, practice not included
  points: number;
  // the gang, filled in when gangs exist
  gang: { name: string; rank: number } | null;
  // attack counts
  attacks: { total: number; perDay: number; today: number };
  // solo results per difficulty
  solo: Record<"easy" | "moderate" | "hard", SoloStat>;
  // duel results
  duel: {
    attack: Record3 & { pending: number };
    defend: Record3;
    average: number;
    best: number;
  };
  // contribution per block, biggest first
  areas: AreaStat[];
  // best practice results
  practice: { solo: Record<"easy" | "moderate" | "hard", SoloStat> };
  // the fighter, win streak now and best, fights won and lost
  fighter: { streak: number; best: number; wins: number; losses: number };
};
