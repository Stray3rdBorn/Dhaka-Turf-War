// the menu where a player claims a name and picks a challenge

// React tools
import { useState } from "react";
// area names for the home area list
import { AREA_LIST } from "../shared/mapGraph";
// player data shape
import type { Me } from "../shared/api";
// name rules for quick feedback
import { cleanNickname } from "../shared/nickname";
// splash numbers
import { SOLO_REWARD } from "../shared/solo";
// server helper
import { call } from "./api";

// what the menu needs
type Props = {
  // the player, null while loading
  me: Me | null;
  // the player changed, for example after a claim
  onMe: (me: Me) => void;
  // starts a game
  onPlay: (kind: "duel" | "easy" | "moderate" | "hard") => void;
  // closes the menu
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

// the menu
export default function PlayMenu({ me, onMe, onPlay, onClose }: Props) {
  // what is typed in the name box
  const [name, setName] = useState("");
  // the chosen home area
  const [home, setHome] = useState("");
  // problem text
  const [problem, setProblem] = useState("");

  // sends the claim
  const claim = () => {
    // quick local check, the server checks again
    if (!cleanNickname(name))
      return setProblem("Use 3 to 16 letters, numbers, spaces or underscores.");
    if (!home) return setProblem("Pick your home area.");
    call<Me>("/api/claim", { nickname: name, home })
      .then(onMe)
      .catch((e: Error) =>
        setProblem(
          e.message === "taken"
            ? "That name is taken."
            : e.message === "already"
              ? "You already have a name."
              : "Could not save. Try again.",
        ),
      );
  };

  return (
    // dark cover, a tap outside closes it
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-er-black/80 p-3"
      onClick={onClose}
    >
      <div
        className="panel max-h-full w-full max-w-md overflow-y-auto rounded-xl p-4 text-ink"
        onClick={(e) => e.stopPropagation()}
      >
        {/* title and close */}
        <div className="flex items-center justify-between">
          <h2 className="font-title text-2xl font-bold tracking-wider">
            Training grounds
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="btn rounded-lg px-3 py-1 font-title text-sm font-semibold tracking-wider"
          >
            Close
          </button>
        </div>
        {/* who is playing */}
        {me?.nickname ? (
          <p className="mt-2 text-sm">
            {me.nickname} from {AREA_LIST.find((a) => a.id === me.home)?.name}.{" "}
            <span className="text-er-amber">{me.points} pts</span>
          </p>
        ) : (
          // not claimed yet
          <div className="mt-3 rounded-lg border border-er-brown p-3">
            <p className="text-sm">
              Pick a name and your home area. The home area stays until the
              weekly reset.
            </p>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={16}
              placeholder="Nickname"
              className="mt-2 w-full rounded-md border border-er-amber bg-er-black px-2 py-1 text-ink placeholder:text-er-amber"
            />
            <select
              value={home}
              onChange={(e) => setHome(e.target.value)}
              className="mt-2 w-full rounded-md border border-er-amber bg-er-black px-2 py-1 text-ink"
            >
              <option value="">Home area</option>
              {AREA_LIST.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={claim}
              className="btn mt-2 rounded-lg px-4 py-1 font-title text-sm font-semibold tracking-wider"
            >
              Claim
            </button>
            {problem && <p className="mt-1 text-xs text-er-amber">{problem}</p>}
            <p className="mt-2 text-xs text-er-amber">
              You can play first and claim later.
            </p>
          </div>
        )}
        {/* the challenges */}
        <div className="mt-3 flex flex-col gap-2">
          <Choice
            title="Duel practice"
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
        {/* honest note */}
        <p className="mt-3 text-xs text-er-amber">
          Splash does not move the map yet. Points are saved.
        </p>
      </div>
    </div>
  );
}
