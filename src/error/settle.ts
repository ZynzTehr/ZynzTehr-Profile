/**
 * The departure, from the click to navigation: the car pulls out, swings back through the turnout, waits clear of
 * SW-1 and runs out on the main (900 ms) while the sheet is drawn off behind it (600 to 960 ms).
 */
export const DEPARTURE_MS = 980;

/**
 * True while a car is still running in. A departure then would first snap the half-drawn plan into place, so the
 * caller navigates at once instead.
 */
export function arrivalInProgress(sheet: HTMLElement): boolean {
  if (typeof sheet.getAnimations !== "function") return false;
  return Array.from(sheet.querySelectorAll(".ya-car")).some((car) =>
    car
      .getAnimations()
      .some(
        (animation) =>
          "animationName" in animation &&
          /^yard-car-(?:hold-)?in/.test((animation as CSSAnimation).animationName) &&
          animation.playState === "running",
      ),
  );
}

/**
 * Puts a yard sheet back to its drawn, settled state after a departure that never left: a back/forward cache
 * restore, or a navigation that stalled or was cancelled.
 */
export function settleSheet(sheet: HTMLElement): void {
  sheet.removeAttribute("data-depart");
  sheet.removeAttribute("data-leaving");
  sheet.removeAttribute("data-thrown");
  // Dropping the departure hands each element its arrival animation again; finish them so nothing replays.
  if (typeof sheet.getAnimations !== "function") return;
  for (const animation of sheet.getAnimations({ subtree: true })) {
    try {
      animation.finish();
    } catch {
      // An endless animation cannot finish; the sheet has none, so this only guards future additions.
    }
  }
}
