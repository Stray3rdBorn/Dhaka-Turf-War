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
// the moves of every fighter, used to pose the unique move
import { SPECS, type Move } from "../shared/fighters";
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
  kind: "hit" | "block" | "break" | "whiff" | "honk" | "gear";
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

// how each fighter is built, height and bulk are multipliers on the shared skeleton
const BUILD: { h: number; bulk: number }[] = [
  // cng driver, wide and solid
  { h: 1.0, bulk: 1.3 },
  // autorickshawala, lean
  { h: 1.02, bulk: 0.9 },
  // tong er mama, tall and heavy
  { h: 1.14, bulk: 1.2 },
  // pathao biker, slim
  { h: 1.0, bulk: 0.85 },
  // college student, short
  { h: 0.9, bulk: 0.9 },
  // corporate slave, plain
  { h: 1.0, bulk: 1.0 },
  // characterless lompot, slim and a little tall
  { h: 1.05, bulk: 0.8 },
  // baper takay businessman, round
  { h: 1.0, bulk: 1.25 },
];

// the points of a drawn body that the gear is hung on
type Frame = {
  hx: number;
  hy: number;
  shX: number;
  shY: number;
  hipY: number;
  hF: [number, number];
  hB: [number, number];
};

// the clothes and props that make every fighter readable at a glance, drawn on top of the body
function gear(c: CanvasRenderingContext2D, id: number, f: Frame, tick: number) {
  const { hx, hy, shX, shY, hipY, hF, hB } = f;
  c.lineCap = "round";
  c.lineJoin = "round";
  // a small helper for a filled rectangle
  const box = (x: number, y: number, w: number, h: number, col: string) => {
    c.fillStyle = col;
    c.fillRect(x, y, w, h);
  };
  if (id === 0) {
    // green vest over the torso and a flat cap with a peak
    limb(c, 0, hipY, shX, shY, 30, "#2f8f3a");
    limb(c, shX - 8, shY + 6, shX - 8, hipY - 6, 4, "#ffd23f");
    c.fillStyle = "#1d5d26";
    c.beginPath();
    c.ellipse(hx, hy - 12, 24, 11, 0, Math.PI, 0);
    c.fill();
    box(hx + 8, hy - 14, 24, 5, "#1d5d26");
  } else if (id === 1) {
    // checked lungi tied at the waist, a knotted head cloth
    c.fillStyle = "#3b6fb6";
    c.beginPath();
    c.moveTo(-18, hipY - 4);
    c.lineTo(22, hipY - 4);
    c.lineTo(30, hipY + 62);
    c.lineTo(-26, hipY + 62);
    c.closePath();
    c.fill();
    c.strokeStyle = "#dfe9f7";
    c.lineWidth = 2;
    for (let i = -16; i <= 20; i += 12) {
      c.beginPath();
      c.moveTo(i, hipY);
      c.lineTo(i + (i > 0 ? 6 : -4), hipY + 62);
      c.stroke();
    }
    c.fillStyle = "#e9e2d0";
    c.beginPath();
    c.ellipse(hx - 2, hy - 14, 22, 9, 0, Math.PI, 0);
    c.fill();
    limb(c, hx - 20, hy - 12, hx - 32, hy + 2, 6, "#e9e2d0");
  } else if (id === 2) {
    // a checked lungi and the long lathi held in the front hand
    c.fillStyle = "#8a2b2b";
    c.beginPath();
    c.moveTo(-22, hipY - 4);
    c.lineTo(26, hipY - 4);
    c.lineTo(36, hipY + 70);
    c.lineTo(-30, hipY + 70);
    c.closePath();
    c.fill();
    limb(c, hF[0] - 30, hF[1] + 70, hF[0] + 40, hF[1] - 120, 9, "#7a4a1e");
    limb(c, hF[0] - 30, hF[1] + 70, hF[0] + 40, hF[1] - 120, 3, "#b5803d");
    // a thick moustache
    limb(c, hx + 6, hy + 8, hx + 20, hy + 9, 5, "#120a04");
  } else if (id === 3) {
    // a full helmet with a dark visor and a delivery bag on the back
    c.fillStyle = "#d9381e";
    c.beginPath();
    c.arc(hx, hy - 2, 27, Math.PI, 0);
    c.lineTo(hx + 27, hy + 8);
    c.lineTo(hx - 27, hy + 8);
    c.closePath();
    c.fill();
    box(hx + 2, hy - 8, 26, 12, "#0a0a12");
    box(shX - 42, shY - 2, 30, 46, "#d9381e");
    box(shX - 38, shY + 14, 22, 5, "#ffffff");
  } else if (id === 4) {
    // a backpack, round glasses and a book in the back hand
    box(shX - 34, shY - 4, 24, 48, "#2a6f97");
    box(shX - 30, shY + 22, 16, 10, "#1b4a66");
    c.strokeStyle = "#ffffff";
    c.lineWidth = 3;
    c.beginPath();
    c.arc(hx + 12, hy - 2, 7, 0, Math.PI * 2);
    c.stroke();
    box(hB[0] - 8, hB[1] - 10, 20, 15, "#f2efe6");
    box(hB[0] - 8, hB[1] - 10, 20, 4, "#b5372b");
  } else if (id === 5) {
    // white shirt, a red tie, and a briefcase in the back hand
    limb(c, 0, hipY, shX, shY, 22, "#eeeeee");
    c.fillStyle = "#b5121b";
    c.beginPath();
    c.moveTo(shX + 6, shY + 2);
    c.lineTo(shX + 16, shY + 4);
    c.lineTo(shX + 12, shY + 54);
    c.lineTo(shX + 6, shY + 60);
    c.closePath();
    c.fill();
    box(hB[0] - 14, hB[1] + 2, 34, 24, "#3b2a1a");
    box(hB[0] - 4, hB[1] - 2, 14, 5, "#3b2a1a");
    // tired eyes
    limb(c, hx + 8, hy - 2, hx + 18, hy, 3, "#120a04");
  } else if (id === 6) {
    // swept hair, dark glasses and an open collar
    c.fillStyle = "#120a04";
    c.beginPath();
    c.arc(hx - 2, hy - 8, 24, Math.PI * 1.05, Math.PI * 1.95);
    c.fill();
    box(hx + 2, hy - 6, 28, 8, "#050505");
    limb(c, shX + 2, shY + 2, shX + 12, shY + 22, 4, "#ffffff");
    limb(c, shX + 2, shY + 2, shX - 6, shY + 22, 4, "#ffffff");
  } else {
    // slicked hair, a gold chain, a gold watch and a fat roll of notes in the back hand
    c.fillStyle = "#120a04";
    c.beginPath();
    c.arc(hx, hy - 6, 24, Math.PI * 1.05, Math.PI * 1.95);
    c.fill();
    c.strokeStyle = "#ffd23f";
    c.lineWidth = 4;
    c.beginPath();
    c.arc(shX + 4, shY + 8, 16, 0.2, Math.PI - 0.2);
    c.stroke();
    box(hB[0] - 10, hB[1] - 8, 22, 14, "#3fae5a");
    box(hB[0] - 10, hB[1] - 8, 22, 4, "#d8f5dc");
    c.fillStyle = tick % 24 < 12 ? "#fff6c2" : "#ffd23f";
    c.fillRect(hF[0] - 7, hF[1] - 6, 14, 6);
  }
}

// one fighter, the body is drawn facing right and flipped when the fighter faces left
function drawFighter(
  c: CanvasRenderingContext2D,
  p: Fighter,
  look: Look,
  id: number,
  tick: number,
  walking: number,
  won: boolean,
  ghost: boolean,
  move: Move,
) {
  const build = BUILD[id];
  c.save();
  c.translate(p.x, FLOOR);
  c.scale(p.face * build.h, build.h);
  // fallen fighters lie down
  if (p.act === "ko") {
    const k = Math.min(1, p.t / 14);
    c.rotate(-k * (Math.PI / 2));
    c.translate(0, k * 20);
  }
  if (ghost) c.globalAlpha = 0.5;
  const body = look.body;
  // a dark outline under the colour keeps the silhouette readable on any background
  const draw = (outline: boolean): Frame => {
    const w = (n: number) => n * build.bulk + (outline ? 7 : 0);
    const col = outline ? DARK : body;
    // bob while standing
    const bob =
      p.act === "idle" || p.act === "block" ? Math.sin(tick * 0.14) * 3 : 0;
    // hips lower when blocking or dodging, a hop crouches too
    const hopping = p.act === "unique" && move.kind === "hop";
    const crouch =
      p.act === "block" ? 26 : p.act === "dodge" || hopping ? 40 : 0;
    const hipY = -112 + crouch + bob;
    // how far the unique move has come, 0 before it starts, 1 while it can hit
    const um =
      p.act === "unique"
        ? p.t < move.start
          ? p.t / Math.max(1, move.start)
          : p.t < move.start + move.active + (move.again ?? 0)
            ? 1
            : Math.max(
                0,
                1 -
                  (p.t - move.start - move.active - (move.again ?? 0)) /
                    Math.max(1, move.rec),
              )
        : 0;
    // lean of the torso in pixels at the shoulder
    let lean = 6;
    if (p.act === "punch") lean = 18;
    if (p.act === "kick") lean = -18;
    if (p.act === "dodge" || hopping) lean = -40;
    if (p.act === "hit") lean = -26;
    if (p.act === "block") lean = 12;
    if (p.act === "unique" && !hopping)
      lean = 6 + um * (move.kind === "feint" ? 26 : 16);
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
    if (p.act === "dodge" || hopping) footB = [-50, 0];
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
    if (p.act === "unique") {
      // strikes reach out, a flinch throws the hand up and forward, a feint wobbles both hands
      if (move.kind === "strike")
        hF = [
          shX + 44 + um * Math.min(140, move.reach * 0.6),
          shY + 22 - um * 8,
        ];
      else if (move.kind === "flinch") hF = [shX + 40 + um * 70, shY - um * 40];
      else if (move.kind === "feint") {
        hF = [shX + 50 + Math.sin(tick * 1.4) * 10, shY + 16];
        hB = [shX + 40 - Math.sin(tick * 1.4) * 10, shY + 24];
      }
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
    return { hx, hy, shX, shY, hipY, hF, hB };
  };
  draw(true);
  const frame = draw(false);
  const { hx, hy } = frame;
  // the clothes and props of this fighter
  gear(c, id, frame, tick);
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
      g.pick[i],
      g.tick,
      moved[i],
      decided && !!last && last.winner === i,
      (p.act === "dodge" && p.t <= SPECS[g.pick[i]].dodge.safe) ||
        (p.act === "unique" &&
          SPECS[g.pick[i]].unique.kind === "hop" &&
          p.t <= SPECS[g.pick[i]].unique.active),
      SPECS[g.pick[i]].unique,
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
      f.kind === "block" || f.kind === "gear"
        ? "#9ad1ff"
        : f.kind === "break"
          ? "#ff5a3c"
          : INK;
    // a honk is a set of widening rings instead of sparks
    if (f.kind === "honk") {
      c.lineWidth = 4;
      for (let r = 0; r < 3; r++) {
        c.beginPath();
        c.arc(0, 0, 14 + f.age * 6 + r * 14, 0, Math.PI * 2);
        c.stroke();
      }
      c.restore();
      continue;
    }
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
