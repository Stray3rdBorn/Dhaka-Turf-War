// the player dashboard: everything the game knows about one player

// React tools
import { useEffect, useState } from "react";
// area names and colours
import { AREA_LIST } from "../shared/mapGraph";
// the profile shape
import type { Profile } from "../shared/profile";
// server helper
import { call } from "./api";

// what the dashboard needs
type Props = {
  // closes it
  onClose: () => void;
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
export default function Dashboard({ onClose }: Props) {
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
            Dashboard
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="btn rounded-lg px-3 py-1 font-title text-sm font-semibold tracking-wider"
          >
            Close
          </button>
        </div>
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
            <Section title="Gang">
              {p.gang ? (
                p.gang.name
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
    </div>
  );
}
