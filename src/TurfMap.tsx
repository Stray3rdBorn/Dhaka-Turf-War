// draws the raised blocks and the creeping paint

// area data shared with the server
import { AREAS, BORDERS, type Area, type MapState } from '../shared/areas'
// map maths
import { centre, paintPath, shrink, toPoints } from './geometry'

// how thick each block looks
const DEPTH = 12

// what the map needs from the screen around it
type Props = {
  // current owners and bars
  state: MapState
  // id of the tapped area, if any
  selected: string | null
  // called when a block is tapped
  onSelect: (id: string) => void
}

// looks up one area by id
const find = (id: string): Area => AREAS.find((area) => area.id === id)!

// northern blocks get drawn first so southern ones sit in front
const ORDERED = [...AREAS].sort((one, two) => centre(one.shape)[1] - centre(two.shape)[1])

// the map itself
export default function TurfMap({ state, selected, onSelect }: Props) {
  return (
    // the drawing scales to any screen size
    <svg viewBox="0 0 400 625" className="mx-auto h-full w-full" role="group" aria-label="Dhaka turf map">
      {/* one group per block */}
      {ORDERED.map((area) => {
        // corners after adding the gap
        const top = shrink(area.shape)
        // team that owns this block now
        const owner = find(state.owners[area.id] ?? area.id)
        // where the name goes
        const [x, y] = centre(top)
        // is this the tapped block
        const lifted = selected === area.id
        // unique name for the cutout that keeps paint inside the block
        const clip = `clip-${area.id}`
        return (
          <g
            key={area.id}
            className="block"
            // tapped blocks float up a bit
            transform={lifted ? 'translate(0 -7)' : undefined}
            // mouse or finger
            onClick={() => onSelect(area.id)}
            // keyboard users can tab to it
            tabIndex={0}
            role="button"
            aria-label={area.name}
            // Enter or space also selects
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') onSelect(area.id)
            }}
          >
            {/* side walls, one under each edge, this is the 2.5D trick */}
            {top.map(([px, py], index) => {
              // the next corner around the block
              const [qx, qy] = top[(index + 1) % top.length]
              return (
                <polygon
                  key={index}
                  points={toPoints([[px, py], [qx, qy], [qx, qy + DEPTH], [px, py + DEPTH]])}
                  // team colour
                  fill={owner.colour}
                  // darker so it reads as a side
                  style={{ filter: 'brightness(0.55)' }}
                  stroke="#151515"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
              )
            })}
            {/* the top face */}
            <polygon points={toPoints(top)} fill={owner.colour} />
            {/* the cutout for the paint */}
            <clipPath id={clip}>
              <polygon points={toPoints(top)} />
            </clipPath>
            {/* enemy paint, only inside this block */}
            <g clipPath={`url(#${clip})`}>
              {/* every bar aimed at this block */}
              {state.bars
                .filter((bar) => bar.to === area.id && bar.percent > 0)
                .map((bar) => {
                  // find the edge these two share
                  const border = BORDERS.find(
                    (item) => (item.a === bar.from && item.b === bar.to) || (item.b === bar.from && item.a === bar.to),
                  )
                  // not neighbours, so draw nothing
                  if (!border) return null
                  return (
                    <path
                      key={bar.from}
                      d={paintPath(top, border.edge, bar.percent)}
                      fill={find(bar.from).colour}
                      stroke="#fff"
                      strokeWidth="2.5"
                    />
                  )
                })}
            </g>
            {/* black comic outline, turns white when picked */}
            <polygon points={toPoints(top)} fill="none" stroke={lifted ? '#fff' : '#151515'} strokeWidth="3.5" strokeLinejoin="round" />
            {/* area name with a thick outline so it reads on any colour */}
            <text
              x={x}
              y={y + 5}
              textAnchor="middle"
              className="font-title select-none"
              // long names get smaller letters
              fontSize={area.name.length > 9 ? 15 : 18}
              fill="#fff"
              stroke="#151515"
              strokeWidth="4"
              paintOrder="stroke"
              letterSpacing="1"
            >
              {area.name}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
