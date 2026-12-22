// draws the land, the rivers and the raised blocks with their spreading paint

// React tools
import { useEffect, useRef, useState } from "react";
// all the generated drawing data
import { LAND, SHAPES, VIEW, type AreaShape } from "../shared/mapGeometry";
// area names for screen readers
import { areaLines, areaName, tr } from "./i18n";
// the live map data shape
import type { MapState } from "../shared/mapState";
// seeded random numbers for the splatter drops
import { makeRng } from "../shared/rng";
// where the paint edge sits
import { edgeAt } from "./splash";

// how many map units thick every block looks
const DEPTH = 9;
// how far a selected block lifts up
const LIFT = 5;

// looks up one area's drawing data by id
const shapeOf = (id: string): AreaShape =>
  SHAPES.find((shape) => shape.id === id)!;

// the middle of a block
const centre = (s: AreaShape): [number, number] => [
  s.box[0] + s.box[2] / 2,
  s.box[1] + s.box[3] / 2,
];

// the drops flying ahead of a paint edge, made once per block and team so they never jump around
function drops(area: string, team: string, half: number) {
  // a repeatable random source for this pair
  let h = 7;
  for (const ch of area + team) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const rng = makeRng(h);
  // twenty six drops of different sizes, most of them close to the edge and a few flying far ahead of it
  return Array.from({ length: 26 }, () => {
    // distance ahead of the edge, squared so most drops stay close
    const d = rng() ** 2;
    return {
      x: 6 - d * 46,
      y: (rng() * 2 - 1) * half,
      r: 0.8 + (1 - d) * rng() * rng() * 6,
    };
  });
}

// what the map needs from the screen around it
type Props = {
  // current blocks and duels
  state: MapState;
  // id of the tapped area, if any
  selected: string | null;
  // called when a block is tapped
  onSelect: (id: string) => void;
};

// the map
export default function TurfMap({ state, selected, onSelect }: Props) {
  // blocks that just fell, with the time they fell, for the seal animation
  const [seals, setSeals] = useState<Record<string, number>>({});
  // owners seen last time
  const lastOwners = useRef<Record<string, string> | null>(null);

  // spots a change of owner and starts the seal animation on that block
  useEffect(() => {
    // the owners now
    const now = Object.fromEntries(
      Object.entries(state.blocks).map(([id, b]) => [id, b.owner]),
    );
    // the first look only remembers
    if (lastOwners.current) {
      // blocks whose owner differs from before
      const fallen = Object.keys(now).filter(
        (id) => lastOwners.current![id] !== now[id],
      );
      if (fallen.length) {
        // mark them
        const stamp = Date.now();
        setSeals((s) => ({
          ...s,
          ...Object.fromEntries(fallen.map((id) => [id, stamp])),
        }));
        // clear them after the animation
        setTimeout(
          () =>
            setSeals((s) =>
              Object.fromEntries(
                Object.entries(s).filter(([, t]) => t !== stamp),
              ),
            ),
          3600,
        );
      }
    }
    lastOwners.current = now;
  }, [state]);

  return (
    // the drawing scales to any width and keeps its shape
    <svg
      viewBox={`0 0 ${VIEW.width} ${VIEW.height}`}
      className="block h-auto w-full"
      role="group"
      aria-label={tr("mapAria")}
    >
      {/* shapes that get reused many times are defined once here */}
      <defs>
        {SHAPES.map((shape) => (
          // the top face of a block, reused for walls, cutout and outline
          <path key={shape.id} id={`top-${shape.id}`} d={shape.d} />
        ))}
        {SHAPES.map((shape) => (
          // the cutout that keeps paint and roads inside their block
          <clipPath key={shape.id} id={`clip-${shape.id}`}>
            <use href={`#top-${shape.id}`} />
          </clipPath>
        ))}
        {SHAPES.map((shape) => (
          // the ragged splatter edge, the box is a little bigger than the block so the displacement is not cut
          <filter
            key={shape.id}
            id={`splash-${shape.id}`}
            filterUnits="userSpaceOnUse"
            x={shape.box[0] - 30}
            y={shape.box[1] - 30}
            width={shape.box[2] + 60}
            height={shape.box[3] + 60}
          >
            {/* coarse noise for the edge and fine noise for the spatter */}
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.028"
              numOctaves="4"
              seed="7"
              result="noise"
            />
            {/* pushes the edge around using the noise */}
            <feDisplacementMap
              in="SourceGraphic"
              in2="noise"
              scale="90"
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        ))}
      </defs>
      {/* water fills everything first */}
      <rect width={VIEW.width} height={VIEW.height} className="fill-water" />
      {/* dry land around the city */}
      {LAND.context.map((d, index) => (
        <path
          key={index}
          d={d}
          className="fill-land stroke-land-edge"
          strokeWidth="1"
        />
      ))}
      {/* the river ring along the city edge, drawn in water colour over the land */}
      <path d={LAND.rivers} className="fill-water" />
      {/* main roads outside the city */}
      <path
        d={LAND.primary}
        fill="none"
        stroke="#fffaf0"
        strokeWidth="1"
        strokeLinecap="round"
        opacity="0.9"
      />
      <path
        d={LAND.trunk}
        fill="none"
        stroke="#fffaf0"
        strokeWidth="1.8"
        strokeLinecap="round"
        opacity="0.9"
      />
      {/* the blocks, north first so southern blocks sit in front */}
      {SHAPES.map((shape) => {
        // the block's data
        const block = state.blocks[shape.id];
        // the colour of whoever owns it, used for the walls
        const owner = shapeOf(block.owner);
        // light top colour made from the home colour
        const top = `color-mix(in srgb, ${shape.colour} 62%, #fbf8f1)`;
        // dark side colour made from the owner colour
        const wall = `color-mix(in srgb, ${owner.colour} 55%, #26323d)`;
        // is this the tapped block
        const lifted = selected === shape.id;
        // where this block's middle is
        const [cx, cy] = centre(shape);
        // half the longest side, how far the drops spread sideways
        const half = Math.max(shape.box[2], shape.box[3]) / 2 + 10;
        // invading teams, small shares first so the big ones are drawn on top
        const invaders = Object.entries(block.shares)
          .filter(([team, pct]) => team !== shape.id && pct > 0.5)
          .sort((a, b) => a[1] - b[1]);
        // is a duel waiting here
        const alert = state.duels.some((d) => d.area === shape.id);
        // did this block just fall
        const sealed = seals[shape.id];
        // the label lines in the saved language
        const lines = shape.label ? areaLines(shape.id, shape.label.lines) : [];
        return (
          <g
            key={shape.id}
            className="turf-block"
            // tapped blocks float up a little
            transform={lifted ? `translate(0 ${-LIFT})` : undefined}
            // mouse or finger
            onClick={() => onSelect(shape.id)}
            // keyboard users can tab to it
            tabIndex={0}
            role="button"
            aria-label={areaName(shape.id)}
            // Enter or space also selects
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ")
                onSelect(shape.id);
            }}
          >
            {/* soft shadow on the ground */}
            <use
              href={`#top-${shape.id}`}
              y={DEPTH + 2}
              fill="#1f2933"
              opacity="0.18"
            />
            {/* side walls, many copies of the top shifted down one unit each */}
            {Array.from({ length: DEPTH }, (_, step) => (
              <use
                key={step}
                href={`#top-${shape.id}`}
                y={DEPTH - step}
                style={{ fill: wall }}
              />
            ))}
            {/* the top face in the home colour */}
            <use href={`#top-${shape.id}`} style={{ fill: top }} />
            {/* roads and paint stay inside the block */}
            <g clipPath={`url(#clip-${shape.id})`}>
              {/* streets drawn on top of the block */}
              <path
                d={shape.primary}
                fill="none"
                stroke="#fffaf0"
                strokeWidth="1.1"
                strokeLinecap="round"
                opacity="0.8"
              />
              <path
                d={shape.trunk}
                fill="none"
                stroke="#fffaf0"
                strokeWidth="2"
                strokeLinecap="round"
                opacity="0.85"
              />
              {/* one splatter per invading team, the ragged edge filter is applied once around them */}
              <g filter={`url(#splash-${shape.id})`}>
                {invaders.map(([team, pct]) => {
                  // the attacker's block and the direction the paint arrives from
                  const from = centre(shapeOf(team));
                  const len = Math.hypot(from[0] - cx, from[1] - cy) || 1;
                  const ux = (from[0] - cx) / len;
                  const uy = (from[1] - cy) / len;
                  // where the edge sits along that direction
                  const edge = edgeAt(shape, ux, uy, pct);
                  // the colours of the pigment and its darker rim
                  const colour = `color-mix(in srgb, ${shapeOf(team).colour} 78%, #fbf8f1)`;
                  const rim = `color-mix(in srgb, ${shapeOf(team).colour} 70%, #26323d)`;
                  // the flying drops
                  const spots = drops(shape.id, team, half);
                  return (
                    // placed at the middle and turned so the x axis points at the attacker
                    <g
                      key={team}
                      style={{
                        transform: `translate(${cx}px, ${cy}px) rotate(${Math.atan2(uy, ux)}rad)`,
                      }}
                    >
                      {/* the moving part, a slow slide makes the paint creep */}
                      <g
                        className="paint-slide"
                        style={{ transform: `translateX(${edge}px)` }}
                      >
                        {/* darker rim, a little ahead of the paint */}
                        <rect
                          x={-1.6}
                          y={-400}
                          width={800}
                          height={800}
                          fill={rim}
                        />
                        {spots.map((d, i) => (
                          <circle
                            key={`r${i}`}
                            cx={d.x - 1.2}
                            cy={d.y}
                            r={d.r + 0.6}
                            fill={rim}
                          />
                        ))}
                        {/* the paint */}
                        <rect
                          x={0}
                          y={-400}
                          width={800}
                          height={800}
                          fill={colour}
                        />
                        {spots.map((d, i) => (
                          <circle
                            key={i}
                            cx={d.x}
                            cy={d.y}
                            r={d.r}
                            fill={colour}
                          />
                        ))}
                      </g>
                    </g>
                  );
                })}
              </g>
              {/* the fall animation: a wash of the new colour */}
              {sealed && (
                <use
                  href={`#top-${shape.id}`}
                  className="seal-wash"
                  style={{ fill: owner.colour }}
                />
              )}
            </g>
            {/* outline, turns white when picked */}
            <use
              href={`#top-${shape.id}`}
              fill="none"
              stroke={lifted ? "#ffffff" : "#fbf8f1"}
              strokeWidth={lifted ? 2.4 : 1.2}
              strokeLinejoin="round"
            />
            {/* area name, small blocks have none and show it in the card on tap */}
            {shape.label && (
              <text
                className="map-label"
                textAnchor="middle"
                fontSize={shape.label.size}
              >
                {lines.map((line, index) => (
                  <tspan
                    key={index}
                    x={shape.label!.x}
                    y={
                      shape.label!.y +
                      (index - (lines.length - 1) / 2) *
                        shape.label!.size *
                        1.15
                    }
                    dy="0.35em"
                  >
                    {line}
                  </tspan>
                ))}
              </text>
            )}
            {/* the wax seal stamped on a block that fell */}
            {sealed && (
              <g>
                <circle
                  cx={cx}
                  cy={cy}
                  r={14}
                  fill="none"
                  className="seal-ring stroke-er-gold"
                  strokeWidth="1.6"
                />
                <g className="seal-stamp">
                  <circle
                    cx={cx}
                    cy={cy}
                    r={11}
                    className="fill-er-brown stroke-er-gold"
                    strokeWidth="1.4"
                  />
                  <circle
                    cx={cx}
                    cy={cy}
                    r={8}
                    fill="none"
                    className="stroke-er-amber"
                    strokeWidth="0.8"
                  />
                  <text
                    x={cx}
                    y={cy}
                    dy="0.35em"
                    textAnchor="middle"
                    fontSize="10"
                    className="fill-er-gold font-title"
                    fontWeight="700"
                  >
                    {Array.from(areaName(block.owner))[0]}
                  </text>
                </g>
              </g>
            )}
            {/* a raid alert marker while a duel waits for defenders */}
            {alert && (
              <g className="alert-pulse">
                <circle
                  cx={cx}
                  cy={cy - 14}
                  r={8}
                  className="fill-er-amber stroke-er-gold"
                  strokeWidth="1.4"
                />
                <text
                  x={cx}
                  y={cy - 14}
                  dy="0.35em"
                  textAnchor="middle"
                  fontSize="11"
                  className="fill-er-black font-title"
                  fontWeight="700"
                >
                  !
                </text>
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
}
