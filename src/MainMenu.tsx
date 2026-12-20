// the first screen: the title, the player and every button of the game

// React tools
import { useState } from "react";
// area names for the home area list
import { AREA_LIST } from "../shared/mapGraph";
// player data shape
import type { Me } from "../shared/api";
// name rules for quick feedback
import { cleanNickname } from "../shared/nickname";
// server helper
import { call } from "./api";

// what the menu needs
type Props = {
  // the player, null while loading
  me: Me | null;
  // the player changed, for example after a claim
  onMe: (me: Me) => void;
  // opens the map
  onPlay: () => void;
  // opens practice
  onPractice: () => void;
  // the season, weather and time line
  conditions: string;
};

// one big menu button
function Item({
  label,
  note,
  onClick,
  primary,
}: {
  label: string;
  note?: string;
  onClick?: () => void;
  primary?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={!onClick}
      onClick={onClick}
      className={`btn w-full rounded-lg px-4 py-3 font-title text-lg font-bold tracking-[0.15em] uppercase disabled:opacity-40 ${primary ? "py-4 text-2xl" : ""}`}
    >
      {label}
      {note && (
        <span className="ml-2 font-body text-xs font-normal normal-case tracking-normal">
          {note}
        </span>
      )}
    </button>
  );
}

// the menu
export default function MainMenu({
  me,
  onMe,
  onPlay,
  onPractice,
  conditions,
}: Props) {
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
    // centred column above the sky
    <div className="relative z-10 flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-6">
      {/* title */}
      <h1 className="font-title text-center text-4xl font-bold tracking-[0.12em] uppercase drop-shadow-[0_2px_0_#040200]">
        Dhaka Turf War
      </h1>
      <p className="mt-1 text-center text-sm drop-shadow-[0_1px_0_#040200]">
        {conditions}
      </p>
      {/* the framed menu */}
      <div className="panel mt-6 w-full max-w-sm rounded-xl p-4">
        {/* who is playing, or the claim form */}
        {me?.nickname ? (
          <p className="mb-3 text-center text-sm">
            {me.nickname} from {AREA_LIST.find((a) => a.id === me.home)?.name}.{" "}
            <span className="text-er-amber">{me.points} pts</span>
          </p>
        ) : (
          <div className="mb-3 rounded-lg border border-er-brown p-3">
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
          </div>
        )}
        {/* the buttons */}
        <div className="flex flex-col gap-2">
          <Item label="Play" primary onClick={onPlay} />
          <Item label="Practice" note="free, no bullets" onClick={onPractice} />
          <Item label="Gang" note="soon" />
          <Item label="Leaderboard" note="soon" />
        </div>
      </div>
    </div>
  );
}
