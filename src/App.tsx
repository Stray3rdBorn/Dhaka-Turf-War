// the main screen

// React tools for remembering things, running code on load and holding a page element
import { useEffect, useRef, useState } from "react";
// the live map data shape
import type { MapState } from "../shared/mapState";
// the pieces of the screen
import TurfMap from "./TurfMap";
import AreaCard from "./AreaCard";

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
      className="relative flex h-dvh flex-col font-body text-ink"
      style={{ background: `linear-gradient(${sky.top}, ${sky.bottom})` }}
    >
      {/* light wash and weather effects over everything */}
      <WeatherLayer sky={sky} weather={server.weather} still={still} />
      {/* title bar */}
      <header className="relative z-10 px-4 pb-2 pt-4">
        {/* keep the sky background within the header so the map starts below it */}
        <SkyBand sky={sky} />
        <div className="relative z-10 flex items-end justify-between gap-3">
          <div>
            <h1 className="font-title whitespace-nowrap text-xl font-bold tracking-[0.1em] uppercase">
              Dhaka Turf War
            </h1>
            {/* honest label so nobody mistakes these for real scores */}
            <p className="text-xs opacity-80">Sample numbers. Tap an area.</p>
          </div>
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
      <div className="relative min-h-0 flex-1">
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
          className="absolute right-3 top-0 z-10 flex items-center gap-1 rounded-xl border border-amber-400/50 bg-slate-950/90 p-1 text-ink shadow-lg"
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
      <footer className="relative z-10 bg-black/40 px-4 py-1 text-[11px] leading-tight opacity-90">
        Boundaries: geoBoundaries (CC BY 4.0). Roads: OpenStreetMap contributors
        (ODbL). Banani, Banasree, Malibagh and Bashundhara outlines are
        approximate.
      </footer>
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
