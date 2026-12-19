// the card with exact numbers for the tapped area

// area names and who touches whom
import { AREA_LIST, BORDER_LIST } from "../shared/mapGraph";
// the box around each block, used to pick the top or bottom of the screen
import { SHAPES, VIEW } from "../shared/mapGeometry";
// the live map data shape
import type { MapState } from "../shared/mapState";

// what the card needs
type Props = {
  // the tapped area
  id: string;
  // current owners and bars
  state: MapState;
  // closes the card
  onClose: () => void;
};

// finds the display name for an id
const nameOf = (id: string) => AREA_LIST.find((area) => area.id === id)!.name;

// the card
export default function AreaCard({ id, state, onClose }: Props) {
  // ids of everyone sharing a border with this area
  const neighbours = BORDER_LIST.filter(([a, b]) => a === id || b === id).map(
    ([a, b]) => (a === id ? b : a),
  );
  // the vertical middle of the tapped block
  const box = SHAPES.find((shape) => shape.id === id)!.box;
  // southern blocks would hide under a bottom card, so it jumps to the top for them
  const place = box[1] + box[3] / 2 > VIEW.height / 2 ? "top-14" : "bottom-3";
  // reads one bar, empty bars count as zero
  const percent = (from: string, to: string) =>
    state.bars.find((bar) => bar.from === from && bar.to === to)?.percent ?? 0;

  return (
    // sits at whichever end of the screen leaves the block visible
    <aside
      className={`${place} fixed inset-x-3 z-30 mx-auto max-h-[40vh] max-w-md overflow-y-auto rounded-xl border border-amber-400/50 bg-orange-950 p-4 font-body text-ink shadow-lg`}
    >
      {/* title row */}
      <div className="flex items-center justify-between">
        <h2 className="font-title text-2xl font-bold tracking-wider">
          {nameOf(id)}
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="btn rounded-lg px-3 py-1 font-title text-sm font-semibold tracking-wider"
        >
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
            <span>{nameOf(other)}</span>
            <span className="text-right">{percent(other, id)}%</span>
            <span className="text-right">{percent(id, other)}%</span>
          </div>
        ))}
      </div>
    </aside>
  );
}
