// the alert strip shown on any screen when an enemy duel is waiting on one of your team's blocks

// area names
import { AREA_LIST } from "../shared/mapGraph";
// the duel alert shape
import type { DuelAlert } from "../shared/mapState";

// what the banner needs
type Props = {
  // the duel waiting on a block of this player's team
  duel: DuelAlert;
  // the current time in milliseconds
  now: number;
  // starts the defence round
  onDefend: () => void;
};

// finds the display name for an id
const nameOf = (id: string) =>
  AREA_LIST.find((area) => area.id === id)?.name ?? id;

// the banner
export default function RaidBanner({ duel, now, onDefend }: Props) {
  // minutes left before the attack lands
  const left = Math.max(1, Math.ceil((duel.expires - now) / 60_000));
  return (
    // sticks to the top above everything except the running game
    <div
      role="alert"
      className="panel fixed inset-x-3 top-2 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl px-3 py-2 font-body text-ink"
    >
      {/* what is happening */}
      <p className="text-sm">
        <span className="block font-title font-bold tracking-wider text-er-gold">
          Raid on {nameOf(duel.area)}
        </span>
        {nameOf(duel.team)} scored {duel.score}. Lands in {left}m.
      </p>
      {/* the way to answer */}
      <button
        type="button"
        onClick={onDefend}
        className="btn shrink-0 rounded-lg px-3 py-2 font-title text-sm font-bold tracking-wider"
      >
        Defend
      </button>
    </div>
  );
}
