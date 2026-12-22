// the short tutorial shown once to a new player and reopened from the settings

// React tool
import { useState } from "react";
// the shared wide window
import Page from "./Page";
// words and keys
import { useT, type Key } from "./i18n";

// the four steps, a title key and a body key each
const STEPS: [Key, Key][] = [
  ["h1t", "h1b"],
  ["h2t", "h2b"],
  ["h3t", "h3b"],
  ["h4t", "h4b"],
];

// the window
export default function HowToPlay({ onClose }: { onClose: () => void }) {
  // texts in the saved language
  const { t } = useT();
  // the step on screen
  const [step, setStep] = useState(0);
  // the last step ends the tutorial
  const last = step === STEPS.length - 1;
  return (
    <Page title={t("howTitle")} onClose={onClose}>
      {/* the step */}
      <p className="text-xs text-er-amber">{t("stepOf", { n: step + 1 })}</p>
      <h3 className="mt-1 font-title text-2xl font-bold tracking-wider text-er-gold">
        {t(STEPS[step][0])}
      </h3>
      <p className="mt-2 text-base leading-relaxed">{t(STEPS[step][1])}</p>
      {/* the way forward */}
      <div className="mt-6 flex justify-between">
        <button
          type="button"
          disabled={step === 0}
          onClick={() => setStep(step - 1)}
          className="btn rounded-lg px-4 py-2 font-title text-sm font-semibold tracking-wider disabled:opacity-30"
        >
          {t("back")}
        </button>
        <button
          type="button"
          onClick={() => (last ? onClose() : setStep(step + 1))}
          className="btn rounded-lg px-5 py-2 font-title text-sm font-bold tracking-wider"
        >
          {last ? t("letsGo") : t("next")}
        </button>
      </div>
    </Page>
  );
}
