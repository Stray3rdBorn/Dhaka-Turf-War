// the main screen

// React tools for remembering things, running code on load and holding a page element
import { useEffect, useRef, useState } from "react";
// the live map data shape
import type { MapState } from "../shared/mapState";
// the pieces of the screen
import TurfMap from "./TurfMap";
import AreaCard from "./AreaCard";
// play screens
import PlayMenu from "./PlayMenu";
import DuelGame from "./DuelGame";
import SoloGame from "./SoloGame";
// player data shape and server helper
import type { Me } from "../shared/api";
import { call } from "./api";

// sky pieces
import SkyBand from "./SkyBand";
import WeatherLayer from "./WeatherLayer";
import { skyFor } from "./sky";
import { useSky } from "./useSky";
// season names for the title bar
import { SEASONS, SEASON_ENGLISH } from "../shared/skyState";

// words shown for each weather
const WEATHER_LABEL = {
  clear: "Clear",
  haze: "Hazy",
  storm: "Storm",
  drizzle: "Drizzle",
  rain: "Rain",
  thunder: "Thunder",
  clouds: "Cloudy",
  fog: "Fog",
  petals: "Breezy",
};

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;

// the whole screen
export default function App() {
  // map from the server, empty until it arrives
  const [state, setState] = useState<MapState | null>(null);
  // true when the server cannot be reached
  const [failed, setFailed] = useState(false);
  // id of the tapped area
  const [selected, setSelected] = useState<string | null>(null);
  // the player, null until the server answers
  const [me, setMe] = useState<Me | null>(null);
  // the menu and the running game
  const [menu, setMenu] = useState(false);
  const [game, setGame] = useState<
    null | "duel" | "easy" | "moderate" | "hard"
  >(null);

  // zoom level applies only to the map content
  const [zoom, setZoom] = useState(0.5);
  // the scrolling box around the map
  const scroller = useRef<HTMLDivElement>(null);
  // hour in Dhaka plus the server's season and weather
  const { hour, sky: server } = useSky();
  // colours and amounts for this hour and weather
  const sky = skyFor(hour, server.weather);
  // players who asked their device for less motion get no moving effects
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // clock text like 14:05
  const clock = `${String(Math.floor(hour)).padStart(2, "0")}:${String(Math.floor((hour % 1) * 60)).padStart(2, "0")}`;
  const adjustZoom = (amount: number) =>
    setZoom((current) =>
      Math.min(
        MAX_ZOOM,
        Math.max(MIN_ZOOM, Math.round((current + amount) * 100) / 100),
      ),
    );

  // Ctrl/Cmd + wheel zooms the map without zooming the browser page
  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const handleWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      adjustZoom(event.deltaY < 0 ? 0.1 : -0.1);
    };
    box.addEventListener("wheel", handleWheel, { passive: false });
    return () => box.removeEventListener("wheel", handleWheel);
  }, []);

  // ask who the player is, this also gives a new guest their cookie
  useEffect(() => {
    call<Me>("/api/me")
      .then(setMe)
      .catch(() => {});
  }, []);

  // ask the server for the map once, when the screen opens
  useEffect(() => {
    // call the server
    fetch("/api/map")
      // turn the answer into data, errors count as failure
      .then((response) => {
        if (!response.ok) throw new Error("map request failed");
        return response.json() as Promise<MapState>;
      })
      // save it and the screen redraws
      .then(setState)
      // show the retry message
      .catch(() => setFailed(true));
  }, []);

  // once the map is on screen, start scrolled to the horizontal middle
  useEffect(() => {
    // the box exists only after the first draw
    const box = scroller.current;
    // nothing to do until the map has loaded
    if (!box || !state) return;
    // move to the middle of the extra width
    box.scrollLeft = (box.scrollWidth - box.clientWidth) / 2;
  }, [state]);

  return (
    <main
      className="relative flex h-dvh flex-col bg-er-black font-body text-ink"
    >
      {/* the sky fills the whole page behind everything, it shows left and right of the map */}
      <SkyBand sky={sky} />
      {/* weather effects sit on the sky, behind the map and the bars */}
      <WeatherLayer sky={sky} weather={server.weather} still={still} />
      {/* title bar */}
      <header className="relative z-10 border-b border-er-amber bg-er-black px-4 py-3 shadow-[0_2px_0_0_#653815]">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h1 className="font-title whitespace-nowrap text-xl font-bold tracking-[0.1em] uppercase">
              Dhaka Turf War
            </h1>
            {/* honest label so nobody mistakes these for real scores */}
            <p className="text-xs opacity-80">Sample numbers. Tap an area.</p>
          </div>
          {/* play button */}
          <button
            type="button"
            onClick={() => setMenu(true)}
            className="btn rounded-lg px-4 py-2 font-title text-sm font-bold tracking-wider"
          >
            Play{me?.points ? ` · ${me.points}` : ""}
          </button>
          {/* season, weather and Dhaka time */}
          <p className="font-title text-right text-xs font-semibold tracking-wider">
            {SEASONS[server.season]}{" "}
            <span className="opacity-70">
              ({SEASON_ENGLISH[server.season]})
            </span>
            <br />
            {WEATHER_LABEL[server.weather]} · {clock}
          </p>
        </div>
      </header>
      {/* only the map viewport scrolls and zooms */}
      <div className="relative z-10 min-h-0 flex-1">
        <div
          ref={scroller}
          className="h-full overflow-auto [touch-action:pan-x_pan-y]"
        >
          {failed && (
            <p className="panel m-8 rounded-xl p-4 text-center">
              Map did not load. Refresh the page.
            </p>
          )}
          {!failed && !state && (
            <p className="mt-8 text-center">Loading the streets...</p>
          )}
          {/* the larger minimum keeps area names readable at normal zoom */}
          {state && (
            <div
              className="mx-auto"
              style={{
                width: `${zoom * 100}%`,
                minWidth: `${640 * zoom}px`,
              }}
            >
              <TurfMap
                state={state}
                selected={selected}
                onSelect={setSelected}
              />
            </div>
          )}
        </div>
        <div
          role="group"
          aria-label="Map zoom controls"
          className="panel absolute right-5 top-2 z-10 flex items-center gap-1 rounded-xl p-1 text-ink"
        >
          <button
            type="button"
            aria-label="Zoom out"
            title="Zoom out"
            disabled={zoom <= MIN_ZOOM}
            onClick={() => adjustZoom(-0.1)}
            className="btn size-10 rounded-lg text-xl font-bold disabled:opacity-40"
          >
            -
          </button>
          <span className="min-w-12 text-center text-xs">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            aria-label="Zoom in"
            title="Zoom in"
            disabled={zoom >= MAX_ZOOM}
            onClick={() => adjustZoom(0.1)}
            className="btn size-10 rounded-lg text-xl font-bold disabled:opacity-40"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => setZoom(0.5)}
            className="btn h-10 rounded-lg px-2 text-xs font-semibold"
          >
            Reset
          </button>
        </div>
      </div>
      {/* credit lines the data licences ask for, plus an honest note about four outlines */}
      <footer className="relative z-10 border-t border-er-amber bg-er-black px-4 py-1 text-[11px] leading-tight text-er-amber shadow-[0_-2px_0_0_#653815]">
        Boundaries: geoBoundaries (CC BY 4.0). Roads: OpenStreetMap contributors
        (ODbL). Banani, Banasree, Malibagh and Bashundhara outlines are
        approximate.
      </footer>
      {/* the menu and the games sit on top of everything */}
      {menu && !game && (
        <PlayMenu
          me={me}
          onMe={setMe}
          onPlay={setGame}
          onClose={() => setMenu(false)}
        />
      )}
      {game === "duel" && (
        <DuelGame
          onClose={() => setGame(null)}
          onDone={(points) => setMe((m) => m && { ...m, points })}
        />
      )}
      {game && game !== "duel" && (
        <SoloGame
          kind={game}
          onClose={() => setGame(null)}
          onDone={(points) => setMe((m) => m && { ...m, points })}
        />
      )}
      {/* numbers for the tapped area */}
      {state && selected && (
        <AreaCard
          id={selected}
          state={state}
          onClose={() => setSelected(null)}
        />
      )}
    </main>
  );
}
