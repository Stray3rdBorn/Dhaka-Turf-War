// the practice list, free rounds that use no bullets and do not move the map

// React tools
import { useEffect, useState } from "react";
// splash numbers
import { SOLO_REWARD } from "../shared/solo";
// the profile shape
import type { Profile } from "../shared/profile";
// server helper
import { call } from "./api";
// the shared wide window
import Page from "./Page";

// what the list needs
type Props = {
  // starts a practice round
  onPlay: (kind: "duel" | "easy" | "moderate" | "hard") => void;
  // closes the list
  onClose: () => void;
};

// one big menu button
function Choice({
  title,
  note,
  onClick,
}: {
  title: string;
  note: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="btn flex w-full items-baseline justify-between rounded-lg px-4 py-3 text-left"
    >
      <span className="font-title text-base font-bold tracking-wider">
        {title}
      </span>
      <span className="text-xs">{note}</span>
    </button>
  );
}

// the list
export default function PlayMenu({ onPlay, onClose }: Props) {
  // the practice bests, stay empty for a player without a name
  const [best, setBest] = useState<Profile["practice"] | null>(null);
  // load once when the list opens
  useEffect(() => {
    call<Profile>("/api/profile")
      .then((p) => setBest(p.practice))
      .catch(() => setBest(null));
  }, []);
  // a solo best is the reward of the round, 0 until the first win
  const soloBest = (k: "easy" | "moderate" | "hard") =>
    best && best.solo[k].won > 0 ? SOLO_REWARD[k].points : 0;
  return (
    <Page title="Practice" onClose={onClose}>
      {/* the rounds */}
      <div className="flex flex-col gap-2">
        <Choice
          title="Duel"
          note="5 moving targets, 30 seconds"
          onClick={() => onPlay("duel")}
        />
        <Choice
          title="Rhythm Tap"
          note={`Easy, +${SOLO_REWARD.easy.splash}%`}
          onClick={() => onPlay("easy")}
        />
        <Choice
          title="Needle Stop"
          note={`Moderate, +${SOLO_REWARD.moderate.splash}%`}
          onClick={() => onPlay("moderate")}
        />
        <Choice
          title="Stencil Trace"
          note={`Difficult, +${SOLO_REWARD.hard.splash}%`}
          onClick={() => onPlay("hard")}
        />
      </div>
      {/* personal bests from practice */}
      {best && (
        <div className="mt-3 border-t border-er-brown pt-2 text-sm">
          <p>Personal Best (Duel): {best.duelBest}</p>
          <p>Personal Best (Rhythm Tap): {soloBest("easy")}</p>
          <p>Personal Best (Needle Stop): {soloBest("moderate")}</p>
          <p>Personal Best (Stencil Trace): {soloBest("hard")}</p>
        </div>
      )}
      {/* honest note */}
      <p className="mt-3 text-xs text-er-amber">
        Practice is free. It does not count as battle points and the map does
        not change.
      </p>
    </Page>
  );
}
