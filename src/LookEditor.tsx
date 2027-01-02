// the editor for a fighter's look, two colours and a headband style that opens with win streaks

// React tools
import { useEffect, useRef, useState } from "react";
// look data and the fight picture
import { STYLE_IDS, STYLE_UNLOCK, isColour } from "../shared/look";
import { STANDARD, newFight } from "../shared/fight";
import { VIEW_H, VIEW_W, drawFight } from "./fightDraw";
// shapes and helpers
import type { FighterInfo } from "../shared/api";
import { call, errText } from "./api";
import { useT, type Key } from "./i18n";

// the editor
export default function LookEditor() {
  const { t } = useT();
  // the saved fighter, null while loading
  const [info, setInfo] = useState<FighterInfo | null>(null);
  // the look being edited
  const [body, setBody] = useState("#bd6707");
  const [band, setBand] = useState("#f9c043");
  const [style, setStyle] = useState(0);
  const [msg, setMsg] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);

  // load once
  useEffect(() => {
    call<FighterInfo>("/api/fighter")
      .then((f) => {
        setInfo(f);
        setBody(f.body);
        setBand(f.band);
        setStyle(f.style);
      })
      .catch(() => {});
  }, []);

  // the preview shows the fighter standing with the headband moving
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const c = cv.getContext("2d")!;
    c.setTransform(cv.width / VIEW_W, 0, 0, cv.height / VIEW_H, 0, 0);
    const g = newFight(STANDARD, [0, 1]);
    g.phase = "fight";
    g.f[0].x = 330;
    g.f[1].x = 760;
    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      g.tick++;
      const me = { body, band, style, nick: "" };
      drawFight(
        c,
        g,
        [me, { body: "#3a200e", band: "#3a200e", style: 0, nick: "" }],
        [],
        [0, 0],
        -1,
      );
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [body, band, style]);

  // saves the look
  const save = () => {
    if (!isColour(body) || !isColour(band)) return;
    call<FighterInfo>("/api/look", { body, band, style })
      .then((f) => {
        setInfo(f);
        setMsg(t("lookSaved"));
      })
      .catch((e: Error) => setMsg(errText(e.message)));
  };

  if (!info) return null;
  return (
    <div>
      <canvas
        ref={canvas}
        width={VIEW_W}
        height={VIEW_H}
        className="aspect-[1000/560] w-full max-w-sm rounded-lg border border-er-brown"
      />
      <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          {t("bodyColour")}
          <input
            type="color"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            className="h-8 w-12 cursor-pointer bg-transparent"
          />
        </label>
        <label className="flex items-center gap-2">
          {t("bandColour")}
          <input
            type="color"
            value={band}
            onChange={(e) => setBand(e.target.value)}
            className="h-8 w-12 cursor-pointer bg-transparent"
          />
        </label>
      </div>
      <p className="mt-2 text-sm">{t("bandStyle")}</p>
      <div className="mt-1 flex flex-wrap gap-2">
        {STYLE_IDS.map((id, i) => (
          <button
            key={id}
            type="button"
            disabled={i >= info.unlocked}
            onClick={() => setStyle(i)}
            title={
              i >= info.unlocked ? t("styleLock", { n: STYLE_UNLOCK[i] }) : ""
            }
            className={`btn rounded-lg px-3 py-1 text-xs disabled:opacity-40 ${style === i ? "bg-er-amber text-er-black" : ""}`}
          >
            {t(`st_${id}` as Key)}
            {i >= info.unlocked && ` · ${STYLE_UNLOCK[i]}`}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={save}
        className="btn mt-3 rounded-lg px-4 py-1 font-title text-sm font-semibold tracking-wider"
      >
        {t("saveLook")}
      </button>
      {msg && <span className="ml-2 text-xs text-er-amber">{msg}</span>}
    </div>
  );
}
