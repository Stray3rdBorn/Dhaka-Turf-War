// the practice list, free rounds that use no bullets and do not move the map

// React tools
import { useEffect, useState } from "react";
// splash numbers
import { SOLO_REWARD } from "../shared/solo";
// the profile shape
import type { Profile } from "../shared/profile";
// server helper
import { call } from "./api";
// the shared wide window and words
import Page from "./Page";
import { useT } from "./i18n";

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
  // texts in the saved language
  const { t } = useT();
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
    <Page title={t("practice")} onClose={onClose}>
      {/* the rounds */}
      <div className="flex flex-col gap-2">
        <Choice
          title={t("duel")}
          note={t("noteDuel")}
          onClick={() => onPlay("duel")}
        />
        <Choice
          title={t("traffic")}
          note={t("noteEasy", { n: SOLO_REWARD.easy.splash })}
          onClick={() => onPlay("easy")}
        />
        <Choice
          title={t("watchman")}
          note={t("noteModerate", { n: SOLO_REWARD.moderate.splash })}
          onClick={() => onPlay("moderate")}
        />
        <Choice
          title={t("getaway")}
          note={t("noteHard", { n: SOLO_REWARD.hard.splash })}
          onClick={() => onPlay("hard")}
        />
      </div>
      {/* personal bests from practice */}
      {best && (
        <div className="mt-3 border-t border-er-brown pt-2 text-sm">
          <p>{t("pbLine", { k: t("pbDuel"), n: best.duelBest })}</p>
          <p>{t("pbLine", { k: t("traffic"), n: soloBest("easy") })}</p>
          <p>{t("pbLine", { k: t("watchman"), n: soloBest("moderate") })}</p>
          <p>{t("pbLine", { k: t("getaway"), n: soloBest("hard") })}</p>
        </div>
      )}
      {/* honest note */}
      <p className="mt-3 text-xs text-er-amber">{t("practiceNote")}</p>
    </Page>
  );
}
