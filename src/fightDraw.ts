// draws a fight on a canvas, fighters are thick lines in the colour the player picked with a headband that flutters

// the fight state and the stage size
import {
  HP,
  INTRO_TICKS,
  ROUNDS,
  ROUND_TICKS,
  STAGE,
  WINS,
  type Fight,
  type Fighter,
} from "../shared/fight";
// the look of a fighter
import type { Look } from "../shared/look";

// the canvas is 1000 by 560 logical units
export const VIEW_W = STAGE;
export const VIEW_H = 560;
// the ground line
const FLOOR = 470;
// the palette of the whole game
const INK = "#f9c043";
const DARK = "#040200";
const BROWN = "#27170d";

// a name and look for one side
export type Side = Look & { nick: string };

// short lived effects the screen adds on top of the fight, they are not part of the fight itself
export type Fx = {
  kind: "hit" | "block" | "break" | "whiff";
  x: number;
  y: number;
  age: number;
};

// draws a thick rounded line
function limb(
  c: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  w: number,
  colour: string,
) {
  c.strokeStyle = colour;
  c.lineWidth = w;
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.stroke();
}

// a limb with a bend in the middle
function bent(
  c: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  bend: number,
  w: number,
  colour: string,
) {
  // the middle point pushed sideways
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const ex = mx - (dy / len) * bend;
  const ey = my + (dx / len) * bend;
  limb(c, x1, y1, ex, ey, w, colour);
  limb(c, ex, ey, x2, y2, w, colour);
}

// one fighter, the body is drawn facing right and flipped when the fighter faces left
function drawFighter(
  c: CanvasRenderingContext2D,
  p: Fighter,
  look: Look,
  tick: number,
  walking: number,
  won: boolean,
  ghost: boolean,
) {
  c.save();
  c.translate(p.x, FLOOR);
  c.scale(p.face, 1);
  // fallen fighters lie down
  if (p.act === "ko") {
    const k = Math.min(1, p.t / 14);
    c.rotate(-k * (Math.PI / 2));
    c.translate(0, k * 20);
  }
  if (ghost) c.globalAlpha = 0.5;
  const body = look.body;
  // a dark outline under the colour keeps the silhouette readable on any background
  const draw = (outline: boolean) => {
    const w = (n: number) => n + (outline ? 7 : 0);
    const col = outline ? DARK : body;
    // bob while standing
    const bob =
      p.act === "idle" || p.act === "block" ? Math.sin(tick * 0.14) * 3 : 0;
    // hips lower when blocking or dodging
    const crouch = p.act === "block" ? 26 : p.act === "dodge" ? 40 : 0;
    const hipY = -112 + crouch + bob;
    // lean of the torso in pixels at the shoulder
    let lean = 6;
    if (p.act === "punch") lean = 18;
    if (p.act === "kick") lean = -18;
    if (p.act === "dodge") lean = -40;
    if (p.act === "hit") lean = -26;
    if (p.act === "block") lean = 12;
    const shX = lean;
    const shY = hipY - 84;
    // legs, swing while walking
    const swing = Math.sin(tick * 0.5) * 22 * walking;
    let footF: [number, number] = [30 + swing, 0];
    let footB: [number, number] = [-26 - swing, 0];
    if (p.act === "kick") {
      const m =
        p.t < 7 ? p.t / 7 : p.t < 9 ? 1 : Math.max(0, 1 - (p.t - 9) / 11);
      footF = [30 + m * 125, -m * 95];
    }
    if (p.act === "dodge") footB = [-50, 0];
    bent(c, 0, hipY, footB[0], footB[1], 8, w(17), col);
    bent(c, 0, hipY, footF[0], footF[1], -8, w(17), col);
    // torso
    limb(c, 0, hipY, shX, shY, w(26), col);
    // arms, the hands go to different spots in each action
    let hF: [number, number] = [shX + 44, shY + 22];
    let hB: [number, number] = [shX + 26, shY + 30];
    if (p.act === "punch") {
      const m =
        p.t < 3 ? p.t / 3 : p.t < 5 ? 1 : Math.max(0, 1 - (p.t - 5) / 6);
      hF = [shX + 44 + m * 78, shY + 22 - m * 8];
    }
    if (p.act === "block") {
      hF = [shX + 36, shY - 6];
      hB = [shX + 28, shY + 8];
    }
    if (p.act === "hit") {
      hF = [shX + 6, shY + 50];
      hB = [shX - 6, shY + 54];
    }
    if (won) {
      hF = [shX + 20, shY - 70];
      hB = [shX - 6, shY - 76];
    }
    bent(c, shX, shY + 2, hB[0], hB[1], 8, w(14), col);
    bent(c, shX, shY + 2, hF[0], hF[1], -8, w(14), col);
    // head
    const hx = shX + 6;
    const hy = shY - 30;
    c.fillStyle = col;
    c.beginPath();
    c.arc(hx, hy, 22 + (outline ? 3.5 : 0), 0, Math.PI * 2);
    c.fill();
    return { hx, hy };
  };
  draw(true);
  const { hx, hy } = draw(false);
  // headband with two tails that flutter behind the head
  const band = look.style === 4 ? "#ffd45a" : look.band;
  const flutter = Math.sin(tick * 0.3) * 6 + (p.act === "idle" ? 0 : 6);
  c.lineCap = "round";
  c.lineWidth = 9;
  c.strokeStyle = band;
  c.beginPath();
  c.moveTo(hx - 21, hy - 5);
  c.lineTo(hx + 21, hy - 8);
  c.stroke();
  for (let i = 0; i < 2; i++) {
    const baseY = hy - 6 + i * 7;
    c.strokeStyle =
      look.style === 2
        ? tick % 6 < 3
          ? "#ff7a18"
          : "#ffd23f"
        : look.style === 3
          ? tick % 8 < 4
            ? "#00e5ff"
            : "#ff2bd6"
          : band;
    c.lineWidth = look.style === 1 && i === 1 ? 5 : 8;
    c.beginPath();
    c.moveTo(hx - 20, baseY);
    c.quadraticCurveTo(
      hx - 48,
      baseY + flutter + i * 6,
      hx - 78 - i * 14,
      baseY + flutter * 1.6 - i * 4,
    );
    c.stroke();
    // the stripe style gets a pale line along the tail
    if (look.style === 1) {
      c.strokeStyle = "#ffffff";
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(hx - 20, baseY);
      c.quadraticCurveTo(
        hx - 48,
        baseY + flutter + i * 6,
        hx - 78 - i * 14,
        baseY + flutter * 1.6 - i * 4,
      );
      c.stroke();
    }
  }
  // the gold style sparkles
  if (look.style === 4 && tick % 20 < 10) {
    c.fillStyle = "#fff6c2";
    c.beginPath();
    c.arc(hx + 12, hy - 14, 3, 0, Math.PI * 2);
    c.fill();
  }
  // a raised guard shows as an arc in front
  if (p.act === "block") {
    c.strokeStyle = "rgba(249,192,67,0.55)";
    c.lineWidth = 5;
    c.beginPath();
    c.arc(30, -150, 95, -1.1, 1.1);
    c.stroke();
  }
  c.restore();
}

// the empty stage
function drawStage(c: CanvasRenderingContext2D, shake: number) {
  // sky in the dark brown of the game
  const sky = c.createLinearGradient(0, 0, 0, FLOOR);
  sky.addColorStop(0, DARK);
  sky.addColorStop(1, "#3a200e");
  c.fillStyle = sky;
  c.fillRect(-20, -20, VIEW_W + 40, VIEW_H + 40);
  // a skyline of simple towers
  c.fillStyle = BROWN;
  for (let i = 0; i < 16; i++) {
    const h = 90 + ((i * 53) % 110);
    c.fillRect(
      i * 66 - 10 + (shake ? shake * 0.3 : 0),
      FLOOR - h - 40,
      54,
      h + 40,
    );
  }
  // lit windows
  c.fillStyle = "rgba(249,192,67,0.35)";
  for (let i = 0; i < 16; i++)
    for (let j = 0; j < 4; j++)
      if ((i * 7 + j * 3) % 4 === 0)
        c.fillRect(i * 66 + 6, FLOOR - 120 - j * 28 - ((i * 53) % 40), 8, 12);
  // the ground
  c.fillStyle = "#1a0d05";
  c.fillRect(-20, FLOOR, VIEW_W + 40, VIEW_H - FLOOR + 20);
  c.fillStyle = "#653815";
  c.fillRect(-20, FLOOR, VIEW_W + 40, 6);
}

// a life bar, the bar drains toward the outside edge
function bar(
  c: CanvasRenderingContext2D,
  x: number,
  w: number,
  hp: number,
  right: boolean,
  colour: string,
) {
  c.fillStyle = "rgba(0,0,0,0.7)";
  c.fillRect(x - 3, 17, w + 6, 30);
  c.fillStyle = "#3a1608";
  c.fillRect(x, 20, w, 24);
  const fill = (w * hp) / HP;
  c.fillStyle = hp < HP * 0.3 ? "#d9381e" : colour;
  c.fillRect(right ? x + w - fill : x, 20, fill, 24);
}

// the whole picture, you is the seat of the viewer so the name can be marked
export function drawFight(
  c: CanvasRenderingContext2D,
  g: Fight,
  sides: [Side, Side],
  fx: Fx[],
  moved: [number, number],
  you: number,
): void {
  // shake after heavy hits
  const heavy = fx.find(
    (f) => (f.kind === "break" || f.kind === "hit") && f.age < 6,
  );
  const shake = heavy
    ? (heavy.kind === "break" ? 8 : 4) * (1 - heavy.age / 6)
    : 0;
  c.save();
  c.clearRect(0, 0, VIEW_W, VIEW_H);
  if (shake)
    c.translate(
      (Math.random() - 0.5) * shake * 2,
      (Math.random() - 0.5) * shake * 2,
    );
  drawStage(c, shake);
  // winners cheer once the round is decided
  const decided = g.phase === "ko" || g.phase === "over";
  const last = g.log[g.log.length - 1];
  g.f.forEach((p, i) =>
    drawFighter(
      c,
      p,
      sides[i],
      g.tick,
      moved[i],
      decided && !!last && last.winner === i,
      p.act === "dodge" && p.t <= 8,
    ),
  );
  // sparks at the place of an impact
  for (const f of fx) {
    const a = 1 - f.age / 10;
    if (a <= 0) continue;
    c.save();
    c.translate(f.x, f.y);
    c.globalAlpha = a;
    c.strokeStyle =
      f.kind === "block" ? "#9ad1ff" : f.kind === "break" ? "#ff5a3c" : INK;
    c.lineWidth = f.kind === "whiff" ? 2 : 5;
    const n = f.kind === "whiff" ? 3 : 8;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + f.age * 0.1;
      const r1 = 8 + f.age * 3;
      const r2 = r1 + (f.kind === "whiff" ? 10 : 22);
      c.beginPath();
      c.moveTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
      c.lineTo(Math.cos(ang) * r2, Math.sin(ang) * r2);
      c.stroke();
    }
    c.restore();
  }
  // top bars, names and round pips
  bar(c, 30, 400, g.f[0].hp, true, "#5fbf5a");
  bar(c, VIEW_W - 430, 400, g.f[1].hp, false, "#5fbf5a");
  c.font = "700 20px Cinzel, serif";
  c.textBaseline = "top";
  c.fillStyle = INK;
  c.textAlign = "left";
  c.fillText((you === 0 ? "▶ " : "") + sides[0].nick, 30, 52);
  c.textAlign = "right";
  c.fillText(sides[1].nick + (you === 1 ? " ◀" : ""), VIEW_W - 30, 52);
  // timer in the middle
  const left = Math.max(
    0,
    Math.ceil(
      (ROUND_TICKS -
        (g.phase === "fight"
          ? g.clock
          : g.phase === "intro"
            ? 0
            : ROUND_TICKS)) /
        50,
    ),
  );
  c.textAlign = "center";
  c.font = "700 40px Cinzel, serif";
  c.fillText(String(left), VIEW_W / 2, 14);
  // round pips under the bars
  for (let s = 0; s < 2; s++)
    for (let i = 0; i < WINS; i++) {
      c.fillStyle = i < g.wins[s] ? INK : "#653815";
      c.beginPath();
      c.arc(
        s === 0 ? 440 - i * 22 : VIEW_W - 440 + i * 22,
        70,
        7,
        0,
        Math.PI * 2,
      );
      c.fill();
    }
  // big words
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.lineJoin = "round";
  const big = (text: string, size: number) => {
    c.font = `700 ${size}px Cinzel, serif`;
    c.lineWidth = 8;
    c.strokeStyle = DARK;
    c.strokeText(text, VIEW_W / 2, 230);
    c.fillStyle = INK;
    c.fillText(text, VIEW_W / 2, 230);
  };
  if (g.phase === "intro")
    big(
      g.clock < INTRO_TICKS - 30
        ? `ROUND ${Math.min(ROUNDS, g.round + 1)}`
        : "FIGHT",
      84,
    );
  if (g.phase === "ko" && last)
    big(
      last.winner === -1
        ? "DRAW"
        : g.f[0].hp === 0 || g.f[1].hp === 0
          ? "K.O."
          : "TIME",
      110,
    );
  c.restore();
}
