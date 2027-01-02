// one live fight, a small Durable Object per match that relays the buttons of both fighters and plays the same fight on the server to decide the winner

// base class that gives the object its sockets and alarm
import { DurableObject } from "cloudflare:workers";
// the fight code, shared with the browsers
import {
  ALL_BITS,
  STANDARD,
  TICK_MS,
  TWISTS,
  newFight,
  step,
  winnerHpPct,
  type Change,
  type Fight,
  type Rules,
} from "../shared/fight";
// the roster size check
import { FIGHTER_COUNT } from "../shared/fighters";
// the database object, only its type is needed here
import type { World } from "./World";

// who sits in which seat, set by the front door after the database approved the player, kept on the socket so it survives a nap
export type Seat = {
  // 0 is the attacker or the first one in the queue, 1 is the defender or the second
  seat: 0 | 1;
  // the secret player id, never sent to anyone
  id: string;
  // what the other side may see
  nick: string;
  body: string;
  band: string;
  style: number;
  // raid for a block, arena for a friendly fight
  mode: "raid" | "arena";
  // the fight row in the database
  fight: number;
  // id of the rules, standard or a daily twist
  rules: string;
  // set once the fight has started on this socket
  live: boolean;
};

// what the object remembers while a fight runs, it is only in memory because a fight keeps the object awake anyway
type Run = {
  g: Fight;
  // the two fighters, kept for the replay
  picks: [number, number];
  // delay in steps between a press and its effect, the same for both sides
  d: number;
  // when the fight began on the server clock
  t0: number;
  // up to which step each side has promised its buttons
  front: [number, number];
  // buttons each side announced but the fight has not reached yet
  q: [number, number][][];
  // the buttons in force right now
  cur: [number, number];
  // every change, kept for the replay
  log: Change[];
  // last time a message came in from each side
  seen: [number, number];
  // how many changes came in during the current second, for the rate limit
  rate: [number, number];
  rateAt: number;
};

// shortest and longest delay allowed, in steps
const D_MIN = 4;
const D_MAX = 14;
// how long a quiet fighter is waited for before the fight is forfeited
const QUIET_MS = 5000;
// how long the first one waits for the second one to arrive
const NOSHOW_MS = 35_000;
// most button changes a hand can make in one second
const MAX_RATE = 30;
// a socket message is never longer than this
const MAX_TEXT = 1500;

// the rules of a twist id
const rulesOf = (id: string): Rules =>
  TWISTS.find((t) => t.id === id)?.rules ?? STANDARD;

// the object
export class Match extends DurableObject<Env> {
  // the running fight, null before the start and after a nap
  private run: Run | null = null;
  // fighters who want a rematch
  private again = new Set<number>();
  // the round trip times the fighters reported
  private rtt: Record<number, number> = {};
  // the fighters each seat picked, kept secret until both are in
  private pick: Record<number, number> = {};

  // the database object
  private get world() {
    return this.env.WORLD.getByName(
      "main",
    ) as unknown as DurableObjectStub<World>;
  }

  // a fighter connects, the front door passes the approved seat in a header
  async fetch(request: Request): Promise<Response> {
    // only sockets
    if (request.headers.get("Upgrade") !== "websocket")
      return new Response("expected a socket", { status: 426 });
    // the seat as the front door wrote it
    let seat: Seat;
    try {
      seat = JSON.parse(request.headers.get("X-Seat") ?? "");
    } catch {
      return new Response("bad seat", { status: 400 });
    }
    // a seat can be taken by one socket at a time, a second socket replaces the first
    for (const old of this.ctx.getWebSockets()) {
      const o = old.deserializeAttachment() as Seat | null;
      if (o && o.seat === seat.seat) old.close(4000, "replaced");
    }
    // a fight that already started cannot be joined again
    if (this.run) return new Response("fight running", { status: 409 });
    // make the pair, one end stays here
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment(seat);
    // the first one arriving starts the no show timer
    if ((await this.ctx.storage.getAlarm()) === null)
      await this.ctx.storage.setAlarm(Date.now() + NOSHOW_MS);
    // both here means the fighters meet
    if (this.seats().length === 2) this.meet();
    else this.send(pair[1], { t: "wait" });
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  // the seats on the open sockets
  private seats(socks = this.ctx.getWebSockets()): Seat[] {
    return socks
      .map((w) => w.deserializeAttachment() as Seat | null)
      .filter((s): s is Seat => !!s);
  }

  // the socket of a seat
  private sock(seat: number): WebSocket | undefined {
    return this.ctx
      .getWebSockets()
      .find((w) => (w.deserializeAttachment() as Seat | null)?.seat === seat);
  }

  // sends one message, a dead socket is ignored
  private send(ws: WebSocket | undefined, msg: unknown): void {
    try {
      ws?.send(JSON.stringify(msg));
    } catch {
      // the other side is gone
    }
  }

  // tells both fighters who they face
  private meet(): void {
    const all = this.seats();
    const [a, b] = [
      all.find((s) => s.seat === 0)!,
      all.find((s) => s.seat === 1)!,
    ];
    const view = (s: Seat) => ({
      nick: s.nick,
      body: s.body,
      band: s.band,
      style: s.style,
    });
    for (const s of all)
      this.send(this.sock(s.seat), {
        t: "meet",
        seat: s.seat,
        me: view(s),
        foe: view(s.seat === 0 ? b : a),
        mode: a.mode,
        rules: a.rules,
      });
  }

  // starts the fight once both fighters have measured their line
  private begin(): void {
    // both have to report
    if (this.rtt[0] === undefined || this.rtt[1] === undefined) return;
    // and both have to have picked
    if (this.pick[0] === undefined || this.pick[1] === undefined) return;
    const picks: [number, number] = [this.pick[0], this.pick[1]];
    // delay from the slower line plus the time between two messages
    const oneWay = (this.rtt[0] + this.rtt[1]) / 2;
    const d = Math.min(
      D_MAX,
      Math.max(D_MIN, Math.ceil((oneWay + 60) / TICK_MS) + 1),
    );
    const seats = this.seats();
    const rules = seats[0]?.rules ?? "standard";
    const now = Date.now();
    this.run = {
      g: newFight(rulesOf(rules), picks),
      picks,
      d,
      t0: now,
      front: [d, d],
      q: [[], []],
      cur: [0, 0],
      log: [],
      seen: [now, now],
      rate: [0, 0],
      rateAt: now,
    };
    // mark the sockets as live so a nap in the middle is noticed
    for (const w of this.ctx.getWebSockets()) {
      const s = w.deserializeAttachment() as Seat;
      w.serializeAttachment({ ...s, live: true });
      this.send(w, { t: "go", d, rules, picks });
    }
    // the quiet check runs every two seconds from now on
    void this.ctx.storage.setAlarm(now + 2000);
  }

  // a message from a fighter
  async webSocketMessage(
    ws: WebSocket,
    raw: string | ArrayBuffer,
  ): Promise<void> {
    // text only and short
    if (typeof raw !== "string" || raw.length > MAX_TEXT) return;
    const me = ws.deserializeAttachment() as Seat | null;
    if (!me) return;
    let m: Record<string, unknown>;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    // a fight that lost its memory in a nap cannot go on
    if (me.live && !this.run) return void this.lose("lost");
    if (m.t === "ping") return this.send(ws, { t: "pong", c: m.c });
    if (m.t === "ready") {
      // the reported round trip, kept inside sane limits
      const rtt = Number(m.rtt);
      if (!Number.isFinite(rtt)) return;
      // the fighter, a whole number from the roster
      const pick = Number(m.pick);
      if (!Number.isInteger(pick) || pick < 0 || pick >= FIGHTER_COUNT) return;
      if (this.run) return;
      // the same fighter twice is refused, the later one has to choose again
      if (this.pick[1 - me.seat] === pick)
        return this.send(ws, { t: "clash", pick });
      this.rtt[me.seat] = Math.min(1500, Math.max(10, rtt));
      this.pick[me.seat] = pick;
      this.begin();
      return;
    }
    if (m.t === "rematch") return void this.rematch(me);
    if (m.t !== "in" || !this.run) return;
    this.input(me.seat, m);
  }

  // buttons and the promise up to which step they hold
  private input(seat: 0 | 1, m: Record<string, unknown>): void {
    const run = this.run!;
    const now = Date.now();
    run.seen[seat] = now;
    const f = m.f;
    // the promise has to be a whole number that only grows and cannot run far ahead of the real clock
    const cap = Math.floor((now - run.t0) / TICK_MS) + run.d + 12;
    if (
      !Number.isInteger(f) ||
      (f as number) < run.front[seat] ||
      (f as number) > cap
    )
      return;
    const list = Array.isArray(m.c) ? m.c : [];
    if (list.length > 8) return;
    // one second windows for the rate limit
    if (now - run.rateAt > 1000) {
      run.rate = [0, 0];
      run.rateAt = now;
    }
    run.rate[seat] += list.length;
    if (run.rate[seat] > MAX_RATE) return void this.forfeit(seat);
    // every change has to come after the last promise, in order, and carry real buttons
    let last = run.front[seat];
    const clean: [number, number][] = [];
    for (const c of list) {
      if (!Array.isArray(c) || c.length !== 2) return;
      const [t, b] = c;
      if (
        !Number.isInteger(t) ||
        !Number.isInteger(b) ||
        t <= last ||
        t > (f as number) ||
        b < 0 ||
        b > ALL_BITS
      )
        return;
      last = t;
      clean.push([t, b]);
    }
    // accept
    for (const c of clean) {
      run.q[seat].push(c);
      run.log.push([seat, c[0], c[1]]);
    }
    run.front[seat] = f as number;
    // the other fighter hears the same thing
    this.send(this.sock(1 - seat), { t: "in", f, c: clean });
    this.advance();
  }

  // plays the fight on the server as far as both promises reach
  private advance(): void {
    const run = this.run!;
    const upto = Math.min(run.front[0], run.front[1]);
    while (run.g.tick < upto && run.g.phase !== "over") {
      const n = run.g.tick + 1;
      for (const s of [0, 1] as const)
        while (run.q[s].length && run.q[s][0][0] <= n)
          run.cur[s] = run.q[s].shift()![1];
      step(run.g, run.cur[0], run.cur[1]);
    }
    if (run.g.phase === "over") void this.finish(false, run.g.winner);
  }

  // one side gave up or went quiet
  private forfeit(seat: number): Promise<void> {
    return this.finish(true, (1 - seat) as 0 | 1);
  }

  // the match cannot go on and nobody wins
  private lose(why: string): void {
    const seats = this.seats();
    const fight = seats[0]?.fight;
    this.run = null;
    if (fight !== undefined) void this.world.fightVoid(fight);
    for (const w of this.ctx.getWebSockets()) w.close(1011, why);
  }

  // reports the result to the database and tells both fighters
  private async finish(forfeit: boolean, winner: -1 | 0 | 1): Promise<void> {
    const run = this.run;
    if (!run) return;
    // the result is only reported once
    this.run = null;
    this.again.clear();
    const seats = this.seats();
    const fight = seats[0]?.fight;
    if (fight === undefined) return;
    const g = run.g;
    // the fighters keep the socket but are no longer live
    for (const w of this.ctx.getWebSockets())
      w.serializeAttachment({
        ...(w.deserializeAttachment() as Seat),
        live: false,
      });
    let out;
    try {
      out = await this.world.fightDone(fight, {
        winner,
        forfeit,
        picks: run.picks,
        wins: g.wins,
        hp: winnerHpPct(g),
        log: run.log,
        rounds: g.log,
      });
    } catch {
      out = null;
    }
    for (const s of seats)
      this.send(this.sock(s.seat), {
        t: "over",
        winner,
        forfeit,
        wins: g.wins,
        end: out ? out[s.seat] : null,
      });
    // a raid is done, an arena fight stays open for a rematch
    if (seats[0]?.mode === "raid")
      for (const w of this.ctx.getWebSockets()) w.close(1000, "done");
  }

  // both fighters pressed rematch
  private async rematch(me: Seat): Promise<void> {
    if (this.run || me.mode !== "arena") return;
    this.again.add(me.seat);
    if (this.again.size < 2)
      return void this.send(this.sock(1 - me.seat), { t: "again" });
    this.again.clear();
    // a fresh fight row for the same two players
    const id = await this.world.rematch(me.fight);
    if (id === null) return void this.send(this.sock(me.seat), { t: "gone" });
    // the new row goes onto both seats, the line is already measured so only the new picks are missing
    for (const w of this.ctx.getWebSockets()) {
      w.serializeAttachment({
        ...(w.deserializeAttachment() as Seat),
        fight: id,
      });
      this.send(w, { t: "repick" });
    }
    this.pick = {};
  }

  // a fighter left
  async webSocketClose(ws: WebSocket): Promise<void> {
    const s = ws.deserializeAttachment() as Seat | null;
    if (this.run && s) await this.forfeit(s.seat);
    else if (!this.run) {
      // before the start a leaver cancels the meeting
      this.rtt = {};
      this.pick = {};
      this.again.clear();
    }
  }

  // a broken socket counts like a closed one
  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  // runs every two seconds during a fight and once for the no show check
  async alarm(): Promise<void> {
    const now = Date.now();
    if (this.run) {
      // a fighter quiet for too long loses
      for (const s of [0, 1] as const)
        if (now - this.run.seen[s] > QUIET_MS)
          return void (await this.forfeit(s));
      await this.ctx.storage.setAlarm(now + 2000);
      return;
    }
    // nobody started
    const seats = this.seats();
    if (seats.length < 2) {
      // the one who waited gets the news and the database hears that the fight never happened
      if (seats[0]) {
        const missing = (1 - seats[0].seat) as 0 | 1;
        await this.world.fightNoShow(seats[0].fight, missing).catch(() => {});
      }
      for (const w of this.ctx.getWebSockets()) w.close(4001, "noshow");
    }
  }
}
