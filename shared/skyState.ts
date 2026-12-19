// the sky data the server sends and the browser reads

// every kind of weather the game can show
export const WEATHERS = [
  "clear",
  "haze",
  "storm",
  "drizzle",
  "rain",
  "thunder",
  "clouds",
  "fog",
  "petals",
] as const;

// one weather name, taken from the list above
export type Weather = (typeof WEATHERS)[number];

// the six seasons in the order they repeat, each one lasts seven days
export const SEASONS = [
  "Grishma",
  "Borsha",
  "Sharat",
  "Hemanta",
  "Sheet",
  "Basanta",
] as const;

// the English names of the same six seasons, same order
export const SEASON_ENGLISH = [
  "Summer",
  "Monsoon",
  "Early autumn",
  "Late autumn",
  "Winter",
  "Spring",
] as const;

// what the server sends
export type SkyState = {
  // server clock in milliseconds since 1970, so a wrong phone clock changes nothing
  now: number;
  // position in the SEASONS list
  season: number;
  // today's weather, the same for every player
  weather: Weather;
};
