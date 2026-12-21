// gangs and leaderboards, the shapes both sides use

// the ranks from lowest to highest, the number is the rank
export const RANKS = [
  "Soldier",
  "Champion",
  "Knight",
  "Lord General",
  "Grand Marshal",
] as const;
// the top rank, the leader
export const LEADER = 4;
// most members one gang can hold
export const GANG_MAX = 10;

// one member of a gang
export type GangMember = { nickname: string; rank: number; joined: number };

// a gang the player belongs to
export type GangView = {
  // gang id
  id: number;
  // gang name
  name: string;
  // home area of the gang
  area: string;
  // true when anyone from the area can join
  open: boolean;
  // invite code, only the leader gets it
  code: string | null;
  // everyone in it, highest rank first
  members: GangMember[];
  // the rank of the player asking
  rank: number;
};

// a gang in a list of open gangs, or behind an invite link
export type GangLine = {
  id: number;
  name: string;
  area: string;
  open: boolean;
  members: number;
};

// what the gang door sends: the player's gang, or the open gangs of the player's area
export type GangInfo = { gang: GangView | null; open: GangLine[] };

// one week of the leaderboards
export type Leaderboard = {
  // when this week began and ends, in milliseconds
  start: number;
  end: number;
  // players by battle points this week
  players: {
    nickname: string;
    home: string;
    gang: string | null;
    points: number;
  }[];
  // gangs by paint pushed this week, share is the part of the area's paint in percent
  gangs: {
    name: string;
    area: string;
    members: number;
    pushed: number;
    share: number;
  }[];
  // areas by the part of the map their colour covers in percent
  areas: { area: string; held: number }[];
};
