// small helper for talking to the server

// calls a server door, sends JSON when a body is given, returns the JSON answer or throws the server's error text
export async function call<T>(path: string, body?: unknown): Promise<T> {
  // GET when there is no body, POST with JSON when there is
  const response = await fetch(
    path,
    body === undefined
      ? undefined
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  // failures carry a short error text from the server
  if (!response.ok)
    throw new Error(
      ((await response.json().catch(() => ({}))) as { error?: string }).error ??
        "request failed",
    );
  // success
  return response.json() as Promise<T>;
}

// plain words for the short error codes the server sends
export function errText(code: string): string {
  // known codes
  const words: Record<string, string> = {
    "slow down": "Too many rounds too fast. Wait a minute.",
    claim: "Pick a name and a home area in the menu first.",
    nobullets: "No bullets left. One comes back every hour.",
    yours: "Your team already holds this block.",
    shielded: "This block just fell and is shielded.",
    cooldown: "You hit this block a moment ago. Try again later.",
    busy: "A duel is already waiting on this block.",
    locked: "You lost a duel on this block. It is closed to you for now.",
    ingang: "You are already in a gang.",
    full: "That gang is full.",
    closed: "That gang is invite only.",
    nogang: "That gang does not exist.",
    notleader: "Only the Grand Marshal can do that.",
    nomember: "That member is not in your gang.",
    area: "You can only join gangs of your home area.",
    taken: "That name is taken.",
    "bad name": "Use 3 to 16 letters, numbers, spaces or underscores.",
    notopen: "The home area can only change after a weekly reset.",
    same: "That is already your home area.",
    nodefend: "This duel cannot be defended any more.",
    "too late": "Too late, the duel was settled.",
    rejected: "That round could not be accepted.",
    "bad timing": "That round could not be accepted.",
  };
  // unknown codes get a general line
  return words[code] ?? "Something went wrong.";
}
