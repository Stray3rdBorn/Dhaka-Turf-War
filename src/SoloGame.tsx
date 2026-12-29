// the three solo challenges: Traffic Run, Watchman Run and Getaway Run

// React tools
import { memo, useEffect, useMemo, useRef, useState } from "react";
// shapes sent between browser and server
import type { Challenge, ChallengeRequest, Outcome } from "../shared/api";
// the share card button
import ShareButton from "./ShareButton";
// the traffic rules and the rewards
import { DEPART, SOLO_REWARD, buildCity, drive, lightAt } from "../shared/solo";
// the chase world, the same code the server replays
import {
  CONE_LEN,
  DIR_X,
  DIR_Y,
  HALF,
  MIN_GAP,
  PAINT_TICKS,
  TICK_MS,
  TILE,
  newSim,
  step,
  type ChaseMode,
  type Sim,
} from "../shared/chase";
// words, area names and sound
import { useT, type Key } from "./i18n";
import { buzz, sfx } from "./audio";
// server helper and plain error words
import { call, errText } from "./api";

// the solo kinds
type Solo = "easy" | "moderate" | "hard";

// text keys for the names and the instruction lines
const TITLE: Record<Solo, Key> = {
  easy: "departure",
  moderate: "watchmen",
  hard: "breakout",
};
const HELP: Record<Solo, Key> = {
  easy: "helpEasy",
  moderate: "helpModerate",
  hard: "helpHard",
};

// why a round was lost, shown on the result card
const WHY: Record<string, Key> = {
  seen: "whySeen",
  caught: "whyCaught",
  shot: "whyShot",
  time: "whyTime",
};

// the screen
export default function SoloGame({
  req,
  onClose,
  onDone,
  home,
}: {
  req: ChallengeRequest & { kind: Solo };
  onClose: () => void;
  onDone: (outcome: Outcome) => void;
  home: string | null;
}) {
  // texts in the saved language
  const { t, area } = useT();
  // the kind of round
  const kind = req.kind;
  // waiting for the start button, playing, sending, or showing the result
  const [phase, setPhase] = useState<
    "ready" | "play" | "sending" | "result" | "error"
  >("ready");
  // the ticket from the server
  const [ticket, setTicket] = useState<Challenge | null>(null);
  // verdict
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  // why the round was lost
  const [why, setWhy] = useState("time");
  // error text
  const [error, setError] = useState("");
  // the moment the round began
  const t0 = useRef(0);

  // asks for a ticket and starts the round
  const start = () => {
    call<Challenge>("/api/challenge", req)
      .then((c) => {
        setTicket(c);
        t0.current = performance.now();
        setPhase("play");
      })
      .catch((e: Error) => {
        setError(e.message);
        setPhase("error");
      });
  };

  // sends the record to the server, win or lose, so the ticket is used up
  const submit = (data: unknown, reason: string) => {
    setWhy(reason);
    setPhase("sending");
    call<Outcome>("/api/submit", { nonce: ticket!.nonce, data })
      .then((o) => {
        setOutcome(o);
        onDone(o);
        setPhase("result");
        // the sound and the buzz of the result
        sfx(o.won ? "win" : "lose");
        if (o.flipped) {
          setTimeout(() => sfx("seal"), 500);
          buzz([60, 40, 120]);
        }
      })
      .catch((e: Error) => {
        setError(e.message);
        setPhase("error");
      });
  };

  // milliseconds since the round began
  const now = () => Math.floor(performance.now() - t0.current);

  return (
    // full screen cover
    <div className="fixed inset-0 z-50 flex flex-col items-center bg-er-black p-3 font-body text-ink">
      {/* top bar */}
      <div className="flex w-full max-w-3xl items-center justify-between">
        <button
          type="button"
          onClick={onClose}
          className="btn rounded-lg px-3 py-1 font-title text-sm font-semibold tracking-wider"
        >
          {t("back")}
        </button>
        <h2 className="font-title text-lg font-bold tracking-wider">
          {t(TITLE[kind])}
        </h2>
        <p className="text-sm">
          {t("splashPlus", { n: SOLO_REWARD[kind].splash })}
        </p>
      </div>
      {/* the play area takes whatever space is left */}
      <div className="relative mt-3 flex min-h-0 w-full flex-1 items-center justify-center">
        {phase === "play" && ticket && kind === "easy" && (
          <Departure
            seed={ticket.seed}
            now={now}
            onEnd={submit}
            route={[home ? area(home) : "", req.block ? area(req.block) : ""]}
          />
        )}
        {phase === "play" && ticket && kind !== "easy" && (
          <Chase mode={kind} seed={ticket.seed} now={now} onEnd={submit} />
        )}
        {phase !== "play" && (
          <div className="panel h-full w-full max-w-3xl rounded-lg" />
        )}
        {/* cards over the area */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6 text-center">
          {phase === "ready" && (
            <div className="panel pointer-events-auto max-w-md rounded-xl p-4">
              <p>{t(HELP[kind])}</p>
              <button
                type="button"
                onClick={start}
                className="btn mt-3 rounded-lg px-5 py-2 font-title text-base font-bold tracking-wider"
              >
                {t("start")}
              </button>
            </div>
          )}
          {phase === "sending" && <p>{t("checking")}</p>}
          {phase === "result" && outcome && (
            <div className="panel pointer-events-auto rounded-xl p-4">
              <h3 className="font-title text-2xl font-bold tracking-wider">
                {outcome.won ? t("landed") : t("missed")}
              </h3>
              {!outcome.won && (
                <p className="mt-1">{t(WHY[why] ?? "whyTime")}</p>
              )}
              {outcome.won && (
                <p className="mt-1">
                  {outcome.area
                    ? t("gainOn", {
                        n: outcome.splash,
                        a: area(outcome.area),
                        p: outcome.points,
                      })
                    : t("gainPlain", { n: outcome.splash, p: outcome.points })}
                </p>
              )}
              {outcome.won && (
                <p className="mt-1 text-sm">
                  {t("secLeft", {
                    n: outcome.left ?? 0,
                    b: outcome.bonus ?? 0,
                  })}
                </p>
              )}
              {outcome.flipped && (
                <p className="mt-1 font-title font-bold tracking-wider">
                  {t("fell")}
                </p>
              )}
              <p className="mt-1 text-xs text-er-amber">
                {t("totalPts", { n: outcome.total })}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="btn mt-3 rounded-lg px-4 py-1 font-title text-sm font-semibold tracking-wider"
              >
                {t("done")}
              </button>
              {outcome.flipped && outcome.area && (
                <ShareButton kind="took" area={outcome.area} />
              )}
            </div>
          )}
          {phase === "error" && (
            <div className="panel pointer-events-auto rounded-xl p-4">
              <p>{errText(error)}</p>
              <button
                type="button"
                onClick={onClose}
                className="btn mt-3 rounded-lg px-4 py-1 font-title text-sm font-semibold tracking-wider"
              >
                {t("back")}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// redraws the screen on every animation frame, returns nothing, the caller reads the clock itself
function useFrames() {
  // a counter that changes every frame
  const [, tick] = useState(0);
  useEffect(() => {
    // ask for the next frame again and again
    let raf = 0;
    const loop = () => {
      tick((n) => n + 1);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
}

// ---------- The Departure ----------

// the colours of a light, green amber and red
const LIGHT = ["#3fae5a", "#ee8f1d", "#d9381e"];

// the map, the lights and the rickshaw
function Departure({
  seed,
  now,
  onEnd,
  route,
}: {
  seed: number;
  now: () => number;
  onEnd: (record: unknown, why: string) => void;
  route: string[];
}) {
  // texts
  const { t } = useT();
  // the city of this round, built once
  const city = useMemo(() => buildCity(seed), [seed]);
  // the taps so far, each is a time and a junction
  const [moves, setMoves] = useState<number[][]>([]);
  // set once the round was sent
  const sent = useRef(false);
  // redraw every frame
  useFrames();

  // time since the start
  const elapsed = now();
  // the drive that follows from the taps
  const legs = drive(city, moves) ?? [];
  const last = legs[legs.length - 1];
  // the junction the rickshaw is at or heading to, and when it is free for the next tap
  const at = last ? last.to : city.start;
  const free = last ? last.arrive : 0;
  // true when the rickshaw stands at a junction waiting for a tap
  const ready = elapsed >= free && at !== city.end;
  // the round is over at the finish or when the clock runs out
  const over =
    (at === city.end && elapsed >= free) || elapsed >= DEPART.deadline;

  // hands the taps in once
  useEffect(() => {
    if (over && !sent.current) {
      sent.current = true;
      onEnd(moves, "time");
    }
  });

  // where the rickshaw is drawn, on its junction or somewhere on the road it is driving
  let rx = city.x[at];
  let ry = city.y[at];
  if (last && elapsed < free) {
    // before the light lets it in, it stays at the junction it left
    const from = last.from;
    rx = city.x[from];
    ry = city.y[from];
    if (elapsed >= last.enter) {
      // share of the road covered so far
      const k = (elapsed - last.enter) / (last.arrive - last.enter);
      rx = city.x[from] + (city.x[last.to] - city.x[from]) * k;
      ry = city.y[from] + (city.y[last.to] - city.y[from]) * k;
    }
  }
  // waiting at a red light right now
  const waiting = !!last && elapsed < last.enter;

  // takes a road from the junction the rickshaw stands at
  const go = (node: number) => {
    if (
      !ready ||
      city.adj[at].every(
        (i) => city.roads[i].a !== node && city.roads[i].b !== node,
      )
    )
      return;
    sfx("click");
    setMoves((m) => [...m, [now(), node]]);
  };

  return (
    <div className="flex h-full w-full max-w-6xl flex-col items-center gap-2">
      {/* the route and the clock */}
      <div className="flex w-full items-end justify-between px-1">
        <div className="text-sm">
          {route[0] && route[1]
            ? t("routeLine", { a: route[0], b: route[1] })
            : ""}
        </div>
        <div className="font-title text-3xl font-bold tracking-wider text-er-gold">
          {(Math.max(0, DEPART.deadline - elapsed) / 1000).toFixed(1)}
        </div>
        <div className="w-24" />
      </div>
      <svg
        viewBox="6 8 288 184"
        className="panel min-h-0 w-full flex-1 touch-none select-none rounded-lg"
      >
        {/* the roads */}
        {city.roads.map((r, i) => (
          <line
            key={i}
            x1={city.x[r.a]}
            y1={city.y[r.a]}
            x2={city.x[r.b]}
            y2={city.y[r.b]}
            className="stroke-er-brown"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
        ))}
        {/* one signal pole at the start of every road, beside the road, its light rules both directions */}
        {city.roads.map((r, i) => {
          // the pole stands a short way along the road from its first junction
          const k = Math.min(0.3, 14 / r.len);
          const px = city.x[r.a] + (city.x[r.b] - city.x[r.a]) * k;
          const py = city.y[r.a] + (city.y[r.b] - city.y[r.a]) * k;
          // a step sideways from the road, to the left of the way it runs
          const sx = (-(city.y[r.b] - city.y[r.a]) / r.len) * 7;
          const sy = ((city.x[r.b] - city.x[r.a]) / r.len) * 7;
          return (
            <g key={i}>
              <line
                x1={px}
                y1={py}
                x2={px + sx}
                y2={py + sy}
                className="stroke-er-dark"
                strokeWidth="1.6"
              />
              <rect
                x={px + sx - 3.6}
                y={py + sy - 3.6}
                width="7.2"
                height="7.2"
                rx="2"
                className="fill-er-black stroke-er-amber"
                strokeWidth="0.8"
              />
              <circle
                cx={px + sx}
                cy={py + sy}
                r="2.5"
                fill={LIGHT[lightAt(r.off, elapsed)]}
              />
            </g>
          );
        })}
        {/* the junctions, the ones the rickshaw may drive to next get a ring and a bigger tap area */}
        {city.x.map((_, n) => {
          const next =
            ready &&
            city.adj[at].some(
              (i) => city.roads[i].a === n || city.roads[i].b === n,
            );
          return (
            <g
              key={n}
              onPointerDown={() => go(n)}
              className={next ? "cursor-pointer" : ""}
            >
              {next && (
                <circle
                  cx={city.x[n]}
                  cy={city.y[n]}
                  r="10"
                  fill="none"
                  className="stroke-er-gold"
                  strokeWidth="1.2"
                  strokeDasharray="3 2"
                />
              )}
              <circle
                cx={city.x[n]}
                cy={city.y[n]}
                r={next ? 14 : 5}
                fill="transparent"
              />
              {n === city.end ? (
                <rect
                  x={city.x[n] - 6.5}
                  y={city.y[n] - 6.5}
                  width="13"
                  height="13"
                  className="fill-er-gold stroke-er-black"
                  strokeWidth="1"
                />
              ) : (
                <circle
                  cx={city.x[n]}
                  cy={city.y[n]}
                  r={n === city.start ? 6 : 3.6}
                  className={
                    n === city.start
                      ? "fill-er-gold stroke-er-black"
                      : "fill-er-dark stroke-er-amber"
                  }
                  strokeWidth="1"
                />
              )}
            </g>
          );
        })}
        {/* the names of the two ends */}
        {route[0] && (
          <text
            x={city.x[city.start]}
            y={city.y[city.start] - 11}
            textAnchor="middle"
            fontSize="8"
            className="fill-er-gold font-title"
          >
            {route[0]}
          </text>
        )}
        {route[1] && (
          <text
            x={city.x[city.end]}
            y={city.y[city.end] - 11}
            textAnchor="middle"
            fontSize="8"
            className="fill-er-gold font-title"
          >
            {route[1]}
          </text>
        )}
        {/* the rickshaw */}
        <circle
          cx={rx}
          cy={ry}
          r="5"
          fill="#ffffff"
          stroke="#f9c043"
          strokeWidth="2.2"
        />
      </svg>
      {/* what to do now */}
      <p className="h-5 text-sm text-er-amber">
        {waiting ? t("redWait") : ready ? t("tapNext") : ""}
      </p>
    </div>
  );
}

// ---------- Watchman Run and Getaway Run ----------

// the walls never change during a round, so they are drawn once and kept
const Walls = memo(function Walls({
  w,
  h,
  wall,
}: {
  w: number;
  h: number;
  wall: Uint8Array;
}) {
  // one rectangle per wall tile
  const rects = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (wall[y * w + x])
        rects.push(
          <rect
            key={y * w + x}
            x={x * TILE}
            y={y * TILE}
            width={TILE}
            height={TILE}
            className="fill-er-brown stroke-er-dark"
            strokeWidth="3"
          />,
        );
  return <g>{rects}</g>;
});

// turns a joystick push into one of the eight directions, 0 when the push is too small
function dirOf(gx: number, gy: number): number {
  // a small push is no push
  if (Math.hypot(gx, gy) < 12) return 0;
  // the angle cut into eight slices, slice 0 points right and they go round clockwise on screen
  const slice = ((Math.round(Math.atan2(gy, gx) / (Math.PI / 4)) % 8) + 8) % 8;
  // slices to directions, 3 is right, 4 down right, 5 down, 6 down left, 7 left, 8 up left, 1 up, 2 up right
  return [3, 4, 5, 6, 7, 8, 1, 2][slice];
}

// the light cone of the watchman, cut short where a wall stands
function cone(s: Sim): string {
  const w = s.watcher;
  if (!w) return "";
  // the rays fan out around his facing
  const pts = [`${w.x},${w.y}`];
  for (let i = -8; i <= 8; i++) {
    // the sideways share of this ray at the far end, up to 190
    const side = (i / 8) * 190;
    // length of the ray until it is CONE_LEN ahead
    const len = Math.hypot(CONE_LEN, side);
    // the direction of the ray in world units
    const ux = (w.fx * CONE_LEN + -w.fy * side) / len;
    const uy = (w.fy * CONE_LEN + w.fx * side) / len;
    // walk along it until a wall or the end
    let d = 0;
    while (d < len) {
      const nx = w.x + ux * (d + 10);
      const ny = w.y + uy * (d + 10);
      const tx = Math.floor(nx / TILE);
      const ty = Math.floor(ny / TILE);
      if (
        tx < 0 ||
        ty < 0 ||
        tx >= s.g.w ||
        ty >= s.g.h ||
        s.g.wall[ty * s.g.w + tx]
      )
        break;
      d += 10;
    }
    pts.push(`${w.x + ux * d},${w.y + uy * d}`);
  }
  return pts.join(" ");
}

// the live chase, the world runs here at the same fixed ticks as on the server
function Chase({
  mode,
  seed,
  now,
  onEnd,
}: {
  mode: ChaseMode;
  seed: number;
  now: () => number;
  onEnd: (record: unknown, why: string) => void;
}) {
  // texts
  const { t } = useT();
  // the world
  const sim = useRef<Sim>(newSim(mode, seed)).current;
  // direction changes recorded for the server
  const record = useRef<number[][]>([]);
  // the direction the player wants, the one in use, and when it last changed
  const want = useRef(0);
  const cur = useRef(0);
  const lastChange = useRef(-MIN_GAP);
  // set once the round was sent
  const sent = useRef(false);
  // the joystick, where the touch began and where the finger is now
  const [stick, setStick] = useState<{
    ox: number;
    oy: number;
    x: number;
    y: number;
  } | null>(null);
  // a tall screen turns the world sideways so it fills the screen
  const [tall, setTall] = useState(window.innerHeight > window.innerWidth);
  // redraw every frame
  useFrames();

  // screen push to world push, a turned world swaps the axes
  const push = (sx: number, sy: number): number =>
    tall ? dirOf(sy, -sx) : dirOf(sx, sy);

  // keeps the tall flag up to date
  useEffect(() => {
    const on = () => setTall(window.innerHeight > window.innerWidth);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);

  // arrow keys and WASD for the desktop
  useEffect(() => {
    // keys held right now
    const held = new Set<string>();
    // works out the direction from the keys
    const update = () => {
      const x =
        (held.has("ArrowRight") || held.has("d") ? 1 : 0) -
        (held.has("ArrowLeft") || held.has("a") ? 1 : 0);
      const y =
        (held.has("ArrowDown") || held.has("s") ? 1 : 0) -
        (held.has("ArrowUp") || held.has("w") ? 1 : 0);
      want.current = DIR_X.findIndex((dx, i) => dx === x && DIR_Y[i] === y);
    };
    const down = (e: KeyboardEvent) => {
      held.add(e.key);
      update();
    };
    const up = (e: KeyboardEvent) => {
      held.delete(e.key);
      update();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  // runs the world up to the real time, one fixed tick at a time
  const target = Math.floor(now() / TICK_MS);
  // at most ten ticks per frame, a tab that was asleep catches up over the next frames
  let guard = 0;
  while (sim.state === "run" && sim.tick < target && guard++ < 10) {
    // a new direction is taken on when the gap since the last change is big enough
    if (
      want.current !== cur.current &&
      sim.tick - lastChange.current >= MIN_GAP
    ) {
      cur.current = want.current;
      lastChange.current = sim.tick;
      record.current.push([sim.tick, cur.current]);
    }
    step(sim, cur.current);
  }

  // when the round ends the record goes to the server once
  useEffect(() => {
    if (sim.state !== "run" && !sent.current) {
      sent.current = true;
      onEnd(record.current, sim.why);
    }
  });

  // the world is drawn on its own scale, a tall screen gets it turned
  const W = sim.g.w * TILE;
  const H = sim.g.h * TILE;
  const painted = sim.spots.filter((p) => p.p >= PAINT_TICKS).length;
  return (
    <div
      className="relative flex h-full w-full touch-none select-none flex-col items-center gap-2"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        setStick({ ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY });
      }}
      onPointerMove={(e) => {
        if (!stick) return;
        setStick({ ...stick, x: e.clientX, y: e.clientY });
        want.current = push(e.clientX - stick.ox, e.clientY - stick.oy);
      }}
      onPointerUp={() => {
        setStick(null);
        want.current = 0;
      }}
      onPointerCancel={() => {
        setStick(null);
        want.current = 0;
      }}
    >
      {/* the clock and the state of the round */}
      <div className="flex w-full max-w-3xl items-center justify-between px-1">
        <div className="font-title text-3xl font-bold tracking-wider text-er-gold">
          {(((sim.max - sim.tick) * TICK_MS) / 1000).toFixed(1)}
        </div>
        <div className="text-sm">
          {mode === "moderate"
            ? t("paintedOf", { a: painted, b: sim.spots.length })
            : "●".repeat(Math.max(0, sim.hp)) +
              "○".repeat(Math.max(0, 2 - sim.hp))}
        </div>
      </div>
      <svg
        viewBox={tall ? `0 0 ${H} ${W}` : `0 0 ${W} ${H}`}
        className="panel min-h-0 w-full flex-1 rounded-lg"
      >
        <g transform={tall ? `translate(${H},0) rotate(90)` : undefined}>
          {/* the floor */}
          <rect x="0" y="0" width={W} height={H} className="fill-er-black" />
          {/* the watchman's light, under the walls */}
          {sim.watcher && (
            <polygon points={cone(sim)} fill="#bd6707" opacity="0.32" />
          )}
          <Walls w={sim.g.w} h={sim.g.h} wall={sim.g.wall} />
          {/* paint spots, they fill up while the player stands on them */}
          {sim.spots.map((p, i) => (
            <g key={i}>
              <circle
                cx={p.tx * TILE + 50}
                cy={p.ty * TILE + 50}
                r="30"
                className="fill-er-dark stroke-er-gold"
                strokeWidth="4"
              />
              <circle
                cx={p.tx * TILE + 50}
                cy={p.ty * TILE + 50}
                r={(p.p / PAINT_TICKS) * 26}
                className="fill-er-gold"
              />
            </g>
          ))}
          {/* the exit */}
          <rect
            x={sim.ex * TILE + 22}
            y={sim.ey * TILE + 22}
            width="56"
            height="56"
            className={
              sim.spots.every((p) => p.p >= PAINT_TICKS)
                ? "fill-er-gold stroke-er-amber"
                : "fill-er-dark stroke-er-gold"
            }
            strokeWidth="4"
          />
          {/* chasers, a ring marks a gun, gold is the slow one and white the fast one */}
          {sim.chasers
            .filter((c) => c.on)
            .map((c, i) => (
              <g key={i}>
                <circle cx={c.x} cy={c.y} r="20" fill="#d9381e" />
                {c.gun > 0 && (
                  <circle
                    cx={c.x}
                    cy={c.y}
                    r="27"
                    fill="none"
                    stroke={c.gun === 1 ? "#f9c043" : "#ffffff"}
                    strokeWidth="5"
                  />
                )}
              </g>
            ))}
          {/* the watchman */}
          {sim.watcher && (
            <circle
              cx={sim.watcher.x}
              cy={sim.watcher.y}
              r="20"
              fill="#f9c043"
              stroke="#bd6707"
              strokeWidth="5"
            />
          )}
          {/* bullets */}
          {sim.bullets.map((b, i) => (
            <circle
              key={i}
              cx={b.x}
              cy={b.y}
              r="9"
              fill={b.gun === 1 ? "#f9c043" : "#ffffff"}
            />
          ))}
          {/* the player, it blinks while safe after a hit */}
          <rect
            x={sim.x - HALF}
            y={sim.y - HALF}
            width={HALF * 2}
            height={HALF * 2}
            rx="6"
            fill="#f9c043"
            stroke="#040200"
            strokeWidth="4"
            opacity={sim.hurt > 0 && Math.floor(sim.hurt / 5) % 2 ? 0.35 : 1}
          />
        </g>
      </svg>
      <p className="h-5 text-xs text-er-amber">{t("stickHint")}</p>
      {/* the joystick ring and knob follow the finger */}
      {stick && (
        <div
          className="pointer-events-none fixed z-50"
          style={{ left: stick.ox - 40, top: stick.oy - 40 }}
        >
          <div className="h-20 w-20 rounded-full border-2 border-er-amber opacity-70" />
          <div
            className="absolute h-8 w-8 rounded-full bg-er-gold opacity-80"
            style={{
              left: 24 + Math.max(-32, Math.min(32, stick.x - stick.ox)),
              top: 24 + Math.max(-32, Math.min(32, stick.y - stick.oy)),
            }}
          />
        </div>
      )}
    </div>
  );
}
