// plays a saved fight from its link, the same fight code runs on the recorded buttons

// React tools
import { useEffect, useRef, useState } from "react";
// the fight code and the picture
import { STANDARD, TWISTS, tape } from "../shared/fight";
import { VIEW_H, VIEW_W, drawFight, type Fx, type Side } from "./fightDraw";
// the saved fight shape
import type { ReplayData } from "../shared/api";
// words and the server helper
import { useT } from "./i18n";
import { call } from "./api";

// the page
export default function ReplayView({
  id,
  onClose,
}: {
  id: string;
  onClose: () => void;
}) {
  const { t } = useT();
  // the saved fight, null while loading, false when it is gone
  const [data, setData] = useState<ReplayData | null | false>(null);
  // bumps to play the fight again
  const [run, setRun] = useState(0);
  // true once the fight is over
  const [done, setDone] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  // load the fight once
  useEffect(() => {
    call<ReplayData>(`/api/replay?id=${id}`)
      .then(setData)
      .catch(() => setData(false));
  }, [id]);

  // run the fight on the canvas
  useEffect(() => {
    if (!data || !canvas.current) return;
    const cv = canvas.current;
    const c = cv.getContext("2d")!;
    c.setTransform(cv.width / VIEW_W, 0, 0, cv.height / VIEW_H, 0, 0);
    const rules = TWISTS.find((w) => w.id === data.rules)?.rules ?? STANDARD;
    const player = tape(rules, data.picks, data.log);
    const sides = data.players as [Side, Side];
    const fx: Fx[] = [];
    const moved: [number, number] = [0, 0];
    const lastX: [number, number] = [-1, -1];
    let raf = 0;
    let prev = performance.now();
    let acc = 0;
    setDone(false);
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      acc = Math.min(acc + (now - prev), 200);
      prev = now;
      while (acc >= 20) {
        acc -= 20;
        if (!player.next()) break;
        for (const e of player.g.ev) {
          if (e === "hit" || e === "break")
            for (const p of player.g.f)
              if (p.act === "hit" && p.t === 0)
                fx.push({ kind: e, x: p.x + p.face * 20, y: 330, age: 0 });
          if (e === "block")
            for (const p of player.g.f)
              if (p.act === "block")
                fx.push({
                  kind: "block",
                  x: p.x + p.face * 40,
                  y: 330,
                  age: 0,
                });
        }
        player.g.f.forEach((p, i) => {
          moved[i] = lastX[i] !== p.x && lastX[i] >= 0 ? 1 : moved[i] * 0.85;
          lastX[i] = p.x;
        });
        for (let i = fx.length - 1; i >= 0; i--)
          if (++fx[i].age >= 10) fx.splice(i, 1);
      }
      drawFight(c, player.g, sides, fx, moved, -1);
      if (player.g.phase === "over") setDone(true);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [data, run]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-er-black p-3 font-body text-ink">
      <h2 className="font-title text-xl font-bold tracking-wider">
        {t("replayTitle")}
      </h2>
      {data === false && <p>{t("replayMissing")}</p>}
      {data && (
        <canvas
          ref={canvas}
          width={VIEW_W * 2}
          height={VIEW_H * 2}
          className="aspect-[1000/560] w-full max-w-3xl rounded-lg border border-er-brown"
        />
      )}
      {data && done && data.winner >= 0 && (
        <p className="font-title text-lg tracking-wider text-er-gold">
          {t("winnerIs", { n: data.players[data.winner].nick })}
        </p>
      )}
      <div className="flex gap-2">
        {data && (
          <button
            type="button"
            onClick={() => setRun((n) => n + 1)}
            className="btn rounded-lg px-4 py-1 font-title text-sm font-semibold tracking-wider"
          >
            {t("replayTitle")}
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          className="btn rounded-lg px-4 py-1 font-title text-sm font-semibold tracking-wider"
        >
          {t("playGenjam")}
        </button>
      </div>
    </div>
  );
}
