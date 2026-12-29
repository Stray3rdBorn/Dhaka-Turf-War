// the player dashboard: everything the game knows about one player

// React tools
import { useEffect, useState } from "react";
// area names and colours
import { AREA_LIST } from "../shared/mapGraph";
// the profile shape
import type { Profile } from "../shared/profile";
// server helper
import { call } from "./api";
// the shared wide window
import Page from "./Page";
import LookEditor from "./LookEditor";
// words and names
import { useT } from "./i18n";
// the player shape
import type { Me } from "../shared/api";

// what the dashboard needs
type Props = {
  // closes it
  onClose: () => void;
  // the player changed, for example after a home change
  onMe: (me: Me) => void;
  // the current player
  me: Me | null;
};

// a percent for a count out of a total, 0 when nothing was played
const pct = (part: number, whole: number) =>
  whole > 0 ? `${Math.round((part / whole) * 100)}%` : "0%";

// one titled block of the dashboard
function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-4">
      <h3 className="font-title text-sm font-bold tracking-[0.15em] text-er-gold uppercase">
        {title}
      </h3>
      <div className="mt-1 border-t border-er-brown pt-2 text-sm">
        {children}
      </div>
    </section>
  );
}

// one label and value line
function Row({ label, value }: { label: string; value: string | number }) {
  return (
    <p className="flex justify-between gap-3">
      <span className="text-er-amber">{label}</span>
      <span>{value}</span>
    </p>
  );
}

// the dashboard
export default function Dashboard({ onClose, onMe, me }: Props) {
  // texts and names in the saved language
  const { t, area: nameOf, rank, fmtDate } = useT();
  // the home area picked for the weekly change
  const [newHome, setNewHome] = useState("");
  // the loaded profile
  const [p, setP] = useState<Profile | null>(null);
  // problem text
  const [problem, setProblem] = useState("");
  // load once when it opens
  useEffect(() => {
    call<Profile>("/api/profile")
      .then(setP)
      .catch((e: Error) =>
        setProblem(
          e.message === "no profile" ? t("claimFirst") : t("dashFail"),
        ),
      );
  }, []);
  // solo difficulty rows
  const solo = [
    ["easy", t("departure")],
    ["moderate", t("watchmen")],
    ["hard", t("breakout")],
  ] as const;

  return (
    <Page title={t("dashboard")} onClose={onClose}>
      <div>
        {problem && <p className="mt-3 text-sm text-er-amber">{problem}</p>}
        {!p && !problem && <p className="mt-3 text-sm">{t("loading")}</p>}
        {p && (
          <>
            {/* who */}
            <p className="mt-2 font-title text-xl font-bold tracking-wider">
              {p.nickname}
            </p>
            <p className="text-sm text-er-amber">
              {t("homeJoined", { a: nameOf(p.home), d: fmtDate(p.joined) })}
            </p>
            {/* the weekly home change */}
            {me?.homeOpen && (
              <Section title={t("newWeek")}>
                <p className="text-er-amber">{t("resetMsg")}</p>
                <select
                  value={newHome}
                  onChange={(e) => setNewHome(e.target.value)}
                  className="mt-2 rounded-md border border-er-amber bg-er-black px-2 py-1 text-ink"
                >
                  <option value="">
                    {t("keepHome", { a: nameOf(p.home) })}
                  </option>
                  {AREA_LIST.filter((a) => a.id !== p.home).map((a) => (
                    <option key={a.id} value={a.id}>
                      {nameOf(a.id)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!newHome}
                  onClick={() =>
                    call<Me>("/api/rehome", { home: newHome })
                      .then((m) => {
                        onMe(m);
                        onClose();
                      })
                      .catch(() => setProblem(t("rehomeFail")))
                  }
                  className="btn ml-2 rounded-lg px-3 py-1 font-title text-sm font-semibold tracking-wider disabled:opacity-40"
                >
                  {t("change")}
                </button>
              </Section>
            )}
            <Section title={t("gang")}>
              {p.gang ? (
                `${p.gang.name}, ${rank(p.gang.rank)}`
              ) : (
                <span className="text-er-amber">{t("noGangYet")}</span>
              )}
            </Section>
            <Section title={t("secBattle")}>
              <Row label={t("battlePoints")} value={p.points} />
              <Row label={t("totalAttacks")} value={p.attacks.total} />
              <Row label={t("perDay")} value={p.attacks.perDay} />
              <Row label={t("today")} value={p.attacks.today} />
            </Section>
            <Section title={t("secDuels")}>
              <Row
                label={t("atkWDL")}
                value={`${p.duel.attack.won} / ${p.duel.attack.draw} / ${p.duel.attack.lost}`}
              />
              {p.duel.attack.pending > 0 && (
                <Row label={t("waiting")} value={p.duel.attack.pending} />
              )}
              <Row
                label={t("defWDL")}
                value={`${p.duel.defend.won} / ${p.duel.defend.draw} / ${p.duel.defend.lost}`}
              />
              <Row label={t("avgDuel")} value={p.duel.average} />
              <Row label={t("bestDuel")} value={p.duel.best} />
            </Section>
            <Section title={t("secFighter")}>
              <Row label={t("streakNow")} value={p.fighter.streak} />
              <Row label={t("streakBest")} value={p.fighter.best} />
              <Row
                label={t("fightsWL")}
                value={`${p.fighter.wins} / ${p.fighter.losses}`}
              />
              <p className="mt-2 font-title text-sm font-bold tracking-wider">
                {t("yourFighter")}
              </p>
              <LookEditor />
            </Section>
            <Section title={t("secSolo")}>
              {solo.map(([k, label]) => (
                <Row
                  key={k}
                  label={label}
                  value={t("wonOf", {
                    w: p.solo[k].won,
                    p: p.solo[k].played,
                    c: pct(p.solo[k].won, p.solo[k].played),
                  })}
                />
              ))}
            </Section>
            <Section title={t("secContribution")}>
              {p.areas.length === 0 && (
                <span className="text-er-amber">{t("noAttacks")}</span>
              )}
              {p.areas.map((a) => (
                <p key={a.area} className="flex justify-between gap-3">
                  <span className="text-er-amber">{nameOf(a.area)}</span>
                  <span>
                    {t("areaLine", { n: a.attacks, s: a.splash, sh: a.share })}
                    {a.defends > 0 ? t("defCount", { n: a.defends }) : ""}
                  </span>
                </p>
              ))}
            </Section>
            <Section title={t("secPractice")}>
              {solo.map(([k, label]) => (
                <Row
                  key={k}
                  label={label}
                  value={t("wonOfP", {
                    w: p.practice.solo[k].won,
                    p: p.practice.solo[k].played,
                  })}
                />
              ))}
            </Section>
          </>
        )}
      </div>
    </Page>
  );
}
