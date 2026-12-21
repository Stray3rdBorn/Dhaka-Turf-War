// the weekly leaderboards: players, gangs and areas

// React tools
import { useEffect, useState } from "react";
// area names and colours
import { AREA_LIST } from "../shared/mapGraph";
import { SHAPES } from "../shared/mapGeometry";
// the board shape
import type { Leaderboard as Board } from "../shared/gang";
// server helper
import { call } from "./api";
// the shared wide window
import Page from "./Page";

// finds the display name for an id
const nameOf = (id: string) =>
  AREA_LIST.find((area) => area.id === id)?.name ?? id;
// the map colour of an area
const colourOf = (id: string) =>
  SHAPES.find((s) => s.id === id)?.colour ?? "#888";

// the three boards
const TABS = [
  ["players", "Players"],
  ["gangs", "Gangs"],
  ["areas", "Areas"],
] as const;

// the page
export default function Leaderboard({ onClose }: { onClose: () => void }) {
  // the loaded boards
  const [board, setBoard] = useState<Board | null>(null);
  // the open tab
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("players");
  // load once when it opens
  useEffect(() => {
    call<Board>("/api/leaderboard")
      .then(setBoard)
      .catch(() => setBoard(null));
  }, []);

  return (
    <Page title="Leaderboard" onClose={onClose}>
      {/* the tabs */}
      <div className="flex gap-2">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`btn rounded-lg px-4 py-1 font-title text-sm font-semibold tracking-wider ${tab === key ? "ring-2 ring-er-gold" : "opacity-60"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {!board && <p className="mt-3 text-sm">Loading...</p>}
      {board && (
        <div className="mt-3 text-sm">
          {/* when the week ends */}
          <p className="text-xs text-er-amber">
            This week ends {new Date(board.end).toLocaleString()}. The map
            resets then.
          </p>
          {tab === "players" && (
            <div className="mt-2">
              {board.players.length === 0 && (
                <p className="text-er-amber">No battle points yet this week.</p>
              )}
              {board.players.map((p, i) => (
                <p
                  key={p.nickname}
                  className="flex justify-between gap-3 border-b border-er-brown/50 py-1"
                >
                  <span>
                    <span className="inline-block w-7 text-er-amber">
                      {i + 1}
                    </span>
                    {p.nickname}{" "}
                    <span className="text-er-amber">
                      {nameOf(p.home)}
                      {p.gang ? `, ${p.gang}` : ""}
                    </span>
                  </span>
                  <span>{p.points}</span>
                </p>
              ))}
            </div>
          )}
          {tab === "gangs" && (
            <div className="mt-2">
              {board.gangs.length === 0 && (
                <p className="text-er-amber">No gangs yet.</p>
              )}
              {board.gangs.map((g, i) => (
                <p
                  key={g.name}
                  className="flex justify-between gap-3 border-b border-er-brown/50 py-1"
                >
                  <span>
                    <span className="inline-block w-7 text-er-amber">
                      {i + 1}
                    </span>
                    {g.name}{" "}
                    <span className="text-er-amber">
                      {nameOf(g.area)}, {g.members} members
                    </span>
                  </span>
                  <span>
                    {g.share}% of {nameOf(g.area)}
                  </span>
                </p>
              ))}
            </div>
          )}
          {tab === "areas" && (
            <div className="mt-2">
              {board.areas.map((a, i) => (
                <div key={a.area} className="py-1">
                  <p className="flex justify-between">
                    <span>
                      <span className="inline-block w-7 text-er-amber">
                        {i + 1}
                      </span>
                      {nameOf(a.area)}
                    </span>
                    <span>{a.held}%</span>
                  </p>
                  {/* a bar in the area's own map colour */}
                  <div className="ml-7 h-1.5 rounded bg-er-black">
                    <div
                      className="h-full rounded"
                      style={{
                        width: `${Math.min(100, a.held * 4)}%`,
                        background: colourOf(a.area),
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Page>
  );
}
