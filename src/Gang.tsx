// the gang page: join, create or run a gang

// React tools
import { useEffect, useState } from "react";
// words and names
import { useT } from "./i18n";
// ranks, member limit and shapes
import {
  GANG_MAX,
  LEADER,
  RANKS,
  type GangInfo,
  type GangLine,
} from "../shared/gang";
// server helpers
import { call, errText } from "./api";
// the shared wide window
import Page from "./Page";

// what the page needs
type Props = {
  // closes it
  onClose: () => void;
  // invite code from a link, if the player came through one
  invite: string | null;
};

// the page
export default function Gang({ onClose, invite }: Props) {
  // texts and names in the saved language
  const { t, area: nameOf, rank } = useT();
  // what the server says about the player's gang
  const [info, setInfo] = useState<GangInfo | null>(null);
  // what the invite link leads to
  const [target, setTarget] = useState<GangLine | null>(null);
  // problem or hint text
  const [note, setNote] = useState("");
  // the create form
  const [name, setName] = useState("");
  const [open, setOpen] = useState(true);
  // the invite code copied to the clipboard
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  // the typed invite code
  const [code, setCode] = useState("");

  // loads the gang once, and the invite preview when a code came with the link
  useEffect(() => {
    call<GangInfo>("/api/gang")
      .then(setInfo)
      .catch(() => setNote(t("claimFirst")));
    if (invite)
      call<GangLine>(`/api/gang?code=${invite}`)
        .then(setTarget)
        .catch(() => setTarget(null));
  }, [invite]);

  // sends one gang action and shows the new state or the reason it failed
  const act = (body: Record<string, unknown>) => {
    setNote("");
    call<GangInfo>("/api/gang", body)
      .then((i) => {
        setInfo(i);
        // the invite is used up once it worked
        if (body.action === "join")
          window.history.replaceState(null, "", window.location.pathname);
      })
      .catch((e: Error) => setNote(errText(e.message)));
  };

  // the gang the player is in
  const gang = info?.gang;

  return (
    <Page title={t("gang")} onClose={onClose}>
      {note && <p className="mb-2 text-sm text-er-amber">{note}</p>}
      {!info && !note && <p className="text-sm">{t("loading")}</p>}
      {/* no gang yet */}
      {info && !gang && (
        <div className="flex flex-col gap-4 text-sm">
          {/* the invite from a link */}
          {target && (
            <div className="rounded-lg border border-er-gold p-3">
              <p>
                {t("invited", {
                  g: target.name,
                  a: nameOf(target.area),
                  n: target.members,
                  max: GANG_MAX,
                })}
              </p>
              <button
                type="button"
                onClick={() => act({ action: "join", code: invite })}
                className="btn mt-2 rounded-lg px-4 py-1 font-title font-semibold tracking-wider"
              >
                {t("joinNamed", { g: target.name })}
              </button>
            </div>
          )}
          {/* open gangs of the home area */}
          <section>
            <h3 className="font-title text-sm font-bold tracking-[0.15em] text-er-gold uppercase">
              {t("openGangs")}
            </h3>
            <div className="mt-1 border-t border-er-brown pt-2">
              {info.open.length === 0 && (
                <p className="text-er-amber">{t("noneYet")}</p>
              )}
              {info.open.map((g) => (
                <p
                  key={g.id}
                  className="flex items-center justify-between gap-3 py-1"
                >
                  <span>
                    {g.name}{" "}
                    <span className="text-er-amber">
                      {g.members}/{GANG_MAX}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => act({ action: "join", gang: g.id })}
                    className="btn rounded-lg px-3 py-1 font-title text-xs font-semibold tracking-wider"
                  >
                    {t("join")}
                  </button>
                </p>
              ))}
            </div>
          </section>
          {/* an invite code typed by hand */}
          <section>
            <h3 className="font-title text-sm font-bold tracking-[0.15em] text-er-gold uppercase">
              {t("inviteCode")}
            </h3>
            <div className="mt-1 flex gap-2 border-t border-er-brown pt-2">
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                maxLength={10}
                placeholder={t("codePh")}
                className="w-full rounded-md border border-er-amber bg-er-black px-2 py-1 text-ink placeholder:text-er-amber"
              />
              <button
                type="button"
                onClick={() => act({ action: "join", code })}
                className="btn rounded-lg px-4 py-1 font-title font-semibold tracking-wider"
              >
                {t("join")}
              </button>
            </div>
          </section>
          {/* a new gang */}
          <section>
            <h3 className="font-title text-sm font-bold tracking-[0.15em] text-er-gold uppercase">
              {t("createGang")}
            </h3>
            <div className="mt-1 border-t border-er-brown pt-2">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={16}
                placeholder={t("gangName")}
                className="w-full rounded-md border border-er-amber bg-er-black px-2 py-1 text-ink placeholder:text-er-amber"
              />
              <div className="mt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOpen(true)}
                  className={`btn rounded-lg px-3 py-1 font-title text-xs font-semibold tracking-wider ${open ? "ring-2 ring-er-gold" : "opacity-60"}`}
                >
                  {t("open")}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className={`btn rounded-lg px-3 py-1 font-title text-xs font-semibold tracking-wider ${!open ? "ring-2 ring-er-gold" : "opacity-60"}`}
                >
                  {t("closed")}
                </button>
                <span className="text-xs text-er-amber">
                  {open ? t("openHint") : t("closedHint")}
                </span>
                <button
                  type="button"
                  onClick={() => act({ action: "create", name, open })}
                  className="btn ml-auto rounded-lg px-4 py-1 font-title font-semibold tracking-wider"
                >
                  {t("create")}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
      {/* inside a gang */}
      {gang && (
        <div className="text-sm">
          <p className="font-title text-2xl font-bold tracking-wider">
            {gang.name}
          </p>
          <p className="text-er-amber">
            {t("gangMeta", {
              a: nameOf(gang.area),
              o: t(gang.open ? "open" : "closed"),
              n: gang.members.length,
              max: GANG_MAX,
              r: rank(gang.rank),
            })}
          </p>
          {/* the leader's tools */}
          {gang.rank === LEADER && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => act({ action: "open", open: !gang.open })}
                className="btn rounded-lg px-3 py-1 font-title text-xs font-semibold tracking-wider"
              >
                {t(gang.open ? "makeClosed" : "makeOpen")}
              </button>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(
                    `${window.location.origin}/?gang=${gang.code}`,
                  );
                  setNote(t("linkCopied"));
                }}
                className="btn rounded-lg px-3 py-1 font-title text-xs font-semibold tracking-wider"
              >
                {t("copyLink")}
              </button>
              <button
                type="button"
                onClick={() => act({ action: "newcode" })}
                className="btn rounded-lg px-3 py-1 font-title text-xs font-semibold tracking-wider"
              >
                {t("newCode")}
              </button>
              <button
                type="button"
                onClick={() =>
                  window.confirm(t("confirmDisband")) &&
                  act({ action: "disband" })
                }
                className="btn rounded-lg px-3 py-1 font-title text-xs font-semibold tracking-wider"
              >
                {t("disband")}
              </button>
            </div>
          )}
          {gang.rank === LEADER && gang.code && (
            <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-er-amber">
              <span>{t("inviteCode")}:</span>
              <button
                type="button"
                onClick={async () => {
                  const inviteCode = gang.code;
                  if (!inviteCode) return;
                  try {
                    await navigator.clipboard.writeText(inviteCode);
                    setNote("");
                    setCopiedCode(inviteCode);
                  } catch {
                    setCopiedCode(null);
                    setNote(t("copyCodeFail"));
                  }
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded transition-colors hover:text-er-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-er-gold"
                aria-label={t("codeIs", { c: gang.code })}
              >
                {gang.code}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 16 16"
                  className={`h-4 w-4 ${copiedCode === gang.code ? "text-green-500" : ""}`}
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.5"
                >
                  {copiedCode === gang.code ? (
                    <path d="m3 8 3.2 3.2L13 4.5" />
                  ) : (
                    <>
                      <path d="M5 5h8v9H5z" />
                      <path d="M3 11H2V2h9v1" />
                    </>
                  )}
                </svg>
              </button>
            </p>
          )}
          {/* the members */}
          <div className="mt-3 border-t border-er-brown pt-2">
            {gang.members.map((m) => (
              <p
                key={m.nickname}
                className="flex flex-wrap items-center justify-between gap-2 py-1"
              >
                <span>
                  {m.nickname}{" "}
                  <span className="text-er-amber">{rank(m.rank)}</span>
                </span>
                {/* the leader can change ranks and kick everyone else, the leader's own line has no controls */}
                {gang.rank === LEADER && m.rank !== LEADER && (
                  <span className="flex gap-2">
                    <select
                      value={m.rank}
                      onChange={(e) =>
                        act({
                          action: "rank",
                          nickname: m.nickname,
                          rank: Number(e.target.value),
                        })
                      }
                      className="rounded-md border border-er-amber bg-er-black px-1 py-0.5 text-ink"
                    >
                      {RANKS.map((r, i) => (
                        <option key={r} value={i}>
                          {rank(i)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        act({ action: "kick", nickname: m.nickname })
                      }
                      className="btn rounded-lg px-3 py-0.5 font-title text-xs font-semibold tracking-wider"
                    >
                      {t("kick")}
                    </button>
                  </span>
                )}
              </p>
            ))}
          </div>
          <button
            type="button"
            onClick={() =>
              window.confirm(t("confirmLeave")) && act({ action: "leave" })
            }
            className="btn mt-4 rounded-lg px-4 py-1 font-title font-semibold tracking-wider"
          >
            {t("leave")}
          </button>
        </div>
      )}
    </Page>
  );
}
