// works out where the edge of the spreading paint sits inside a block, so the painted share on screen matches the real percentage

// drawing data for every block
import type { AreaShape } from "../shared/mapGeometry";

// a point
type Pt = [number, number];

// reads the path text into rings of points, the generated paths only use M, L and Z
function rings(d: string): Pt[][] {
  // all the rings found
  const out: Pt[][] = [];
  // the ring being built
  let ring: Pt[] = [];
  // every command letter or number in order
  const tokens = d.match(/[MLZ]|-?\d+\.?\d*/g) ?? [];
  // walk through them
  for (let i = 0; i < tokens.length; i++) {
    // a new ring starts at M
    if (tokens[i] === "M") {
      if (ring.length) out.push(ring);
      ring = [];
    } else if (tokens[i] !== "L" && tokens[i] !== "Z") {
      // two numbers make a point
      ring.push([parseFloat(tokens[i]), parseFloat(tokens[i + 1])]);
      i++;
    }
  }
  // the last ring
  if (ring.length) out.push(ring);
  return out;
}

// true when a point is inside the shape, rings cancel each other out so holes work
function inside(rs: Pt[][], x: number, y: number): boolean {
  // flips every time a ring is crossed
  let hit = false;
  for (const r of rs) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      // classic ray crossing test
      if (
        r[i][1] > y !== r[j][1] > y &&
        x <
          ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]
      )
        hit = !hit;
    }
  }
  return hit;
}

// sample points inside each block, built once on first use
const samples = new Map<string, Pt[]>();

// the sample points of a block
function pointsOf(shape: AreaShape): Pt[] {
  // already built
  const cached = samples.get(shape.id);
  if (cached) return cached;
  // the rings and the box around them
  const rs = rings(shape.d);
  const [bx, by, bw, bh] = shape.box;
  // grid step, about 30 points across the long side
  const step = Math.max(bw, bh) / 30;
  // keep the points that fall inside
  const pts: Pt[] = [];
  for (let x = bx + step / 2; x < bx + bw; x += step)
    for (let y = by + step / 2; y < by + bh; y += step)
      if (inside(rs, x, y)) pts.push([x, y]);
  // a tiny block might have no sample, fall back to its centre
  if (!pts.length) pts.push([bx + bw / 2, by + bh / 2]);
  samples.set(shape.id, pts);
  return pts;
}

// sorted distances along a direction, built once per block and direction
const sorted = new Map<string, number[]>();

// where the paint edge sits along the direction, measured from the box centre, so that the share behind the edge equals the percentage
export function edgeAt(
  shape: AreaShape,
  ux: number,
  uy: number,
  pct: number,
): number {
  // the cache key
  const key = `${shape.id}:${ux.toFixed(2)}:${uy.toFixed(2)}`;
  // the centre of the box
  const cx = shape.box[0] + shape.box[2] / 2;
  const cy = shape.box[1] + shape.box[3] / 2;
  // the distances of all sample points
  let s = sorted.get(key);
  if (!s) {
    s = pointsOf(shape)
      .map(([x, y]) => (x - cx) * ux + (y - cy) * uy)
      .sort((a, b) => a - b);
    sorted.set(key, s);
  }
  // full cover puts the edge before everything, no cover puts it past everything
  if (pct >= 99.9) return s[0] - 4;
  if (pct <= 0.1) return s[s.length - 1] + 4;
  // the point where the share beyond the edge equals the percentage
  return s[
    Math.min(s.length - 1, Math.max(0, Math.floor((1 - pct / 100) * s.length)))
  ];
}
