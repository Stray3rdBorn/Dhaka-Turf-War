// the main screen

// React tools for remembering things, running code on load and holding a page element
import { useEffect, useRef, useState } from "react";
// the live map data shape
import type { MapState } from "../shared/mapState";
// the pieces of the screen
import TurfMap from "./TurfMap";
import BlockCard from "./BlockCard";
import RaidBanner from "./RaidBanner";
import Dashboard from "./Dashboard";
import Gang from "./Gang";
import Leaderboard from "./Leaderboard";
import Settings, { GearButton } from "./SettingsPanel";
import HowToPlay from "./HowToPlay";
import { useT } from "./i18n";
import { getSettings, setSettings } from "./settings";
import { setAmbience, setMusic } from "./audio";
// menu and game screens
import MainMenu from "./MainMenu";
import PlayMenu from "./PlayMenu";
import FightGame from "./FightGame";
import ReplayView from "./ReplayView";
import SoloGame from "./SoloGame";
// player data shape and server helpers
import type { ChallengeRequest, FightRequest, Me } from "../shared/api";
import { call } from "./api";
import { BULLET_MAX, isWar } from "../shared/rules";

// sky pieces
import SkyBand from "./SkyBand";
import WeatherLayer from "./WeatherLayer";
import { skyFor } from "./sky";
import { useSky } from "./useSky";

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;
const WEEK_ANNOUNCEMENT_KEY = "dtw-week-announcement";

// the whole screen
export default function App() {
  // map from the server, empty until it arrives
  const [state, setState] = useState<MapState | null>(null);
  // true when the server cannot be reached
  const [failed, setFailed] = useState(false);
  // id of the tapped area
  const [selected, setSelected] = useState<string | null>(null);
  // the player, null until the server answers
  const [me, setMe] = useState<Me | null>(null);
  // which screen is showing
  const [screen, setScreen] = useState<"menu" | "map">("menu");
  // the practice list
  const [practice, setPractice] = useState(false);
  // whether the map's feed panel is open
  const [feedOpen, setFeedOpen] = useState(false);
  // the weekly reset announcement, dismissed per reset
  const [weekAnnouncement, setWeekAnnouncement] = useState<number | null>(null);
  const [dismissedWeek, setDismissedWeek] = useState<number | null>(() => {
    try {
      const saved = Number(localStorage.getItem(WEEK_ANNOUNCEMENT_KEY));
      return Number.isFinite(saved) && saved > 0 ? saved : null;
    } catch {
      return null;
    }
  });
  // the dashboard window
  const [dashboard, setDashboard] = useState(false);
  // the gang page and the leaderboard page
  const [gangPage, setGangPage] = useState(false);
  const [board, setBoard] = useState(false);
  // invite code from a link like /?gang=CODE, the gang page opens on it
  const [invite, setInvite] = useState<string | null>(() => {
    const code = new URLSearchParams(window.location.search).get("gang");
    return code && /^[A-Z0-9]{10}$/.test(code) ? code : null;
  });
  // the settings window and the tutorial, the tutorial opens by itself for a new player
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [help, setHelp] = useState(() => !getSettings().seenHelp);
  // texts in the saved language
  const { t, feed, lang } = useT();
  // the running round, null when none
  const [game, setGame] = useState<ChallengeRequest | null>(null);
  // the running live fight, null when none
  const [fight, setFight] = useState<FightRequest | null>(null);
  // a replay link like /?r=ID opens the replay page
  const [replayId, setReplayId] = useState<string | null>(() => {
    const id = new URLSearchParams(window.location.search).get("r");
    return id && /^[a-z0-9]{8}$/.test(id) ? id : null;
  });
  // the current time, ticks every 30 seconds for the bullet timer
  const [now, setNow] = useState(Date.now());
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

  // loads the map, a failure only shows the retry message when no map has ever loaded
  const loadMap = () =>
    call<MapState>("/api/map")
      .then((m) => {
        setState(m);
        setFailed(false);
      })
      .catch(() =>
        setState((old) => {
          if (!old) setFailed(true);
          return old;
        }),
      );
  // loads who the player is, this also gives a new guest their cookie
  const loadMe = () =>
    call<Me>("/api/me")
      .then(setMe)
      .catch(() => {});

  // first load, then the map refreshes every 15 seconds and the clock ticks every 30
  useEffect(() => {
    loadMap();
    loadMe();
    const map = setInterval(loadMap, 15_000);
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      clearInterval(map);
      clearInterval(tick);
    };
  }, []);

  useEffect(() => {
    const announcement = state?.feed.find((line) => line.text === "week");
    if (announcement && announcement.at !== dismissedWeek)
      setWeekAnnouncement(announcement.at);
  }, [state, dismissedWeek]);

  const dismissWeekAnnouncement = () => {
    if (weekAnnouncement === null) return;
    setDismissedWeek(weekAnnouncement);
    setWeekAnnouncement(null);
    try {
      localStorage.setItem(WEEK_ANNOUNCEMENT_KEY, String(weekAnnouncement));
    } catch {
      // the announcement stays dismissed until this page is closed
    }
  };

  // a bullet timer that ran out means a fresh look at the player
  useEffect(() => {
    if (me?.nextBullet && me.nextBullet <= now) loadMe();
  }, [now]);

  // closing a round refreshes the map and the player so the paint moves
  const closeGame = () => {
    setGame(null);
    setFight(null);
    loadMap();
    loadMe();
  };

  // once the map is on screen, start scrolled to the horizontal middle
  useEffect(() => {
    // the box exists only after the first draw
    const box = scroller.current;
    // nothing to do until the map has loaded
    if (!box || !state || screen !== "map") return;
    // move to the middle of the extra width
    box.scrollLeft = (box.scrollWidth - box.clientWidth) / 2;
  }, [state === null, screen]);

  // the language sets the page language for fonts and spacing
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = t("title");
  }, [lang]);
  // the music follows the screen: menu, map, duel
  useEffect(() => {
    setMusic(fight ? "duel" : screen === "menu" ? "menu" : "map");
  }, [screen, !!fight]);
  // the weather sound follows the sky: rain, drizzle, wind or crickets at night
  useEffect(() => {
    const w = server.weather;
    const night = hour >= 20 || hour < 5;
    setAmbience(
      w === "rain" || w === "storm" || w === "thunder"
        ? "rain"
        : w === "drizzle"
          ? "drizzle"
          : w === "fog" || w === "haze" || w === "clouds"
            ? "wind"
            : night
              ? "crickets"
              : null,
    );
  }, [server.weather, Math.floor(hour)]);
  // the first duel waiting on a block this player's team holds, only useful with a bullet in hand
  const raid =
    me?.team && (me.bullets ?? 0) > 0
      ? state?.duels.find(
          (d) => d.expires > now && state.blocks[d.area]?.owner === me.team,
        )
      : undefined;
  // minutes until the next bullet
  const nextIn = me?.nextBullet
    ? Math.max(1, Math.ceil((me.nextBullet - now) / 60_000))
    : 0;

  return (
    <main className="relative flex h-dvh flex-col bg-er-black font-body text-ink">
      {/* the sky fills the whole page behind everything, it shows left and right of the map */}
      <SkyBand sky={sky} />
      {/* weather effects sit on the sky, behind the map and the bars */}
      <WeatherLayer sky={sky} weather={server.weather} still={still} />
      {/* the gear on the menu sits in the top corner */}
      {screen === "menu" && (
        <GearButton
          className="absolute right-3 top-3 z-20"
          onClick={() => setSettingsOpen(true)}
        />
      )}
      {screen === "menu" ? (
        // the menu holds every button of the game
        <MainMenu
          me={me}
          onMe={setMe}
          onPlay={() => setScreen("map")}
          onDashboard={() => setDashboard(true)}
          onGang={() => setGangPage(true)}
          onLeaderboard={() => setBoard(true)}
          onPractice={() => setPractice(true)}
        />
      ) : (
        <>
          {/* title bar */}
          <header className="relative z-10 border-b border-er-amber bg-er-black px-4 py-2 shadow-[0_2px_0_0_#653815]">
            <div className="flex items-center justify-between gap-3">
              <h1 className="font-title whitespace-nowrap text-xl font-bold tracking-[0.1em] uppercase">
                {t("title")}
              </h1>
              {/* bullets and the way back to the menu */}
              <div className="flex items-center gap-2">
                {/* shown only while the evening war hours run */}
                {isWar(now) && (
                  <span className="rounded border border-er-gold px-2 py-0.5 font-title text-xs font-bold tracking-wider text-er-gold">
                    {t("war")}
                  </span>
                )}
                <p className="text-right text-xs" title={t("bulletTip")}>
                  <span className="text-lg leading-none tracking-wider">
                    {"●".repeat(me?.bullets ?? 0)}
                    <span className="text-er-brown">
                      {"●".repeat(BULLET_MAX - (me?.bullets ?? 0))}
                    </span>
                  </span>
                  {nextIn > 0 && (
                    <span className="block text-[11px] text-er-amber">
                      {t("nextIn", { n: nextIn })}
                    </span>
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelected(null);
                    setScreen("menu");
                  }}
                  className="btn rounded-lg px-3 py-2 font-title text-sm font-bold tracking-wider"
                >
                  {t("menu")}
                </button>
                <GearButton onClick={() => setSettingsOpen(true)} />
              </div>
            </div>
          </header>
          {/* map and feed sit beside each other like a video and chat */}
          <div className="relative z-10 flex min-h-0 flex-1">
            <div className="relative min-w-0 flex-1">
              <div
                ref={scroller}
                className="h-full overflow-auto [touch-action:pan-x_pan-y]"
              >
                {failed && (
                  <p className="panel m-8 rounded-xl p-4 text-center">
                    {t("mapFail")}
                  </p>
                )}
                {!failed && !state && (
                  <p className="mt-8 text-center">{t("loadingStreets")}</p>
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
                aria-label={t("zoomGroup")}
                className="panel absolute right-5 top-2 z-10 flex items-center gap-1 rounded-xl p-1 text-ink"
              >
                <button
                  type="button"
                  aria-label={t("zoomOut")}
                  title={t("zoomOut")}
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
                  aria-label={t("zoomIn")}
                  title={t("zoomIn")}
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
                  {t("zoomReset")}
                </button>
                <button
                  type="button"
                  aria-label={feedOpen ? t("feedHide") : t("feedShow")}
                  aria-expanded={feedOpen}
                  onClick={() => setFeedOpen((open) => !open)}
                  className="btn h-10 rounded-lg px-2 text-xs font-semibold"
                >
                  {feedOpen ? t("feedHide") : t("feedShow")}
                </button>
              </div>
            </div>
            {feedOpen && (
              <aside
                aria-label={t("feedTitle")}
                className="panel flex w-72 max-w-[42vw] shrink-0 flex-col border-l border-er-brown text-ink"
              >
                <div className="flex items-center justify-between border-b border-er-brown px-3 py-2">
                  <h2 className="font-title text-sm font-bold tracking-wider">
                    {t("feedTitle")}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setFeedOpen(false)}
                    className="btn rounded-lg px-2 py-1 text-xs font-semibold"
                  >
                    {t("close")}
                  </button>
                </div>
                <ol className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3 text-sm">
                  {state?.feed.map((line, index) => (
                    <li
                      key={`${line.at}-${index}`}
                      className="border-b border-er-brown/60 pb-2"
                    >
                      {feed(line.text)}
                    </li>
                  ))}
                  {state && state.feed.length === 0 && (
                    <li className="text-er-amber">{t("feedEmpty")}</li>
                  )}
                </ol>
              </aside>
            )}
          </div>
        </>
      )}
      {/* credit lines the data licences ask for, plus an honest note about four outlines */}
      <footer className="relative z-10 border-t border-er-amber bg-er-black px-4 py-1 text-[11px] leading-tight text-er-amber shadow-[0_-2px_0_0_#653815]">
        Boundaries: geoBoundaries (CC BY 4.0). Roads: OpenStreetMap contributors
        (ODbL). Banani, Banasree, Malibagh and Bashundhara outlines are
        approximate.
      </footer>
      {/* the player dashboard */}
      {settingsOpen && !game && !fight && (
        <Settings
          onClose={() => setSettingsOpen(false)}
          onHelp={() => {
            setSettingsOpen(false);
            setHelp(true);
          }}
        />
      )}
      {help && !game && !fight && (
        <HowToPlay
          onClose={() => {
            setHelp(false);
            setSettings({ seenHelp: true });
          }}
        />
      )}
      {dashboard && !game && !fight && !fight && (
        <Dashboard me={me} onMe={setMe} onClose={() => setDashboard(false)} />
      )}
      {/* the gang page, also opened by an invite link */}
      {(gangPage || invite) && !game && !fight && (
        <Gang
          invite={invite}
          onClose={() => {
            setGangPage(false);
            setInvite(null);
          }}
        />
      )}
      {/* the weekly leaderboards */}
      {board && !game && <Leaderboard onClose={() => setBoard(false)} />}
      {/* the practice list */}
      {practice && !game && !fight && (
        <PlayMenu
          onPlay={(kind) => setGame({ kind })}
          onArena={() => {
            setPractice(false);
            setFight({ mode: "arena" });
          }}
          onClose={() => setPractice(false)}
        />
      )}
      {/* the card for the tapped block */}
      {screen === "map" && state && selected && !game && !fight && (
        <BlockCard
          id={selected}
          state={state}
          me={me}
          war={isWar(now)}
          onClose={() => setSelected(null)}
          onAttack={(kind) => setGame({ kind, block: selected })}
          onRaid={() => setFight({ mode: "raid", block: selected })}
          onDefend={(fightId) => setFight({ mode: "defend", fight: fightId })}
        />
      )}
      {/* the raid alert shows on the menu and the map */}
      {raid && !game && !fight && (
        <RaidBanner
          duel={raid}
          now={now}
          onDefend={() => setFight({ mode: "defend", fight: raid.id })}
        />
      )}
      {/* the running round sits on top of everything */}
      {fight && <FightGame req={fight} onClose={closeGame} />}
      {replayId && !fight && (
        <ReplayView
          id={replayId}
          onClose={() => {
            setReplayId(null);
            window.history.replaceState(null, "", "/");
          }}
        />
      )}
      {game && (
        <SoloGame
          req={game}
          onClose={closeGame}
          onDone={() => {}}
          home={me?.home ?? null}
        />
      )}
      {screen === "map" &&
        weekAnnouncement !== null &&
        !game &&
        !fight &&
        !replayId && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="week-announcement-title"
            className="fixed inset-0 z-[60] grid place-items-center bg-black/70 p-4"
          >
            <div className="panel w-full max-w-md rounded-xl p-5 text-center">
              <h2
                id="week-announcement-title"
                className="font-title text-xl font-bold tracking-wider"
              >
                {t("weekAnnouncementTitle")}
              </h2>
              <p className="mt-3">{feed("week")}</p>
              <button
                type="button"
                onClick={dismissWeekAnnouncement}
                className="btn mt-4 rounded-lg px-4 py-2 font-title text-sm font-semibold tracking-wider"
              >
                {t("close")}
              </button>
            </div>
          </div>
        )}
    </main>
  );
}
