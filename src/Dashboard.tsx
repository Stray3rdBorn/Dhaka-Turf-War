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
// gang ranks
import { RANKS } from "../shared/gang";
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

// finds the display name for an id
const nameOf = (id: string) =>
  AREA_LIST.find((area) => area.id === id)?.name ?? id;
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
          e.message === "no profile"
            ? "Claim a name and a home area first. The claim form is on the main menu."
            : "Could not load the dashboard.",
        ),
      );
  }, []);
  // solo difficulty rows
  const solo = [
    ["easy", "Rhythm Tap"],
    ["moderate", "Needle Stop"],
    ["hard", "Stencil Trace"],
  ] as const;

  return (
    <Page title="Dashboard" onClose={onClose}>
      <div>
        {problem && <p className="mt-3 text-sm text-er-amber">{problem}</p>}
        {!p && !problem && <p className="mt-3 text-sm">Loading...</p>}
        {p && (
          <>
            {/* who */}
            <p className="mt-2 font-title text-xl font-bold tracking-wider">
              {p.nickname}
            </p>
            <p className="text-sm text-er-amber">
              Home {nameOf(p.home)} · joined{" "}
              {new Date(p.joined).toLocaleDateString()}
            </p>
            {/* the weekly home change */}
            {me?.homeOpen && (
              <Section title="New week">
                <p className="text-er-amber">
                  The map was reset. You can change your home area once.
                </p>
                <select
                  value={newHome}
                  onChange={(e) => setNewHome(e.target.value)}
                  className="mt-2 rounded-md border border-er-amber bg-er-black px-2 py-1 text-ink"
                >
                  <option value="">Keep {nameOf(p.home)}</option>
                  {AREA_LIST.filter((a) => a.id !== p.home).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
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
                      .catch(() =>
                        setProblem("Could not change the home area."),
                      )
                  }
                  className="btn ml-2 rounded-lg px-3 py-1 font-title text-sm font-semibold tracking-wider disabled:opacity-40"
                >
                  Change
                </button>
              </Section>
            )}
            <Section title="Gang">
              {p.gang ? (
                `${p.gang.name}, ${RANKS[p.gang.rank]}`
              ) : (
                <span className="text-er-amber">No gang yet</span>
              )}
            </Section>
            <Section title="Battle">
              <Row label="Battle points" value={p.points} />
              <Row label="Total attacks" value={p.attacks.total} />
              <Row label="Attacks per day, average" value={p.attacks.perDay} />
              <Row label="Attacks today" value={p.attacks.today} />
            </Section>
            <Section title="Duels">
              <Row
                label="Attacking, won / draw / lost"
                value={`${p.duel.attack.won} / ${p.duel.attack.draw} / ${p.duel.attack.lost}`}
              />
              {p.duel.attack.pending > 0 && (
                <Row
                  label="Attacks waiting for a defender"
                  value={p.duel.attack.pending}
                />
              )}
              <Row
                label="Defending, won / draw / lost"
                value={`${p.duel.defend.won} / ${p.duel.defend.draw} / ${p.duel.defend.lost}`}
              />
              <Row label="Average duel score" value={p.duel.average} />
              <Row label="Best duel score" value={p.duel.best} />
            </Section>
            <Section title="Solo attacks">
              {solo.map(([k, label]) => (
                <Row
                  key={k}
                  label={label}
                  value={`${p.solo[k].won} / ${p.solo[k].played} won, ${pct(p.solo[k].won, p.solo[k].played)}`}
                />
              ))}
            </Section>
            <Section title="Contribution per area">
              {p.areas.length === 0 && (
                <span className="text-er-amber">No attacks yet</span>
              )}
              {p.areas.map((a) => (
                <p key={a.area} className="flex justify-between gap-3">
                  <span className="text-er-amber">{nameOf(a.area)}</span>
                  <span>
                    {a.attacks} attacks, {a.splash}% pushed ({a.share}%)
                    {a.defends > 0 ? `, ${a.defends} defended` : ""}
                  </span>
                </p>
              ))}
            </Section>
            <Section title="Practice best">
              <Row label="Duel, highest score" value={p.practice.duelBest} />
              {solo.map(([k, label]) => (
                <Row
                  key={k}
                  label={label}
                  value={`${p.practice.solo[k].won} / ${p.practice.solo[k].played} won`}
                />
              ))}
            </Section>
          </>
        )}
      </div>
    </Page>
  );
}
