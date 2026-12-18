// draws the land, the rivers and the raised blocks with their creeping paint

// all the generated drawing data
import {
  BORDER_LINES,
  LAND,
  SHAPES,
  VIEW,
  type AreaShape,
} from "../shared/mapGeometry";
// area names for screen readers
import { AREA_LIST } from "../shared/mapGraph";
// the live map data shape
import type { MapState } from "../shared/mapState";

// how many map units thick every block looks
const DEPTH = 9;
// how far a selected block lifts up
const LIFT = 5;

// looks up one area's drawing data by id
const shapeOf = (id: string): AreaShape =>
  SHAPES.find((shape) => shape.id === id)!;

// what the map needs from the screen around it
type Props = {
  // current owners and bars
  state: MapState;
  // id of the tapped area, if any
  selected: string | null;
  // called when a block is tapped
  onSelect: (id: string) => void;
};

// the map
export default function TurfMap({ state, selected, onSelect }: Props) {
  return (
    // the drawing scales to any width and keeps its shape
    <svg
      viewBox={`0 0 ${VIEW.width} ${VIEW.height}`}
      className="block h-auto w-full"
      role="group"
      aria-label="Dhaka turf map"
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
          // the ragged edge effect for paint, limited to the box around the block to stay fast
          <filter
            key={shape.id}
            id={`splash-${shape.id}`}
            filterUnits="userSpaceOnUse"
            x={shape.box[0]}
            y={shape.box[1]}
            width={shape.box[2]}
            height={shape.box[3]}
          >
            {/* random looking noise */}
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.05"
              numOctaves="2"
              seed="4"
              result="noise"
            />
            {/* pushes the paint edge around using the noise */}
            <feDisplacementMap
              in="SourceGraphic"
              in2="noise"
              scale="7"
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
        // team that owns this block now
        const owner = shapeOf(state.owners[shape.id] ?? shape.id);
        // light top colour made from the owner colour
        const top = `color-mix(in srgb, ${owner.colour} 62%, #fbf8f1)`;
        // dark side colour made from the owner colour
        const wall = `color-mix(in srgb, ${owner.colour} 55%, #26323d)`;
        // is this the tapped block
        const lifted = selected === shape.id;
        // paint bars aimed at this block
        const incoming = state.bars.filter(
          (bar) => bar.to === shape.id && bar.percent > 0,
        );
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
            aria-label={AREA_LIST.find((area) => area.id === shape.id)!.name}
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
            {/* the top face */}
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
              {/* one group per attacker, the ragged edge effect is applied here */}
              <g filter={`url(#splash-${shape.id})`}>
                {incoming.map((bar) => {
                  // the shared border between attacker and this block
                  const border = BORDER_LINES.find(
                    (item) =>
                      (item.a === bar.from && item.b === shape.id) ||
                      (item.b === bar.from && item.a === shape.id),
                  );
                  // not neighbours, so nothing to draw
                  if (!border) return null;
                  // how far the paint must travel to fill this block
                  const reach =
                    border.a === shape.id ? border.reachToA : border.reachToB;
                  return (
                    // a thick line along the border, its width grows with the percentage
                    <path
                      key={bar.from}
                      d={border.d}
                      fill="none"
                      stroke={shapeOf(bar.from).colour}
                      strokeWidth={(2 * reach * bar.percent) / 100}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  );
                })}
              </g>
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
                {shape.label.lines.map((line, index) => (
                  <tspan
                    key={index}
                    x={shape.label!.x}
                    // lines are centred around the label spot
                    y={
                      shape.label!.y +
                      (index - (shape.label!.lines.length - 1) / 2) *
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
          </g>
        );
      })}
    </svg>
  );
}
