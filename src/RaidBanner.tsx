// the alert strip shown on any screen when an enemy raid is waiting on one of your team's blocks

// words, area names and sound
import { useEffect } from "react";
import { useT } from "./i18n";
import { buzz, sfx } from "./audio";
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

// the banner
export default function RaidBanner({ duel, now, onDefend }: Props) {
  // texts and names in the saved language
  const { t, area: nameOf } = useT();
  // the alert sounds and buzzes once when the banner appears for a new raid
  useEffect(() => {
    sfx("alert");
    buzz([200, 100, 200]);
  }, [duel.id]);
  // seconds left before the raid lands unopposed
  const left = Math.max(1, Math.ceil((duel.expires - now) / 1000));
  return (
    // sticks to the top above everything except the running game
    <div
      role="alert"
      className="panel fixed inset-x-3 top-2 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl px-3 py-2 font-body text-ink"
    >
      {/* what is happening */}
      <p className="text-sm">
        <span className="block font-title font-bold tracking-wider text-er-gold">
          {t("raidOn", { a: nameOf(duel.area) })}
        </span>
        {t("raidBody", {
          a: nameOf(duel.team),
          by: duel.by,
          t: t("secs", { n: left }),
        })}
      </p>
      {/* the way to answer */}
      <button
        type="button"
        onClick={onDefend}
        className="btn shrink-0 rounded-lg px-3 py-2 font-title text-sm font-bold tracking-wider"
      >
        {t("defend")}
      </button>
    </div>
  );
}
