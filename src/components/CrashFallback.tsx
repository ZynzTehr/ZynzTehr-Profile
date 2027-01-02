import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { PORTFOLIO_URL } from "../data/profileContent";
import { resumeFor } from "../data/resumes";
import legendMarkup from "../error/yard-legend.html?raw";
import planMarkup from "../error/yard-plan.html?raw";
import wideArt from "../error/yard-plan.svg?raw";
import { DEPARTURE_MS, arrivalInProgress, settleSheet } from "../error/settle";
import tallArt from "../error/yard-tall.svg?raw";

// The 404 page's drawing in its "hold" state: static build-time markup plus a four-digit order number and the address
// of this version of the site from our own list, so nothing in it comes from user input.
const holdFigure = (order: string, home: string) =>
  planMarkup
    .replace("<!--yard:wide-->", () => wideArt)
    .replace("<!--yard:tall-->", () => tallArt)
    .replaceAll("__STATE__", "hold")
    .replaceAll("__CAR__", order)
    .replaceAll("__ORDER__", `No. ${order}`)
    .replaceAll('href="/#', `href="${home}#`);

// A dispatcher numbers a hold order by the clock: the local time the page stopped, as HHMM.
const orderNumber = (now: Date) =>
  `${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}`;

const matches = (query: string) => {
  try {
    return window.matchMedia(query).matches;
  } catch {
    return false;
  }
};

/**
 * Replaces the folio when it throws while rendering. It imports nothing that could have caused the crash:
 * no GSAP, Lenis, Three.js or Motion, only markup and the stylesheet that is already loaded.
 */
export function CrashFallback() {
  const sheetRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { home } = resumeFor(window.location.pathname);
  const [figure] = useState(() => holdFigure(orderNumber(new Date()), home));

  useEffect(() => {
    // Undo what the failed page may have left behind: scroll locks, smooth scrolling, pins, open dialogs.
    const cleanups = [
      () =>
        document.documentElement.classList.remove("page-scroll-locked", "lenis", "lenis-smooth", "lenis-stopped", "lenis-scrolling"),
      () => {
        document.documentElement.style.overflow = "";
        document.body.style.overflow = "";
      },
      () => {
        window.lenis?.destroy();
        window.lenis = null;
      },
      () => window.ScrollTrigger?.killAll(),
      () => document.querySelectorAll<HTMLDialogElement>("dialog[open]").forEach((dialog) => dialog.close()),
      () => window.scrollTo(0, 0),
    ];
    for (const cleanup of cleanups) {
      try {
        cleanup();
      } catch {
        // Best effort: the fallback renders whatever state the page is in.
      }
    }
    document.title = "Signals at stop | Jorge Bucio";
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  // Throw the switch so the block lifts and the car leaves on the main line, then reload.
  const reload = () => {
    const sheet = sheetRef.current;
    if (
      !sheet ||
      matches("(prefers-reduced-motion: reduce)") ||
      sheet.hasAttribute("data-depart") ||
      arrivalInProgress(sheet)
    ) {
      window.location.reload();
      return;
    }
    sheet.setAttribute("data-thrown", "");
    sheet.setAttribute("data-depart", "");
    window.setTimeout(() => window.location.reload(), DEPARTURE_MS);
    // If the reload stalls or is cancelled, bring the sheet back. The timer dies with the page otherwise.
    window.setTimeout(() => settleSheet(sheet), DEPARTURE_MS + 4000);
  };

  // Holding Enter auto-repeats clicks; a repeat would cut the departure short as a "second activation".
  const ignoreRepeat = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.repeat && event.key === "Enter") event.preventDefault();
  };

  // A chapter link on this same page would only change the hash of an app that is no longer mounted: reload into it.
  const followChapter = (event: MouseEvent<HTMLDivElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[href*="#"]');
    if (!link || link.target === "_blank") return;
    const url = new URL(link.href);
    if (url.origin !== window.location.origin || url.pathname !== window.location.pathname) return;
    event.preventDefault();
    window.history.replaceState(null, "", `${url.pathname}${url.hash}`);
    window.location.reload();
  };

  return (
    // Inline colours keep the notice legible even if the stylesheet itself failed to load.
    <div
      className="yard-page yard-crash material-travertine antialiased"
      style={{ backgroundColor: "#ddd2c0", color: "#211813" }}
      onClick={followChapter}
    >
      <header className="yard-bar">
        <div className="yard-bar__inner">
          <div className="yard-bar__left">
            <a className="yard-bar__home editorial-link-line" href={home}>
              <span className="yard-bar__long">Menifee, Southern California</span>
              <span className="yard-bar__short">Menifee</span>
            </a>
            <span className="yard-bar__status">Hold order</span>
          </div>
          <nav className="yard-bar__nav" aria-label="Site">
            <a className="editorial-link-line" href={PORTFOLIO_URL} target="_blank" rel="noopener noreferrer">
              Portfolio<span aria-hidden="true">&nbsp;↗</span>
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
            <a className="editorial-link-line" href={`${home}#connect`}>
              Connect
            </a>
          </nav>
        </div>
      </header>
      <div ref={sheetRef} className="yard-sheet surface-cotton-rag">
        <main className="yard-main">
          <div className="yard-notes">
            <p className="yard-eyebrow">Error · Yard on hold</p>
            <h1 ref={headingRef} tabIndex={-1} className="chapter-display-heading yard-h1">
              <span className="yard-line">
                <span className="yard-line__in">All signals</span>
              </span>{" "}
              <span className="yard-line">
                <span className="yard-line__in">
                  <em className="font-editorial-italic yard-accent">at stop.</em>
                </span>
              </span>
            </h1>
            <p className="yard-lead">
              Part of this page failed to load, so the yard is holding traffic. A reload usually clears the line, and
              the Live Portfolio runs on a separate track.
            </p>
            <div className="yard-actions">
              <button type="button" className="yard-go editorial-btn-sheen" onClick={reload} onKeyDown={ignoreRepeat}>
                Reload the page
              </button>
              <a className="yard-alt editorial-btn-sheen" href={PORTFOLIO_URL} target="_blank" rel="noopener noreferrer">
                Open Live Portfolio
                <span className="yard-arrow" aria-hidden="true">
                  ↗
                </span>
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </div>
            <p className="yard-hint">
              <span className="yard-pair">
                <span className="yard-pair__a">Hover or focus Reload the page to clear the signal.</span>
                <span className="yard-pair__b">Block lifted. Press to reload.</span>
              </span>
            </p>
            <div className="yard-slot" dangerouslySetInnerHTML={{ __html: legendMarkup }} />
          </div>
          <div className="yard-slot" dangerouslySetInnerHTML={{ __html: figure }} />
        </main>
        <footer className="yard-title">
          <div className="yard-brass" aria-hidden="true">
            <i />
            <i />
          </div>
          <div className="yard-title__grid">
            <span className="yard-title__stamp" aria-hidden="true">
              <svg viewBox="0 0 32 32" width="40" height="40" focusable="false">
                <rect x="1" y="1" width="30" height="30" rx="6.5" fill="#211813" />
                <rect x="1.5" y="1.5" width="29" height="29" rx="6" fill="none" stroke="#3A2D25" strokeOpacity=".55" />
                <path fill="#F7F1E6" d="M6.5 8.5H19.5V11.3L11.2 20.7H18.5V23.5H6.5V20.7L14.8 11.3H6.5V8.5Z" />
                <path fill="#F7F1E6" d="M16.5 13.5H25.5V16.3H22.45V23.5H19.55V16.3H16.5V13.5Z" />
                <circle fill="#FFB000" cx="24.2" cy="9.8" r="2.2" />
              </svg>
            </span>
            <dl className="yard-title__dl">
              <div>
                <dt>Project</dt>
                <dd>Portfolio&nbsp;· five&nbsp;chapters</dd>
              </div>
              <div>
                <dt>Sheet</dt>
                <dd>Hold order</dd>
              </div>
              <div className="yard-title__rev">
                <dt>Revision</dt>
                <dd>
                  <span className="yard-pair">
                    <span className="yard-pair__a">A&nbsp;· Held at stop&nbsp;block</span>
                    <span className="yard-pair__b">B&nbsp;· Block&nbsp;lifted</span>
                  </span>
                  <svg className="yard-cloud" viewBox="0 0 200 40" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                    <path d="M8 20C2 12 14 4 24 8C30 0 46 2 50 8C58 0 76 2 80 8C88 0 106 2 110 8C118 0 136 2 140 8C148 0 166 2 170 8C182 2 200 12 192 20C200 30 184 40 172 34C164 42 148 40 142 34C134 42 118 40 112 34C104 42 88 40 82 34C74 42 58 40 52 34C44 42 26 40 22 34C10 38 0 28 8 20Z" />
                  </svg>
                </dd>
              </div>
              <div>
                <dt>Scale</dt>
                <dd>
                  N.T.S. <span className="yard-scalebar" aria-hidden="true" />
                </dd>
              </div>
              <div>
                <dt>Drawn at</dt>
                <dd>Menifee, California&nbsp;· ©&nbsp;2026</dd>
              </div>
            </dl>
          </div>
        </footer>
      </div>
    </div>
  );
}
