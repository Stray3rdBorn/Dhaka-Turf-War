// the game database, one Durable Object with its own SQLite file keeps every player, block, duel and score

// base class that gives the object its storage
import { DurableObject } from "cloudflare:workers";
// area names for the news feed
import { AREA_LIST } from "../shared/mapGraph";
// what the browser is told about a player or a challenge
import type {
  ArenaState,
  Challenge,
  FightEnd,
  FightState,
  FighterInfo,
  Me,
  ReplayData,
} from "../shared/api";
// fight rules and looks
import { twistOf } from "../shared/fight";
import {
  DEFAULT_LOOK,
  STYLE_UNLOCK,
  isColour,
  unlockedStyles,
} from "../shared/look";
// the seat the match room needs
import type { Seat } from "./Match";
// the shape of the map
import type { BlockState, MapState } from "../shared/mapState";
// the numbers behind takeovers
import {
  BULLET_MAX,
  BULLET_MS,
  CALL_MS,
  COOLDOWN_MS,
  DEFEND_LOSS,
  DEFEND_POINTS,
  DUEL_GAIN,
  FIGHT_POINTS,
  FLOOR,
  FULL_MS,
  LIVE_GRACE_MS,
  LOCKOUT_MS,
  REDUCED,
  SHIELD_MS,
  UNOPPOSED,
  UNOPPOSED_POINTS,
  WEEK_MS,
  isWar,
  strength,
  weekStart,
} from "../shared/rules";
// the challenge kinds and solo rewards
import { SOLO_REWARD, type Kind } from "../shared/solo";
// gangs and leaderboards
import {
  GANG_MAX,
  LEADER,
  type GangInfo,
  type GangLine,
  type GangView,
  type Leaderboard,
} from "../shared/gang";
// the profile shape
import type { AreaStat, Profile, Record3, SoloStat } from "../shared/profile";

// what a log or run line is called, the solo kinds and the live fight
type Label = Kind | "duel";

// a fight row as it sits in the database
type FightRow = {
  id: number;
  match: string;
  mode: "raid" | "arena";
  area: string | null;
  a: string;
  b: string | null;
  team: string | null;
  gain: number;
  created: number;
  accepted: number;
  state: string;
  twist: string;
  splash: number;
  flip: number;
  points: number;
};

// a challenge as it sits in the database
export type StoredChallenge = {
  kind: Kind;
  seed: number;
  issued: number;
  ref: string | null;
  duel: number | null;
  mult: number;
};

// what an attack did to the map
export type Push = { gain: number; flipped: boolean };

// rounds to two decimals so shares never drift
const r2 = (n: number) => Math.round(n * 100) / 100;

// the object
export class World extends DurableObject<Env> {
  // runs when the object wakes up
  constructor(ctx: DurableObjectState, env: Env) {
    // let the base class set itself up
    super(ctx, env);
    // make the tables before any request is handled
    ctx.blockConcurrencyWhile(async () => {
      // short name for the database
      const sql = ctx.storage.sql;
      // players: one row per guest, the nickname must be unique ignoring capital letters
      sql.exec(
        `CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, nickname TEXT UNIQUE COLLATE NOCASE, home TEXT, points INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL)`,
      );
      // challenges: one row per ticket handed out, done flips to 1 the moment it is used
      sql.exec(
        `CREATE TABLE IF NOT EXISTS challenges (nonce TEXT PRIMARY KEY, player TEXT NOT NULL, kind TEXT NOT NULL, seed INTEGER NOT NULL, issued INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0)`,
      );
      // runs: the score history
      sql.exec(
        `CREATE TABLE IF NOT EXISTS runs (id INTEGER PRIMARY KEY AUTOINCREMENT, player TEXT NOT NULL, kind TEXT NOT NULL, points INTEGER NOT NULL, at INTEGER NOT NULL)`,
      );
      // shares: how much of a block each team holds
      sql.exec(
        `CREATE TABLE IF NOT EXISTS shares (area TEXT NOT NULL, team TEXT NOT NULL, pct REAL NOT NULL, PRIMARY KEY (area, team))`,
      );
      // blocks: the owner and the shield of blocks that were ever taken
      sql.exec(
        `CREATE TABLE IF NOT EXISTS blocks (area TEXT PRIMARY KEY, owner TEXT NOT NULL, locked_until INTEGER NOT NULL)`,
      );
      // hits: when a player last hit a block, for the cooldown
      sql.exec(
        `CREATE TABLE IF NOT EXISTS hits (player TEXT NOT NULL, area TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player, area))`,
      );
      // fights: raids waiting for a defender, live fights and finished ones, the match id is the secret name of the room
      sql.exec(
        `CREATE TABLE IF NOT EXISTS fights (id INTEGER PRIMARY KEY AUTOINCREMENT, match TEXT NOT NULL UNIQUE, mode TEXT NOT NULL, area TEXT, a TEXT NOT NULL, b TEXT, team TEXT, gain REAL NOT NULL DEFAULT 0, created INTEGER NOT NULL, accepted INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL, twist TEXT NOT NULL DEFAULT 'standard', splash REAL NOT NULL DEFAULT 0, flip INTEGER NOT NULL DEFAULT 0, points INTEGER NOT NULL DEFAULT 0)`,
      );
      // fighters: the look and the win streak of a player
      sql.exec(
        `CREATE TABLE IF NOT EXISTS fighters (player TEXT PRIMARY KEY, body TEXT NOT NULL DEFAULT '${DEFAULT_LOOK.body}', band TEXT NOT NULL DEFAULT '${DEFAULT_LOOK.band}', style INTEGER NOT NULL DEFAULT 0, streak INTEGER NOT NULL DEFAULT 0, best INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0, losses INTEGER NOT NULL DEFAULT 0, last_foe TEXT)`,
      );
      // h2h: the score between two players, the smaller id comes first
      sql.exec(
        `CREATE TABLE IF NOT EXISTS h2h (a TEXT NOT NULL, b TEXT NOT NULL, wa INTEGER NOT NULL DEFAULT 0, wb INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (a, b))`,
      );
      // queue: players waiting in the arena
      sql.exec(
        `CREATE TABLE IF NOT EXISTS queue (player TEXT PRIMARY KEY, since INTEGER NOT NULL, match TEXT)`,
      );
      // replays: every fight as a short list of button changes
      sql.exec(
        `CREATE TABLE IF NOT EXISTS replays (id TEXT PRIMARY KEY, at INTEGER NOT NULL, data TEXT NOT NULL)`,
      );
      // lockouts: a player who lost a duel on a block cannot hit it until the time runs out
      sql.exec(
        `CREATE TABLE IF NOT EXISTS lockouts (player TEXT NOT NULL, area TEXT NOT NULL, until INTEGER NOT NULL, PRIMARY KEY (player, area))`,
      );
      // log: one row per attack, defence or practice round, the profile is built from it
      sql.exec(
        `CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, player TEXT NOT NULL, role TEXT NOT NULL, kind TEXT NOT NULL, area TEXT, score INTEGER NOT NULL, points INTEGER NOT NULL, splash REAL NOT NULL, result TEXT NOT NULL, duel INTEGER, at INTEGER NOT NULL)`,
      );
      // seen: the layouts a player got lately, so the same maze or city never comes twice within a hundred rounds
      sql.exec(
        `CREATE TABLE IF NOT EXISTS seen (id INTEGER PRIMARY KEY AUTOINCREMENT, player TEXT NOT NULL, kind TEXT NOT NULL, seed INTEGER NOT NULL)`,
      );
      // meta: small facts like the week the map belongs to
      sql.exec(
        `CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
      );
      // gangs: tied to a home area, the code is the invite
      sql.exec(
        `CREATE TABLE IF NOT EXISTS gangs (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE COLLATE NOCASE, area TEXT NOT NULL, open INTEGER NOT NULL, code TEXT NOT NULL UNIQUE, created INTEGER NOT NULL)`,
      );
      // gang members: a player is in one gang at most
      sql.exec(
        `CREATE TABLE IF NOT EXISTS gang_members (player TEXT PRIMARY KEY, gang INTEGER NOT NULL, rank INTEGER NOT NULL, joined INTEGER NOT NULL)`,
      );
      // events: the news feed
      sql.exec(
        `CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, text TEXT NOT NULL)`,
      );
      // columns added later, adding twice throws so each one is tried on its own
      for (const col of [
        "players ADD COLUMN bullets INTEGER NOT NULL DEFAULT 3",
        "players ADD COLUMN bullet_clock INTEGER NOT NULL DEFAULT 0",
        "challenges ADD COLUMN ref TEXT",
        "challenges ADD COLUMN duel INTEGER",
        "challenges ADD COLUMN mult REAL NOT NULL DEFAULT 1",
        "players ADD COLUMN home_open INTEGER NOT NULL DEFAULT 0",
      ]) {
        try {
          sql.exec(`ALTER TABLE ${col}`);
        } catch {
          // the column is already there
        }
      }
      // the shooting duel is gone, its table and its practice bests go with it
      if (
        !sql.exec(`SELECT 1 FROM meta WHERE key = 'fight8'`).toArray().length
      ) {
        sql.exec("DROP TABLE IF EXISTS duels");
        sql.exec(`DELETE FROM log WHERE role = 'practice' AND kind = 'duel'`);
        sql.exec(`DELETE FROM challenges WHERE kind = 'duel'`);
        sql.exec(`INSERT INTO meta (key, value) VALUES ('fight8', '1')`);
      }
      // the old solo games are gone, their practice bests are wiped once
      if (
        !sql.exec(`SELECT 1 FROM meta WHERE key = 'solo7'`).toArray().length
      ) {
        sql.exec(
          `DELETE FROM log WHERE role = 'practice' AND kind IN ('easy', 'moderate', 'hard')`,
        );
        sql.exec(`INSERT INTO meta (key, value) VALUES ('solo7', '1')`);
      }
    });
  }

  // shortcut to the database
  private get sql() {
    return this.ctx.storage.sql;
  }

  // refills bullets from the clock and returns the stock and the time of the next one
  private stock(
    id: string,
    now: number,
  ): { bullets: number; next: number | null } {
    // read the stored numbers
    const row = this.sql
      .exec<{
        bullets: number;
        bullet_clock: number;
      }>("SELECT bullets, bullet_clock FROM players WHERE id = ?", id)
      .one();
    let bullets = row.bullets;
    let clock = row.bullet_clock;
    // a full hand keeps the clock at now so the first spent bullet starts the timer
    if (bullets >= BULLET_MAX) {
      bullets = BULLET_MAX;
      clock = now;
    } else {
      // whole hours since the clock started
      const add = Math.floor((now - clock) / BULLET_MS);
      if (add > 0) {
        bullets = Math.min(BULLET_MAX, bullets + add);
        clock = bullets >= BULLET_MAX ? now : clock + add * BULLET_MS;
      }
    }
    // save it
    this.sql.exec(
      "UPDATE players SET bullets = ?, bullet_clock = ? WHERE id = ?",
      bullets,
      clock,
      id,
    );
    // the next bullet comes one hour after the clock
    return { bullets, next: bullets >= BULLET_MAX ? null : clock + BULLET_MS };
  }

  // creates the player row on first sight and returns what the browser may know
  me(id: string): Me {
    // current time
    const now = Date.now();
    // a new week wipes the map first
    this.ensureWeek(now);
    // insert does nothing when the row already exists
    this.sql.exec(
      "INSERT OR IGNORE INTO players (id, created, bullet_clock) VALUES (?, ?, ?)",
      id,
      now,
      now,
    );
    // bullets first, it also saves the refill
    const stock = this.stock(id, now);
    // read the row back
    const row = this.sql
      .exec<{
        nickname: string | null;
        home: string | null;
        points: number;
        home_open: number;
      }>("SELECT nickname, home, points, home_open FROM players WHERE id = ?", id)
      .one();
    // when this player last hit each block
    const hits: Record<string, number> = {};
    for (const h of this.sql.exec<{ area: string; at: number }>(
      "SELECT area, at FROM hits WHERE player = ?",
      id,
    ))
      hits[h.area] = h.at;
    // hand over the public fields
    return {
      nickname: row.nickname,
      home: row.home,
      points: row.points,
      team: row.home,
      bullets: stock.bullets,
      nextBullet: stock.next,
      homeOpen: row.home_open === 1,
      hits,
    };
  }

  // sets the nickname and home area once, later changes are refused until the weekly reset
  claim(
    id: string,
    nickname: string,
    home: string,
  ): "ok" | "already" | "taken" {
    // make sure the row exists
    const current = this.me(id);
    // a claimed player cannot change
    if (current.nickname) return "already";
    // another player may own the name
    if (
      this.sql
        .exec("SELECT 1 FROM players WHERE nickname = ?", nickname)
        .toArray().length
    )
      return "taken";
    // save it
    this.sql.exec(
      "UPDATE players SET nickname = ?, home = ? WHERE id = ?",
      nickname,
      home,
      id,
    );
    // done
    return "ok";
  }

  // the shares of one block, a block nobody touched belongs fully to its home team
  private sharesOf(area: string): Record<string, number> {
    // read the rows
    const out: Record<string, number> = {};
    for (const r of this.sql.exec<{ team: string; pct: number }>(
      "SELECT team, pct FROM shares WHERE area = ?",
      area,
    ))
      out[r.team] = r.pct;
    // untouched
    return Object.keys(out).length ? out : { [area]: 100 };
  }

  // the owner and the shield of a block
  private blockOf(area: string): { owner: string; lockedUntil: number } {
    // read the row
    const r = this.sql
      .exec<{
        owner: string;
        locked_until: number;
      }>("SELECT owner, locked_until FROM blocks WHERE area = ?", area)
      .toArray()[0];
    // untouched blocks belong to themselves
    return r
      ? { owner: r.owner, lockedUntil: r.locked_until }
      : { owner: area, lockedUntil: 0 };
  }

  // moves paint: takes percent from other teams and gives it to one team, only is a single team to take from
  private push(
    area: string,
    team: string,
    amount: number,
    now: number,
    only?: string,
  ): Push {
    // current shares
    const sh = this.sharesOf(area);
    // how much a team can lose, the home team keeps its rebel share unless it is the one pushing
    const avail = (t: string) =>
      t === team ? 0 : Math.max(0, (sh[t] ?? 0) - (t === area ? FLOOR : 0));
    // teams to take from
    const pool = only ? [only] : Object.keys(sh);
    // total that can be taken
    const total = pool.reduce((a, t) => a + avail(t), 0);
    // the push is limited by what exists
    const take = Math.min(amount, total);
    // nothing to take
    if (take <= 0) return { gain: 0, flipped: false };
    // every team loses in proportion to what it can lose
    for (const t of pool) if (avail(t) > 0) sh[t] -= (take * avail(t)) / total;
    // the pushing team gains it
    sh[team] = (sh[team] ?? 0) + take;
    // write all shares back, tiny ones are dropped
    this.sql.exec("DELETE FROM shares WHERE area = ?", area);
    for (const [t, p] of Object.entries(sh))
      if (p >= 0.05)
        this.sql.exec(
          "INSERT INTO shares (area, team, pct) VALUES (?, ?, ?)",
          area,
          t,
          r2(p),
        );
    // the biggest team
    const top = Object.entries(sh).sort((a, b) => b[1] - a[1])[0];
    // a team above half that is not the owner takes the block
    if (top[1] > 50 && top[0] !== this.blockOf(area).owner) {
      this.sql.exec(
        "INSERT OR REPLACE INTO blocks (area, owner, locked_until) VALUES (?, ?, ?)",
        area,
        top[0],
        now + SHIELD_MS,
      );
      this.sql.exec(
        "INSERT INTO events (at, text) VALUES (?, ?)",
        now,
        top[0] === area ? `rose:${area}` : `took:${top[0]}:${area}`,
      );
      return { gain: r2(take), flipped: true };
    }
    // no change of owner
    return { gain: r2(take), flipped: false };
  }

  // raids nobody answered land on the block with a smaller push
  private resolveExpired(now: number): void {
    // raids past their call window, and live fights that never reported back
    const rows = this.sql
      .exec<FightRow>(
        `SELECT * FROM fights WHERE mode = 'raid' AND ((state = 'calling' AND created < ?) OR (state = 'live' AND accepted < ?))`,
        now - CALL_MS,
        now - LIVE_GRACE_MS,
      )
      .toArray();
    for (const f of rows) this.landUnopposed(f, now);
  }

  // a raid lands without a fight
  private landUnopposed(f: FightRow, now: number): void {
    // half the push, the attacker still gets paid a little
    const push = this.push(
      f.area!,
      f.team!,
      Math.round(f.gain * UNOPPOSED * 10) / 10,
      now,
    );
    this.sql.exec(
      `UPDATE fights SET state = 'landed', splash = ?, flip = ?, points = ? WHERE id = ?`,
      push.gain,
      push.flipped ? 1 : 0,
      UNOPPOSED_POINTS,
      f.id,
    );
    this.award(f.a, "duel", UNOPPOSED_POINTS);
    this.sql.exec(
      `UPDATE log SET result = 'won', splash = ?, points = ?, score = 0 WHERE duel = ? AND role = 'attack'`,
      push.gain,
      UNOPPOSED_POINTS,
      f.id,
    );
  }

  // the whole map for the browser
  map(): MapState {
    // current time
    const now = Date.now();
    // a new week wipes the map first
    this.ensureWeek(now);
    // land the unanswered duels first
    this.resolveExpired(now);
    // every shares row at once
    const all: Record<string, Record<string, number>> = {};
    for (const r of this.sql.exec<{ area: string; team: string; pct: number }>(
      "SELECT area, team, pct FROM shares",
    ))
      (all[r.area] ??= {})[r.team] = r.pct;
    // owners and shields
    const owners: Record<string, { owner: string; locked_until: number }> = {};
    for (const r of this.sql.exec<{
      area: string;
      owner: string;
      locked_until: number;
    }>("SELECT area, owner, locked_until FROM blocks"))
      owners[r.area] = r;
    // one entry per area
    const blocks: Record<string, BlockState> = {};
    for (const a of AREA_LIST)
      blocks[a.id] = {
        shares: all[a.id] ?? { [a.id]: 100 },
        owner: owners[a.id]?.owner ?? a.id,
        lockedUntil: owners[a.id]?.locked_until ?? 0,
      };
    // raids waiting for defenders
    const duels = this.sql
      .exec<{
        id: number;
        area: string;
        team: string;
        nick: string;
        created: number;
      }>(
        `SELECT f.id, f.area, f.team, p.nickname AS nick, f.created FROM fights f JOIN players p ON p.id = f.a WHERE f.state = 'calling' ORDER BY f.id DESC LIMIT 30`,
      )
      .toArray()
      .map((d) => ({
        id: d.id,
        area: d.area,
        team: d.team,
        by: d.nick,
        expires: d.created + CALL_MS,
      }));
    // the latest takeovers
    const feed = this.sql
      .exec<{
        at: number;
        text: string;
      }>("SELECT at, text FROM events ORDER BY id DESC LIMIT 8")
      .toArray();
    // done
    return { blocks, duels, feed };
  }

  // hands out a challenge ticket for practice, an attack on a block, or a defence of a duel, returns a short error code when not allowed
  begin(id: string, kind: Kind, block: string | null): Challenge | string {
    // make sure the player exists
    const player = this.me(id);
    // current time
    const now = Date.now();
    // tickets are thrown away after an hour
    this.sql.exec("DELETE FROM challenges WHERE issued < ?", now - 3_600_000);
    // more than twelve tickets a minute is not play
    if (
      this.sql
        .exec<{
          n: number;
        }>("SELECT COUNT(*) AS n FROM challenges WHERE player = ? AND issued > ?", id, now - 60_000)
        .one().n >= 12
    )
      return "slow";
    // strength of the hit, only attacks change it
    let mult = 1;
    // the block this ticket belongs to
    let ref: string | null = null;
    // an attack needs a team and a bullet
    if (block) {
      if (!player.team) return "claim";
      if (player.bullets < 1) return "nobullets";
      // only real blocks
      if (!AREA_LIST.some((a) => a.id === block)) return "bad block";
      // the shared attack rules
      const gate = this.attackGate(id, player, block, now);
      if (typeof gate === "string") return gate;
      mult = gate;
      // pay the bullet and note the hit time right away, quitting does not give it back
      this.sql.exec(
        "UPDATE players SET bullets = bullets - 1 WHERE id = ?",
        id,
      );
      this.sql.exec(
        "INSERT OR REPLACE INTO hits (player, area, at) VALUES (?, ?, ?)",
        id,
        block,
        now,
      );
      ref = block;
    }
    // random ticket number and random seed, the chase games never repeat a layout for the same player within a hundred rounds
    const nonce = crypto.randomUUID();
    const seed = this.freshSeed(id, kind);
    // store it
    this.sql.exec(
      "INSERT INTO challenges (nonce, player, kind, seed, issued, ref, duel, mult) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)",
      nonce,
      id,
      kind,
      seed,
      now,
      ref,
      mult,
    );
    // send it to the player
    return { nonce, seed, kind };
  }

  // the rules every attack on a block has to pass, returns the strength factor of the cooldown or a short error code
  private attackGate(
    id: string,
    player: Me,
    block: string,
    now: number,
  ): number | string {
    // the block must not already be yours, and must not be shielded
    const b = this.blockOf(block);
    if (b.owner === player.team) return "yours";
    if (b.lockedUntil > now) return "shielded";
    // a player who lost a fight here is locked out for a while
    const ban = this.sql
      .exec<{
        until: number;
      }>("SELECT until FROM lockouts WHERE player = ? AND area = ?", id, block)
      .toArray()[0];
    if (ban && ban.until > now) return "locked";
    // cooldown on the same block
    const last = this.sql
      .exec<{
        at: number;
      }>("SELECT at FROM hits WHERE player = ? AND area = ?", id, block)
      .toArray()[0]?.at;
    if (last !== undefined) {
      if (now - last < COOLDOWN_MS) return "cooldown";
      if (now - last < FULL_MS) return REDUCED;
    }
    return 1;
  }

  // a new seed for a solo game that this player has not had in the last hundred rounds
  private freshSeed(id: string, kind: string): number {
    // a few tries, a clash is nearly impossible anyway
    let seed = 0;
    for (let i = 0; i < 20; i++) {
      seed = crypto.getRandomValues(new Uint32Array(1))[0];
      if (
        !this.sql
          .exec(
            "SELECT 1 FROM seen WHERE player = ? AND kind = ? AND seed = ?",
            id,
            kind,
            seed,
          )
          .toArray().length
      )
        break;
    }
    // remember it
    this.sql.exec(
      "INSERT INTO seen (player, kind, seed) VALUES (?, ?, ?)",
      id,
      kind,
      seed,
    );
    // forget everything older than the newest hundred
    this.sql.exec(
      "DELETE FROM seen WHERE player = ? AND kind = ? AND id <= COALESCE((SELECT id FROM seen WHERE player = ? AND kind = ? ORDER BY id DESC LIMIT 1 OFFSET 100), 0)",
      id,
      kind,
      id,
      kind,
    );
    return seed;
  }

  // uses up a ticket, returns it once and only once and only to the player it was issued to
  finish(id: string, nonce: string): StoredChallenge | null {
    // find an unused ticket of this player
    const rows = this.sql
      .exec<StoredChallenge>(
        "SELECT kind, seed, issued, ref, duel, mult FROM challenges WHERE nonce = ? AND player = ? AND done = 0",
        nonce,
        id,
      )
      .toArray();
    // nothing found, wrong, used or foreign
    if (!rows.length) return null;
    // burn it before anything else happens
    this.sql.exec("UPDATE challenges SET done = 1 WHERE nonce = ?", nonce);
    // give it back
    return rows[0];
  }

  // gives one bullet back, never above the maximum
  private refund(id: string, now: number): void {
    // bring the stock up to date first
    const have = this.stock(id, now).bullets;
    // a full hand stays as it is
    if (have >= BULLET_MAX) return;
    // one more, and a now full hand restarts the clock
    this.sql.exec(
      "UPDATE players SET bullets = ?, bullet_clock = CASE WHEN ? >= ? THEN ? ELSE bullet_clock END WHERE id = ?",
      have + 1,
      have + 1,
      BULLET_MAX,
      now,
      id,
    );
  }

  // adds points and writes the run into the history, returns the new total
  award(id: string, kind: Label, points: number, battle = true): number {
    // history line
    this.sql.exec(
      "INSERT INTO runs (player, kind, points, at) VALUES (?, ?, ?, ?)",
      id,
      kind,
      points,
      Date.now(),
    );
    // add to the total, practice never counts
    if (battle)
      this.sql.exec(
        "UPDATE players SET points = points + ? WHERE id = ?",
        points,
        id,
      );
    // read the new total
    return this.sql
      .exec<{ points: number }>("SELECT points FROM players WHERE id = ?", id)
      .one().points;
  }

  // writes one line into the battle log
  note(
    id: string,
    role: "attack" | "defend" | "practice",
    kind: Label,
    area: string | null,
    score: number,
    points: number,
    splash: number,
    result: string,
    duel: number | null = null,
  ): void {
    this.sql.exec(
      "INSERT INTO log (player, role, kind, area, score, points, splash, result, duel, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      id,
      role,
      kind,
      area,
      score,
      points,
      splash,
      result,
      duel,
      Date.now(),
    );
  }

  // the strength of a hit by a player's team on a block
  private factor(team: string, area: string): number {
    // a block still held by its own team defends a bit better
    return strength(
      team,
      area,
      this.blockOf(area).owner === area,
      isWar(Date.now()),
    );
  }

  // a won solo attack lands on the block
  solo(
    id: string,
    kind: "easy" | "moderate" | "hard",
    area: string,
    mult: number,
  ): Push {
    // the attacker's team
    const team = this.me(id).team;
    // no team, no attack
    if (!team) return { gain: 0, flipped: false };
    // base splash times the cooldown and bonus factors, one decimal
    const gain =
      Math.round(
        SOLO_REWARD[kind].splash * mult * this.factor(team, area) * 10,
      ) / 10;
    // paint it
    return this.push(area, team, gain, Date.now());
  }

  // ---------- live fights ----------

  // the look and streak of a player, a player who never changed anything has the default
  fighterInfo(id: string): FighterInfo {
    this.sql.exec("INSERT OR IGNORE INTO fighters (player) VALUES (?)", id);
    const r = this.sql
      .exec<{
        body: string;
        band: string;
        style: number;
        streak: number;
        best: number;
      }>("SELECT body, band, style, streak, best FROM fighters WHERE player = ?", id)
      .one();
    return { ...r, unlocked: unlockedStyles(r.best) };
  }

  // saves a new look, the style has to be one the best streak has opened
  setLook(
    id: string,
    body: unknown,
    band: unknown,
    style: unknown,
  ): "ok" | "bad" | "stylelocked" {
    if (
      !isColour(body) ||
      !isColour(band) ||
      !Number.isInteger(style) ||
      (style as number) < 0 ||
      (style as number) >= STYLE_UNLOCK.length
    )
      return "bad";
    const info = this.fighterInfo(id);
    if ((style as number) >= info.unlocked) return "stylelocked";
    this.sql.exec(
      "UPDATE fighters SET body = ?, band = ?, style = ? WHERE player = ?",
      body,
      band,
      style,
      id,
    );
    return "ok";
  }

  // streak and fight counts for the dashboard
  private fighterStats(id: string): {
    streak: number;
    best: number;
    wins: number;
    losses: number;
  } {
    this.sql.exec("INSERT OR IGNORE INTO fighters (player) VALUES (?)", id);
    return this.sql
      .exec<{
        streak: number;
        best: number;
        wins: number;
        losses: number;
      }>("SELECT streak, best, wins, losses FROM fighters WHERE player = ?", id)
      .one();
  }

  // starts a raid on a block, the attacker pays the bullet and defenders get a minute to accept
  raid(id: string, block: string): { fight: number } | string {
    const player = this.me(id);
    const now = Date.now();
    if (!player.team || !player.nickname) return "claim";
    this.resolveExpired(now);
    if (player.bullets < 1) return "nobullets";
    if (!AREA_LIST.some((a) => a.id === block)) return "bad block";
    const gate = this.attackGate(id, player, block, now);
    if (typeof gate === "string") return gate;
    // one raid at a time on a block
    if (
      this.sql
        .exec(
          `SELECT 1 FROM fights WHERE area = ? AND state IN ('calling', 'live')`,
          block,
        )
        .toArray().length
    )
      return "busy";
    // one waiting raid per player
    if (
      this.sql
        .exec(
          `SELECT 1 FROM fights WHERE a = ? AND mode = 'raid' AND state IN ('calling', 'live')`,
          id,
        )
        .toArray().length
    )
      return "busy";
    this.sql.exec("UPDATE players SET bullets = bullets - 1 WHERE id = ?", id);
    this.sql.exec(
      "INSERT OR REPLACE INTO hits (player, area, at) VALUES (?, ?, ?)",
      id,
      block,
      now,
    );
    // the push it makes with a win
    const gain =
      Math.round(DUEL_GAIN * gate * this.factor(player.team, block) * 10) / 10;
    const fight = this.sql
      .exec<{
        id: number;
      }>(`INSERT INTO fights (match, mode, area, a, team, gain, created, state) VALUES (?, 'raid', ?, ?, ?, ?, ?, 'calling') RETURNING id`, crypto.randomUUID(), block, id, player.team, gain, now)
      .one().id;
    // the attacker's log line waits for the result
    this.note(id, "attack", "duel", block, 0, 0, 0, "pending", fight);
    return { fight };
  }

  // a defender accepts a raid, returns the match to join
  acceptCall(id: string, fight: number): { match: string } | string {
    const player = this.me(id);
    const now = Date.now();
    if (!player.team || !player.nickname) return "claim";
    this.resolveExpired(now);
    const f = this.sql
      .exec<FightRow>("SELECT * FROM fights WHERE id = ?", fight)
      .toArray()[0];
    // only an open call, on a block of the defender's team, never the attacker themselves
    if (
      !f ||
      f.state !== "calling" ||
      f.a === id ||
      this.blockOf(f.area!).owner !== player.team
    )
      return "nodefend";
    if (player.bullets < 1) return "nobullets";
    this.sql.exec("UPDATE players SET bullets = bullets - 1 WHERE id = ?", id);
    this.sql.exec(
      `UPDATE fights SET state = 'live', b = ?, accepted = ? WHERE id = ?`,
      id,
      now,
      fight,
    );
    return { match: f.match };
  }

  // where the attacker's raid stands, asked every few seconds while waiting
  fightState(id: string, fight: number): FightState {
    const now = Date.now();
    this.resolveExpired(now);
    const f = this.sql
      .exec<FightRow>("SELECT * FROM fights WHERE id = ? AND a = ?", fight, id)
      .toArray()[0];
    if (!f) return { state: "none" };
    if (f.state === "calling")
      return { state: "calling", left: Math.max(0, f.created + CALL_MS - now) };
    if (f.state === "live") return { state: "live", match: f.match };
    if (f.state === "landed")
      return {
        state: "landed",
        splash: f.splash,
        flipped: f.flip === 1,
        points: f.points,
      };
    if (f.state === "void") return { state: "void" };
    return { state: "ended" };
  }

  // today's twist, counted in Dhaka days
  private twistId(now: number): string {
    return twistOf(Math.floor((now + 6 * 3_600_000) / 86_400_000)).id;
  }

  // joins the arena queue or pairs with someone who waits, returns the state
  arenaJoin(id: string): ArenaState | string {
    const player = this.me(id);
    const now = Date.now();
    if (!player.nickname) return "claim";
    // old waiters are dropped
    this.sql.exec("DELETE FROM queue WHERE since < ?", now - 45_000);
    const mine = this.sql
      .exec<{
        match: string | null;
      }>("SELECT match FROM queue WHERE player = ?", id)
      .toArray()[0];
    if (mine?.match) return this.arenaPoll(id);
    // the one who waited longest, never myself
    const other = this.sql
      .exec<{
        player: string;
      }>("SELECT player FROM queue WHERE match IS NULL AND player != ? ORDER BY since LIMIT 1", id)
      .toArray()[0];
    if (!other) {
      this.sql.exec(
        "INSERT OR REPLACE INTO queue (player, since, match) VALUES (?, ?, NULL)",
        id,
        now,
      );
      return { state: "waiting" };
    }
    // pair them, the one who waited is seat 0
    const match = crypto.randomUUID();
    this.sql.exec(
      `INSERT INTO fights (match, mode, a, b, created, accepted, state, twist) VALUES (?, 'arena', ?, ?, ?, ?, 'live', ?)`,
      match,
      other.player,
      id,
      now,
      now,
      this.twistId(now),
    );
    this.sql.exec(
      "UPDATE queue SET match = ? WHERE player = ?",
      match,
      other.player,
    );
    return { state: "matched", match };
  }

  // asks the queue, a matched player is taken out of it
  arenaPoll(id: string): ArenaState {
    const row = this.sql
      .exec<{
        match: string | null;
      }>("SELECT match FROM queue WHERE player = ?", id)
      .toArray()[0];
    if (!row) return { state: "none" };
    if (!row.match) {
      // keep the place fresh while the player keeps asking
      this.sql.exec(
        "UPDATE queue SET since = ? WHERE player = ?",
        Date.now(),
        id,
      );
      return { state: "waiting" };
    }
    this.sql.exec("DELETE FROM queue WHERE player = ?", id);
    return { state: "matched", match: row.match };
  }

  // leaves the queue
  arenaLeave(id: string): void {
    this.sql.exec("DELETE FROM queue WHERE player = ? AND match IS NULL", id);
  }

  // the seat of a player in a match, null when the player does not belong to it or the fight is not live, this is what lets a socket in
  seatFor(id: string, match: string): Seat | null {
    const f = this.sql
      .exec<FightRow>("SELECT * FROM fights WHERE match = ?", match)
      .toArray()[0];
    if (!f || f.state !== "live") return null;
    const seat = f.a === id ? 0 : f.b === id ? 1 : null;
    if (seat === null) return null;
    const nick = this.sql
      .exec<{
        nickname: string | null;
      }>("SELECT nickname FROM players WHERE id = ?", id)
      .one().nickname;
    if (!nick) return null;
    const look = this.fighterInfo(id);
    return {
      seat,
      id,
      nick,
      body: look.body,
      band: look.band,
      style: look.style,
      mode: f.mode,
      fight: f.id,
      rules: f.twist,
      live: false,
    };
  }

  // updates the streak of a fighter after a result, a repeat win over the same opponent does not grow the streak
  private bump(
    id: string,
    foe: string,
    result: "win" | "loss" | "draw",
  ): { streak: number; best: number; unlocked: number | null } {
    const r = this.sql
      .exec<{
        streak: number;
        best: number;
        last_foe: string | null;
      }>("SELECT streak, best, last_foe FROM fighters WHERE player = ?", id)
      .toArray()[0] ?? { streak: 0, best: 0, last_foe: null };
    this.sql.exec("INSERT OR IGNORE INTO fighters (player) VALUES (?)", id);
    if (result === "draw")
      return { streak: r.streak, best: r.best, unlocked: null };
    if (result === "loss") {
      this.sql.exec(
        "UPDATE fighters SET streak = 0, losses = losses + 1, last_foe = NULL WHERE player = ?",
        id,
      );
      return { streak: 0, best: r.best, unlocked: null };
    }
    const streak = r.last_foe === foe ? r.streak : r.streak + 1;
    const best = Math.max(r.best, streak);
    this.sql.exec(
      "UPDATE fighters SET streak = ?, best = ?, wins = wins + 1, last_foe = ? WHERE player = ?",
      streak,
      best,
      foe,
      id,
    );
    // a style that just opened
    const before = unlockedStyles(r.best);
    const after = unlockedStyles(best);
    return { streak, best, unlocked: after > before ? after - 1 : null };
  }

  // adds a result to the score between two players and returns it from the point of view of the first one
  private pair(
    me: string,
    foe: string,
    winner: string | null,
  ): { won: number; lost: number } {
    const [lo, hi] = me < foe ? [me, foe] : [foe, me];
    this.sql.exec("INSERT OR IGNORE INTO h2h (a, b) VALUES (?, ?)", lo, hi);
    if (winner)
      this.sql.exec(
        `UPDATE h2h SET ${winner === lo ? "wa" : "wb"} = ${winner === lo ? "wa" : "wb"} + 1 WHERE a = ? AND b = ?`,
        lo,
        hi,
      );
    const r = this.sql
      .exec<{
        wa: number;
        wb: number;
      }>("SELECT wa, wb FROM h2h WHERE a = ? AND b = ?", lo, hi)
      .one();
    return me === lo ? { won: r.wa, lost: r.wb } : { won: r.wb, lost: r.wa };
  }

  // stores a finished fight for the replay link, old ones are thrown away
  private saveReplay(
    f: FightRow,
    picks: [number, number],
    log: unknown,
    wins: number[],
    winner: number,
    now: number,
  ): string {
    const id = Array.from(
      crypto.getRandomValues(new Uint8Array(8)),
      (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31],
    ).join("");
    const who = [f.a, f.b!].map((p) => {
      const n = this.sql
        .exec<{
          nickname: string;
        }>("SELECT nickname FROM players WHERE id = ?", p)
        .one().nickname;
      const l = this.fighterInfo(p);
      return { nick: n, body: l.body, band: l.band, style: l.style };
    });
    const data: ReplayData = {
      rules: f.twist,
      picks,
      players: who,
      log: log as [number, number, number][],
      wins,
      winner,
      at: now,
    };
    const text = JSON.stringify(data);
    // a record that is somehow huge is not kept
    if (text.length < 120_000)
      this.sql.exec(
        "INSERT INTO replays (id, at, data) VALUES (?, ?, ?)",
        id,
        now,
        text,
      );
    this.sql.exec("DELETE FROM replays WHERE at < ?", now - 14 * 86_400_000);
    this.sql.exec(
      "DELETE FROM replays WHERE id IN (SELECT id FROM replays ORDER BY at DESC LIMIT -1 OFFSET 1500)",
    );
    return id;
  }

  // a saved fight for the replay page
  replayOf(id: string): ReplayData | null {
    const r = this.sql
      .exec<{ data: string }>("SELECT data FROM replays WHERE id = ?", id)
      .toArray()[0];
    return r ? (JSON.parse(r.data) as ReplayData) : null;
  }

  // the match room reports a finished fight, settles the stakes and returns what each seat sees
  fightDone(
    fight: number,
    r: {
      winner: number;
      forfeit: boolean;
      picks: [number, number];
      wins: number[];
      hp: number;
      log: unknown;
      rounds: unknown;
    },
  ): FightEnd[] | null {
    const f = this.sql
      .exec<FightRow>("SELECT * FROM fights WHERE id = ?", fight)
      .toArray()[0];
    // only a live fight is settled, and only once
    if (!f || f.state !== "live" || !f.b) return null;
    const now = Date.now();
    const winner: -1 | 0 | 1 = r.winner === 0 || r.winner === 1 ? r.winner : -1;
    const hp = Math.min(100, Math.max(0, Math.round(Number(r.hp) || 0)));
    const ids = [f.a, f.b];
    const wins = Array.isArray(r.wins)
      ? r.wins.map((n) => (Number.isInteger(n) ? n : 0))
      : [0, 0];
    const replay = this.saveReplay(f, r.picks, r.log, wins, winner, now);
    // points and paint, only raids move the map
    let splash = 0;
    let flipped = false;
    const points = [0, 0];
    if (f.mode === "raid" && f.area) {
      if (winner === 0) {
        // the attacker wins and the push lands
        const push = this.push(f.area, f.team!, f.gain, now);
        splash = push.gain;
        flipped = push.flipped;
        points[0] = FIGHT_POINTS + hp;
        this.sql.exec(
          `UPDATE fights SET state = 'landed', splash = ?, flip = ?, points = ? WHERE id = ?`,
          splash,
          flipped ? 1 : 0,
          points[0],
          fight,
        );
      } else {
        // the defender wins, a draw goes to the defender too
        const owner = this.blockOf(f.area).owner;
        this.push(f.area, owner, DEFEND_LOSS, now, f.team!);
        this.sql.exec(
          "INSERT OR REPLACE INTO lockouts (player, area, until) VALUES (?, ?, ?)",
          f.a,
          f.area,
          now + LOCKOUT_MS,
        );
        this.refund(f.b, now);
        points[1] = DEFEND_POINTS + hp;
        this.sql.exec(
          `UPDATE fights SET state = 'defended', points = ? WHERE id = ?`,
          points[1],
          fight,
        );
      }
    } else
      this.sql.exec(`UPDATE fights SET state = 'done' WHERE id = ?`, fight);
    // totals and the battle log
    const totals = [0, 1].map((i) =>
      points[i] > 0
        ? this.award(ids[i], "duel", points[i])
        : this.sql
            .exec<{
              points: number;
            }>("SELECT points FROM players WHERE id = ?", ids[i])
            .one().points,
    );
    if (f.mode === "raid" && f.area) {
      const res0 = winner === 0 ? "won" : winner === 1 ? "lost" : "draw";
      this.sql.exec(
        `UPDATE log SET result = ?, splash = ?, points = ?, score = ? WHERE duel = ? AND role = 'attack'`,
        res0,
        splash,
        points[0],
        winner === 0 ? hp : 0,
        fight,
      );
      this.note(
        f.b,
        "defend",
        "duel",
        f.area,
        winner === 1 ? hp : 0,
        points[1],
        0,
        winner === 1 ? "won" : winner === 0 ? "lost" : "draw",
        fight,
      );
    }
    // streaks, scores and the look of the answer
    return [0, 1].map((i) => {
      const result = winner === -1 ? "draw" : winner === i ? "win" : "loss";
      const s = this.bump(ids[i], ids[1 - i], result);
      const h = this.pair(
        ids[i],
        ids[1 - i],
        i === 0 ? (winner === -1 ? null : ids[winner]) : null,
      );
      return {
        won: winner === -1 ? null : winner === i,
        points: points[i],
        splash: i === 0 ? splash : 0,
        flipped: i === 0 && flipped,
        area: f.area,
        streak: s.streak,
        best: s.best,
        unlocked: s.unlocked,
        h2h: h,
        replay,
        total: totals[i],
      };
    });
  }

  // the room says the fight cannot be decided, bullets come back
  fightVoid(fight: number): void {
    const f = this.sql
      .exec<FightRow>("SELECT * FROM fights WHERE id = ?", fight)
      .toArray()[0];
    if (!f || f.state !== "live") return;
    this.sql.exec(`UPDATE fights SET state = 'void' WHERE id = ?`, fight);
    if (f.mode !== "raid") return;
    const now = Date.now();
    this.refund(f.a, now);
    if (f.b) this.refund(f.b, now);
    this.sql.exec(
      `UPDATE log SET result = 'lost', score = 0 WHERE duel = ? AND role = 'attack'`,
      fight,
    );
  }

  // one seat never showed up
  fightNoShow(fight: number, missing: 0 | 1): void {
    const f = this.sql
      .exec<FightRow>("SELECT * FROM fights WHERE id = ?", fight)
      .toArray()[0];
    if (!f || f.state !== "live") return;
    // an arena fight just disappears
    if (f.mode !== "raid")
      return void this.sql.exec(
        `UPDATE fights SET state = 'void' WHERE id = ?`,
        fight,
      );
    // a defender who accepted and never came loses the bullet and the raid lands unopposed
    if (missing === 1) return this.landUnopposed(f, Date.now());
    // an attacker who never came loses to the defender
    this.fightDone(fight, {
      winner: 1,
      forfeit: true,
      picks: [0, 1],
      wins: [0, 2],
      hp: 0,
      log: [],
      rounds: [],
    });
  }

  // a new arena fight between the same two players
  rematch(fight: number): number | null {
    const f = this.sql
      .exec<FightRow>("SELECT * FROM fights WHERE id = ?", fight)
      .toArray()[0];
    if (!f || f.mode !== "arena" || f.state !== "done" || !f.b) return null;
    const now = Date.now();
    return this.sql
      .exec<{
        id: number;
      }>(`INSERT INTO fights (match, mode, a, b, created, accepted, state, twist) VALUES (?, 'arena', ?, ?, ?, ?, 'live', ?) RETURNING id`, crypto.randomUUID(), f.a, f.b, now, now, this.twistId(now))
      .one().id;
  }

  // finds a player id by nickname
  idOf(nickname: string): string | null {
    return (
      this.sql
        .exec<{
          id: string;
        }>("SELECT id FROM players WHERE nickname = ?", nickname)
        .toArray()[0]?.id ?? null
    );
  }

  // builds the profile of a claimed player, null when the player has no name yet
  profile(id: string): Profile | null {
    // the player row
    const p = this.sql
      .exec<{
        nickname: string | null;
        home: string | null;
        points: number;
        created: number;
      }>("SELECT nickname, home, points, created FROM players WHERE id = ?", id)
      .toArray()[0];
    if (!p || !p.nickname || !p.home) return null;
    // current time and the start of today in Dhaka
    const now = Date.now();
    const dayStart = now - ((now + 6 * 3_600_000) % 86_400_000);
    // one number from one query
    const num = (query: string, ...args: unknown[]): number =>
      this.sql.exec<{ n: number | null }>(query, ...args).one().n ?? 0;
    // attacks, solo and duel together
    const total = num(
      `SELECT COUNT(*) n FROM log WHERE player = ? AND role = 'attack'`,
      id,
    );
    const today = num(
      `SELECT COUNT(*) n FROM log WHERE player = ? AND role = 'attack' AND at >= ?`,
      id,
      dayStart,
    );
    // days since joining, today counts as the first day
    const days = Math.max(1, Math.ceil((now - p.created) / 86_400_000));
    // solo results by difficulty for a role
    const soloOf = (
      role: string,
    ): Record<"easy" | "moderate" | "hard", SoloStat> => {
      const out = {
        easy: { played: 0, won: 0 },
        moderate: { played: 0, won: 0 },
        hard: { played: 0, won: 0 },
      };
      for (const r of this.sql.exec<{
        kind: "easy" | "moderate" | "hard";
        n: number;
        w: number;
      }>(
        `SELECT kind, COUNT(*) n, SUM(result IN ('won', 'done') AND points > 0) w FROM log WHERE player = ? AND role = ? AND kind != 'duel' GROUP BY kind`,
        id,
        role,
      ))
        out[r.kind] = { played: r.n, won: r.w ?? 0 };
      return out;
    };
    // duel results for a role
    const duelOf = (role: string): Record3 & { pending: number } => {
      const out = { won: 0, draw: 0, lost: 0, pending: 0 };
      for (const r of this.sql.exec<{
        result: "won" | "draw" | "lost" | "pending";
        n: number;
      }>(
        `SELECT result, COUNT(*) n FROM log WHERE player = ? AND role = ? AND kind = 'duel' GROUP BY result`,
        id,
        role,
      ))
        out[r.result] = r.n;
      return out;
    };
    // contribution per block
    const rows = this.sql
      .exec<{
        area: string;
        attacks: number;
        splash: number;
        defends: number;
      }>(`SELECT area, SUM(role = 'attack') attacks, SUM(CASE WHEN role = 'attack' THEN splash ELSE 0 END) splash, SUM(role = 'defend') defends FROM log WHERE player = ? AND role IN ('attack', 'defend') AND area IS NOT NULL GROUP BY area ORDER BY splash DESC, attacks DESC`, id)
      .toArray();
    const all = rows.reduce((a, r) => a + r.splash, 0);
    const areas: AreaStat[] = rows.map((r) => ({
      area: r.area,
      attacks: r.attacks,
      splash: Math.round(r.splash * 10) / 10,
      share: all > 0 ? Math.round((r.splash / all) * 1000) / 10 : 0,
      defends: r.defends,
    }));
    // duel scores from attacks and defences, never practice
    const { atk, def, ...rest } = {
      atk: duelOf("attack"),
      def: duelOf("defend"),
      average: Math.round(
        num(
          `SELECT AVG(score) n FROM log WHERE player = ? AND kind = 'duel' AND role IN ('attack', 'defend')`,
          id,
        ),
      ),
      best: num(
        `SELECT MAX(score) n FROM log WHERE player = ? AND kind = 'duel' AND role IN ('attack', 'defend')`,
        id,
      ),
    };
    // done
    return {
      nickname: p.nickname,
      home: p.home,
      joined: p.created,
      points: p.points,
      gang:
        this.sql
          .exec<{
            name: string;
            rank: number;
          }>("SELECT g.name, m.rank FROM gang_members m JOIN gangs g ON g.id = m.gang WHERE m.player = ?", id)
          .toArray()[0] ?? null,
      attacks: { total, perDay: Math.round((total / days) * 10) / 10, today },
      solo: soloOf("attack"),
      duel: { attack: atk, defend: def, ...rest },
      areas,
      practice: { solo: soloOf("practice") },
      fighter: this.fighterStats(id),
    };
  }

  // starts a new week when the Friday night boundary has passed, the map is wiped, bullets refill and homes open for a change
  private ensureWeek(now: number): void {
    // the week this moment belongs to
    const current = weekStart(now);
    // the week the stored map belongs to
    const row = this.sql
      .exec<{ value: string }>(`SELECT value FROM meta WHERE key = 'week'`)
      .toArray()[0];
    // same week, nothing to do
    if (row && Number(row.value) === current) return;
    // remember the new week
    this.sql.exec(
      `INSERT OR REPLACE INTO meta (key, value) VALUES ('week', ?)`,
      String(current),
    );
    // the very first run only notes the week
    if (!row) return;
    // the map goes back to every block fully its own
    for (const t of ["shares", "blocks", "fights", "queue", "lockouts", "hits"])
      this.sql.exec(`DELETE FROM ${t}`);
    // tickets from the old week are void
    this.sql.exec("UPDATE challenges SET done = 1");
    // full bullets and one free change of home area for everybody
    this.sql.exec(
      "UPDATE players SET bullets = ?, bullet_clock = ?, home_open = 1",
      BULLET_MAX,
      now,
    );
    // the news feed
    this.sql.exec("INSERT INTO events (at, text) VALUES (?, ?)", now, "week");
  }

  // a player moves to a new home area, allowed once after a weekly reset
  rehome(id: string, home: string): "ok" | "notopen" | "claim" | "same" {
    // the player row
    const p = this.me(id);
    if (!p.nickname) return "claim";
    // the change is only open after a reset
    if (!p.homeOpen) return "notopen";
    // the new home must differ, otherwise the chance is kept
    if (p.home === home) return "same";
    // switch and use up the chance
    this.sql.exec(
      "UPDATE players SET home = ?, home_open = 0 WHERE id = ?",
      home,
      id,
    );
    // a gang belongs to an area, so the old one is left behind
    this.drop(id);
    return "ok";
  }

  // makes a random invite code, ambiguous letters are left out
  private newCode(): string {
    const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = crypto.getRandomValues(new Uint8Array(10));
    return Array.from(bytes, (b) => letters[b % letters.length]).join("");
  }

  // the members of a gang, highest rank first and then the oldest
  private membersOf(gang: number): GangView["members"] {
    return this.sql
      .exec<{
        nickname: string;
        rank: number;
        joined: number;
      }>("SELECT p.nickname, m.rank, m.joined FROM gang_members m JOIN players p ON p.id = m.player WHERE m.gang = ? ORDER BY m.rank DESC, m.joined ASC", gang)
      .toArray();
  }

  // takes a player out of their gang, the leader's seat passes on and an empty gang disappears
  private drop(id: string): void {
    const m = this.sql
      .exec<{
        gang: number;
        rank: number;
      }>("SELECT gang, rank FROM gang_members WHERE player = ?", id)
      .toArray()[0];
    if (!m) return;
    this.sql.exec("DELETE FROM gang_members WHERE player = ?", id);
    const left = this.sql
      .exec<{
        player: string;
      }>("SELECT player FROM gang_members WHERE gang = ? ORDER BY rank DESC, joined ASC", m.gang)
      .toArray();
    // nobody left, the gang is gone
    if (!left.length)
      return void this.sql.exec("DELETE FROM gangs WHERE id = ?", m.gang);
    // the leader left, the best ranked and oldest member takes over
    if (m.rank === LEADER)
      this.sql.exec(
        "UPDATE gang_members SET rank = ? WHERE player = ?",
        LEADER,
        left[0].player,
      );
  }

  // the gang view of a player, or the open gangs of their area when they have none
  gangInfo(id: string): GangInfo {
    const p = this.me(id);
    const m = this.sql
      .exec<{
        gang: number;
        rank: number;
      }>("SELECT gang, rank FROM gang_members WHERE player = ?", id)
      .toArray()[0];
    if (m) {
      const g = this.sql
        .exec<{
          id: number;
          name: string;
          area: string;
          open: number;
          code: string;
        }>("SELECT id, name, area, open, code FROM gangs WHERE id = ?", m.gang)
        .one();
      return {
        gang: {
          id: g.id,
          name: g.name,
          area: g.area,
          open: g.open === 1,
          code: m.rank === LEADER ? g.code : null,
          members: this.membersOf(g.id),
          rank: m.rank,
        },
        open: [],
      };
    }
    // no gang, list the open ones of the home area that still have room
    const open = p.home
      ? this.sql
          .exec<{ id: number; name: string; area: string; members: number }>(
            `SELECT g.id, g.name, g.area, COUNT(m.player) AS members FROM gangs g LEFT JOIN gang_members m ON m.gang = g.id WHERE g.area = ? AND g.open = 1 GROUP BY g.id HAVING members < ? ORDER BY members DESC LIMIT 30`,
            p.home,
            GANG_MAX,
          )
          .toArray()
          .map((r): GangLine => ({ ...r, open: true }))
      : [];
    return { gang: null, open };
  }

  // what an invite code leads to, nothing private
  gangByCode(code: string): GangLine | null {
    const r = this.sql
      .exec<{
        id: number;
        name: string;
        area: string;
        open: number;
        members: number;
      }>("SELECT g.id, g.name, g.area, g.open, (SELECT COUNT(*) FROM gang_members WHERE gang = g.id) AS members FROM gangs g WHERE g.code = ?", code)
      .toArray()[0];
    return r ? { ...r, open: r.open === 1 } : null;
  }

  // one gang action, returns a short error code or ok
  gangAct(
    id: string,
    a: {
      action: string;
      name?: string;
      open?: boolean;
      gang?: number;
      code?: string;
      nickname?: string;
      rank?: number;
    },
  ): string {
    const p = this.me(id);
    if (!p.nickname || !p.home) return "claim";
    const now = Date.now();
    // the caller's seat
    const mine = this.sql
      .exec<{
        gang: number;
        rank: number;
      }>("SELECT gang, rank FROM gang_members WHERE player = ?", id)
      .toArray()[0];
    // joining a gang by id or by invite code
    const join = (gang: number): string => {
      const g = this.sql
        .exec<{ area: string }>("SELECT area FROM gangs WHERE id = ?", gang)
        .toArray()[0];
      if (!g) return "nogang";
      if (g.area !== p.home) return "area";
      if (
        this.sql
          .exec<{
            n: number;
          }>("SELECT COUNT(*) n FROM gang_members WHERE gang = ?", gang)
          .one().n >= GANG_MAX
      )
        return "full";
      this.sql.exec(
        "INSERT INTO gang_members (player, gang, rank, joined) VALUES (?, ?, 0, ?)",
        id,
        gang,
        now,
      );
      return "ok";
    };
    if (a.action === "create") {
      if (mine) return "ingang";
      if (typeof a.name !== "string" || typeof a.open !== "boolean")
        return "bad";
      if (
        this.sql.exec("SELECT 1 FROM gangs WHERE name = ?", a.name).toArray()
          .length
      )
        return "taken";
      const gang = this.sql
        .exec<{
          id: number;
        }>("INSERT INTO gangs (name, area, open, code, created) VALUES (?, ?, ?, ?, ?) RETURNING id", a.name, p.home, a.open ? 1 : 0, this.newCode(), now)
        .one().id;
      this.sql.exec(
        "INSERT INTO gang_members (player, gang, rank, joined) VALUES (?, ?, ?, ?)",
        id,
        gang,
        LEADER,
        now,
      );
      return "ok";
    }
    if (a.action === "join") {
      if (mine) return "ingang";
      // an invite code opens any gang, an id only an open one
      if (typeof a.code === "string") {
        const g = this.sql
          .exec<{ id: number }>("SELECT id FROM gangs WHERE code = ?", a.code)
          .toArray()[0];
        return g ? join(g.id) : "nogang";
      }
      if (!Number.isInteger(a.gang)) return "bad";
      const g = this.sql
        .exec<{ open: number }>("SELECT open FROM gangs WHERE id = ?", a.gang)
        .toArray()[0];
      if (!g) return "nogang";
      if (g.open !== 1) return "closed";
      return join(a.gang as number);
    }
    // everything below needs a gang
    if (!mine) return "nogang";
    if (a.action === "leave") {
      this.drop(id);
      return "ok";
    }
    // everything below is for the leader only
    if (mine.rank !== LEADER) return "notleader";
    if (a.action === "open") {
      if (typeof a.open !== "boolean") return "bad";
      this.sql.exec(
        "UPDATE gangs SET open = ? WHERE id = ?",
        a.open ? 1 : 0,
        mine.gang,
      );
      return "ok";
    }
    if (a.action === "newcode") {
      this.sql.exec(
        "UPDATE gangs SET code = ? WHERE id = ?",
        this.newCode(),
        mine.gang,
      );
      return "ok";
    }
    if (a.action === "disband") {
      this.sql.exec("DELETE FROM gang_members WHERE gang = ?", mine.gang);
      this.sql.exec("DELETE FROM gangs WHERE id = ?", mine.gang);
      return "ok";
    }
    // kick and rank point at another member of the same gang
    if (typeof a.nickname !== "string") return "bad";
    const target = this.sql
      .exec<{
        id: string;
      }>("SELECT p.id FROM gang_members m JOIN players p ON p.id = m.player WHERE m.gang = ? AND p.nickname = ?", mine.gang, a.nickname)
      .toArray()[0];
    if (!target || target.id === id) return "nomember";
    if (a.action === "kick") {
      this.sql.exec("DELETE FROM gang_members WHERE player = ?", target.id);
      return "ok";
    }
    if (a.action === "rank") {
      if (
        !Number.isInteger(a.rank) ||
        (a.rank as number) < 0 ||
        (a.rank as number) > LEADER
      )
        return "bad";
      this.sql.exec(
        "UPDATE gang_members SET rank = ? WHERE player = ?",
        a.rank,
        target.id,
      );
      // handing over the top rank makes the old leader a Lord General
      if (a.rank === LEADER)
        this.sql.exec(
          "UPDATE gang_members SET rank = ? WHERE player = ?",
          LEADER - 1,
          id,
        );
      return "ok";
    }
    return "bad";
  }

  // the weekly boards
  leaderboard(): Leaderboard {
    const now = Date.now();
    // a new week wipes the map first
    this.ensureWeek(now);
    const start = weekStart(now);
    // players by battle points this week, practice never counts
    const players = this.sql
      .exec<{
        nickname: string;
        home: string;
        gang: string | null;
        total: number;
      }>(
        `SELECT p.nickname, p.home, g.name AS gang, SUM(l.points) AS total FROM log l JOIN players p ON p.id = l.player LEFT JOIN gang_members m ON m.player = p.id LEFT JOIN gangs g ON g.id = m.gang WHERE l.role != 'practice' AND l.at >= ? AND p.nickname IS NOT NULL GROUP BY p.id HAVING total > 0 ORDER BY total DESC LIMIT 20`,
        start,
      )
      .toArray()
      .map((r) => ({
        nickname: r.nickname,
        home: r.home,
        gang: r.gang,
        points: r.total,
      }));
    // paint pushed this week by each home area, the base of every gang's percentage
    const areaPushed: Record<string, number> = {};
    for (const r of this.sql.exec<{ home: string; pushed: number }>(
      `SELECT p.home, SUM(l.splash) AS pushed FROM log l JOIN players p ON p.id = l.player WHERE l.role = 'attack' AND l.at >= ? AND p.home IS NOT NULL GROUP BY p.home`,
      start,
    ))
      areaPushed[r.home] = r.pushed;
    // gangs by the paint their members pushed this week
    const gangs = this.sql
      .exec<{ name: string; area: string; members: number; pushed: number }>(
        `SELECT g.name, g.area, (SELECT COUNT(*) FROM gang_members WHERE gang = g.id) AS members, COALESCE(SUM(CASE WHEN l.role = 'attack' AND l.at >= ? THEN l.splash ELSE 0 END), 0) AS pushed FROM gangs g JOIN gang_members m ON m.gang = g.id LEFT JOIN log l ON l.player = m.player GROUP BY g.id ORDER BY pushed DESC, members DESC LIMIT 20`,
        start,
      )
      .toArray()
      .map((g) => ({
        ...g,
        pushed: Math.round(g.pushed * 10) / 10,
        share:
          areaPushed[g.area] > 0
            ? Math.round((g.pushed / areaPushed[g.area]) * 1000) / 10
            : 0,
      }));
    // how much of the map each colour covers
    const held: Record<string, number> = {};
    for (const a of AREA_LIST)
      for (const [t, pct] of Object.entries(this.sharesOf(a.id)))
        held[t] = (held[t] ?? 0) + pct;
    const areas = AREA_LIST.map((a) => ({
      area: a.id,
      held: Math.round(((held[a.id] ?? 0) / AREA_LIST.length) * 10) / 10,
    })).sort((x, y) => y.held - x.held);
    return { start, end: start + WEEK_MS, players, gangs, areas };
  }
}
