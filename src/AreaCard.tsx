// the pop up with exact numbers for the tapped area

// area data
import { AREAS, BORDERS, type MapState } from '../shared/areas'
// finds the middle of a block
import { centre } from './geometry'

// what the card needs
type Props = {
  // the tapped area
  id: string
  // current owners and bars
  state: MapState
  // closes the card
  onClose: () => void
}

// the card
export default function AreaCard({ id, state, onClose }: Props) {
  // details of the tapped area
  const area = AREAS.find((item) => item.id === id)!
  // ids of everyone sharing an edge with it
  const neighbours = BORDERS.filter((border) => border.a === id || border.b === id).map((border) =>
    border.a === id ? border.b : border.a,
  )
  // reads one bar, empty bars count as zero
  const percent = (from: string, to: string) => state.bars.find((bar) => bar.from === from && bar.to === to)?.percent ?? 0

  // southern areas would hide under a bottom card, so it jumps to the top for them
  const place = centre(area.shape)[1] > 312 ? 'top-3' : 'bottom-3'

  return (
    // sits at whichever end of the screen leaves the block visible
    <aside className={`${place} comic-box fixed inset-x-3 mx-auto max-h-[42vh] max-w-md overflow-y-auto rounded-xl p-4 font-comic text-ink`}>
      {/* title row */}
      <div className="flex items-center justify-between">
        <h2 className="font-title text-3xl tracking-wide">{area.name}</h2>
        <button type="button" onClick={onClose} className="comic-box rounded-lg px-3 py-1 font-title text-lg">
          Close
        </button>
      </div>
      {/* column headings */}
      <div className="mt-3 grid grid-cols-[1fr_auto_auto] gap-x-4 gap-y-1">
        <span>Neighbour</span>
        <span className="text-right">Their paint here</span>
        <span className="text-right">Your paint there</span>
        {/* one row per neighbour */}
        {neighbours.map((other) => (
          // contents lets the three cells line up with the headings
          <div key={other} className="contents">
            <span>{AREAS.find((item) => item.id === other)!.name}</span>
            <span className="text-right">{percent(other, id)}%</span>
            <span className="text-right">{percent(id, other)}%</span>
          </div>
        ))}
      </div>
    </aside>
  )
}
