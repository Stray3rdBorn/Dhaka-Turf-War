// the server, the only place allowed to decide what the map looks like

// the list of areas, generated from the map data
import { AREA_LIST } from "../shared/mapGraph";
// the shape of the map data
// the sky data shape
import type { SkyState, Weather } from "../shared/skyState";
// the game database class has to be exported from the main file so Cloudflare can find it
export { World } from "./World";
// the live fight room class, Cloudflare finds it here too
export { Match } from "./Match";
import type { World } from "./World";
// the database as a typed handle, there is only one, named main
const db = (env: Env) =>
  env.WORLD.getByName("main") as unknown as DurableObjectStub<World>;
// the shared rules and shapes
import type { Outcome } from "../shared/api";
import { cleanNickname } from "../shared/nickname";
import {
  SOLO_REWARD,
  bonusFor,
  chaseRun,
  departRun,
  DEPART,
  type Kind,
} from "../shared/solo";
import { TICK_MS } from "../shared/chase";

// milliseconds in one day
const DAY = 86_400_000;
// Dhaka is six hours ahead of UTC all year
const DHAKA_OFFSET = 6 * 3_600_000;
// the first day of the first season, counted in whole days since 1970 (21 December 2026, Dhaka time)
const SEASON_START = Math.floor(Date.UTC(2026, 11, 21) / DAY);
// each season lasts five days, making the six-season loop 30 days
const SEASON_DAYS = 5;

// weather choices for each season in order, a name listed twice is twice as likely
const WEATHER_BY_SEASON: Weather[][] = [
  // Grishma
  ["clear", "clear", "haze", "storm"],
  // Borsha
  ["drizzle", "rain", "rain", "thunder"],
  // Sharat
  ["clear", "clouds", "clouds", "drizzle"],
  // Hemanta
  ["clear", "clear", "haze"],
  // Sheet
  ["fog", "fog", "clear"],
  // Basanta
  ["clear", "clear", "petals"],
];

// turns a day number into a repeatable random number between 0 and 1
function roll(day: number): number {
  // mix the day number so neighbouring days give very different results
  let t = (day + 0x6d2b79f5) | 0;
  // first scramble
  t = Math.imul(t ^ (t >>> 15), t | 1);
  // second scramble
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  // last scramble, then shrink the result into the 0 to 1 range
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// works out the season and the weather for a moment in time
function skyAt(now: number): SkyState {
  // the Dhaka calendar day, it changes at midnight in Dhaka
  const day = Math.floor((now + DHAKA_OFFSET) / DAY);
  // how many full seasons have passed since the start, the extra modulo keeps dates before the start valid
  const season = ((Math.floor((day - SEASON_START) / SEASON_DAYS) % 6) + 6) % 6;
  // the weather choices of this season
  const choices = WEATHER_BY_SEASON[season];
  // the day number picks one choice, so everyone gets the same weather all day
  const weather = choices[Math.floor(roll(day) * choices.length)];
  // send the server clock along with it
  return { now, season, weather };
}

// sends data back as JSON with safe headers, extra headers are for the guest cookie
function reply(
  data: unknown,
  status = 200,
  extra?: Record<string, string>,
): Response {
  // build the answer
  return Response.json(data, {
    // success or error number
    status,
    // never cache live scores and never guess the file type
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extra,
    },
  });
}

// turns raw bytes into URL safe text
const b64 = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

// the signing key made from the secret
const keyFor = (secret: string) =>
  crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );

// the signature of a piece of text
const sign = async (secret: string, text: string) =>
  b64(
    await crypto.subtle.sign(
      "HMAC",
      await keyFor(secret),
      new TextEncoder().encode(text),
    ),
  );

// compares two texts in a way that does not leak where they differ
function same(a: string, b: string): boolean {
  // different length can never match
  if (a.length !== b.length) return false;
  // collect every difference instead of stopping at the first
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  // zero means identical
  return diff === 0;
}

// finds the guest id in the cookie, or makes a new one, cookie is a random id plus its signature
async function guest(
  request: Request,
  env: Env,
): Promise<{ id: string; cookie?: string }> {
  // read the cookie header
  const raw = /(?:^|; )gid=([^;]+)/.exec(
    request.headers.get("Cookie") ?? "",
  )?.[1];
  // split into id and signature
  const [id, sig] = raw?.split(".") ?? [];
  // a good cookie has a valid id and a matching signature
  if (
    id &&
    sig &&
    /^[0-9a-f-]{36}$/.test(id) &&
    same(sig, await sign(env.SECRET, id))
  )
    return { id };
  // otherwise create a fresh guest
  const fresh = crypto.randomUUID();
  // the cookie scripts cannot read, only sent over HTTPS, kept for a year
  return {
    id: fresh,
    cookie: `gid=${fresh}.${await sign(env.SECRET, fresh)}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`,
  };
}

// reads a small JSON body, returns null when it is too big or broken
async function body(request: Request): Promise<Record<string, unknown> | null> {
  // only JSON, from this site's own pages
  if (!request.headers.get("Content-Type")?.startsWith("application/json"))
    return null;
  if (request.headers.get("Origin") !== new URL(request.url).origin)
    return null;
  // read at most 20 thousand characters
  const text = await request.text();
  if (text.length > 20_000) return null;
  // parse it
  try {
    const data = JSON.parse(text);
    return data && typeof data === "object" && !Array.isArray(data)
      ? data
      : null;
  } catch {
    return null;
  }
}

// the time of the last move in a record, used to catch records longer than the real elapsed time
function endOf(kind: Kind, data: unknown): number {
  // a list of moves, each a list starting with a time
  if (!Array.isArray(data)) return 0;
  // the last move starts with its time
  const last = data[data.length - 1];
  const at = Array.isArray(last) ? Number(last[0]) || 0 : 0;
  // chase records count in ticks, The Departure checks its own timing
  return kind === "moderate" || kind === "hard" ? at * TICK_MS : 0;
}

// Cloudflare calls this for every /api request
export default {
  // runs once per request
  async fetch(request: Request, env: Env): Promise<Response> {
    // pull out the path part of the link
    const { pathname } = new URL(request.url);
    // read only doors
    // the profile door sends one player's profile, a name in the query picks a player, no name means the caller
    if (pathname === "/api/profile") {
      if (request.method !== "GET")
        return reply({ error: "method not allowed" }, 405);
      const world = db(env);
      const asked = new URL(request.url).searchParams.get("name");
      const g = await guest(request, env);
      const extra = g.cookie ? { "Set-Cookie": g.cookie } : undefined;
      // a named lookup goes through the same name rules as a claim
      const id =
        asked === null
          ? g.id
          : (() => {
              const n = cleanNickname(asked);
              return n ? n : null;
            })();
      const owner = asked === null ? id : id ? await world.idOf(id) : null;
      const profile = owner ? await world.profile(owner) : null;
      return profile
        ? reply(profile, 200, extra)
        : reply({ error: "no profile" }, 404, extra);
    }
    // the gang door sends the caller's gang or the open gangs of the caller's area, a code in the query shows what an invite leads to
    if (pathname === "/api/gang" && request.method === "GET") {
      const world = db(env);
      const g = await guest(request, env);
      const extra = g.cookie ? { "Set-Cookie": g.cookie } : undefined;
      const code = new URL(request.url).searchParams.get("code");
      // invite codes are ten letters and digits, anything else is refused early
      if (code !== null) {
        const line = /^[A-Z0-9]{10}$/.test(code)
          ? await world.gangByCode(code)
          : null;
        return line
          ? reply(line, 200, extra)
          : reply({ error: "nogang" }, 404, extra);
      }
      return reply(await world.gangInfo(g.id), 200, extra);
    }
    // the weekly boards, public
    if (pathname === "/api/leaderboard") {
      if (request.method !== "GET")
        return reply({ error: "method not allowed" }, 405);
      return reply(await db(env).leaderboard());
    }
    if (
      pathname === "/api/map" ||
      pathname === "/api/sky" ||
      pathname === "/api/me"
    ) {
      // reading only
      if (request.method !== "GET")
        return reply({ error: "method not allowed" }, 405);
      // the sky door sends the season, the weather and the server clock
      if (pathname === "/api/sky") return reply(skyAt(Date.now()));
      // the map door sends the map
      if (pathname === "/api/map") return reply(await db(env).map());
      // the me door sets the guest cookie and sends the player's public data
      const g = await guest(request, env);
      return reply(
        await db(env).me(g.id),
        200,
        g.cookie ? { "Set-Cookie": g.cookie } : undefined,
      );
    }
    // the fighter door sends the look and the streak of the caller
    if (pathname === "/api/fighter") {
      if (request.method !== "GET")
        return reply({ error: "method not allowed" }, 405);
      const g = await guest(request, env);
      return reply(
        await db(env).fighterInfo(g.id),
        200,
        g.cookie ? { "Set-Cookie": g.cookie } : undefined,
      );
    }
    // a saved fight for the replay page, public by its secret looking id
    if (pathname === "/api/replay") {
      if (request.method !== "GET")
        return reply({ error: "method not allowed" }, 405);
      const id = new URL(request.url).searchParams.get("id");
      const data =
        id && /^[a-z0-9]{8}$/.test(id) ? await db(env).replayOf(id) : null;
      return data ? reply(data) : reply({ error: "no replay" }, 404);
    }
    // the raid state, the arena queue
    if (
      pathname === "/api/fightstate" ||
      (pathname === "/api/arena" && request.method === "GET")
    ) {
      if (request.method !== "GET")
        return reply({ error: "method not allowed" }, 405);
      const g = await guest(request, env);
      const extra = g.cookie ? { "Set-Cookie": g.cookie } : undefined;
      if (pathname === "/api/arena")
        return reply(await db(env).arenaPoll(g.id), 200, extra);
      const fight = Number(new URL(request.url).searchParams.get("fight"));
      return Number.isInteger(fight)
        ? reply(await db(env).fightState(g.id, fight), 200, extra)
        : reply({ error: "bad request" }, 400, extra);
    }
    // the live fight socket, only players the database seated can enter the room
    if (pathname === "/api/fight") {
      if (request.headers.get("Upgrade") !== "websocket")
        return reply({ error: "bad request" }, 426);
      // pages of other sites cannot open sockets for the player
      if (request.headers.get("Origin") !== new URL(request.url).origin)
        return reply({ error: "bad request" }, 403);
      // the room name is a random id
      const m = new URL(request.url).searchParams.get("m");
      if (!m || !/^[0-9a-f-]{36}$/.test(m))
        return reply({ error: "bad request" }, 400);
      // a request without a valid cookie is a new guest and has no seat
      const g = await guest(request, env);
      if (g.cookie) return reply({ error: "nofight" }, 403);
      const seat = await db(env).seatFor(g.id, m);
      if (!seat) return reply({ error: "nofight" }, 403);
      // the seat travels in a header only this door can set
      const headers = new Headers(request.headers);
      headers.set("X-Seat", JSON.stringify(seat));
      return env.MATCH.getByName(m).fetch(new Request(request, { headers }));
    }
    // writing doors
    if (
      pathname === "/api/claim" ||
      pathname === "/api/raid" ||
      pathname === "/api/accept" ||
      pathname === "/api/look" ||
      pathname === "/api/arena" ||
      pathname === "/api/challenge" ||
      pathname === "/api/submit" ||
      pathname === "/api/gang" ||
      pathname === "/api/rehome"
    ) {
      // writing only
      if (request.method !== "POST")
        return reply({ error: "method not allowed" }, 405);
      // checked JSON body
      const data = await body(request);
      if (!data) return reply({ error: "bad request" }, 400);
      // the guest, a request without a valid cookie is a new guest and cannot hold an old ticket
      const g = await guest(request, env);
      // the database
      const world = db(env);
      // cookie header for new guests
      const extra = g.cookie ? { "Set-Cookie": g.cookie } : undefined;

      // claim a nickname and a home area
      if (pathname === "/api/claim") {
        // the nickname after cleaning, the home must be a real area
        const nickname = cleanNickname(data.nickname);
        const home = AREA_LIST.find((area) => area.id === data.home)?.id;
        if (!nickname || !home)
          return reply({ error: "invalid name or area" }, 400, extra);
        // try to save it
        const result = await world.claim(g.id, nickname, home);
        if (result !== "ok") return reply({ error: result }, 409, extra);
        // send the fresh public data
        return reply(await world.me(g.id), 200, extra);
      }

      // gang actions, every rule is checked in the database object
      if (pathname === "/api/gang") {
        // only known actions
        const action = data.action;
        if (typeof action !== "string")
          return reply({ error: "bad" }, 400, extra);
        // a gang name follows the nickname rules
        const name = action === "create" ? cleanNickname(data.name) : undefined;
        if (action === "create" && !name)
          return reply({ error: "bad name" }, 400, extra);
        const result = await world.gangAct(g.id, {
          action,
          name: name ?? undefined,
          open: typeof data.open === "boolean" ? data.open : undefined,
          gang: Number.isInteger(data.gang) ? (data.gang as number) : undefined,
          code:
            typeof data.code === "string" && /^[A-Z0-9]{10}$/.test(data.code)
              ? data.code
              : undefined,
          nickname:
            typeof data.nickname === "string"
              ? data.nickname.slice(0, 32)
              : undefined,
          rank: Number.isInteger(data.rank) ? (data.rank as number) : undefined,
        });
        if (result !== "ok") return reply({ error: result }, 409, extra);
        return reply(await world.gangInfo(g.id), 200, extra);
      }

      // change the home area after a weekly reset
      if (pathname === "/api/rehome") {
        const home = AREA_LIST.find((area) => area.id === data.home)?.id;
        if (!home) return reply({ error: "invalid area" }, 400, extra);
        const result = await world.rehome(g.id, home);
        if (result !== "ok") return reply({ error: result }, 409, extra);
        return reply(await world.me(g.id), 200, extra);
      }

      // start a raid on a block
      if (pathname === "/api/raid") {
        if (typeof data.block !== "string")
          return reply({ error: "bad request" }, 400, extra);
        const out = await world.raid(g.id, data.block);
        return typeof out === "string"
          ? reply({ error: out }, 409, extra)
          : reply(out, 200, extra);
      }
      // accept a raid call
      if (pathname === "/api/accept") {
        if (!Number.isInteger(data.fight))
          return reply({ error: "bad request" }, 400, extra);
        const out = await world.acceptCall(g.id, data.fight as number);
        return typeof out === "string"
          ? reply({ error: out }, 409, extra)
          : reply(out, 200, extra);
      }
      // save a look
      if (pathname === "/api/look") {
        const result = await world.setLook(
          g.id,
          data.body,
          data.band,
          data.style,
        );
        if (result !== "ok") return reply({ error: result }, 409, extra);
        return reply(await world.fighterInfo(g.id), 200, extra);
      }
      // join or leave the arena queue
      if (pathname === "/api/arena") {
        if (data.action === "leave") {
          await world.arenaLeave(g.id);
          return reply({ state: "none" }, 200, extra);
        }
        const out = await world.arenaJoin(g.id);
        return typeof out === "string"
          ? reply({ error: out }, 409, extra)
          : reply(out, 200, extra);
      }

      // ask for a challenge
      if (pathname === "/api/challenge") {
        // only the three solo kinds
        const kind = data.kind;
        if (kind !== "easy" && kind !== "moderate" && kind !== "hard")
          return reply({ error: "bad kind" }, 400, extra);
        // an attack names a block, practice names none
        const block = typeof data.block === "string" ? data.block : null;
        // get a ticket or a short reason why not
        const ticket = await world.begin(g.id, kind, block);
        if (ticket === "slow") return reply({ error: "slow down" }, 429, extra);
        if (typeof ticket === "string")
          return reply({ error: ticket }, 409, extra);
        return reply(ticket, 200, extra);
      }

      // hand in a finished challenge
      if (typeof data.nonce !== "string")
        return reply({ error: "bad request" }, 400, extra);
      // use up the ticket
      const ticket = await world.finish(g.id, data.nonce);
      if (!ticket)
        return reply({ error: "unknown or used ticket" }, 400, extra);
      // real time since the ticket was issued
      const elapsed = Date.now() - ticket.issued;
      // nothing can be finished in under a third of a second or left open for five minutes
      if (elapsed < 300 || elapsed > 300_000)
        return reply({ error: "bad timing" }, 400, extra);
      // the record cannot claim to be longer than the time that really passed
      if (endOf(ticket.kind, data.data) > elapsed + 1500)
        return reply({ error: "bad timing" }, 400, extra);

      // a solo challenge is checked by its rules, Traffic Run from the picks kept on the server, the chases by replaying the record
      let won = false;
      let left = 0;
      if (ticket.kind === "easy") {
        // replay the taps on the city of the seed
        const run = departRun(ticket.seed, data.data);
        if (!run) return reply({ error: "rejected" }, 400, extra);
        // no tap can come from the future, and the drive cannot be faster than the real clock
        const end = run.won ? run.arrive : DEPART.deadline;
        if (run.lastTap > elapsed + 500 || end > elapsed + 1500)
          return reply({ error: "bad timing" }, 400, extra);
        won = run.won;
        left = run.left;
      } else {
        // play the record
        const run = chaseRun(
          ticket.kind as "moderate" | "hard",
          ticket.seed,
          data.data,
        );
        if (!run) return reply({ error: "rejected" }, 400, extra);
        // nobody can play faster than the clock
        if (run.tick * TICK_MS > elapsed + 2500)
          return reply({ error: "bad timing" }, 400, extra);
        won = run.won;
        left = run.left;
      }
      // rewards only on a win, the base points plus a point for each second left
      const bonus = won
        ? bonusFor(ticket.kind as "easy" | "moderate" | "hard", left)
        : 0;
      const reward = won
        ? {
            points:
              SOLO_REWARD[ticket.kind as "easy" | "moderate" | "hard"].points +
              bonus,
            splash:
              SOLO_REWARD[ticket.kind as "easy" | "moderate" | "hard"].splash,
          }
        : { points: 0, splash: 0 };
      // no block behind it means practice, it never counts as battle points
      const practice = !ticket.ref;
      const total = await world.award(
        g.id,
        ticket.kind,
        reward.points,
        !practice,
      );
      const out: Outcome = {
        won,
        points: reward.points,
        splash: reward.splash,
        total,
        left,
        bonus,
      };
      // an attack lands on the block
      if (ticket.ref) {
        out.area = ticket.ref;
        if (won) {
          const push = await world.solo(
            g.id,
            ticket.kind,
            ticket.ref,
            ticket.mult,
          );
          out.splash = push.gain;
          out.flipped = push.flipped;
        } else out.splash = 0;
        // the log line for this attack
        await world.note(
          g.id,
          "attack",
          ticket.kind,
          ticket.ref,
          0,
          reward.points,
          out.splash,
          won ? "won" : "lost",
        );
      } else
        await world.note(
          g.id,
          "practice",
          ticket.kind,
          null,
          0,
          reward.points,
          0,
          "done",
        );
      return reply(out, 200, extra);
    }
    // nothing else exists
    return reply({ error: "not found" }, 404);
  },
};
