// the game database, one Durable Object with its own SQLite file keeps every player, block, duel and score

// base class that gives the object its storage
import { DurableObject } from "cloudflare:workers";
// area names for the news feed
import { AREA_LIST } from "../shared/mapGraph";
// what the browser is told about a player or a challenge
import type { Challenge, Me } from "../shared/api";
// the shape of the map
import type { BlockState, MapState } from "../shared/mapState";
// the numbers behind takeovers
import {
  BULLET_MAX,
  BULLET_MS,
  COOLDOWN_MS,
  DEFEND_LOSS,
  DEFEND_POINTS,
  DUEL_GAIN,
  DUEL_WINDOW_MS,
  FLOOR,
  FULL_MS,
  LOCKOUT_MS,
  REDUCED,
  SHIELD_MS,
  isWar,
  strength,
} from "../shared/rules";
// the challenge kinds and solo rewards
import { SOLO_REWARD, type Kind } from "../shared/solo";
// the profile shape
import type { AreaStat, Profile, Record3, SoloStat } from "../shared/profile";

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

// the name of an area for the feed
const nameOf = (id: string) => AREA_LIST.find((a) => a.id === id)?.name ?? id;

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
      // duels: attacks waiting for a defender
      sql.exec(
        `CREATE TABLE IF NOT EXISTS duels (id INTEGER PRIMARY KEY AUTOINCREMENT, area TEXT NOT NULL, attacker TEXT NOT NULL, team TEXT NOT NULL, score INTEGER NOT NULL, gain REAL NOT NULL, created INTEGER NOT NULL, state TEXT NOT NULL, defender TEXT, defend_at INTEGER)`,
      );
      // lockouts: a player who lost a duel on a block cannot hit it until the time runs out
      sql.exec(
        `CREATE TABLE IF NOT EXISTS lockouts (player TEXT NOT NULL, area TEXT NOT NULL, until INTEGER NOT NULL, PRIMARY KEY (player, area))`,
      );
      // log: one row per attack, defence or practice round, the profile is built from it
      sql.exec(
        `CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, player TEXT NOT NULL, role TEXT NOT NULL, kind TEXT NOT NULL, area TEXT, score INTEGER NOT NULL, points INTEGER NOT NULL, splash REAL NOT NULL, result TEXT NOT NULL, duel INTEGER, at INTEGER NOT NULL)`,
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
      ]) {
        try {
          sql.exec(`ALTER TABLE ${col}`);
        } catch {
          // the column is already there
        }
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
      }>("SELECT nickname, home, points FROM players WHERE id = ?", id)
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
        top[0] === area
          ? `${nameOf(area)} rose and took itself back`
          : `${nameOf(top[0])} took ${nameOf(area)}`,
      );
      return { gain: r2(take), flipped: true };
    }
    // no change of owner
    return { gain: r2(take), flipped: false };
  }

  // duels nobody answered land on the block
  private resolveExpired(now: number): void {
    // pending duels past their window, and defences that were started but never finished
    const rows = this.sql
      .exec<{
        id: number;
        area: string;
        team: string;
        gain: number;
      }>(
        `SELECT id, area, team, gain FROM duels WHERE created < ? AND (state = 'pending' OR (state = 'defending' AND defend_at < ?))`,
        now - DUEL_WINDOW_MS,
        now - 180_000,
      )
      .toArray();
    // each one lands
    for (const d of rows) {
      const landed = this.push(d.area, d.team, d.gain, now);
      this.sql.exec(`UPDATE duels SET state = 'landed' WHERE id = ?`, d.id);
      // the attacker's log line becomes a win with the real push
      this.sql.exec(
        `UPDATE log SET result = 'won', splash = ? WHERE duel = ? AND role = 'attack'`,
        landed.gain,
        d.id,
      );
    }
  }

  // the whole map for the browser
  map(): MapState {
    // current time
    const now = Date.now();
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
    // duels waiting for defenders
    const duels = this.sql
      .exec<{
        id: number;
        area: string;
        team: string;
        score: number;
        created: number;
      }>(
        `SELECT id, area, team, score, created FROM duels WHERE state IN ('pending', 'defending') ORDER BY id DESC LIMIT 30`,
      )
      .toArray()
      .map((d) => ({
        id: d.id,
        area: d.area,
        team: d.team,
        score: d.score,
        expires: d.created + DUEL_WINDOW_MS,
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
  begin(
    id: string,
    kind: Kind,
    block: string | null,
    defend: number | null,
  ): Challenge | string {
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
        }>(
          "SELECT COUNT(*) AS n FROM challenges WHERE player = ? AND issued > ?",
          id,
          now - 60_000,
        )
        .one().n >= 12
    )
      return "slow";
    // strength of the hit, only attacks change it
    let mult = 1;
    // the block this ticket belongs to
    let ref: string | null = null;
    // an attack or a defence needs a team and a bullet
    if (block || defend !== null) {
      if (!player.team) return "claim";
      this.resolveExpired(now);
      if (player.bullets < 1) return "nobullets";
    }
    if (block) {
      // only real blocks, solo or duel
      if (!AREA_LIST.some((a) => a.id === block)) return "bad block";
      // the block must not already be yours, and must not be shielded
      const b = this.blockOf(block);
      if (b.owner === player.team) return "yours";
      if (b.lockedUntil > now) return "shielded";
      // a player who lost a duel here is locked out for a while
      const ban = this.sql
        .exec<{
          until: number;
        }>(
          "SELECT until FROM lockouts WHERE player = ? AND area = ?",
          id,
          block,
        )
        .toArray()[0];
      if (ban && ban.until > now) return "locked";
      // one waiting duel per block
      if (
        kind === "duel" &&
        this.sql
          .exec(
            `SELECT 1 FROM duels WHERE area = ? AND state IN ('pending', 'defending')`,
            block,
          )
          .toArray().length
      )
        return "busy";
      // cooldown on the same block
      const last = this.sql
        .exec<{
          at: number;
        }>("SELECT at FROM hits WHERE player = ? AND area = ?", id, block)
        .toArray()[0]?.at;
      if (last !== undefined) {
        if (now - last < COOLDOWN_MS) return "cooldown";
        if (now - last < FULL_MS) mult = REDUCED;
      }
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
    if (defend !== null) {
      // the duel must be open for defence, a defence started long ago counts as abandoned
      const d = this.sql
        .exec<{
          area: string;
          team: string;
          state: string;
          defend_at: number | null;
        }>(
          "SELECT area, team, state, defend_at FROM duels WHERE id = ?",
          defend,
        )
        .toArray()[0];
      if (
        !d ||
        !(
          d.state === "pending" ||
          (d.state === "defending" && (d.defend_at ?? 0) < now - 180_000)
        )
      )
        return "nodefend";
      // only the team that holds the block defends it
      if (this.blockOf(d.area).owner !== player.team) return "nodefend";
      // the first defender locks the duel
      this.sql.exec(
        `UPDATE duels SET state = 'defending', defender = ?, defend_at = ? WHERE id = ?`,
        id,
        now,
        defend,
      );
      this.sql.exec(
        "UPDATE players SET bullets = bullets - 1 WHERE id = ?",
        id,
      );
      kind = "duel";
    }
    // random ticket number and random seed
    const nonce = crypto.randomUUID();
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    // store it
    this.sql.exec(
      "INSERT INTO challenges (nonce, player, kind, seed, issued, ref, duel, mult) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      nonce,
      id,
      kind,
      seed,
      now,
      ref,
      defend,
      mult,
    );
    // send it to the player
    return { nonce, seed, kind };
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
  award(id: string, kind: Kind, points: number, battle = true): number {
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
    kind: Kind,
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

  // a finished duel attack waits for defenders
  postDuel(id: string, area: string, score: number, mult: number): void {
    // the attacker's team
    const team = this.me(id).team;
    if (!team) return;
    // the push it will make if nobody defends
    const gain =
      Math.round(DUEL_GAIN * mult * this.factor(team, area) * 10) / 10;
    // store it
    const duelId = this.sql
      .exec<{
        id: number;
      }>(
        `INSERT INTO duels (area, attacker, team, score, gain, created, state) VALUES (?, ?, ?, ?, ?, ?, 'pending') RETURNING id`,
        area,
        id,
        team,
        score,
        gain,
        Date.now(),
      )
      .one().id;
    // the attacker's log line waits for the result
    this.note(id, "attack", "duel", area, score, score, 0, "pending", duelId);
  }

  // a defender finished the round, decides the duel
  defend(
    id: string,
    duelId: number,
    score: number,
  ): {
    defended: boolean;
    area: string;
    flipped: boolean;
    bonus: number;
    total: number;
  } | null {
    // the duel must be locked by this defender
    const d = this.sql
      .exec<{
        area: string;
        attacker: string;
        team: string;
        score: number;
        gain: number;
        state: string;
        defender: string;
      }>(
        "SELECT area, attacker, team, score, gain, state, defender FROM duels WHERE id = ?",
        duelId,
      )
      .toArray()[0];
    // too late or not yours
    if (!d || d.state !== "defending" || d.defender !== id) return null;
    // current time
    const now = Date.now();
    // a tie goes to the defender
    if (score >= d.score) {
      // the attacker loses a little on this block, it goes to the team holding the block
      const owner = this.blockOf(d.area).owner;
      this.push(d.area, owner, DEFEND_LOSS, now, d.team);
      this.sql.exec(`UPDATE duels SET state = 'defended' WHERE id = ?`, duelId);
      // the attacker cannot come back to this block for six hours
      this.sql.exec(
        "INSERT OR REPLACE INTO lockouts (player, area, until) VALUES (?, ?, ?)",
        d.attacker,
        d.area,
        now + LOCKOUT_MS,
      );
      // the defender gets the bullet back and bonus points
      this.refund(id, now);
      const total = this.award(id, "duel", DEFEND_POINTS);
      // a tie is a draw in the stats, the defender still holds the block
      const tie = score === d.score;
      this.sql.exec(
        `UPDATE log SET result = ? WHERE duel = ? AND role = 'attack'`,
        tie ? "draw" : "lost",
        duelId,
      );
      this.note(
        id,
        "defend",
        "duel",
        d.area,
        score,
        score + DEFEND_POINTS,
        0,
        tie ? "draw" : "won",
        duelId,
      );
      return {
        defended: true,
        area: d.area,
        flipped: false,
        bonus: DEFEND_POINTS,
        total,
      };
    }
    // the attacker wins and the push lands
    const result = this.push(d.area, d.team, d.gain, now);
    this.sql.exec(`UPDATE duels SET state = 'landed' WHERE id = ?`, duelId);
    // the attacker won, the defender lost
    this.sql.exec(
      `UPDATE log SET result = 'won', splash = ? WHERE duel = ? AND role = 'attack'`,
      result.gain,
      duelId,
    );
    this.note(id, "defend", "duel", d.area, score, score, 0, "lost", duelId);
    return {
      defended: false,
      area: d.area,
      flipped: result.flipped,
      bonus: 0,
      total: this.me(id).points,
    };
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
      }>(
        `SELECT area, SUM(role = 'attack') attacks, SUM(CASE WHEN role = 'attack' THEN splash ELSE 0 END) splash, SUM(role = 'defend') defends FROM log WHERE player = ? AND role IN ('attack', 'defend') AND area IS NOT NULL GROUP BY area ORDER BY splash DESC, attacks DESC`,
        id,
      )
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
      gang: null,
      attacks: { total, perDay: Math.round((total / days) * 10) / 10, today },
      solo: soloOf("attack"),
      duel: { attack: atk, defend: def, ...rest },
      areas,
      practice: {
        duelBest: num(
          `SELECT MAX(score) n FROM log WHERE player = ? AND role = 'practice' AND kind = 'duel'`,
          id,
        ),
        solo: soloOf("practice"),
      },
    };
  }
}
