// the card for a tapped block: who holds how much, and the ways to attack or defend

// words and area names
import { span, useT } from "./i18n";
// the box around each block, used to pick the top or bottom of the screen
import { SHAPES, VIEW } from "../shared/mapGeometry";
// player data
import type { Me } from "../shared/api";
// the live map data shape
import type { MapState } from "../shared/mapState";
// the numbers behind takeovers
import {
  COOLDOWN_MS,
  DUEL_GAIN,
  FULL_MS,
  REDUCED,
  UNOPPOSED,
  strength,
} from "../shared/rules";
// splash numbers
import { SOLO_REWARD } from "../shared/solo";

// what the card needs
type Props = {
  // the tapped block
  id: string;
  // the map
  state: MapState;
  // the player
  me: Me | null;
  // true during the evening war hours
  war: boolean;
  // closes the card
  onClose: () => void;
  // starts an attack of a kind
  onAttack: (kind: "easy" | "moderate" | "hard") => void;
  // starts a live raid
  onRaid: () => void;
  // accepts a raid call
  onDefend: (fightId: number) => void;
};

// time spans in the saved language
const mins = span;

// the card
export default function BlockCard({
  id,
  state,
  me,
  war,
  onClose,
  onAttack,
  onRaid,
  onDefend,
}: Props) {
  // texts and names in the saved language
  const { t, area: nameOf } = useT();
  // this block's data
  const block = state.blocks[id];
  // the shares from the biggest down
  const shares = Object.entries(block.shares).sort((a, b) => b[1] - a[1]);
  // the vertical middle of the tapped block
  const box = SHAPES.find((shape) => shape.id === id)!.box;
  // southern blocks would hide under a bottom card, so it jumps to the top for them
  const place = box[1] + box[3] / 2 > VIEW.height / 2 ? "top-20" : "bottom-3";
  // the colour of a team
  const colourOf = (team: string) => SHAPES.find((s) => s.id === team)!.colour;
  // current time
  const now = Date.now();
  // the player's team
  const team = me?.team ?? null;
  // the duel waiting here, if any
  const duel = state.duels.find((d) => d.area === id);
  // when this player last hit this block
  const last = me?.hits[id];
  // the cooldown factor and the wait
  const wait = last !== undefined ? COOLDOWN_MS - (now - last) : 0;
  const mult = last !== undefined && now - last < FULL_MS ? REDUCED : 1;
  // why attacking is not possible, null when it is
  const blocked = !team
    ? t("blkClaim")
    : block.owner === team
      ? t("blkYours")
      : block.lockedUntil > now
        ? t("blkShield", { t: mins(block.lockedUntil - now) })
        : wait > 0
          ? t("blkAgain", { t: mins(wait) })
          : me!.bullets < 1
            ? t("blkNoBullets")
            : null;
  // the gain preview
  const gain = (base: number) =>
    team
      ? Math.round(
          base * mult * strength(team, id, block.owner === id, war) * 10,
        ) / 10
      : base;
  // can this player defend the duel here
  const canDefend =
    !!duel && !!team && block.owner === team && (me?.bullets ?? 0) > 0;

  return (
    // sits at whichever end of the screen leaves the block visible
    <aside
      className={`${place} panel fixed inset-x-3 z-30 mx-auto max-h-[55vh] max-w-md overflow-y-auto rounded-xl p-4 font-body text-ink`}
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
          {t("close")}
        </button>
      </div>
      {/* who holds it */}
      <p className="mt-1 text-sm text-er-amber">
        {t("heldBy", { a: nameOf(block.owner) })}
      </p>
      {/* the stacked bar of shares */}
      <div className="mt-2 flex h-3 overflow-hidden rounded border border-er-amber">
        {shares.map(([t, p]) => (
          <div key={t} style={{ width: `${p}%`, background: colourOf(t) }} />
        ))}
      </div>
      {/* the list of shares */}
      <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        {shares.map(([t, p]) => (
          <li key={t} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <span
                className="inline-block size-3 rounded-sm"
                style={{ background: colourOf(t) }}
              />
              {nameOf(t)}
            </span>
            <span>{p < 10 ? p.toFixed(1) : Math.round(p)}%</span>
          </li>
        ))}
      </ul>
      {/* a duel waiting for a defender */}
      {duel && (
        <div className="mt-3 rounded-lg border border-er-brown p-2 text-sm">
          <p>
            {t("duelAttack", {
              a: nameOf(duel.team),
              by: duel.by,
              t: t("secs", {
                n: Math.max(1, Math.ceil((duel.expires - now) / 1000)),
              }),
            })}
          </p>
          {canDefend && (
            <button
              type="button"
              onClick={() => onDefend(duel.id)}
              className="btn mt-2 rounded-lg px-3 py-1 font-title text-sm font-semibold tracking-wider"
            >
              {t("defendBeat")}
            </button>
          )}
        </div>
      )}
      {/* the attack buttons */}
      {blocked ? (
        <p className="mt-3 text-sm text-er-amber">{blocked}</p>
      ) : duel ? (
        <p className="mt-3 text-sm text-er-amber">{t("duelWaiting")}</p>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onAttack("easy")}
            className="btn rounded-lg px-2 py-2 text-left text-sm"
          >
            <span className="block font-title font-bold tracking-wider">
              {t("departure")}
            </span>
            +{gain(SOLO_REWARD.easy.splash)}%
          </button>
          <button
            type="button"
            onClick={() => onAttack("moderate")}
            className="btn rounded-lg px-2 py-2 text-left text-sm"
          >
            <span className="block font-title font-bold tracking-wider">
              {t("watchmen")}
            </span>
            +{gain(SOLO_REWARD.moderate.splash)}%
          </button>
          <button
            type="button"
            onClick={() => onAttack("hard")}
            className="btn rounded-lg px-2 py-2 text-left text-sm"
          >
            <span className="block font-title font-bold tracking-wider">
              {t("breakout")}
            </span>
            +{gain(SOLO_REWARD.hard.splash)}%
          </button>
          <button
            type="button"
            onClick={onRaid}
            className="btn rounded-lg px-2 py-2 text-left text-sm"
          >
            <span className="block font-title font-bold tracking-wider">
              {t("duel")}
            </span>
            {t("fightGain", {
              w: gain(DUEL_GAIN),
              u: gain(DUEL_GAIN * UNOPPOSED),
            })}
          </button>
        </div>
      )}
      {/* one bullet is spent on every attack */}
      {team && !blocked && (
        <p className="mt-2 text-xs text-er-amber">
          {t("costs")}
          {mult < 1 ? t("weaker") : ""}
          {war ? t("warNote") : ""}
        </p>
      )}
    </aside>
  );
}
