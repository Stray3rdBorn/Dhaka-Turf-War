// plays every fighter against every other with simple bots and prints who beats whom, a rough guide for balancing

// the fight code and the roster
import * as F from "../shared/fight";
import { FIGHTERS, SPECS } from "../shared/fighters";
import { makeRng } from "../shared/rng";

// fights per matchup, half of them with the seats swapped
const FIGHTS = Number(process.env.FIGHTS ?? 60);

// how a bot plays, a little randomness keeps two bots from repeating each other forever
function plan(g: F.Fight, seat: 0 | 1, rnd: () => number): number {
  const me = g.f[seat];
  const foe = g.f[1 - seat];
  const sp = SPECS[g.pick[seat]];
  const fs = SPECS[g.pick[1 - seat]];
  const gap = Math.abs(foe.x - me.x);
  // toward the foe
  const toward = foe.x > me.x ? F.RIGHT : F.LEFT;
  // the foe is swinging something that can still hurt
  const foeMove =
    foe.act === "punch"
      ? fs.punch
      : foe.act === "kick"
        ? fs.kick
        : foe.act === "unique"
          ? fs.unique
          : null;
  const danger =
    !!foeMove && foeMove.kind !== "hop" && gap <= foeMove.reach + 20 && foe.t < foeMove.start + foeMove.active;
  // react to danger some of the time, blocking when the guard is good and dodging otherwise
  if (danger && rnd() < 0.55) {
    if (foe.act === "kick" || !(sp.blockedPct <= 20)) return F.DODGE;
    return F.BLOCK;
  }
  // a guard that is still up stays up a moment
  if (me.act === "block" && rnd() < 0.7) return F.BLOCK;
  // the best range is the shortest reach among the moves used
  const reach = sp.punch.reach;
  if (gap > reach - 5) {
    // the unique move with a long reach or a lunge is used to close in
    if (me.ucool === 0 && gap <= sp.unique.reach && sp.unique.kind !== "hop" && rnd() < 0.4)
      return F.UNIQUE;
    return toward;
  }
  // in range, pick something
  const roll = rnd();
  if (me.ucool === 0 && roll < 0.3 && sp.unique.kind !== "hop") return F.UNIQUE;
  if (roll < 0.55) return F.KICK;
  if (roll < 0.85) return F.PUNCH;
  return roll < 0.92 ? F.BLOCK : 0;
}

// one whole fight, returns the winning fighter number or -1 for a draw
function fight(a: number, b: number, seed: number): number {
  const rnd = makeRng(seed);
  const g = F.newFight(F.STANDARD, [a, b]);
  // bots change their mind every few steps, the same as a thumb would
  let held = [0, 0];
  for (let i = 0; i < 20000 && g.phase !== "over"; i++) {
    if (i % 4 === 0) held = [plan(g, 0, rnd), plan(g, 1, rnd)];
    F.step(g, held[0], held[1]);
  }
  return g.winner === -1 ? -1 : g.pick[g.winner];
}

// the table of wins, row beats column
const n = FIGHTERS.length;
const wins: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
for (let a = 0; a < n; a++)
  for (let b = a + 1; b < n; b++)
    for (let k = 0; k < FIGHTS; k++) {
      // the seats swap every second fight
      const w = k % 2 === 0 ? fight(a, b, k * 131 + a * 7 + b) : fight(b, a, k * 131 + a * 7 + b);
      if (w === a) wins[a][b]++;
      else if (w === b) wins[b][a]++;
    }

// the printout, percent of decided fights the row won against the column
const pad = (s: string, w: number) => s.padEnd(w);
console.log(pad("", 10) + FIGHTERS.map((f) => pad(f.id, 9)).join(""));
FIGHTERS.forEach((f, a) => {
  const cells = FIGHTERS.map((_, b) => {
    if (a === b) return pad("-", 9);
    const total = wins[a][b] + wins[b][a];
    return pad(total ? `${Math.round((wins[a][b] / total) * 100)}%` : "n/a", 9);
  });
  // overall win rate of the row
  let w = 0;
  let t = 0;
  for (let b = 0; b < n; b++) if (b !== a) (w += wins[a][b]), (t += wins[a][b] + wins[b][a]);
  console.log(pad(f.id, 10) + cells.join("") + ` total ${t ? Math.round((w / t) * 100) : 0}%`);
});
