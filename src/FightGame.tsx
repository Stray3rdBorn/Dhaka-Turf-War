// the live fight screen, finds the opponent, keeps both phones in step with the match room and shows the result

// React tools
import { useEffect, useRef, useState } from "react";
// the fight code shared with the server
import {
  ALL_BITS,
  BLOCK,
  DODGE,
  KICK,
  LEFT,
  PUNCH,
  RIGHT,
  STANDARD,
  TWISTS,
  UNIQUE,
  newFight,
  type Fight,
  type Rules,
} from "../shared/fight";
// the roster
import { FIGHTERS } from "../shared/fighters";
// the lockstep engine, shared with the tests
import { Lock } from "../shared/lockstep";
// shapes sent between browser and server
import type {
  ArenaState,
  FightEnd,
  FightRequest,
  FightState,
} from "../shared/api";
// the picture
import { VIEW_H, VIEW_W, drawFight, type Fx, type Side } from "./fightDraw";
// the share card button
import ShareButton from "./ShareButton";
// words, sound and server helpers
import { STYLE_IDS } from "../shared/look";
import { useT, type Key } from "./i18n";
import { buzz, sfx } from "./audio";
import { call, errText } from "./api";

// the steps of the screen
type Phase =
  | "start"
  | "calling"
  | "queue"
  | "pick"
  | "sync"
  | "live"
  | "over"
  | "landed"
  | "error";

// what the room tells about the two fighters
type Meet = {
  seat: 0 | 1;
  me: Side;
  foe: Side;
  mode: "raid" | "arena";
  rules: string;
};

// how the room ended the fight
type Over = {
  winner: -1 | 0 | 1;
  forfeit: boolean;
  wins: [number, number];
  end: FightEnd | null;
};

// one second between polls while waiting
const POLL_MS = 2000;
// how long a heartbeat waits, a message every three steps keeps the room awake and the opponent informed
const BEAT_MS = 60;
// the arena gives up after this long
const QUEUE_MS = 40_000;

// the rules of an id
const rulesOf = (id: string): Rules =>
  TWISTS.find((t) => t.id === id)?.rules ?? STANDARD;

// one button of the right hand, it lives outside the screen so it is not rebuilt on every change and keeps its touch
function Btn({
  bit,
  label,
  down,
  press,
}: {
  bit: number;
  label: string;
  down: number;
  press: (bits: number, on: boolean) => void;
}) {
  return (
    <button
      type="button"
      onPointerDown={(e) => {
        e.preventDefault();
        (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        press(bit, true);
      }}
      onPointerUp={() => press(bit, false)}
      onPointerCancel={() => press(bit, false)}
      onContextMenu={(e) => e.preventDefault()}
      className={`flex size-20 landscape:size-16 touch-none select-none items-center justify-center rounded-full border-2 border-er-amber font-title text-sm font-bold tracking-wider ${down & bit ? "scale-95 bg-er-amber text-er-black" : "bg-er-dark/80 text-ink"}`}
    >
      {label}
    </button>
  );
}

// the screen
export default function FightGame({
  req,
  onClose,
}: {
  req: FightRequest;
  onClose: () => void;
}) {
  // texts in the saved language
  const { t, area } = useT();
  const [phase, setPhase] = useState<Phase>("start");
  const [error, setError] = useState("");
  // seconds left in the waiting screens
  const [wait, setWait] = useState(0);
  const [meet, setMeet] = useState<Meet | null>(null);
  const [over, setOver] = useState<Over | null>(null);
  // landed raid, nobody answered
  const [landed, setLanded] = useState<{
    splash: number;
    flipped: boolean;
    area: string;
  } | null>(null);
  // rematch flags
  const [again, setAgain] = useState<"none" | "me" | "them">("none");
  const [copied, setCopied] = useState("");
  // the fighter this player locked in, null while still choosing
  const [chosen, setChosen] = useState<number | null>(null);
  // a fighter the room refused because the other player holds it
  const [taken, setTaken] = useState<number | null>(null);
  // the two fighters of the running fight, seat 0 first
  const [picks, setPicks] = useState<[number, number]>([0, 1]);
  // things the loops need without re-rendering
  const canvas = useRef<HTMLCanvasElement>(null);
  const ws = useRef<WebSocket | null>(null);
  const lock = useRef<Lock | null>(null);
  const held = useRef(0);
  const fx = useRef<Fx[]>([]);
  const meetRef = useRef<Meet | null>(null);
  const started = useRef(false);
  const alive = useRef(true);
  const timers = useRef<number[]>([]);
  const areaOf = useRef("");
  const beat = useRef(0);
  // the measured line and the lock in, the ready message goes out once both exist
  const rtt = useRef<number | null>(null);
  const choice = useRef<number | null>(null);
  const readySent = useRef(false);
  // the current ready sender of the open socket
  const sendRef = useRef<() => void>(() => {});
  const phaseRef = useRef<Phase>("start");
  // the pad knob position for drawing
  const [knob, setKnob] = useState<{ x: number; dx: number } | null>(null);
  // buttons shown as pressed
  const [down, setDown] = useState(0);

  // a timer that is cleaned up with the screen
  const later = (fn: () => void, ms: number, every = false) => {
    const id = every ? window.setInterval(fn, ms) : window.setTimeout(fn, ms);
    timers.current.push(id);
    return id;
  };

  // opens the socket of a match
  const connect = (match: string) => {
    setPhase("sync");
    const sock = new WebSocket(
      `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/fight?m=${match}`,
    );
    ws.current = sock;
    // round trip samples for the delay
    const samples: number[] = [];
    rtt.current = null;
    choice.current = null;
    readySent.current = false;
    // tells the room the line and the fighter, only once both are known
    const sendReady = () => {
      if (
        readySent.current ||
        sock.readyState !== 1 ||
        rtt.current === null ||
        choice.current === null
      )
        return;
      readySent.current = true;
      sock.send(
        JSON.stringify({ t: "ready", rtt: rtt.current, pick: choice.current }),
      );
    };
    // the line is measured once, a rematch reuses it
    const measured = () => {
      const sorted = [...samples].sort((a, b) => a - b);
      rtt.current = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 200;
      sendReady();
    };
    sendRef.current = sendReady;
    sock.onmessage = (ev) => {
      if (!alive.current) return;
      const m = JSON.parse(String(ev.data));
      if (m.t === "meet") {
        const info = m as Meet & { t: string };
        meetRef.current = info;
        setMeet(info);
        setPhase("pick");
        // measure the line four times while the fighter is being chosen
        for (let i = 0; i < 4; i++)
          later(
            () =>
              sock.readyState === 1 &&
              sock.send(JSON.stringify({ t: "ping", c: performance.now() })),
            i * 120,
          );
        later(measured, 900);
      } else if (m.t === "pong") {
        samples.push(performance.now() - Number(m.c));
      } else if (m.t === "clash") {
        // the other player holds that fighter, choose again
        setTaken(Number(m.pick));
        setChosen(null);
        choice.current = null;
        readySent.current = false;
        setPhase("pick");
      } else if (m.t === "repick") {
        // a rematch starts with a new secret pick
        setTaken(null);
        setChosen(null);
        choice.current = null;
        readySent.current = false;
        setAgain("none");
        setOver(null);
        lock.current = null;
        setPhase("pick");
      } else if (m.t === "go") {
        // the fight starts, both sides begin at about the same time and any difference is absorbed by waiting
        setPicks(m.picks);
        lock.current = new Lock(
          rulesOf(m.rules),
          m.picks,
          m.d,
          meetRef.current!.seat,
        );
        fx.current = [];
        setAgain("none");
        setOver(null);
        setPhase("live");
        clearInterval(beat.current);
        beat.current = later(
          () =>
            lock.current &&
            sock.readyState === 1 &&
            sock.send(JSON.stringify(lock.current.flush())),
          BEAT_MS,
          true,
        );
      } else if (m.t === "in") {
        lock.current?.remote(m.f, m.c);
      } else if (m.t === "over") {
        const o = m as Over & { t: string };
        lock.current = null;
        setOver(o);
        setPhase("over");
        const mine = meetRef.current!.seat;
        sfx(o.winner === mine ? "win" : o.winner === -1 ? "click" : "lose");
        if (o.end?.unlocked != null) sfx("seal");
      } else if (m.t === "again") setAgain("them");
    };
    sock.onclose = () => {
      if (!alive.current) return;
      // a close during the fight without a result means the fight is cancelled
      const p = phaseRef.current;
      if (p === "over" || p === "landed" || p === "error") return;
      setError("connLost");
      setPhase("error");
    };
  };

  // keeps the current step readable from callbacks
  phaseRef.current = phase;
  // starts the whole flow once
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    alive.current = true;
    const fail = (e: Error) => {
      setError(e.message);
      setPhase("error");
    };
    if (req.mode === "defend") {
      call<{ match: string }>("/api/accept", { fight: req.fight })
        .then((r) => connect(r.match))
        .catch(fail);
    } else if (req.mode === "raid") {
      areaOf.current = req.block;
      call<{ fight: number }>("/api/raid", { block: req.block })
        .then(({ fight }) => {
          setPhase("calling");
          let until = Date.now() + 60_000;
          later(
            () => setWait(Math.max(0, Math.ceil((until - Date.now()) / 1000))),
            500,
            true,
          );
          later(
            () =>
              call<FightState>(`/api/fightstate?fight=${fight}`)
                .then((s) => {
                  if (!alive.current || ws.current) return;
                  if (s.state === "calling") until = Date.now() + s.left;
                  else if (s.state === "live") connect(s.match);
                  else if (s.state === "landed") {
                    setLanded({
                      splash: s.splash,
                      flipped: s.flipped,
                      area: req.block,
                    });
                    setPhase("landed");
                    sfx("seal");
                  } else {
                    setError("connLost");
                    setPhase("error");
                  }
                })
                .catch(() => {}),
            POLL_MS,
            true,
          );
        })
        .catch(fail);
    } else {
      call<ArenaState>("/api/arena", {})
        .then((s) => {
          const t0 = Date.now();
          setPhase("queue");
          later(
            () =>
              setWait(
                Math.max(0, Math.ceil((QUEUE_MS - (Date.now() - t0)) / 1000)),
              ),
            500,
            true,
          );
          const go = (st: ArenaState) => {
            if (st.state === "matched" && !ws.current) connect(st.match);
          };
          go(s);
          later(
            () => {
              if (ws.current) return;
              if (Date.now() - t0 > QUEUE_MS) {
                call("/api/arena", { action: "leave" }).catch(() => {});
                setError("noOpponent");
                setPhase("error");
                return;
              }
              call<ArenaState>("/api/arena")
                .then(go)
                .catch(() => {});
            },
            POLL_MS,
            true,
          );
        })
        .catch(fail);
    }
    return () => {
      alive.current = false;
      timers.current.forEach((id) => (clearTimeout(id), clearInterval(id)));
      ws.current?.close();
      if (req.mode === "arena")
        call("/api/arena", { action: "leave" }).catch(() => {});
    };
  }, []);

  // the picture and the fight loop
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const c = cv.getContext("2d")!;
    c.setTransform(cv.width / VIEW_W, 0, 0, cv.height / VIEW_H, 0, 0);
    let raf = 0;
    let prev = performance.now();
    let acc = 0;
    const lastX: [number, number] = [-1, -1];
    const moved: [number, number] = [0, 0];
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      acc = Math.min(acc + (now - prev), 200);
      prev = now;
      const l = lock.current;
      const m = meetRef.current;
      if (l && m) {
        // play every step that is due, a few at a time
        let n = 0;
        while (acc >= 20 && n < 5) {
          if (!l.tick(held.current)) break;
          acc -= 20;
          n++;
          for (const e of l.g.ev) react(l.g, e, m);
        }
        // age the effects
        fx.current = fx.current.filter((f) => ++f.age < 10);
        // how much each fighter is walking
        l.g.f.forEach((p, i) => {
          moved[i] = lastX[i] !== p.x && lastX[i] >= 0 ? 1 : moved[i] * 0.85;
          lastX[i] = p.x;
        });
        drawFight(
          c,
          l.g,
          [m.seat === 0 ? m.me : m.foe, m.seat === 0 ? m.foe : m.me],
          fx.current,
          moved,
          m.seat,
        );
      } else if (m && over) {
        // the last picture stays under the result card
      } else {
        // nothing to show yet, an empty stage
        drawFight(
          c,
          newFight(STANDARD, [0, 1]),
          [dummy, dummy],
          [],
          [0, 0],
          -1,
        );
        acc = 0;
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [over]);

  // sound and sparks for the things that happened in a step
  const react = (g: Fight, e: string, m: Meet) => {
    const y = 330;
    if (e === "hit" || e === "break") {
      for (const p of g.f)
        if (p.act === "hit" && p.t === 0)
          fx.current.push({ kind: e, x: p.x + p.face * 20, y, age: 0 });
      sfx(e === "break" ? "hitHigh" : "hitMid");
      buzz(e === "break" ? 40 : 20);
    } else if (e === "block") {
      for (const p of g.f)
        if (p.act === "block")
          fx.current.push({ kind: "block", x: p.x + p.face * 40, y, age: 0 });
      sfx("hitLow");
    } else if (e === "whiff") sfx("miss");
    else if (e === "ko") sfx("lose");
    else if (e === "round" || e === "fight") sfx("click");
    void m;
  };

  // the keyboard
  useEffect(() => {
    const bit = (e: KeyboardEvent) => {
      if (e.code === "KeyA" || e.code === "ArrowLeft") return LEFT;
      if (e.code === "KeyD" || e.code === "ArrowRight") return RIGHT;
      if (e.code === "KeyJ") return PUNCH;
      if (e.code === "KeyK") return KICK;
      if (e.code === "KeyL") return BLOCK;
      if (e.code === "Semicolon") return DODGE;
      if (e.code === "KeyU") return UNIQUE;
      return 0;
    };
    const dn = (e: KeyboardEvent) => {
      const b = bit(e);
      if (!b) return;
      e.preventDefault();
      held.current |= b;
      setDown(held.current);
    };
    const up = (e: KeyboardEvent) => {
      const b = bit(e);
      if (!b) return;
      held.current &= ALL_BITS & ~b;
      setDown(held.current);
    };
    const blur = () => {
      held.current = 0;
      setDown(0);
    };
    window.addEventListener("keydown", dn);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", dn);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  // sets or clears buttons
  const press = (bits: number, on: boolean) => {
    held.current = on ? held.current | bits : held.current & ALL_BITS & ~bits;
    setDown(held.current);
  };

  // the move pad, a drag to either side walks that way
  const padStart = useRef<{ id: number; x: number } | null>(null);
  const padMove = (e: React.PointerEvent) => {
    const s = padStart.current;
    if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    setKnob({ x: s.x, dx: Math.max(-60, Math.min(60, dx)) });
    press(LEFT | RIGHT, false);
    if (dx > 18) press(RIGHT, true);
    else if (dx < -18) press(LEFT, true);
  };
  const padEnd = (e: React.PointerEvent) => {
    if (padStart.current?.id !== e.pointerId) return;
    padStart.current = null;
    setKnob(null);
    press(LEFT | RIGHT, false);
  };

  // locks in a fighter, the room keeps it secret until both are in
  const choose = (n: number) => {
    setTaken(null);
    setChosen(n);
    choice.current = n;
    sendRef.current();
  };

  // asks the other fighter for a rematch
  const rematch = () => {
    ws.current?.send(JSON.stringify({ t: "rematch" }));
    setAgain((a) => (a === "them" ? "them" : "me"));
  };

  // copies the replay link
  const copy = async (id: string) => {
    try {
      await navigator.clipboard.writeText(`${location.origin}/?r=${id}`);
      setCopied(t("replayCopied"));
    } catch {
      setCopied(t("replayFail"));
    }
  };

  const end = over?.end ?? null;
  const mine = meet?.seat ?? 0;
  const result = over
    ? over.winner === -1
      ? "drawn"
      : over.winner === mine
        ? "youWin"
        : "youLose"
    : null;
  return (
    // full screen cover
    <div className="fixed inset-0 z-50 flex flex-col bg-er-black font-body text-ink">
      {/* the stage */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        <canvas
          ref={canvas}
          width={VIEW_W * 2}
          height={VIEW_H * 2}
          className="aspect-[1000/560] max-h-full w-full max-w-full object-contain"
        />
        {/* the way out before the fight */}
        {(phase === "start" ||
          phase === "calling" ||
          phase === "queue" ||
          phase === "pick" ||
          phase === "sync" ||
          phase === "error") && (
          <button
            type="button"
            onClick={onClose}
            className="btn absolute left-3 top-3 rounded-lg px-3 py-1 font-title text-sm font-semibold tracking-wider"
          >
            {t("back")}
          </button>
        )}
        {/* messages over the stage */}
        <div className="absolute inset-0 flex items-center justify-center p-4 text-center">
          {phase === "start" && <p>{t("loading")}</p>}
          {phase === "calling" && (
            <p className="panel rounded-xl px-4 py-3">
              {t("callingDefenders", { n: wait })}
            </p>
          )}
          {phase === "queue" && (
            <p className="panel rounded-xl px-4 py-3">
              {t("findingOpponent", { n: wait })}
            </p>
          )}
          {phase === "pick" && (
            <div className="panel max-h-full w-full max-w-3xl overflow-y-auto rounded-xl p-3">
              {meet && (
                <p className="font-title text-lg font-bold tracking-wider">
                  {t("versus", { a: meet.me.nick, b: meet.foe.nick })}
                </p>
              )}
              {meet && TWISTS.some((w) => w.id === meet.rules) && (
                <p className="text-xs text-er-amber">
                  {t("twistToday", { n: t(`tw_${meet.rules}` as Key) })}
                </p>
              )}
              <p className="mt-1 text-sm">
                {chosen === null ? t("pickFighter") : t("pickLocked")}
              </p>
              {taken !== null && chosen === null && (
                <p className="text-xs text-er-amber">{t("pickTaken")}</p>
              )}
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {FIGHTERS.map((f, n) => (
                  <button
                    key={f.id}
                    type="button"
                    disabled={chosen !== null || taken === n}
                    onClick={() => choose(n)}
                    className={`btn rounded-lg p-2 text-left text-xs disabled:opacity-40 ${chosen === n ? "ring-2 ring-er-gold" : ""}`}
                  >
                    <span className="block font-title text-sm font-bold tracking-wider">
                      {t(`f_${f.id}` as Key)}
                    </span>
                    <span className="block text-er-amber">
                      {t("statSpeed")} {f.stats.speed} · {t("statDamage")}{" "}
                      {f.stats.damage} · {t("statReach")} {f.stats.reach} ·{" "}
                      {t("statBlock")} {f.stats.block} · {t("statDodge")}{" "}
                      {f.stats.dodge}
                    </span>
                    <span className="block">
                      {t(`u_${f.unique}` as Key)}: {t(`ud_${f.unique}` as Key)}
                    </span>
                    <span className="block">
                      {t(`p_${f.perk}` as Key)}: {t(`pd_${f.perk}` as Key)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {phase === "sync" && (
            <div className="panel rounded-xl px-4 py-3">
              {meet && (
                <p className="font-title text-lg font-bold tracking-wider">
                  {t("versus", { a: meet.me.nick, b: meet.foe.nick })}
                </p>
              )}
              {meet && TWISTS.some((w) => w.id === meet.rules) && (
                <p className="mt-1 text-xs text-er-amber">
                  {t("twistToday", { n: t(`tw_${meet.rules}` as Key) })}
                </p>
              )}
              <p className="mt-1">{t("syncing")}</p>
            </div>
          )}
          {phase === "error" && (
            <div className="panel rounded-xl p-4">
              <p>
                {error === "connLost" || error === "noOpponent"
                  ? t(error)
                  : errText(error)}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="btn mt-3 rounded-lg px-4 py-1 font-title text-sm font-semibold tracking-wider"
              >
                {t("back")}
              </button>
            </div>
          )}
          {phase === "landed" && landed && (
            <div className="panel rounded-xl p-4">
              <p className="font-title text-xl font-bold tracking-wider">
                {t("landedLine", { n: landed.splash, a: area(landed.area) })}
              </p>
              {landed.flipped && (
                <p className="mt-1 text-sm">{t("fellLine")}</p>
              )}
              <button
                type="button"
                onClick={onClose}
                className="btn mt-3 rounded-lg px-4 py-1 font-title text-sm font-semibold tracking-wider"
              >
                {t("done")}
              </button>
              {landed.flipped && <ShareButton kind="took" area={landed.area} />}
            </div>
          )}
          {phase === "over" && over && (
            <div className="panel w-full max-w-sm rounded-xl p-4">
              <h2 className="font-title text-3xl font-bold tracking-wider text-er-gold">
                {t(result!)}
              </h2>
              {over.forfeit && (
                <p className="text-xs text-er-amber">
                  {t(over.winner === mine ? "forfeitWin" : "forfeitLose")}
                </p>
              )}
              {/* what the fight was worth */}
              {end && end.area && end.won !== null && (
                <p className="mt-2 text-sm">
                  {mine === 0
                    ? end.won
                      ? t("raidWon", { n: end.splash, a: area(end.area) })
                      : t("raidLost", { a: area(end.area) })
                    : end.won
                      ? t("heldLine", { a: area(end.area) })
                      : t("lostBlock", { a: area(end.area) })}
                  {end.flipped && ` ${t("fellLine")}`}
                </p>
              )}
              {end && end.area && end.won === null && mine === 1 && (
                <p className="mt-2 text-sm">
                  {t("heldLine", { a: area(end.area) })}
                </p>
              )}
              {end && end.points > 0 && (
                <p className="mt-1 text-sm">
                  {t("pts", { n: end.points })} ·{" "}
                  {t("totalPts", { n: end.total })}
                </p>
              )}
              {end && (
                <>
                  <p className="mt-1 text-sm">
                    {t("streakLine", { n: end.streak, b: end.best })}
                  </p>
                  <p className="text-sm">
                    {t("h2hLine", {
                      w: end.h2h.won,
                      l: end.h2h.lost,
                      n: meet?.foe.nick ?? "",
                    })}
                  </p>
                  {end.unlocked != null && (
                    <p className="mt-1 text-sm font-bold text-er-gold">
                      {t("unlockedLine", {
                        s: t(`st_${STYLE_IDS[end.unlocked]}` as Key),
                      })}
                    </p>
                  )}
                </>
              )}
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                {meet?.mode === "arena" && !over.forfeit && (
                  <button
                    type="button"
                    disabled={again === "me"}
                    onClick={rematch}
                    className="btn rounded-lg px-4 py-1 font-title text-sm font-semibold tracking-wider"
                  >
                    {again === "me"
                      ? t("waitRematch")
                      : again === "them"
                        ? `${t("rematch")} •`
                        : t("rematch")}
                  </button>
                )}
                {end && (
                  <button
                    type="button"
                    onClick={() => copy(end.replay)}
                    className="btn rounded-lg px-4 py-1 font-title text-sm font-semibold tracking-wider"
                  >
                    {t("copyReplay")}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="btn rounded-lg px-4 py-1 font-title text-sm font-semibold tracking-wider"
                >
                  {t("done")}
                </button>
              </div>
              {again === "them" && (
                <p className="mt-2 text-xs text-er-amber">{t("otherWants")}</p>
              )}
              {copied && <p className="mt-1 text-xs text-er-amber">{copied}</p>}
              {end && end.area && end.won === true && mine === 1 && (
                <ShareButton kind="held" area={end.area} />
              )}
              {end &&
                end.area &&
                end.won === true &&
                mine === 0 &&
                end.flipped && <ShareButton kind="took" area={end.area} />}
            </div>
          )}
        </div>
      </div>
      {/* the thumbs, left pad and right buttons, only while fighting */}
      {phase === "live" && (
        <div className="grid h-52 shrink-0 grid-cols-2 gap-2 px-3 pb-3 landscape:h-28 landscape:pb-2">
          {/* the move pad */}
          <div
            onPointerDown={(e) => {
              e.preventDefault();
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              padStart.current = { id: e.pointerId, x: e.clientX };
              setKnob({ x: e.clientX, dx: 0 });
            }}
            onPointerMove={padMove}
            onPointerUp={padEnd}
            onPointerCancel={padEnd}
            onContextMenu={(e) => e.preventDefault()}
            className="relative touch-none select-none rounded-2xl border border-er-brown bg-er-dark/50"
          >
            <p className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-xs text-er-amber">
              {knob ? "" : t("padHint")}
            </p>
            <p className="absolute bottom-1 left-0 right-0 hidden text-center text-[10px] text-er-brown md:block">
              {t("keysHint")}
            </p>
            {knob && (
              <div
                className="absolute top-1/2 size-16 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-er-amber bg-er-amber/30"
                style={{ left: `calc(50% + ${knob.dx}px)` }}
              />
            )}
            {/* arrows on the pad show which way is held */}
            <span
              className={`absolute left-3 top-1/2 -translate-y-1/2 text-2xl ${down & LEFT ? "text-er-gold" : "text-er-brown"}`}
            >
              ◀
            </span>
            <span
              className={`absolute right-3 top-1/2 -translate-y-1/2 text-2xl ${down & RIGHT ? "text-er-gold" : "text-er-brown"}`}
            >
              ▶
            </span>
          </div>
          {/* the four buttons */}
          <div className="grid grid-cols-2 place-items-center gap-1 landscape:grid-cols-5">
            <Btn bit={PUNCH} label={t("btnPunch")} down={down} press={press} />
            <Btn bit={KICK} label={t("btnKick")} down={down} press={press} />
            <Btn bit={BLOCK} label={t("btnBlock")} down={down} press={press} />
            <Btn bit={DODGE} label={t("btnDodge")} down={down} press={press} />
            <Btn
              bit={UNIQUE}
              label={t(`u_${FIGHTERS[picks[mine]].unique}` as Key)}
              down={down}
              press={press}
            />
          </div>
        </div>
      )}
    </div>
  );
}

// an empty fighter for the stage before a fight
const dummy: Side = { nick: "", body: "#3a200e", band: "#653815", style: 0 };
