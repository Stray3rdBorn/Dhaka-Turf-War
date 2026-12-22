// the 5 moving target shooting round, 30 seconds, closer to the centre means more points

// React tools
import { useEffect, useRef, useState } from "react";
// the round engine shared with the server
import {
  ARENA,
  DUEL_MS,
  DuelSim,
  MAX_SHOTS,
  MIN_GAP,
  RADIUS,
  type Shot,
} from "../shared/duel";
// shapes sent between browser and server
import type { Challenge, ChallengeRequest, Outcome } from "../shared/api";
// the share card button
import ShareButton from "./ShareButton";
// words, area names and sound
import { useT } from "./i18n";
import { buzz, sfx } from "./audio";
// server helper and plain error words
import { call, errText } from "./api";

// the steps of the screen
type Phase = "loading" | "count" | "play" | "sending" | "result" | "error";

// the round screen, req says what the round is for, onClose goes back, onDone passes the verdict up
export default function DuelGame({
  req,
  onClose,
  onDone,
}: {
  req: ChallengeRequest;
  onClose: () => void;
  onDone: (outcome: Outcome) => void;
}) {
  // texts in the saved language
  const { t, area } = useT();
  // which step the screen is in
  const [phase, setPhase] = useState<Phase>("loading");
  // the countdown number
  const [count, setCount] = useState(3);
  // numbers shown while playing
  const [view, setView] = useState({ time: 0, score: 0, hits: 0, shots: 0 });
  // the server's verdict
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  // error text
  const [error, setError] = useState("");
  // little "+100" popups
  const [pops, setPops] = useState<
    { id: number; x: number; y: number; p: number }[]
  >([]);
  // the engine and the ticket
  const sim = useRef<DuelSim | null>(null);
  const ticket = useRef<Challenge | null>(null);
  // every shot fired, sent to the server at the end
  const shots = useRef<Shot[]>([]);
  // the moment the round began and the time of the last shot
  const t0 = useRef(0);
  const lastShot = useRef(-1000);
  // the drawing area
  const arena = useRef<SVGSVGElement>(null);
  // stops the ticket being requested twice when React runs effects twice in development
  const started = useRef(false);

  // ask for a ticket and run the countdown
  useEffect(() => {
    // only once
    if (started.current) return;
    started.current = true;
    // get the challenge
    call<Challenge>("/api/challenge", req)
      .then((c) => {
        // keep the ticket and build the engine
        ticket.current = c;
        sim.current = new DuelSim(c.seed);
        // three, two, one
        setPhase("count");
        let n = 3;
        const id = setInterval(() => {
          n--;
          setCount(n);
          // zero means go
          if (n === 0) {
            clearInterval(id);
            t0.current = performance.now();
            setPhase("play");
          }
        }, 1000);
      })
      .catch((e: Error) => {
        setError(e.message);
        setPhase("error");
      });
  }, []);

  // the game loop while playing
  useEffect(() => {
    // only during play
    if (phase !== "play") return;
    // id of the next frame request
    let raf = 0;
    // one frame
    const frame = () => {
      // time since the start, kept inside the round
      const elapsed = performance.now() - t0.current;
      const ms = Math.min(DUEL_MS - 1, Math.floor(elapsed));
      // move the world
      sim.current!.advanceTo(ms);
      // refresh the numbers
      setView({
        time: ms,
        score: sim.current!.score,
        hits: sim.current!.hits,
        shots: sim.current!.shots,
      });
      // time up
      if (elapsed >= DUEL_MS) return void finish();
      // next frame
      raf = requestAnimationFrame(frame);
    };
    // start
    raf = requestAnimationFrame(frame);
    // stop when the step changes
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  // sends the shot list and shows the verdict
  const finish = () => {
    setPhase("sending");
    call<Outcome>("/api/submit", {
      nonce: ticket.current!.nonce,
      data: shots.current,
    })
      .then((o) => {
        setOutcome(o);
        onDone(o);
        setPhase("result");
      })
      .catch((e: Error) => {
        setError(e.message);
        setPhase("error");
      });
  };

  // a tap or click fires a shot
  const fire = (e: React.PointerEvent) => {
    // only while playing
    if (phase !== "play" || !sim.current || !arena.current) return;
    // when this shot happens, in whole milliseconds
    const t = Math.floor(performance.now() - t0.current);
    // ignore taps outside the round, too fast taps and too many shots
    if (
      t >= DUEL_MS ||
      t - lastShot.current < MIN_GAP ||
      shots.current.length >= MAX_SHOTS
    )
      return;
    // screen position turned into arena units, rounded to two decimals so the server sees the same numbers
    const box = arena.current.getBoundingClientRect();
    const x =
      Math.round(
        Math.min(
          ARENA,
          Math.max(0, ((e.clientX - box.left) / box.width) * ARENA),
        ) * 100,
      ) / 100;
    const y =
      Math.round(
        Math.min(
          ARENA,
          Math.max(0, ((e.clientY - box.top) / box.height) * ARENA),
        ) * 100,
      ) / 100;
    // move the world to this moment and fire
    sim.current.advanceTo(t);
    const p = sim.current.shoot(x, y);
    // the shot, then the ring that was hit or the miss
    sfx("shot");
    sfx(p >= 100 ? "hitHigh" : p >= 50 ? "hitMid" : p > 0 ? "hitLow" : "miss");
    if (p) buzz(12);
    // record it
    shots.current.push([t, x, y]);
    lastShot.current = t;
    // show points for a hit
    if (p) {
      const id = t;
      setPops((list) => [...list, { id, x, y, p }]);
      setTimeout(() => setPops((list) => list.filter((q) => q.id !== id)), 600);
    }
  };

  // accuracy text
  const accuracy = (hits: number, n: number) =>
    n ? Math.round((hits / n) * 100) : 0;

  return (
    // full screen cover
    <div className="fixed inset-0 z-50 flex flex-col items-center bg-er-black p-3 font-body text-ink">
      {/* top bar */}
      <div className="flex w-full max-w-xl items-center justify-between">
        <button
          type="button"
          onClick={onClose}
          className="btn rounded-lg px-3 py-1 font-title text-sm font-semibold tracking-wider"
        >
          {t("back")}
        </button>
        <p className="font-title text-lg font-bold tracking-wider">
          {Math.max(0, Math.ceil((DUEL_MS - view.time) / 1000))}s
        </p>
        <p className="font-title text-lg font-bold tracking-wider">
          {t("pts", { n: view.score })}
        </p>
      </div>
      <p className="mt-1 text-xs text-er-amber">
        {t("hitsLine", {
          h: view.hits,
          s: view.shots,
          a: accuracy(view.hits, view.shots),
        })}
      </p>
      {/* the arena, the size follows the smaller of the width and the height */}
      <div
        className="relative mt-2"
        style={{ width: "min(94vw, calc(100dvh - 9rem))" }}
      >
        <svg
          ref={arena}
          viewBox={`0 0 ${ARENA} ${ARENA}`}
          onPointerDown={fire}
          className="panel block w-full touch-none cursor-crosshair select-none rounded-lg"
        >
          {/* the targets, three rings each */}
          {phase === "play" &&
            sim.current!.targets.map((t, i) => (
              <g key={i}>
                <circle
                  cx={t.x}
                  cy={t.y}
                  r={RADIUS}
                  className="fill-er-brown stroke-er-amber"
                  strokeWidth="0.5"
                />
                <circle
                  cx={t.x}
                  cy={t.y}
                  r={RADIUS * 0.6}
                  className="fill-er-amber"
                />
                <circle
                  cx={t.x}
                  cy={t.y}
                  r={RADIUS * 0.25}
                  className="fill-er-gold"
                />
              </g>
            ))}
          {/* points popups */}
          {pops.map((q) => (
            <text
              key={q.id}
              x={q.x}
              y={q.y - 3}
              textAnchor="middle"
              className="fill-er-gold font-title"
              fontSize="6"
              fontWeight="700"
            >
              +{q.p}
            </text>
          ))}
        </svg>
        {/* messages over the arena */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-center">
          {phase === "loading" && <p>{t("gettingRound")}</p>}
          {phase === "count" && (
            <p className="font-title text-7xl font-bold">{count}</p>
          )}
          {phase === "sending" && <p>{t("checkingShots")}</p>}
        </div>
        {/* result card */}
        {phase === "result" && outcome && (
          <div className="panel absolute inset-x-6 top-1/2 -translate-y-1/2 rounded-xl p-4 text-center">
            <h2 className="font-title text-2xl font-bold tracking-wider">
              {t("roundOver")}
            </h2>
            <p className="mt-2 text-3xl font-bold">
              {t("pts", { n: outcome.points })}
            </p>
            <p className="text-sm">
              {t("hitsFrom", {
                h: outcome.detail?.hits ?? 0,
                s: outcome.detail?.shots ?? 0,
                a: accuracy(
                  outcome.detail?.hits ?? 0,
                  outcome.detail?.shots ?? 0,
                ),
              })}
            </p>
            {outcome.pending && (
              <p className="mt-2 text-sm">
                {t("posted", {
                  a: area(outcome.area ?? ""),
                  n: outcome.points,
                })}
              </p>
            )}
            {outcome.defended === true && (
              <p className="mt-2 text-sm">{t("defended")}</p>
            )}
            {outcome.defended === false && (
              <p className="mt-2 text-sm">
                {outcome.flipped ? t("beatenFell") : t("beaten")}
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
            {outcome.defended === true && outcome.area && (
              <ShareButton kind="held" area={outcome.area} />
            )}
          </div>
        )}
        {/* error card */}
        {phase === "error" && (
          <div className="panel absolute inset-x-6 top-1/2 -translate-y-1/2 rounded-xl p-4 text-center">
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
  );
}
