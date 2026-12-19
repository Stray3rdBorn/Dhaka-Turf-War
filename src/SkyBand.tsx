// the strip of sky behind the title

// the computed sky look
import type { Sky } from "./sky";

// fixed star spots so they do not jump around between draws, x and y in percent, size in pixels
const STARS = [
  [6, 20, 2],
  [14, 60, 1.5],
  [22, 30, 2],
  [31, 70, 1.5],
  [39, 15, 2],
  [47, 55, 1.5],
  [55, 28, 2],
  [63, 65, 1.5],
  [71, 18, 2],
  [79, 50, 1.5],
  [86, 32, 2],
  [93, 62, 1.5],
  [97, 14, 2],
];

// the band
export default function SkyBand({ sky }: { sky: Sky }) {
  return (
    // sits behind everything and never catches taps
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 h-28 overflow-hidden"
    >
      {/* the gradient itself */}
      <div
        className="absolute inset-0"
        style={{ background: `linear-gradient(${sky.top}, ${sky.bottom})` }}
      />
      {/* stars fade in with the night amount */}
      {STARS.map(([x, y, s], i) => (
        <span
          key={i}
          className="absolute rounded-full bg-white"
          style={{
            left: `${x}%`,
            top: `${y}%`,
            width: s,
            height: s,
            opacity: sky.night,
          }}
        />
      ))}
      {/* the sun or the moon rides an arc across the band */}
      <span
        className="absolute rounded-full"
        style={{
          left: `${6 + sky.bodyX * 88}%`,
          top: `${70 - sky.bodyY * 55}%`,
          width: sky.sunUp ? 28 : 22,
          height: sky.sunUp ? 28 : 22,
          background: sky.sunUp ? "#fff3b0" : "#e8ecf5",
          boxShadow: sky.sunUp
            ? "0 0 24px 8px rgb(255 214 120 / 0.7)"
            : "0 0 16px 4px rgb(210 225 255 / 0.5)",
        }}
      />
      {/* dark fade at the bottom so the title stays readable in every light */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-black/30 to-black/75" />
    </div>
  );
}
