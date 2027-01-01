// plays the three solo games against the running server with bots and checks the server agrees with the shared game code

// the game code the phone and the server share
import { DEPART, buildCity, departRun, drive, lightAt } from "../shared/solo";
import {
  newSim,
  step,
  fieldFrom,
  TILE,
  type ChaseMode,
  type Sim,
} from "../shared/chase";
// the fight code and the lockstep engine
import * as F from "../shared/fight";
import { Lock } from "../shared/lockstep";
import { FIGHTER_COUNT, validPicks } from "../shared/fighters";

// the server address, set by the runner
const BASE = process.env.BASE ?? "http://localhost:4179";
// results are collected so one failure does not hide the others
let failed = 0;
const check = (ok: boolean, text: string) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${text}`);
  if (!ok) failed++;
};
// waits some milliseconds
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// one guest with its own cookie, returns a helper that sends a request and gives back status and body
function guest() {
  let cookie = "";
  const api = async (path: string, body?: unknown): Promise<[number, any]> => {
    const r = await fetch(BASE + path, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        Origin: BASE,
        Cookie: cookie,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const sc = r.headers.get("set-cookie");
    if (sc) cookie = sc.split(";")[0];
    return [r.status, await r.json()];
  };
  // the cookie is needed to open sockets
  return Object.assign(api, { cookie: () => cookie });
}

// a new claimed player
async function player(tag: string) {
  const api = guest();
  await api("/api/me");
  await api("/api/claim", {
    nickname: tag + (Date.now() % 100000),
    home: "mirpur",
  });
  return api;
}

// ---------- bots ----------

// the fewest roads path, taps are made at the earliest moment after arriving
function departureMoves(seed: number) {
  const city = buildCity(seed);
  // wave from the start
  const prev: Record<number, number> = { [city.start]: -1 };
  const q = [city.start];
  for (let i = 0; i < q.length; i++) {
    for (const r of city.adj[q[i]]) {
      const R = city.roads[r];
      const o = R.a === q[i] ? R.b : R.a;
      if (!(o in prev)) {
        prev[o] = q[i];
        q.push(o);
      }
    }
  }
  // the path back from the end
  const path: number[] = [];
  for (let c = city.end; c !== -1; c = prev[c]) path.unshift(c);
  // taps one after another
  const moves: number[][] = [];
  let t = 400;
  for (let i = 1; i < path.length; i++) {
    moves.push([t, path[i]]);
    const legs = drive(city, moves)!;
    t = legs[legs.length - 1].arrive;
  }
  return { moves, arrive: t };
}

// a chase bot that walks to the next goal while keeping away from the chasers and the watchman's light
function chaseBot(mode: ChaseMode, seed: number) {
  const s: Sim = newSim(mode, seed);
  const inputs: number[][] = [];
  let dir = 0;
  let lastChange = -9;
  while (s.state === "run") {
    const px = Math.floor(s.x / TILE);
    const py = Math.floor(s.y / TILE);
    // paint spots first, then the exit
    const open = s.spots.filter((p) => p.p < 100).map((p) => [p.tx, p.ty]);
    const goal = open.length
      ? open.sort(
          (a, b) => s.field[a[1] * s.g.w + a[0]] - s.field[b[1] * s.g.w + b[0]],
        )[0]
      : [s.ex, s.ey];
    const atSpot =
      open.length > 0 &&
      Math.abs(s.x - (goal[0] * TILE + 50)) <= 40 &&
      Math.abs(s.y - (goal[1] * TILE + 50)) <= 40;
    let want = 0;
    if (!atSpot) {
      // a copy of the walls with the tiles near danger closed
      const g2 = { w: s.g.w, h: s.g.h, wall: Uint8Array.from(s.g.wall) };
      const mark = (x: number, y: number, r: number) => {
        const f = fieldFrom(s.g, Math.floor(x / TILE), Math.floor(y / TILE));
        for (let i = 0; i < f.length; i++)
          if (
            f[i] >= 0 &&
            f[i] <= r &&
            i !== py * s.g.w + px &&
            i !== goal[1] * s.g.w + goal[0]
          )
            g2.wall[i] = 1;
      };
      for (const c of s.chasers) if (c.on) mark(c.x, c.y, 4);
      if (s.watcher) mark(s.watcher.x, s.watcher.y, 5);
      let gf = fieldFrom(g2, goal[0], goal[1]);
      if (gf[py * s.g.w + px] < 0) gf = fieldFrom(s.g, goal[0], goal[1]);
      const here = gf[py * s.g.w + px];
      let best: number[] | null = null;
      for (const [dx, dy, d] of [
        [0, -1, 1],
        [1, 0, 3],
        [0, 1, 5],
        [-1, 0, 7],
      ]) {
        const nx = px + dx;
        const ny = py + dy;
        if (nx < 0 || ny < 0 || nx >= s.g.w || ny >= s.g.h) continue;
        const v = gf[ny * s.g.w + nx];
        if (v >= 0 && v < here && (!best || v < best[0])) best = [v, nx, ny, d];
      }
      if (best) {
        const cx = px * TILE + 50;
        const cy = py * TILE + 50;
        // line up with the middle of the corridor first
        if (best[3] % 4 === 3)
          want = Math.abs(s.y - cy) > 6 ? (s.y < cy ? 5 : 1) : best[3];
        else want = Math.abs(s.x - cx) > 6 ? (s.x < cx ? 3 : 7) : best[3];
      } else {
        const gx = goal[0] * TILE + 50;
        const gy = goal[1] * TILE + 50;
        if (Math.abs(s.x - gx) > 6) want = s.x < gx ? 3 : 7;
        else if (Math.abs(s.y - gy) > 6) want = s.y < gy ? 5 : 1;
      }
    }
    // a change is only allowed every two ticks
    if (want !== dir && s.tick - lastChange >= 2) {
      dir = want;
      lastChange = s.tick;
      inputs.push([s.tick, dir]);
    }
    step(s, dir);
  }
  return { s, inputs };
}

// ---------- fast checks ----------

async function fast() {
  // a player asks for a ticket of every kind and the seeds are different each time
  const p = await player("Fa");
  const seeds = new Set<number>();
  for (const kind of ["easy", "moderate", "hard"]) {
    const [st, c] = await p("/api/challenge", { kind });
    check(
      st === 200 && typeof c.nonce === "string",
      `${kind} ticket is issued`,
    );
    seeds.add(c.seed);
    // a record handed in at once cannot be real
    const [s2, r2] = await p("/api/submit", { nonce: c.nonce, data: [[0, 3]] });
    check(
      s2 === 400 && r2.error === "bad timing",
      `${kind} instant submit refused`,
    );
    // and the ticket is used up
    const [s3, r3] = await p("/api/submit", { nonce: c.nonce, data: [] });
    check(s3 === 400, `${kind} ticket cannot be used twice`);
    void r3;
  }
  check(seeds.size === 3, "every ticket has its own seed");

  // The Departure, a tap on a junction that is not next door is rejected
  const [, d] = await p("/api/challenge", { kind: "easy" });
  await sleep(450);
  const [ds, dr] = await p("/api/submit", {
    nonce: d.nonce,
    data: [[100, 999]],
  });
  check(
    ds === 400 && dr.error === "rejected",
    "Departure refuses a tap on a faraway junction",
  );

  // a chase record with two changes closer than two ticks is rejected
  const [, m] = await p("/api/challenge", { kind: "moderate" });
  await sleep(450);
  const [ms, mr] = await p("/api/submit", {
    nonce: m.nonce,
    data: [
      [0, 3],
      [1, 5],
    ],
  });
  check(
    ms === 400 && mr.error === "rejected",
    "chase record with changes under two ticks apart is refused",
  );

  // the old lane pick door is gone
  const [ps] = await p("/api/pick", { nonce: "x", junction: 0, lane: 0 });
  check(ps === 404 || ps === 405 || ps === 400, "old pick door is closed");
}

// ---------- real time rounds ----------

// The Departure, drive the shortest path and see that the server reaches the same verdict as the shared code
async function departure() {
  const p = await player("Dp");
  const [, c] = await p("/api/challenge", { kind: "easy" });
  const { moves, arrive } = departureMoves(c.seed);
  const local = departRun(c.seed, moves)!;
  // the drive takes as long as it takes, or until the deadline
  await sleep(Math.min(arrive, DEPART.deadline) + 300);
  const [st, r] = await p("/api/submit", { nonce: c.nonce, data: moves });
  check(
    st === 200 && r.won === local.won && (!local.won || r.left === local.left),
    `Departure real round, server says ${r.won ? "won" : "lost"} with ${r.left}s left, shared code says ${local.won ? "won" : "lost"} with ${local.left}s left`,
  );
}

// a chase game, the bot plays it on the shared code and the server must reach the same verdict
async function chase(mode: ChaseMode, name: string) {
  const p = await player(name.slice(0, 2));
  // up to four tickets, the first win ends it
  for (let i = 0; i < 4; i++) {
    const [, c] = await p("/api/challenge", { kind: mode });
    const t0 = Date.now();
    const { s, inputs } = chaseBot(mode, c.seed);
    // the record cannot be handed in earlier than the round really lasts
    await sleep(Math.max(500, s.tick * 20 - (Date.now() - t0) + 300));
    const [st, r] = await p("/api/submit", { nonce: c.nonce, data: inputs });
    const botWon = s.state === "won";
    check(
      st === 200 && r.won === botWon,
      `${name} real round ${i + 1}, bot ${botWon ? "won" : "lost (" + s.why + ")"}, server agrees`,
    );
    if (botWon) return;
  }
}

// ---------- fights ----------

// plays two masks forward on the engine until a number of steps pass
const play = (
  g: F.Fight,
  a: (n: number) => number,
  b: (n: number) => number,
  steps: number,
) => {
  for (let i = 1; i <= steps; i++) F.step(g, a(i), b(i));
};
// a fresh fight already in the fight phase
const ready = (picks: [number, number] = [1, 1]) => {
  const g = F.newFight(F.STANDARD, picks);
  play(
    g,
    () => 0,
    () => 0,
    F.INTRO_TICKS,
  );
  return g;
};

// the rules of the fight checked on the shared code
function engine() {
  // a punch on an open target costs 70, on a raised guard only 20 percent of that
  let g = ready();
  g.f[0].x = 400;
  g.f[1].x = 480;
  play(
    g,
    (n) => (n === 1 ? F.PUNCH : 0),
    () => 0,
    10,
  );
  check(
    g.f[1].hp === F.HP - 70,
    `punch on an open target takes 70 life, took ${F.HP - g.f[1].hp}`,
  );
  g = ready();
  g.f[0].x = 400;
  g.f[1].x = 480;
  play(
    g,
    (n) => (n === 5 ? F.PUNCH : 0),
    () => F.BLOCK,
    14,
  );
  check(
    g.f[1].hp === F.HP - 14,
    `block takes 20 percent of a punch, took ${F.HP - g.f[1].hp}`,
  );
  // a kick breaks the guard and does full damage
  g = ready();
  g.f[0].x = 400;
  g.f[1].x = 500;
  play(
    g,
    (n) => (n === 5 ? F.KICK : 0),
    () => F.BLOCK,
    20,
  );
  check(
    g.f[1].hp === F.HP - 120 && g.f[1].act === "hit",
    "kick breaks the guard for full damage",
  );
  // a dodge at the right moment makes the attack miss
  g = ready();
  g.f[0].x = 400;
  g.f[1].x = 480;
  play(
    g,
    (n) => (n === 1 ? F.PUNCH : 0),
    (n) => (n === 1 ? F.DODGE : 0),
    14,
  );
  check(g.f[1].hp === F.HP, "a dodge in time takes no damage");
  // out of reach is a miss
  g = ready();
  g.f[0].x = 300;
  g.f[1].x = 700;
  play(
    g,
    (n) => (n === 1 ? F.PUNCH : 0),
    () => 0,
    20,
  );
  check(g.f[1].hp === F.HP, "a punch out of reach does nothing");
  // the same buttons always give the same fight
  const run = () => {
    const x = F.newFight(F.STANDARD, [4, 2]);
    for (let i = 1; i <= 3000; i++) F.step(x, (i * 7) % 127, (i * 13) % 127);
    return JSON.stringify([x.f, x.wins, x.log, x.phase, x.tick]);
  };
  check(run() === run(), "the fight is deterministic");
  // a fight with a lone attacker ends with a winner and a valid record
  const log: [number, number, number][] = [];
  const g2 = F.newFight(F.STANDARD, [1, 0]);
  for (let i = 1; g2.phase !== "over" && i < 20000; i++) {
    const gap = g2.f[1].x - g2.f[0].x;
    const m = gap > 90 ? F.RIGHT : i % 12 === 0 ? F.PUNCH : 0;
    if (m !== (log.filter((l) => l[0] === 0).at(-1)?.[2] ?? 0))
      log.push([0, i, m]);
    F.step(g2, m, 0);
  }
  const again = F.replay(F.STANDARD, [1, 0], log);
  check(
    g2.phase === "over" && g2.winner === 0 && !!again && again.winner === 0,
    "a record replays to the same winner",
  );
  // the roster rules, no mirror and only real fighters
  check(
    validPicks([0, 1]) &&
      !validPicks([3, 3]) &&
      !validPicks([0, 8]) &&
      !validPicks([0, 1.5]),
    "picks need two different real fighters",
  );
  // honk freezes a foe in reach without hurting it
  g = ready([0, 1]);
  g.f[0].x = 400;
  g.f[1].x = 520;
  play(
    g,
    (n) => (n === 1 ? F.UNIQUE : 0),
    () => 0,
    10,
  );
  check(
    g.f[1].hp === F.HP && g.f[1].act === "hit",
    "honk stuns without damage",
  );
  // the lathi reaches far and hits with the damage stat of the tong er mama
  g = ready([2, 1]);
  g.f[0].x = 400;
  g.f[1].x = 630;
  play(
    g,
    (n) => (n === 1 ? F.UNIQUE : 0),
    () => 0,
    16,
  );
  check(
    g.f[1].hp === F.HP - 143,
    `lathi hits from far for 143, took ${F.HP - g.f[1].hp}`,
  );
  // the hard shell takes a little off every hit
  g = ready([1, 0]);
  g.f[0].x = 400;
  g.f[1].x = 480;
  play(
    g,
    (n) => (n === 1 ? F.PUNCH : 0),
    () => 0,
    10,
  );
  check(
    g.f[1].hp === F.HP - 65,
    `hard shell makes a punch cost 65, took ${F.HP - g.f[1].hp}`,
  );
  // the slap hits twice
  g = ready([4, 1]);
  g.f[0].x = 400;
  g.f[1].x = 480;
  play(
    g,
    (n) => (n === 1 ? F.UNIQUE : 0),
    () => 0,
    14,
  );
  check(
    g.f[1].hp === F.HP - 58,
    `slap lands two hits of 29, took ${F.HP - g.f[1].hp}`,
  );
  // gear swallows a hit that would hurt and is used up
  g = ready([1, 7]);
  g.f[0].x = 400;
  g.f[1].x = 480;
  play(
    g,
    (n) => (n === 5 ? F.PUNCH : 0),
    () => F.BLOCK,
    14,
  );
  check(
    g.f[1].hp === F.HP && g.f[1].gear === 1,
    "gear cancels a hit and loses one charge",
  );
  // a feint on a blocker takes the guard away and the next hit does double
  g = ready([6, 1]);
  g.f[0].x = 400;
  g.f[1].x = 480;
  play(
    g,
    (n) => (n === 1 ? F.UNIQUE : n === 18 ? F.PUNCH : 0),
    () => F.BLOCK,
    30,
  );
  check(
    g.f[1].hp === F.HP - 118,
    `feint then punch does double, took ${F.HP - g.f[1].hp}`,
  );
  // the book smart perk slows the foe after a hit
  g = ready([4, 1]);
  g.f[0].x = 400;
  g.f[1].x = 480;
  play(
    g,
    (n) => (n === 1 ? F.PUNCH : 0),
    () => 0,
    10,
  );
  check(g.f[1].slow > 0, "book smart slows the foe after a hit");
  check(
    F.replay(F.STANDARD, [1, 0], [[0, 5, 999]]) === null &&
      F.replay(
        F.STANDARD,
        [1, 0],
        [
          [0, 9, 1],
          [0, 4, 1],
        ],
      ) === null,
    "bad records are refused",
  );
}

// one bot on a real socket, plays on the lockstep engine and gives back what the room announced
function fightBot(
  cookie: string,
  match: string,
  want: number,
  plan: (g: F.Fight, seat: 0 | 1, r: F.Rules) => number,
): Promise<{
  seat: number;
  over: any;
  rules: F.Rules;
  picks: [number, number];
  clashed: boolean;
}> {
  return new Promise((resolve, reject) => {
    const ws = new (WebSocket as any)(
      BASE.replace("http", "ws") + "/api/fight?m=" + match,
      { headers: { Cookie: cookie, Origin: BASE } },
    );
    let seat: 0 | 1 = 0;
    let lock: Lock | null = null;
    let rules: F.Rules = F.STANDARD;
    let picks: [number, number] = [0, 1];
    let clashed = false;
    const timers: any[] = [];
    const stop = () =>
      timers.forEach((t) => (clearInterval(t), clearTimeout(t)));
    const fail = setTimeout(
      () => (stop(), ws.close(), reject(new Error("fight bot timed out"))),
      150_000,
    );
    ws.onerror = () => (stop(), reject(new Error("socket error")));
    ws.onmessage = (e: any) => {
      const m = JSON.parse(String(e.data));
      if (process.env.DEBUG_FIGHT && m.t !== "in")
        console.log(cookie.slice(4, 8), JSON.stringify(m).slice(0, 160));
      if (m.t === "meet") {
        seat = m.seat;
        const sent = performance.now();
        timers.push(
          setTimeout(
            () =>
              ws.send(
                JSON.stringify({
                  t: "ready",
                  rtt: 40 + (performance.now() - sent) * 0,
                  pick: want,
                }),
              ),
            200,
          ),
        );
      } else if (m.t === "clash") {
        // the other bot holds that fighter, take the next one
        clashed = true;
        ws.send(
          JSON.stringify({
            t: "ready",
            rtt: 40,
            pick: (m.pick + 1) % FIGHTER_COUNT,
          }),
        );
      } else if (m.t === "go") {
        rules = F.TWISTS.find((w) => w.id === m.rules)?.rules ?? F.STANDARD;
        picks = m.picks;
        lock = new Lock(rules, m.picks, m.d, seat);
        // a step every 20 ms and a message every 60 ms like the phone
        timers.push(
          setInterval(() => lock && lock.tick(plan(lock.g, seat, rules)), 20),
        );
        timers.push(
          setInterval(() => lock && ws.send(JSON.stringify(lock.flush())), 60),
        );
      } else if (m.t === "in") lock?.remote(m.f, m.c);
      else if (m.t === "over") {
        clearTimeout(fail);
        stop();
        ws.close();
        resolve({ seat, over: m, rules, picks, clashed });
      }
    };
  });
}

// two guests meet in the arena, fight on real sockets and the room must agree with both screens
async function arena() {
  const a = await player("Ar");
  const b = await player("Br");
  // the arena queue pairs two waiting players
  const [, s1] = await a("/api/arena", {});
  const [, s2] = await b("/api/arena", {});
  let m1 = s1.state === "matched" ? s1.match : null;
  const m2 = s2.state === "matched" ? s2.match : null;
  if (!m1 && !m2) {
    const [, p] = await a("/api/arena");
    m1 = p.state === "matched" ? p.match : null;
  }
  const match = m1 ?? m2;
  check(!!match, "arena pairs two waiting players");
  if (!match) return;
  // strangers cannot enter the room
  const stranger = await player("Cr");
  try {
    const bad = new (WebSocket as any)(
      BASE.replace("http", "ws") + "/api/fight?m=" + match,
      { headers: { Cookie: stranger.cookie(), Origin: BASE } },
    );
    const code = await new Promise<string>(
      (r) => (
        (bad.onerror = () => r("refused")),
        (bad.onopen = () => r("open"))
      ),
    );
    check(
      code === "refused",
      "a player who is not in the fight cannot open its socket",
    );
  } catch {
    check(true, "a player who is not in the fight cannot open its socket");
  }
  // seat 0 walks up and punches, seat 1 stands still
  const attack = (g: F.Fight, seat: 0 | 1, r: F.Rules) => {
    if (seat === 1) return 0;
    const gap = g.f[1].x - g.f[0].x;
    // today's twist may switch off the punch, then the kick does the work
    return gap > 90
      ? F.RIGHT
      : g.tick % 20 === 0
        ? r.punch
          ? F.PUNCH
          : F.KICK
        : 0;
  };
  // the one who waited longest sits in seat 0
  const [ra, rb] = await Promise.all([
    fightBot(a.cookie(), match, 2, attack),
    fightBot(b.cookie(), match, 2, attack),
  ]);
  const attacker = ra.seat === 0 ? ra : rb;
  check(
    ra.clashed !== rb.clashed &&
      ra.picks[0] !== ra.picks[1] &&
      ra.picks.join() === rb.picks.join(),
    "two players who picked the same fighter get a clash, the later one picks again, both see the same pair",
  );
  check(
    ra.over.winner === rb.over.winner && ra.over.winner === 0,
    `both screens and the room agree, seat 0 won ${ra.over.wins[0]} to ${ra.over.wins[1]}`,
  );
  check(
    attacker.over.end?.won === true && attacker.over.end.replay?.length === 8,
    "the room reported to the database and a replay was saved",
  );
  const [st, rep] = await a("/api/replay?id=" + attacker.over.end.replay);
  const again =
    st === 200 ? F.replay(attacker.rules, rep.picks, rep.log) : null;
  check(
    !!again && again.winner === 0,
    "the saved replay plays to the same winner",
  );
}

// ---------- run ----------

if (process.env.ONLY !== "arena") await fast();
engine();
// the three real time rounds run side by side
await Promise.all(
  process.env.ONLY === "arena"
    ? [arena()]
    : [
        departure(),
        chase("moderate", "Watchman Run"),
        chase("hard", "Getaway Run"),
        arena(),
      ],
);
void lightAt;
console.log(
  failed ? `\n${failed} check(s) failed` : "\nall game checks passed",
);
process.exit(failed ? 1 : 0);
