// the three solo challenges: Traffic Run, Watchman Run and Getaway Run

// React tools
import { memo, useEffect, useRef, useState } from "react";
// shapes sent between browser and server
import type { Challenge, ChallengeRequest, Outcome } from "../shared/api";
// the share card button
import ShareButton from "./ShareButton";
// the traffic rules and the rewards
import { SOLO_REWARD, TRAFFIC } from "../shared/solo";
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
  easy: "traffic",
  moderate: "watchman",
  hard: "getaway",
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
          <Traffic
            ticket={ticket}
            now={now}
            onEnd={(r) => submit({}, r)}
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

// ---------- Traffic Run ----------

// one lane of the road as seen from far away
function LaneView({
  x,
  cars,
  light,
  fog,
  seedKey,
  chosen,
  shown,
  sharp,
}: {
  x: number;
  cars: number;
  light: boolean;
  fog: boolean;
  seedKey: number;
  chosen: boolean;
  shown: string | null;
  sharp: number;
}) {
  // cars sit at fixed slots down the lane, which slots are used depends on the junction and lane so they do not jump around
  const slots = [18, 52, 86, 120, 154];
  const used = [0, 1, 2, 3, 4]
    .sort((a, b) => ((a * 7 + seedKey) % 5) - ((b * 7 + seedKey) % 5))
    .slice(0, Math.max(0, cars));
  return (
    <g>
      {/* the lane itself */}
      <rect
        x={x}
        y="8"
        width="86"
        height="184"
        rx="6"
        className={
          chosen
            ? "fill-er-brown stroke-er-gold"
            : "fill-er-dark stroke-er-brown"
        }
        strokeWidth="1.2"
      />
      {/* the dashed middle line */}
      <line
        x1={x + 43}
        y1="12"
        x2={x + 43}
        y2="188"
        className="stroke-er-brown"
        strokeWidth="1"
        strokeDasharray="6 8"
      />
      {/* the blur is strong when the junction is far and fades out as the car gets close */}
      <filter id={`blur${x}`}>
        <feGaussianBlur stdDeviation={(1 - sharp) * 7} />
      </filter>
      {/* the cars, blurred so the count is only a guess from far away */}
      <g filter={`url(#blur${x})`} opacity={0.45 + sharp * 0.55}>
        {used.map((s) => (
          <rect
            key={s}
            x={x + 24 + ((s * 13 + seedKey) % 3) * 6}
            y={slots[s]}
            width="26"
            height="22"
            rx="4"
            className="fill-er-amber"
          />
        ))}
      </g>
      {/* a red traffic light on a pole, too small to spot until the car is about halfway there */}
      {light && sharp > 0.5 && (
        <g opacity={(sharp - 0.5) * 2}>
          <rect
            x={x + 38}
            y="12"
            width="10"
            height="26"
            rx="3"
            className="fill-er-black stroke-er-brown"
          />
          <circle cx={x + 43} cy="19" r="3.4" fill="#d9381e" />
          <circle cx={x + 43} cy="31" r="3.4" className="fill-er-brown" />
        </g>
      )}
      {/* fog hides what is in the lane */}
      {fog && (
        <g>
          <rect
            x={x}
            y="8"
            width="86"
            height="184"
            rx="6"
            className="fill-er-black"
            opacity="0.72"
          />
          <text
            x={x + 43}
            y="108"
            textAnchor="middle"
            fontSize="34"
            className="fill-er-amber font-title"
          >
            ?
          </text>
        </g>
      )}
      {/* what the pick turned out to be */}
      {shown && (
        <text
          x={x + 43}
          y="186"
          textAnchor="middle"
          fontSize="11"
          className="fill-er-gold font-title"
        >
          {shown}
        </text>
      )}
    </g>
  );
}

// the road, the clock and the lane picks
function Traffic({
  ticket,
  now,
  onEnd,
  route,
}: {
  ticket: Challenge;
  now: () => number;
  onEnd: (why: string) => void;
  route: string[];
}) {
  // texts
  const { t } = useT();
  // the lanes of every junction
  const cues = ticket.cues!;
  // the lane taken at each junction and what the server said about it
  const [picks, setPicks] = useState<(number | null)[]>([
    null,
    null,
    null,
    null,
    null,
  ]);
  const [deltas, setDeltas] = useState<(number | null)[]>([
    null,
    null,
    null,
    null,
    null,
  ]);
  const [whats, setWhats] = useState<(string | null)[]>([
    null,
    null,
    null,
    null,
    null,
  ]);
  // picks that are still travelling to the server, the round is only handed in once they are home
  const pending = useRef(0);
  // set once the round was sent
  const sent = useRef(false);
  // redraw every frame
  useFrames();

  // time since the start
  const elapsed = now();
  // the junction in front of the car
  const j = Math.min(
    TRAFFIC.junctions - 1,
    Math.floor(elapsed / TRAFFIC.drive),
  );
  // seconds gained or lost at the junctions already crossed
  let sum = 0;
  for (let k = 0; k < TRAFFIC.junctions; k++)
    if ((k + 1) * TRAFFIC.drive <= elapsed && deltas[k] !== null)
      sum += deltas[k]!;
  // the clock in milliseconds
  const clock = TRAFFIC.clock - elapsed + sum;

  // takes a lane at a junction
  const pick = (junction: number, lane: number) => {
    // one pick per junction
    if (picks[junction] !== null) return;
    setPicks((p) => p.map((v, i) => (i === junction ? lane : v)));
    sfx("click");
    pending.current++;
    call<{ delta: number; what: string }>("/api/pick", {
      nonce: ticket.nonce,
      junction,
      lane,
    })
      .then((r) => {
        setDeltas((d) => d.map((v, i) => (i === junction ? r.delta : v)));
        setWhats((w) => w.map((v, i) => (i === junction ? r.what : v)));
        // good news and bad news sound different
        sfx(r.delta > 0 ? "hitHigh" : "miss");
      })
      .catch(() => {})
      .finally(() => {
        pending.current--;
      });
  };

  // a junction without a pick near its end takes the middle lane
  useEffect(() => {
    if (picks[j] === null && elapsed >= (j + 1) * TRAFFIC.drive - 400)
      pick(j, 1);
  });

  // the round is over when the road is done or the clock is gone
  const over = elapsed >= TRAFFIC.junctions * TRAFFIC.drive || clock <= 0;
  useEffect(() => {
    if (!over || sent.current) return;
    // wait for the picks that are still on their way
    const id = setInterval(() => {
      if (pending.current === 0 && !sent.current) {
        sent.current = true;
        clearInterval(id);
        onEnd("time");
      }
    }, 100);
    return () => clearInterval(id);
  }, [over]);

  // how sharp the lanes look, zero right after a junction and full seven seconds into the stretch
  const sharp = Math.max(0, Math.min(1, (elapsed - j * TRAFFIC.drive) / 7000));
  // the car's place on the road, 0 to 1
  const progress = Math.min(1, elapsed / (TRAFFIC.junctions * TRAFFIC.drive));
  // the signed seconds of the latest reveal
  const last = deltas[j] ?? null;
  return (
    <div className="flex h-full w-full max-w-3xl flex-col items-center gap-2">
      {/* the route and the clock */}
      <div className="flex w-full items-end justify-between px-1">
        <div className="text-sm">
          {route[0] && route[1]
            ? t("routeLine", { a: route[0], b: route[1] })
            : ""}
        </div>
        <div className="font-title text-3xl font-bold tracking-wider text-er-gold">
          {(Math.max(0, clock) / 1000).toFixed(1)}
        </div>
        <div className="text-sm">{t("junctionOf", { n: j + 1 })}</div>
      </div>
      {/* the three lanes */}
      <svg
        viewBox="0 0 300 200"
        className="panel min-h-0 w-full flex-1 touch-none select-none rounded-lg"
      >
        {cues[j].map((c, lane) => (
          <g
            key={lane}
            onPointerDown={() => pick(j, lane)}
            className="cursor-pointer"
          >
            <LaneView
              x={4 + lane * 98}
              cars={c.cars}
              light={c.light}
              fog={c.cars < 0}
              seedKey={j * 3 + lane + 1}
              chosen={picks[j] === lane}
              sharp={sharp}
              shown={
                picks[j] === lane && whats[j]
                  ? t(("w_" + whats[j]) as Key)
                  : null
              }
            />
          </g>
        ))}
      </svg>
      {/* a hint, or the change of the pick just made */}
      <p className="h-5 text-sm text-er-amber">
        {picks[j] === null
          ? t("pickLane")
          : last !== null
            ? (last > 0 ? "+" : "") + last / 1000 + "s"
            : t("laneTaken")}
      </p>
      {/* the whole road with the car */}
      <div className="relative h-3 w-full rounded-full border border-er-brown bg-er-dark">
        {Array.from({ length: TRAFFIC.junctions }, (_, k) => (
          <div
            key={k}
            className="absolute inset-y-0 w-0.5 bg-er-brown"
            style={{ left: `${((k + 1) / TRAFFIC.junctions) * 100}%` }}
          />
        ))}
        <div
          className="absolute -top-1 h-5 w-5 rounded-full border-2 border-er-black bg-er-gold"
          style={{ left: `calc(${progress * 100}% - 10px)` }}
        />
      </div>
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
