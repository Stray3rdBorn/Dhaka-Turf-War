// small map maths

// the point type from the shared file
import type { Point } from '../shared/areas'

// middle of a shape, found by averaging its corners
export function centre(shape: Point[]): Point {
  // add up every x and every y
  const [x, y] = shape.reduce(([sx, sy], [px, py]) => [sx + px, sy + py], [0, 0])
  // divide by the number of corners
  return [x / shape.length, y / shape.length]
}

// pulls corners toward the middle so blocks get a gap between them
export function shrink(shape: Point[], amount = 0.95): Point[] {
  // the middle of this block
  const [cx, cy] = centre(shape)
  // move every corner a little closer to it
  return shape.map(([x, y]) => [cx + (x - cx) * amount, cy + (y - cy) * amount])
}

// writes corners the way SVG wants them
export function toPoints(shape: Point[]): string {
  // gives text like "1,2 3,4"
  return shape.map((point) => point.join(',')).join(' ')
}

// builds the wavy paint shape that creeps in from one edge
export function paintPath(shape: Point[], edge: [Point, Point], percent: number): string {
  // the two ends of the shared edge
  const [[ax, ay], [bx, by]] = edge
  // length of that edge
  const length = Math.hypot(bx - ax, by - ay)
  // one step along the edge
  const tx = (bx - ax) / length
  const ty = (by - ay) / length
  // one step straight away from the edge
  let nx = -ty
  let ny = tx
  // middle of the block being painted
  const [cx, cy] = centre(shape)
  // flip the step if it points out of the block
  if ((cx - ax) * nx + (cy - ay) * ny < 0) {
    nx = -nx
    ny = -ny
  }
  // how far each corner sits from the edge
  const distances = shape.map(([x, y]) => (x - ax) * nx + (y - ay) * ny)
  // closest corner
  const near = Math.min(...distances)
  // farthest corner
  const far = Math.max(...distances)
  // how deep the paint has reached, the extra bit covers the waves at 100
  const reach = near + ((far - near) * percent) / 100 + (percent >= 100 ? 8 : 0)
  // turns "along the edge" and "into the block" into a real map spot
  const spot = (along: number, into: number) => `${ax + tx * along + nx * into},${ay + ty * along + ny * into}`
  // corners of the paint, starting well behind the edge
  const points = [spot(-400, -400)]
  // walk across the front of the paint in small steps
  for (let along = -400; along <= 400; along += 6) {
    // wobble each step so it looks like a splash
    points.push(spot(along, reach + Math.sin(along / 7) * 3.5))
  }
  // finish behind the edge again
  points.push(spot(400, -400))
  // join everything into one closed SVG path
  return `M${points.join(' L')} Z`
}
