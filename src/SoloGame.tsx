// the three solo challenges: Rhythm Tap, Needle Stop and Stencil Trace

// React tools
import { useEffect, useRef, useState } from "react";
// shapes sent between browser and server
import type { Challenge, ChallengeRequest, Outcome } from "../shared/api";
// the share card button
import ShareButton from "./ShareButton";
// the shared rules and layouts
import {
  NEEDLE_PAUSE,
  NODE_R,
  SOLO_REWARD,
  TAP_FIRST,
  TAP_R,
  TAP_WINDOW,
  TRACE_MS,
  ZONE_HALF,
  needleAt,
  needleSetup,
  tapTargets,
  traceNodes,
} from "../shared/solo";
// words, area names and sound
import { tr, useT, type Key } from "./i18n";
import { buzz, sfx } from "./audio";
// server helper and plain error words
import { call, errText } from "./api";

// the solo kinds
type Solo = "easy" | "moderate" | "hard";

// text keys for the names and the instruction lines
const TITLE: Record<Solo, Key> = {
  easy: "rhythm",
  moderate: "needle",
  hard: "stencil",
};
const HELP: Record<Solo, Key> = {
  easy: "helpEasy",
  moderate: "helpModerate",
  hard: "helpHard",
};

// the screen
export default function SoloGame({
  req,
  onClose,
  onDone,
}: {
  req: ChallengeRequest & { kind: Solo };
  onClose: () => void;
  onDone: (outcome: Outcome) => void;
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
  const submit = (data: unknown) => {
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
      <div className="flex w-full max-w-xl items-center justify-between">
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
      {/* the play square */}
      <div
        className="relative mt-3"
        style={{ width: "min(94vw, calc(100dvh - 6rem))" }}
      >
        {phase === "play" && ticket && kind === "easy" && (
          <Tap seed={ticket.seed} now={now} onEnd={submit} />
        )}
        {phase === "play" && ticket && kind === "moderate" && (
          <Needle seed={ticket.seed} now={now} onEnd={submit} />
        )}
        {phase === "play" && ticket && kind === "hard" && (
          <Trace seed={ticket.seed} now={now} onEnd={submit} />
        )}
        {phase !== "play" && (
          <div className="panel aspect-square w-full rounded-lg" />
        )}
        {/* cards over the square */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6 text-center">
          {phase === "ready" && (
            <div className="panel pointer-events-auto rounded-xl p-4">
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

// what each game part needs
type PartProps = {
  seed: number;
  now: () => number;
  onEnd: (data: unknown) => void;
};

// converts a pointer position into 0 to 100 square units
function spot(e: React.PointerEvent<SVGSVGElement>): [number, number] {
  // the box of the square on screen
  const box = e.currentTarget.getBoundingClientRect();
  // scale and round to two decimals
  return [
    Math.round(((e.clientX - box.left) / box.width) * 10000) / 100,
    Math.round(((e.clientY - box.top) / box.height) * 10000) / 100,
  ];
}

// ---------- Rhythm Tap ----------
function Tap({ seed, now, onEnd }: PartProps) {
  // the four targets
  const targets = useRef(tapTargets(seed)).current;
  // which target is lit
  const [i, setI] = useState(0);
  // when the lit target appeared and whether it can be tapped yet
  const shownAt = useRef(TAP_FIRST);
  const taps = useRef<number[][]>([]);
  // stops the record being sent twice
  const sent = useRef(false);
  // sends the taps once
  const finish = () => {
    if (sent.current) return;
    sent.current = true;
    onEnd(taps.current);
  };
  // redraw clock so the first target appears after its delay and a missed window ends the round
  const [, tick] = useState(0);
  useEffect(() => {
    // check every 50 ms
    const id = setInterval(() => {
      tick((n) => n + 1);
      // too slow, end the round with what there is
      if (now() > shownAt.current + TAP_WINDOW + 100) {
        clearInterval(id);
        finish();
      }
    }, 50);
    return () => clearInterval(id);
  }, []);

  // a tap
  const press = (e: React.PointerEvent<SVGSVGElement>) => {
    // the lit target can only be tapped once it has appeared
    const t = now();
    if (t < shownAt.current) return;
    // record the tap
    const [x, y] = spot(e);
    taps.current.push([t, x, y]);
    // a miss ends the round, the server will score it as a loss
    if (Math.hypot(x - targets[i].x, y - targets[i].y) > TAP_R) return finish();
    // last target done
    if (i === 3) return finish();
    // light the next one
    shownAt.current = t;
    setI(i + 1);
  };

  return (
    <svg
      viewBox="0 0 100 100"
      onPointerDown={press}
      className="panel block w-full touch-none select-none rounded-lg"
    >
      {/* dim spots */}
      {targets.map((p, k) => (
        <circle
          key={k}
          cx={p.x}
          cy={p.y}
          r={TAP_R}
          className="fill-er-dark stroke-er-brown"
          strokeWidth="0.6"
        />
      ))}
      {/* the lit one pulses */}
      {now() >= shownAt.current && (
        <circle
          cx={targets[i].x}
          cy={targets[i].y}
          r={TAP_R}
          className="fill-er-gold stroke-er-amber"
          strokeWidth="0.8"
        />
      )}
      {/* step numbers */}
      {targets.map((p, k) => (
        <text
          key={k}
          x={p.x}
          y={p.y + 2}
          textAnchor="middle"
          fontSize="6"
          className="fill-er-amber font-title"
        >
          {k + 1}
        </text>
      ))}
    </svg>
  );
}

// ---------- Needle Stop ----------
function Needle({ seed, now, onEnd }: PartProps) {
  // setup for both rounds
  const rounds = useRef(needleSetup(seed)).current;
  // time of the first stop, null while the first needle swings
  const [t1, setT1] = useState<number | null>(null);
  // keeps redrawing
  const [, tick] = useState(0);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      tick((n) => n + 1);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // which round and the needle's time inside it, the second round starts after the pause
  const round = t1 === null ? 0 : 1;
  const local = t1 === null ? now() : Math.max(0, now() - (t1 + NEEDLE_PAUSE));
  const r = rounds[round];
  const pos = needleAt(r.period, r.offset, local);

  // a tap stops the needle
  const stop = () => {
    const t = now();
    // the second round cannot be stopped during the pause
    if (round === 1 && t < t1! + NEEDLE_PAUSE) return;
    // inside the zone
    const hit =
      Math.abs(needleAt(r.period, r.offset, local) - r.centre) <= ZONE_HALF;
    // first stop: a miss ends the round
    if (round === 0) return hit ? setT1(t) : onEnd([t, t]);
    // second stop ends the round
    onEnd([t1, t]);
  };

  return (
    <div
      onPointerDown={stop}
      className="panel flex aspect-square w-full touch-none select-none flex-col items-center justify-center gap-4 rounded-lg"
    >
      {/* round marker */}
      <p className="font-title text-sm tracking-wider">
        {tr("stopOf", { n: round + 1 })}
      </p>
      {/* the bar */}
      <div className="relative h-10 w-5/6 rounded-md border border-er-amber bg-er-dark">
        {/* the gold zone */}
        <div
          className="absolute inset-y-0 bg-er-gold/70"
          style={{
            left: `${r.centre - ZONE_HALF}%`,
            width: `${ZONE_HALF * 2}%`,
          }}
        />
        {/* the needle */}
        <div
          className="absolute inset-y-[-6px] w-1 rounded bg-er-gold"
          style={{ left: `${pos}%` }}
        />
      </div>
      <p className="text-xs text-er-amber">{tr("tapStop")}</p>
    </div>
  );
}

// ---------- Stencil Trace ----------
function Trace({ seed, now, onEnd }: PartProps) {
  // the six nodes
  const nodes = useRef(traceNodes(seed)).current;
  // the path so far and the next node
  const path = useRef<number[][]>([]);
  const [drawn, setDrawn] = useState<number[][]>([]);
  const [next, setNext] = useState(0);
  // finger down, and the latest finger position for the heartbeat
  const down = useRef(false);
  const last = useRef<[number, number]>([0, 0]);
  // set when the round has been sent
  const ended = useRef(false);
  // time of the last stored point
  const lastT = useRef(-100);

  // sends the path once
  const end = () => {
    if (ended.current) return;
    ended.current = true;
    onEnd(path.current);
  };

  // while the finger is down a point is stored every 100 ms even if it does not move, and the time limit ends the round
  useEffect(() => {
    const id = setInterval(() => {
      if (!down.current) return;
      if (now() >= TRACE_MS - 50) return end();
      path.current.push([now(), last.current[0], last.current[1]]);
    }, 100);
    return () => clearInterval(id);
  }, []);

  // stores a point and moves the node counter
  const add = (x: number, y: number) => {
    // touch screens report very often, points closer than 30 ms are skipped to keep the record small
    const t = now();
    last.current = [x, y];
    if (t - lastT.current < 30 && path.current.length) return;
    lastT.current = t;
    path.current.push([t, x, y]);
    setDrawn([...path.current]);
    setNext((n) =>
      n < 6 && Math.hypot(nodes[n].x - x, nodes[n].y - y) <= NODE_R ? n + 1 : n,
    );
  };

  return (
    <svg
      viewBox="0 0 100 100"
      className="panel block w-full touch-none select-none rounded-lg"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        down.current = true;
        const [x, y] = spot(e);
        add(x, y);
      }}
      onPointerMove={(e) => {
        if (!down.current) return;
        const [x, y] = spot(e);
        add(x, y);
      }}
      onPointerUp={() => {
        down.current = false;
        end();
      }}
    >
      {/* the finger path */}
      <polyline
        points={drawn.map((p) => `${p[1]},${p[2]}`).join(" ")}
        fill="none"
        className="stroke-er-amber"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* the nodes, reached ones turn gold */}
      {nodes.map((p, k) => (
        <g key={k}>
          <circle
            cx={p.x}
            cy={p.y}
            r={NODE_R}
            className={
              k < next
                ? "fill-er-gold stroke-er-amber"
                : "fill-er-dark stroke-er-brown"
            }
            strokeWidth="0.6"
          />
          <text
            x={p.x}
            y={p.y + 2}
            textAnchor="middle"
            fontSize="6"
            className={
              k < next ? "fill-er-black font-title" : "fill-er-amber font-title"
            }
          >
            {k + 1}
          </text>
        </g>
      ))}
    </svg>
  );
}
