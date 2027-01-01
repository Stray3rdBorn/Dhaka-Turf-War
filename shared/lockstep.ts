// keeps two players in lockstep, used by the fight screen and by the tests

// the fight code
import { newFight, step, type Fight, type Rules } from "./fight";

// keeps the two phones in lockstep, a step is played only when both sides have promised their buttons up to it
export class Lock {
  // the fight itself
  g: Fight;
  // buttons announced but not played yet, one list per seat
  private q: [number, number][][] = [[], []];
  // the buttons in force right now
  private cur = [0, 0];
  // how far each seat has promised its buttons
  front: number[];
  // the last mask this side announced
  private last = 0;
  // the highest step this side already sampled
  private sampled = 0;
  // changes not yet sent
  private out: [number, number][] = [];

  constructor(
    rules: Rules,
    picks: [number, number],
    private d: number,
    private seat: 0 | 1,
  ) {
    this.g = newFight(rules, picks);
    this.front = [d, d];
  }

  // the other side's message
  remote(f: number, c: [number, number][]) {
    for (const x of c) this.q[1 - this.seat].push(x);
    this.front[1 - this.seat] = f;
  }

  // plays one step if the other side is ready, mask is what the thumbs hold right now
  tick(mask: number): boolean {
    const n = this.g.tick + 1;
    // the buttons held now take effect d steps later on both screens
    if (this.sampled < n) {
      this.sampled = n;
      const at = n + this.d;
      if (mask !== this.last) {
        this.q[this.seat].push([at, mask]);
        this.out.push([at, mask]);
        this.last = mask;
      }
      this.front[this.seat] = at;
    }
    // wait for the other side
    if (this.front[1 - this.seat] < n) return false;
    for (const s of [0, 1])
      while (this.q[s].length && this.q[s][0][0] <= n)
        this.cur[s] = this.q[s].shift()![1];
    step(this.g, this.cur[0], this.cur[1]);
    return true;
  }

  // the next message for the room
  flush(): { t: "in"; f: number; c: [number, number][] } {
    const c = this.out;
    this.out = [];
    return { t: "in", f: this.front[this.seat], c };
  }
}
