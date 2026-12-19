// the main screen

// React tools for remembering things, running code on load and holding a page element
import { useEffect, useRef, useState } from "react";
// the live map data shape
import type { MapState } from "../shared/mapState";
// the pieces of the screen
import TurfMap from "./TurfMap";
import AreaCard from "./AreaCard";

// the whole screen
export default function App() {
  // map from the server, empty until it arrives
  const [state, setState] = useState<MapState | null>(null);
  // true when the server cannot be reached
  const [failed, setFailed] = useState(false);
  // id of the tapped area
  const [selected, setSelected] = useState<string | null>(null);
  // the scrolling box around the map
  const scroller = useRef<HTMLDivElement>(null);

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
    // full phone height, stacked top to bottom
    <main className="flex h-dvh flex-col font-comic text-ink">
      {/* title bar */}
      <header className="flex items-baseline justify-between gap-3 px-4 py-2">
        <h1 className="font-title text-3xl tracking-wider">Dhaka Turf War</h1>
        {/* honest label so nobody mistakes these for real scores */}
        <p className="text-sm">Sample numbers. Tap an area.</p>
      </header>
      {/* the map scrolls both ways on small screens, pinch zoom stays allowed */}
      <div
        ref={scroller}
        className="min-h-0 flex-1 overflow-auto [touch-action:pan-x_pan-y_pinch-zoom]"
      >
        {failed && (
          <p className="comic-box m-8 rounded-xl p-4 text-center">
            Map did not load. Refresh the page.
          </p>
        )}
        {!failed && !state && (
          <p className="mt-8 text-center">Loading the streets...</p>
        )}
        {/* never narrower than 640 pixels so names stay readable */}
        {state && (
          <div className="mx-auto" style={{ width: "max(100%, 640px)" }}>
            <TurfMap state={state} selected={selected} onSelect={setSelected} />
          </div>
        )}
      </div>
      {/* credit lines the data licences ask for, plus an honest note about four outlines */}
      <footer className="px-4 py-1 text-[11px] leading-tight opacity-75">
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
