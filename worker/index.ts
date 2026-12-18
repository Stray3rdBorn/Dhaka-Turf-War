// the server, the only place allowed to decide what the map looks like

// the list of areas, generated from the map data
import { AREA_LIST } from "../shared/mapGraph";
// the shape of the map data
import type { MapState } from "../shared/mapState";

// made up numbers so the paint has something to show for now, every pair is a real shared border
const SAMPLE: MapState = {
  // at the start every area owns itself
  owners: Object.fromEntries(AREA_LIST.map((area) => [area.id, area.id])),
  // a few fights in progress
  bars: [
    { from: "pallabi", to: "uttara", percent: 35 },
    { from: "khilgaon", to: "badda", percent: 60 },
    { from: "gulshan", to: "banani", percent: 45 },
    { from: "banani", to: "cantonment", percent: 20 },
    { from: "mirpur", to: "kafrul", percent: 70 },
    { from: "jatrabari", to: "demra", percent: 30 },
    { from: "dhanmondi", to: "mohammadpur", percent: 55 },
    { from: "mohammadpur", to: "dhanmondi", percent: 25 },
    { from: "oldDhaka", to: "hazaribagh", percent: 80 },
    { from: "khilkhet", to: "dakshinkhan", percent: 40 },
  ],
};

// sends data back as JSON with safe headers
function reply(data: unknown, status = 200): Response {
  // build the answer
  return Response.json(data, {
    // success or error number
    status,
    // never cache live scores and never guess the file type
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

// Cloudflare calls this for every /api request
export default {
  // runs once per request
  fetch(request: Request): Response {
    // pull out the path part of the link
    const { pathname } = new URL(request.url);
    // only one door exists right now
    if (pathname !== "/api/map") return reply({ error: "not found" }, 404);
    // the map can only be read, never written
    if (request.method !== "GET")
      return reply({ error: "method not allowed" }, 405);
    // send the map
    return reply(SAMPLE);
  },
};
