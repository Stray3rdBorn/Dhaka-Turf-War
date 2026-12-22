// the first screen: the title, the player and every button of the game

// React tools
import { useState } from "react";
// area list and words
import { AREA_LIST } from "../shared/mapGraph";
import { useT } from "./i18n";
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
  // opens the dashboard
  onDashboard: () => void;
  // opens practice
  onPractice: () => void;
  // opens the gang page
  onGang: () => void;
  // opens the leaderboard
  onLeaderboard: () => void;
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
  onDashboard,
  onGang,
  onLeaderboard,
  onPractice,
}: Props) {
  // texts and names in the saved language
  const { t, area } = useT();
  // what is typed in the name box
  const [name, setName] = useState("");
  // the chosen home area
  const [home, setHome] = useState("");
  // problem text
  const [problem, setProblem] = useState("");

  // sends the claim
  const claim = () => {
    // quick local check, the server checks again
    if (!cleanNickname(name)) return setProblem(t("nameRule"));
    if (!home) return setProblem(t("pickHome"));
    call<Me>("/api/claim", { nickname: name, home })
      .then(onMe)
      .catch((e: Error) =>
        setProblem(
          e.message === "taken"
            ? t("e_taken")
            : e.message === "already"
              ? t("already")
              : t("saveFail"),
        ),
      );
  };

  return (
    // centred column above the sky
    <div className="relative z-10 flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-6">
      {/* title */}
      <h1 className="font-title text-center text-6xl leading-tight font-black tracking-[0.1em] uppercase drop-shadow-[0_3px_0_#040200] sm:text-8xl">
        {t("title")}
      </h1>
      {/* the framed menu */}
      <div className="panel mt-6 w-full max-w-sm rounded-xl p-4">
        {/* the claim form, only for a player without a name */}
        {me && !me.nickname && (
          <div className="mb-3 rounded-lg border border-er-brown p-3">
            <p className="text-sm">{t("claimIntro")}</p>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={16}
              placeholder={t("nickname")}
              className="mt-2 w-full rounded-md border border-er-amber bg-er-black px-2 py-1 text-ink placeholder:text-er-amber"
            />
            <select
              value={home}
              onChange={(e) => setHome(e.target.value)}
              className="mt-2 w-full rounded-md border border-er-amber bg-er-black px-2 py-1 text-ink"
            >
              <option value="">{t("homeArea")}</option>
              {AREA_LIST.map((a) => (
                <option key={a.id} value={a.id}>
                  {area(a.id)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={claim}
              className="btn mt-2 rounded-lg px-4 py-1 font-title text-sm font-semibold tracking-wider"
            >
              {t("claim")}
            </button>
            {problem && <p className="mt-1 text-xs text-er-amber">{problem}</p>}
          </div>
        )}
        {/* the buttons */}
        <div className="flex flex-col gap-2">
          <Item label={t("play")} primary onClick={onPlay} />
          <Item label={t("dashboard")} onClick={onDashboard} />
          <Item label={t("gang")} onClick={onGang} />
          <Item label={t("leaderboard")} onClick={onLeaderboard} />
          <Item label={t("practice")} onClick={onPractice} />
        </div>
      </div>
    </div>
  );
}
