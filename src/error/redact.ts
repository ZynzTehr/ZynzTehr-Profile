// Control and format characters (bidi overrides, zero-width joiners, soft hyphens, tag characters) plus line and
// paragraph separators: invisible text must never sneak a name or a reordering past the readout.
const INVISIBLE = /[\p{Cc}\p{Cf}\u2028\u2029]/gu;
// Hero-Only Name Rule: the personal name may appear only in the home hero, even when a visitor types it.
const PERSONAL_NAME = /jorge|bucio/gi;
const MAX_CHARS = 120;

/** Turns a requested pathname into text that is safe to print on the waybill (caller writes it via textContent). */
export function redactAddress(rawPath: string): string {
  let text = rawPath;
  try {
    text = decodeURI(rawPath);
  } catch {
    // Malformed escape sequences: keep the raw string.
  }
  text = text.replace(INVISIBLE, "").replace(PERSONAL_NAME, (match) => "·".repeat(match.length));

  const chars = Array.from(text);
  if (chars.length > MAX_CHARS) {
    text = `${chars.slice(0, 70).join("")}…${chars.slice(-40).join("")}`;
  }
  return text || "/";
}
