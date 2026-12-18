import "../styles/index.css";
import { redactAddress } from "./redact";
import { DEPARTURE_MS, arrivalInProgress, settleSheet } from "./settle";

// The page is complete without this script; it only adds the URL readout, the departure and optional polish.
const root = document.documentElement;
const sheet = document.querySelector<HTMLElement>(".yard-sheet");
const go = document.querySelector<HTMLAnchorElement>(".yard-go");
const address = document.querySelector<HTMLElement>("[data-yard-address]");

const matches = (query: string) => typeof window.matchMedia === "function" && window.matchMedia(query).matches;
const reducedMotion = () => matches("(prefers-reduced-motion: reduce)");

// A direct visit to /404.html keeps the drawn default ("Not on this yard") rather than echoing the page's own name.
if (address && !/^\/404(\.html)?$/.test(window.location.pathname)) {
  address.textContent = redactAddress(window.location.pathname);
}

if (sheet && go) {
  const throwSwitch = () => sheet.setAttribute("data-thrown", "");
  const release = () => {
    if (!sheet.hasAttribute("data-leaving")) sheet.removeAttribute("data-thrown");
  };

  // Browsers without :has() get the same throw from pointer and focus events.
  if (!CSS.supports?.("selector(:has(*))")) {
    go.addEventListener("pointerenter", throwSwitch);
    go.addEventListener("pointerleave", release);
    go.addEventListener("focus", throwSwitch);
    go.addEventListener("blur", release);
  }

  // Holding Enter auto-repeats clicks; only the first one should start the departure.
  go.addEventListener("keydown", (event) => {
    if (event.repeat && event.key === "Enter") event.preventDefault();
  });

  const restore = () => settleSheet(sheet);

  go.addEventListener("click", (event) => {
    const modified = event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
    // A second activation, a modified click, reduced motion or a car still running in navigates at once.
    if (modified || reducedMotion() || sheet.hasAttribute("data-leaving") || arrivalInProgress(sheet)) return;
    event.preventDefault();

    // Mouse, keyboard and touch share one departure: the switch throws as the car pulls out, so it is lined by
    // the time the car turns onto the main.
    const href = go.href;
    sheet.setAttribute("data-leaving", "");
    throwSwitch();
    sheet.setAttribute("data-depart", "");
    window.setTimeout(() => window.location.assign(href), DEPARTURE_MS);
    // If the navigation stalls or is cancelled, bring the sheet back. The timer dies with the page otherwise.
    window.setTimeout(restore, DEPARTURE_MS + 4000);
  });

  window.addEventListener("pageshow", (event) => {
    if (event.persisted) restore();
  });
}

// Pointer polish: the sheet's shadow and the waybill lean a little toward the pointer.
if (sheet && matches("(pointer: fine)") && !reducedMotion()) {
  let frame = 0;
  let px = 0;
  let py = 0;
  let lastX = 0;
  let lastY = 0;
  window.addEventListener(
    "pointermove",
    (event) => {
      px = (event.clientX / window.innerWidth) * 2 - 1;
      py = (event.clientY / window.innerHeight) * 2 - 1;
      if (frame || (Math.abs(px - lastX) < 0.02 && Math.abs(py - lastY) < 0.02)) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        lastX = px;
        lastY = py;
        sheet.style.setProperty("--px", px.toFixed(3));
        sheet.style.setProperty("--py", py.toFixed(3));
      });
    },
    { passive: true },
  );
}

// RICH: the hero's raking olive-branch window light and pressed-rail relief as an additive WebGL multiply layer.
// It loads after the page has settled, only where it can run well, and never blocks the drawn page.
// Local and Vercel preview hosts accept software GL so headless browsers can exercise the layer in tests.
const LOCAL_OR_PREVIEW_HOST = /^(localhost|127\.0\.0\.1)$|\.vercel\.app$/;

function richAllowed(): boolean {
  if (!matches("(min-width: 900px) and (pointer: fine)")) return false;
  // Forced colours flatten the page to system colours, where a light layer would only add noise.
  if (matches("(forced-colors: active)")) return false;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType ?? "")) return false;
  if ((navigator.hardwareConcurrency ?? 8) <= 2) return false;
  // Probe before downloading the three.js chunk, so a device that cannot run the layer never fetches it.
  const probe = document.createElement("canvas");
  const gl = probe.getContext("webgl2", { failIfMajorPerformanceCaveat: !LOCAL_OR_PREVIEW_HOST.test(window.location.hostname) });
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  return Boolean(gl);
}

if (sheet) {
  const start = () => {
    if (!richAllowed()) {
      root.setAttribute("data-rich", "off");
      return;
    }
    root.setAttribute("data-rich", "loading");
    import("./rich")
      .then(({ initRichLayer }) => initRichLayer(sheet))
      .catch(() => root.setAttribute("data-rich", "off"));
  };
  const whenIdle = () => {
    // Safari has no requestIdleCallback.
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(start, { timeout: 2000 });
    else window.setTimeout(start, 200);
  };
  if (document.readyState === "complete") whenIdle();
  else window.addEventListener("load", whenIdle, { once: true });
}
