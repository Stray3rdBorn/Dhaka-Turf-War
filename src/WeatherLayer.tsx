// the light wash and the weather effects drawn over the whole game

// the weather names
import type { Weather } from "../shared/skyState";
// the computed sky look
import type { Sky } from "./sky";

// one tile of falling streaks, x1 y1 x2 y2 for each line, slanted like wind is blowing
const STREAKS = [
  [10, 4, 8.6, 15],
  [34, 60, 32.6, 71],
  [58, 20, 56.6, 31],
  [82, 82, 80.6, 93],
  [96, 40, 94.6, 51],
  [22, 112, 20.6, 123],
  [70, 124, 68.6, 135],
];

// a layer of rain, count scales the tile so drizzle looks thinner
function Rain({
  speed,
  opacity,
  size,
}: {
  speed: number;
  opacity: number;
  size: number;
}) {
  return (
    // the animation moves the pattern one tile down in a loop
    <svg
      aria-hidden
      className="rain absolute inset-0 h-full w-full"
      style={{
        opacity,
        ["--rain-speed" as string]: `${speed}s`,
        ["--tile" as string]: `${size * 1.6}px`,
      }}
    >
      <defs>
        {/* one tile of streaks, repeated everywhere */}
        <pattern
          id={`rain-${size}`}
          width={size}
          height={size * 1.6}
          patternUnits="userSpaceOnUse"
          viewBox="0 0 100 160"
        >
          {STREAKS.map(([x1, y1, x2, y2], i) => (
            <line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="#cfe0ff"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          ))}
        </pattern>
      </defs>
      {/* oversized so the slide never shows an edge */}
      <rect
        className="rain-slide"
        x="0"
        y={-size * 1.6}
        width="100%"
        height="200%"
        fill={`url(#rain-${size})`}
      />
    </svg>
  );
}

// a handful of drifting petals, fixed spots and delays
const PETALS = [8, 19, 33, 47, 58, 69, 81, 92];

// the layer
export default function WeatherLayer({
  sky,
  weather,
  still,
}: {
  sky: Sky;
  weather: Weather;
  still: boolean;
}) {
  // which effects this weather wants
  const rain =
    weather === "rain" || weather === "storm" || weather === "thunder";
  // drizzle is the thin version
  const drizzle = weather === "drizzle";
  // lightning only in thunder and storm
  const flash = weather === "thunder" || weather === "storm";
  return (
    // on the sky behind the map, never catches taps
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
    >
      {/* the hourly colour wash */}
      <div
        className="absolute inset-0"
        style={{ background: sky.tint, opacity: sky.alpha }}
      />
      {/* clouds and storms make everything a bit darker */}
      <div
        className="absolute inset-0 bg-slate-900 transition-opacity duration-1000"
        style={{ opacity: sky.shade }}
      />
      {/* fog is a pale haze that drifts slowly */}
      {sky.fog > 0.01 && (
        <div
          className={`${still ? "" : "fog-drift"} absolute -inset-x-1/4 inset-y-0 bg-gradient-to-b from-white/70 via-white/40 to-white/70`}
          style={{ opacity: sky.fog * 0.7 }}
        />
      )}
      {/* moving effects are skipped when the player asked for less motion */}
      {!still && rain && <Rain speed={0.32} opacity={0.4} size={70} />}
      {!still && rain && <Rain speed={0.46} opacity={0.25} size={110} />}
      {!still && drizzle && <Rain speed={0.65} opacity={0.2} size={110} />}
      {/* lightning flash */}
      {!still && flash && (
        <div className="lightning absolute inset-0 bg-white" />
      )}
      {/* warm dusty light for haze */}
      {weather === "haze" && (
        <div className="absolute inset-0 bg-amber-200/20" />
      )}
      {/* petals falling in spring */}
      {!still &&
        weather === "petals" &&
        PETALS.map((x, i) => (
          <span
            key={x}
            className="petal absolute -top-4 h-2.5 w-2 rounded-full bg-pink-300/80"
            style={{
              left: `${x}%`,
              animationDelay: `${i * 1.3}s`,
              animationDuration: `${7 + (i % 3) * 2}s`,
            }}
          />
        ))}
    </div>
  );
}
