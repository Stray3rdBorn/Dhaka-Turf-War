// makes a share card image after a takeover or a held block

// area names and colours
import { AREA_LIST } from "../shared/mapGraph";
import { SHAPES } from "../shared/mapGeometry";
// the player shape
import type { Me } from "../shared/api";
// server helper
import { call } from "./api";

// what the button needs
type Props = {
  // took means the player's team took the block, held means the player defended it
  kind: "took" | "held";
  // the block id
  area: string;
};

// finds the display name for an id
const nameOf = (id: string) => AREA_LIST.find((a) => a.id === id)?.name ?? id;

// draws the card and returns it as a PNG file
async function drawCard(
  headline: string,
  sub: string,
  colour: string,
): Promise<Blob> {
  // the game fonts have to be ready before drawing on the canvas
  await Promise.all([
    document.fonts.load("700 72px Cinzel"),
    document.fonts.load("400 40px Inter"),
  ]);
  // a square card
  const c = document.createElement("canvas");
  c.width = 1080;
  c.height = 1080;
  const g = c.getContext("2d")!;
  // dark brown fill
  const bg = g.createLinearGradient(0, 0, 0, 1080);
  bg.addColorStop(0, "#27170d");
  bg.addColorStop(1, "#040200");
  g.fillStyle = bg;
  g.fillRect(0, 0, 1080, 1080);
  // the area's own map colour as a wide band
  g.fillStyle = colour;
  g.fillRect(0, 380, 1080, 36);
  // gold double frame
  g.strokeStyle = "#f9c043";
  g.lineWidth = 6;
  g.strokeRect(36, 36, 1008, 1008);
  g.strokeStyle = "#653815";
  g.lineWidth = 3;
  g.strokeRect(54, 54, 972, 972);
  // centred text
  g.textAlign = "center";
  g.fillStyle = "#bd6707";
  g.font = "700 48px Cinzel";
  g.fillText("DHAKA TURF WAR", 540, 170);
  g.fillStyle = "#f9c043";
  g.font = "700 84px Cinzel";
  // long lines are split on the middle space
  const words = headline.split(" ");
  const mid = Math.ceil(words.length / 2);
  g.fillText(words.slice(0, mid).join(" "), 540, 560);
  g.fillText(words.slice(mid).join(" "), 540, 670);
  g.fillStyle = "#bd6707";
  g.font = "400 44px Inter";
  g.fillText(sub, 540, 820);
  g.fillStyle = "#653815";
  g.font = "400 36px Inter";
  g.fillText(window.location.host, 540, 960);
  // out as a PNG
  return new Promise((resolve) => c.toBlob((b) => resolve(b!), "image/png"));
}

// the button
export default function ShareButton({ kind, area }: Props) {
  // builds the card and shares or downloads it
  const share = async () => {
    // the player's name and team go on the card
    const me = await call<Me>("/api/me");
    const headline =
      kind === "took"
        ? `${nameOf(me.team ?? area)} took ${nameOf(area)}`
        : `${nameOf(area)} held the line`;
    const colour =
      SHAPES.find((s) => s.id === (kind === "took" ? me.team : area))?.colour ??
      "#bd6707";
    const file = new File(
      [await drawCard(headline, me.nickname ?? "", colour)],
      "dhaka-turf-war.png",
      { type: "image/png" },
    );
    // the phone share sheet when it takes files
    if (navigator.canShare?.({ files: [file] })) {
      await navigator
        .share({
          files: [file],
          text: `${headline}. Come fight for Dhaka.`,
          url: window.location.origin,
        })
        .catch(() => {});
      return;
    }
    // otherwise the picture is downloaded
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = "dhaka-turf-war.png";
    link.click();
    URL.revokeObjectURL(link.href);
  };
  return (
    <button
      type="button"
      onClick={share}
      className="btn mt-3 ml-2 rounded-lg px-4 py-1 font-title text-sm font-semibold tracking-wider"
    >
      Share
    </button>
  );
}
