// keeps the game in step with the server clock, season and weather

// React tools
import { useEffect, useState } from "react";
// the sky data shape
import type { SkyState } from "../shared/skyState";

// Dhaka is six hours ahead of UTC
const DHAKA_OFFSET = 6 * 3_600_000;

// what the screen gets back
export type SkyClock = {
  // hour in Dhaka, like 14.5 for half past two
  hour: number;
  // the server's sky data, or the fallback while loading
  sky: SkyState;
};

// used until the server answers or when it cannot be reached
const FALLBACK: SkyState = { now: 0, season: 0, weather: "clear" };

// the hook
export function useSky(): SkyClock {
  // latest answer from the server
  const [sky, setSky] = useState<SkyState>(FALLBACK);
  // how far the server clock is ahead of this device, in milliseconds
  const [skew, setSkew] = useState(0);
  // the current moment, refreshed on a timer
  const [clock, setClock] = useState(Date.now());

  // ask the server now and then
  useEffect(() => {
    // stops a late answer from touching a closed screen
    let alive = true;
    // one request
    const load = () =>
      fetch("/api/sky")
        // errors count as failure
        .then((r) => {
          if (!r.ok) throw new Error("sky request failed");
          return r.json() as Promise<SkyState>;
        })
        // remember the answer and the clock difference
        .then((data) => {
          if (!alive) return;
          setSky(data);
          setSkew(data.now - Date.now());
        })
        // on failure the old values simply stay
        .catch(() => {});
    // first request
    load();
    // repeat every five minutes so a new day or season is picked up
    const id = setInterval(load, 300_000);
    // clean up when the screen closes
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  // move the clock forward every thirty seconds
  useEffect(() => {
    // update the stored moment
    const id = setInterval(() => setClock(Date.now()), 30_000);
    // clean up
    return () => clearInterval(id);
  }, []);

  // server time in Dhaka, shifted by the clock difference
  const dhaka = (clock + skew + DHAKA_OFFSET) % 86_400_000;
  // milliseconds into hours
  return { hour: dhaka / 3_600_000, sky };
}
