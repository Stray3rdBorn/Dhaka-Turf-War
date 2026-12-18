// the main screen

// React tools for remembering things and running code on load
import { useEffect, useState } from "react";
// the map data shape
import type { MapState } from "../shared/mapState";
// the two pieces of the screen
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

  return (
    // full phone height, stacked top to bottom
    <main className="flex h-dvh flex-col items-center gap-2 p-3 font-comic text-ink">
      {/* game title, tilted like a sticker */}
      <h1 className="comic-box -rotate-2 rounded-lg px-4 py-1 font-title text-3xl tracking-wider">
        Dhaka Turf War
      </h1>
      {/* honest label so nobody mistakes these for real scores */}
      <p className="text-sm">Sample numbers. Tap an area.</p>
      {/* the map fills whatever space is left */}
      <div className="min-h-0 w-full max-w-md flex-1">
        {failed && (
          <p className="comic-box mt-8 rounded-xl p-4 text-center">
            Map did not load. Refresh the page.
          </p>
        )}
        {!failed && !state && (
          <p className="mt-8 text-center">Loading the streets...</p>
        )}
        {state && (
          <TurfMap state={state} selected={selected} onSelect={setSelected} />
        )}
      </div>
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
