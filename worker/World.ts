// the game database, one Durable Object with its own SQLite file keeps every player, challenge and score

// base class that gives the object its storage
import { DurableObject } from "cloudflare:workers";
// what the browser is told about a player or a challenge
import type { Challenge, Me } from "../shared/api";
// the challenge kinds
import type { Kind } from "../shared/solo";

// a challenge as it sits in the database
export type StoredChallenge = { kind: Kind; seed: number; issued: number };

// the object
export class World extends DurableObject<Env> {
  // runs when the object wakes up
  constructor(ctx: DurableObjectState, env: Env) {
    // let the base class set itself up
    super(ctx, env);
    // make the tables before any request is handled
    ctx.blockConcurrencyWhile(async () => {
      // players: one row per guest, the nickname must be unique ignoring capital letters
      ctx.storage.sql.exec(
        `CREATE TABLE IF NOT EXISTS players (
          id TEXT PRIMARY KEY,
          nickname TEXT UNIQUE COLLATE NOCASE,
          home TEXT,
          points INTEGER NOT NULL DEFAULT 0,
          created INTEGER NOT NULL
        )`,
      );
      // challenges: one row per ticket handed out, done flips to 1 the moment it is used
      ctx.storage.sql.exec(
        `CREATE TABLE IF NOT EXISTS challenges (
          nonce TEXT PRIMARY KEY,
          player TEXT NOT NULL,
          kind TEXT NOT NULL,
          seed INTEGER NOT NULL,
          issued INTEGER NOT NULL,
          done INTEGER NOT NULL DEFAULT 0
        )`,
      );
      // runs: the score history
      ctx.storage.sql.exec(
        `CREATE TABLE IF NOT EXISTS runs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          player TEXT NOT NULL,
          kind TEXT NOT NULL,
          points INTEGER NOT NULL,
          at INTEGER NOT NULL
        )`,
      );
    });
  }

  // creates the player row on first sight and returns what the browser may know
  me(id: string): Me {
    // insert does nothing when the row already exists
    this.ctx.storage.sql.exec(
      "INSERT OR IGNORE INTO players (id, created) VALUES (?, ?)",
      id,
      Date.now(),
    );
    // read the row back
    const row = this.ctx.storage.sql
      .exec<{
        nickname: string | null;
        home: string | null;
        points: number;
      }>("SELECT nickname, home, points FROM players WHERE id = ?", id)
      .one();
    // hand over the three public fields
    return { nickname: row.nickname, home: row.home, points: row.points };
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
    const clash = this.ctx.storage.sql
      .exec("SELECT 1 FROM players WHERE nickname = ?", nickname)
      .toArray();
    if (clash.length) return "taken";
    // save it
    this.ctx.storage.sql.exec(
      "UPDATE players SET nickname = ?, home = ? WHERE id = ?",
      nickname,
      home,
      id,
    );
    // done
    return "ok";
  }

  // hands out a challenge ticket, refuses when the player asks too fast
  begin(id: string, kind: Kind): Challenge | "slow" {
    // make sure the player exists
    this.me(id);
    // current time
    const now = Date.now();
    // tickets are thrown away after an hour
    this.ctx.storage.sql.exec(
      "DELETE FROM challenges WHERE issued < ?",
      now - 3_600_000,
    );
    // count tickets this player asked for in the last minute
    const recent = this.ctx.storage.sql
      .exec<{
        n: number;
      }>(
        "SELECT COUNT(*) AS n FROM challenges WHERE player = ? AND issued > ?",
        id,
        now - 60_000,
      )
      .one().n;
    // more than twelve a minute is not play
    if (recent >= 12) return "slow";
    // random ticket number and random seed
    const nonce = crypto.randomUUID();
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    // store it
    this.ctx.storage.sql.exec(
      "INSERT INTO challenges (nonce, player, kind, seed, issued) VALUES (?, ?, ?, ?, ?)",
      nonce,
      id,
      kind,
      seed,
      now,
    );
    // send it to the player
    return { nonce, seed, kind };
  }

  // uses up a ticket, returns it once and only once and only to the player it was issued to
  finish(id: string, nonce: string): StoredChallenge | null {
    // find an unused ticket of this player
    const rows = this.ctx.storage.sql
      .exec<{
        kind: Kind;
        seed: number;
        issued: number;
      }>(
        "SELECT kind, seed, issued FROM challenges WHERE nonce = ? AND player = ? AND done = 0",
        nonce,
        id,
      )
      .toArray();
    // nothing found, wrong, used or foreign
    if (!rows.length) return null;
    // burn it before anything else happens
    this.ctx.storage.sql.exec(
      "UPDATE challenges SET done = 1 WHERE nonce = ?",
      nonce,
    );
    // give it back
    return rows[0];
  }

  // adds points and writes the run into the history, returns the new total
  award(id: string, kind: Kind, points: number): number {
    // history line
    this.ctx.storage.sql.exec(
      "INSERT INTO runs (player, kind, points, at) VALUES (?, ?, ?, ?)",
      id,
      kind,
      points,
      Date.now(),
    );
    // add to the total
    this.ctx.storage.sql.exec(
      "UPDATE players SET points = points + ? WHERE id = ?",
      points,
      id,
    );
    // read the new total
    return this.ctx.storage.sql
      .exec<{ points: number }>("SELECT points FROM players WHERE id = ?", id)
      .one().points;
  }
}
