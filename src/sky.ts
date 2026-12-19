// turns the hour of the day and the weather into colours and amounts

// the weather names
import type { Weather } from "../shared/skyState";

// one look of the sky at one hour
type Key = {
  // hour of the day, 0 to 24
  h: number;
  // colour at the top of the sky
  top: string;
  // colour at the horizon
  bottom: string;
  // colour washed over the whole game
  tint: string;
  // how strong that wash is, 0 to 1
  alpha: number;
  // how many stars show, 0 to 1
  night: number;
  // how thick the morning fog is, 0 to 1
  fog: number;
};

// the look at each key hour, everything between is blended smoothly
const KEYS: Key[] = [
  // dark midnight
  {
    h: 0,
    top: "#05070f",
    bottom: "#0d1428",
    tint: "#0a1030",
    alpha: 0.5,
    night: 1,
    fog: 0,
  },
  // just before dawn
  {
    h: 5,
    top: "#0a1028",
    bottom: "#1d2a4d",
    tint: "#101a3a",
    alpha: 0.42,
    night: 0.8,
    fog: 0.4,
  },
  // foggy morning
  {
    h: 7,
    top: "#6f7f99",
    bottom: "#c9c3b8",
    tint: "#cfd6dd",
    alpha: 0.3,
    night: 0,
    fog: 0.8,
  },
  // fog thinning out
  {
    h: 9,
    top: "#8fa6bd",
    bottom: "#d9d6cb",
    tint: "#dfe3e3",
    alpha: 0.2,
    night: 0,
    fog: 0.5,
  },
  // sunny late morning
  {
    h: 11,
    top: "#4f9fe0",
    bottom: "#bfe3f7",
    tint: "#fff6d8",
    alpha: 0.04,
    night: 0,
    fog: 0,
  },
  // high noon
  {
    h: 14,
    top: "#2f86e0",
    bottom: "#d6ecfa",
    tint: "#fffbe6",
    alpha: 0.08,
    night: 0,
    fog: 0,
  },
  // afternoon
  {
    h: 17,
    top: "#5b8fd0",
    bottom: "#f6d9a8",
    tint: "#ffc978",
    alpha: 0.14,
    night: 0,
    fog: 0,
  },
  // orange evening
  {
    h: 19,
    top: "#e0793b",
    bottom: "#f5b46a",
    tint: "#ff9a55",
    alpha: 0.22,
    night: 0,
    fog: 0,
  },
  // dusk after eight
  {
    h: 20,
    top: "#3b2a5e",
    bottom: "#c4566b",
    tint: "#5a3a78",
    alpha: 0.34,
    night: 0.3,
    fog: 0,
  },
  // night
  {
    h: 21,
    top: "#0f1a3f",
    bottom: "#2b3465",
    tint: "#101c48",
    alpha: 0.42,
    night: 0.8,
    fog: 0,
  },
  // back to midnight so the loop is seamless
  {
    h: 24,
    top: "#05070f",
    bottom: "#0d1428",
    tint: "#0a1030",
    alpha: 0.5,
    night: 1,
    fog: 0,
  },
];

// everything the screen needs for one moment
export type Sky = {
  // sky colour at the top
  top: string;
  // sky colour at the horizon
  bottom: string;
  // wash colour
  tint: string;
  // wash strength
  alpha: number;
  // star amount
  night: number;
  // fog amount
  fog: number;
  // extra darkness from clouds and rain
  shade: number;
  // true while the sun is up
  sunUp: boolean;
  // sun or moon position across the band, 0 left to 1 right
  bodyX: number;
  // sun or moon height, 0 at the horizon to 1 at the top
  bodyY: number;
};

// turns "#rrggbb" into three numbers
const parse = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

// blends two hex colours, t is 0 for the first and 1 for the second
function mix(a: string, b: string, t: number): string {
  // split both colours
  const x = parse(a);
  const y = parse(b);
  // blend each channel and write it back as rgb
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(",")})`;
}

// extra darkness each weather adds
const SHADE: Partial<Record<Weather, number>> = {
  storm: 0.28,
  thunder: 0.32,
  rain: 0.22,
  drizzle: 0.12,
  clouds: 0.1,
};

// the sky for an hour like 13.5, which means 1:30 in the afternoon
export function skyFor(hour: number, weather: Weather): Sky {
  // find the two key hours around this moment
  const i = Math.max(
    1,
    KEYS.findIndex((k) => k.h > hour),
  );
  // the key before and the key after
  const a = KEYS[i - 1];
  const b = KEYS[i];
  // how far we are between them, 0 to 1
  const t = (hour - a.h) / (b.h - a.h);
  // plain number blend
  const num = (x: number, y: number) => x + (y - x) * t;
  // the sun walks from 6 in the morning to 19:30, the moon takes the rest of the night
  const sunUp = hour >= 6 && hour < 19.5;
  // time spent since this body rose, the night counts across midnight
  const since = sunUp ? hour - 6 : hour >= 19.5 ? hour - 19.5 : hour + 4.5;
  // length of this body's trip across the sky
  const span = sunUp ? 13.5 : 10.5;
  // 0 to 1 along the trip
  const p = since / span;
  // fog from the hour, fog weather keeps it thick all day and haze adds a thin veil
  const fog = Math.min(
    1,
    Math.max(num(a.fog, b.fog), weather === "fog" ? 0.55 : 0) +
      (weather === "haze" ? 0.3 : 0),
  );
  return {
    top: mix(a.top, b.top, t),
    bottom: mix(a.bottom, b.bottom, t),
    tint: mix(a.tint, b.tint, t),
    alpha: num(a.alpha, b.alpha),
    night: num(a.night, b.night),
    fog,
    shade: SHADE[weather] ?? 0,
    sunUp,
    bodyX: p,
    bodyY: Math.sin(p * Math.PI),
  };
}
