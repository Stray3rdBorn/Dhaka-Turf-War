// the settings window and the gear button that opens it

// the shared wide window
import Page from "./Page";
// words
import { useT } from "./i18n";
// saved settings
import { setSettings, useSettings } from "./settings";

// the small gear button, it sits in a corner of the menu and in the map header
export function GearButton({
  onClick,
  className = "",
}: {
  onClick: () => void;
  className?: string;
}) {
  const { t } = useT();
  return (
    <button
      type="button"
      aria-label={t("settings")}
      title={t("settings")}
      onClick={onClick}
      className={`btn grid size-11 place-items-center rounded-lg ${className}`}
    >
      {/* a plain gear drawn with two shapes */}
      <svg
        viewBox="0 0 24 24"
        className="size-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <circle cx="12" cy="12" r="3.2" />
        <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" />
      </svg>
    </button>
  );
}

// one slider line
function Slider({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="mt-3 flex items-center justify-between gap-4 text-sm">
      <span className="w-28 text-er-amber">{label}</span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-er-amber"
      />
      <span className="w-10 text-right">{Math.round(value * 100)}</span>
    </label>
  );
}

// one on or off line
function Toggle({
  label,
  on,
  onChange,
}: {
  label: string;
  on: boolean;
  onChange: (v: boolean) => void;
}) {
  const { t } = useT();
  return (
    <p className="mt-3 flex items-center justify-between gap-4 text-sm">
      <span className="text-er-amber">{label}</span>
      <button
        type="button"
        onClick={() => onChange(!on)}
        className={`btn rounded-lg px-4 py-1 font-title text-xs font-semibold tracking-wider ${on ? "ring-2 ring-er-gold" : "opacity-60"}`}
      >
        {on ? t("on") : t("off")}
      </button>
    </p>
  );
}

// the window
export default function Settings({
  onClose,
  onHelp,
}: {
  onClose: () => void;
  onHelp: () => void;
}) {
  // texts and the saved values
  const { t } = useT();
  const s = useSettings();
  return (
    <Page title={t("settings")} onClose={onClose}>
      <Slider
        label={t("music")}
        value={s.music}
        onChange={(v) => setSettings({ music: v })}
      />
      <Slider
        label={t("effects")}
        value={s.sfx}
        onChange={(v) => setSettings({ sfx: v })}
      />
      <Toggle
        label={t("muteAll")}
        on={s.muted}
        onChange={(v) => setSettings({ muted: v })}
      />
      <Toggle
        label={t("vibration")}
        on={s.vibrate}
        onChange={(v) => setSettings({ vibrate: v })}
      />
      {/* language */}
      <p className="mt-3 flex items-center justify-between gap-4 text-sm">
        <span className="text-er-amber">{t("language")}</span>
        <span className="flex gap-2">
          <button
            type="button"
            onClick={() => setSettings({ lang: "en" })}
            className={`btn rounded-lg px-4 py-1 font-title text-xs font-semibold tracking-wider ${s.lang === "en" ? "ring-2 ring-er-gold" : "opacity-60"}`}
          >
            English
          </button>
          <button
            type="button"
            onClick={() => setSettings({ lang: "bn" })}
            className={`btn rounded-lg px-4 py-1 font-title text-xs font-semibold tracking-wider ${s.lang === "bn" ? "ring-2 ring-er-gold" : "opacity-60"}`}
          >
            বাংলা
          </button>
        </span>
      </p>
      <button
        type="button"
        onClick={onHelp}
        className="btn mt-5 rounded-lg px-5 py-2 font-title text-sm font-bold tracking-wider"
      >
        {t("howTo")}
      </button>
    </Page>
  );
}
