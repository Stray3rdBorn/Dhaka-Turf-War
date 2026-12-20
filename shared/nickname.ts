// the nickname rules, used by the browser for quick feedback and by the server as the real check

// names nobody may take
const RESERVED = ["admin", "moderator", "support", "dhaka turf war", "system"];

// gives back a cleaned name, or null when the name is not allowed
export function cleanNickname(raw: unknown): string | null {
  // must be text
  if (typeof raw !== "string") return null;
  // trim and squash repeated spaces
  const name = raw.trim().replace(/\s+/g, " ");
  // 3 to 16 letters of any language (English and Bangla included), digits, spaces or underscores
  if (!/^[\p{L}\p{M}\p{N}_ ]{3,16}$/u.test(name)) return null;
  // blocked names
  if (RESERVED.includes(name.toLowerCase())) return null;
  // fine
  return name;
}
