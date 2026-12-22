// the shared wide window for practice, dashboard, gang and leaderboard

// words
import { useT } from "./i18n";

// what the window needs
type Props = {
  // the title in the top bar
  title: string;
  // closes the window
  onClose: () => void;
  // the content
  children: React.ReactNode;
};

// the window
export default function Page({ title, onClose, children }: Props) {
  // texts in the saved language
  const { t } = useT();
  return (
    // dark cover, a tap outside closes it
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-er-black/80 p-3"
      onClick={onClose}
    >
      {/* one fixed width for every page */}
      <div
        className="panel flex max-h-full w-full max-w-3xl flex-col rounded-xl p-5 text-ink"
        onClick={(e) => e.stopPropagation()}
      >
        {/* title and close stay put while the content scrolls */}
        <div className="flex items-center justify-between">
          <h2 className="font-title text-3xl font-bold tracking-wider">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="btn rounded-lg px-4 py-1 font-title text-sm font-semibold tracking-wider"
          >
            {t("close")}
          </button>
        </div>
        {/* the scrolling part */}
        <div className="mt-3 min-h-0 flex-1 overflow-y-auto pr-1">
          {children}
        </div>
      </div>
    </div>
  );
}
