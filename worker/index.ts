// the server, the only place allowed to decide what the map looks like

// the list of areas, generated from the map data
import { AREA_LIST } from "../shared/mapGraph";
// the shape of the map data
import type { MapState } from "../shared/mapState";
// the sky data shape
import type { SkyState, Weather } from "../shared/skyState";

// milliseconds in one day
const DAY = 86_400_000;
// Dhaka is six hours ahead of UTC all year
const DHAKA_OFFSET = 6 * 3_600_000;
// the first day of the first season, counted in whole days since 1970 (21 December 2026, Dhaka time)
const SEASON_START = Math.floor(Date.UTC(2026, 11, 21) / DAY);
// each season lasts seven days
const SEASON_DAYS = 7;

// weather choices for each season in order, a name listed twice is twice as likely
const WEATHER_BY_SEASON: Weather[][] = [
  // Grishma
  ["clear", "clear", "haze", "storm"],
  // Borsha
  ["drizzle", "rain", "rain", "thunder"],
  // Sharat
  ["clear", "clouds", "clouds", "drizzle"],
  // Hemanta
  ["clear", "clear", "haze"],
  // Sheet
  ["fog", "fog", "clear"],
  // Basanta
  ["clear", "clear", "petals"],
];

// turns a day number into a repeatable random number between 0 and 1
function roll(day: number): number {
  // mix the day number so neighbouring days give very different results
  let t = (day + 0x6d2b79f5) | 0;
  // first scramble
  t = Math.imul(t ^ (t >>> 15), t | 1);
  // second scramble
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  // last scramble, then shrink the result into the 0 to 1 range
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// works out the season and the weather for a moment in time
function skyAt(now: number): SkyState {
  // the Dhaka calendar day, it changes at midnight in Dhaka
  const day = Math.floor((now + DHAKA_OFFSET) / DAY);
  // how many full seasons have passed since the start, the extra modulo keeps dates before the start valid
  const season = ((Math.floor((day - SEASON_START) / SEASON_DAYS) % 6) + 6) % 6;
  // the weather choices of this season
  const choices = WEATHER_BY_SEASON[season];
  // the day number picks one choice, so everyone gets the same weather all day
  const weather = choices[Math.floor(roll(day) * choices.length)];
  // send the server clock along with it
  return { now, season, weather };
}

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
    // only these two doors exist
    if (pathname !== "/api/map" && pathname !== "/api/sky")
      return reply({ error: "not found" }, 404);
    // both can only be read, never written
    if (request.method !== "GET")
      return reply({ error: "method not allowed" }, 405);
    // the sky door sends the season, the weather and the server clock
    if (pathname === "/api/sky") return reply(skyAt(Date.now()));
    // the map door sends the map
    return reply(SAMPLE);
  },
};
