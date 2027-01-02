import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEPARTURE_MS } from "../error/settle";
import { CrashFallback } from "./CrashFallback";
import { ErrorBoundary } from "./ErrorBoundary";

function Boom(): never {
  throw new Error("render failure");
}

describe("ErrorBoundary", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders its children while nothing throws", () => {
    render(
      <ErrorBoundary fallback={<p>fallback</p>}>
        <p>folio</p>
      </ErrorBoundary>,
    );
    expect(screen.getByText("folio")).toBeInTheDocument();
    expect(screen.queryByText("fallback")).toBeNull();
  });

  it("replaces a crashed folio with the hold-state crash fallback", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <ErrorBoundary fallback={<CrashFallback />}>
        <Boom />
      </ErrorBoundary>,
    );

    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("All signals at stop.");
    expect(document.activeElement).toBe(heading);
    expect(document.title).toBe("Signals at stop | Jorge Bucio");
    expect(screen.getByRole("button", { name: "Reload the page" })).toBeInTheDocument();
    expect(document.querySelector(".yard-plan")?.getAttribute("data-state")).toBe("hold");

    const chapters = within(screen.getByRole("navigation", { name: "Chapters" })).getAllByRole("link");
    expect(chapters.map((link) => link.getAttribute("href"))).toEqual([
      "/#journey",
      "/#craft",
      "/#stack",
      "/#portfolio",
      "/#connect",
    ]);
  });

  it("keeps its links on the version of the site the visitor was sent", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    window.history.replaceState(null, "", "/logistics");
    try {
      render(
        <ErrorBoundary fallback={<CrashFallback />}>
          <Boom />
        </ErrorBoundary>,
      );
      const own = Array.from(document.querySelectorAll('a[href^="/"]'), (link) => link.getAttribute("href"));
      expect(own).toHaveLength(7);
      expect(own.filter((href) => !href?.startsWith("/logistics/"))).toEqual([]);
    } finally {
      window.history.replaceState(null, "", "/");
    }
  });

  it("numbers the hold order and its car by the clock when the page stopped", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.useFakeTimers({ now: new Date(2026, 11, 17, 9, 5) });
    try {
      render(
        <ErrorBoundary fallback={<CrashFallback />}>
          <Boom />
        </ErrorBoundary>,
      );
      expect(document.querySelector('.yard-card[data-for="hold"] .yard-card__no')).toHaveTextContent("No. 0905");
      const marks = Array.from(document.querySelectorAll(".ya-mark"), (mark) => mark.textContent);
      expect(marks).toEqual(["ZT 0905", "ZT 0905"]);
      expect(document.body.innerHTML).not.toMatch(/__[A-Z]+__/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("ignores an auto-repeated Enter on Reload, and brings the sheet back if the reload never happens", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.useFakeTimers();
    try {
      render(
        <ErrorBoundary fallback={<CrashFallback />}>
          <Boom />
        </ErrorBoundary>,
      );
      const reload = screen.getByRole("button", { name: "Reload the page" });
      // fireEvent returns false when the handler called preventDefault.
      expect(fireEvent.keyDown(reload, { key: "Enter", repeat: true })).toBe(false);
      expect(fireEvent.keyDown(reload, { key: "Enter" })).toBe(true);

      const sheet = document.querySelector(".yard-sheet");
      fireEvent.click(reload);
      expect(sheet).toHaveAttribute("data-depart");
      expect(sheet).toHaveAttribute("data-thrown");
      // jsdom cannot reload, which stands in for a reload that stalls or is cancelled.
      vi.advanceTimersByTime(DEPARTURE_MS + 4000);
      expect(sheet).not.toHaveAttribute("data-depart");
      expect(sheet).not.toHaveAttribute("data-thrown");
    } finally {
      vi.useRealTimers();
    }
  });

  it("renders nothing in place of a decorative piece that fails", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <div data-testid="host">
        <ErrorBoundary fallback={null}>
          <Boom />
        </ErrorBoundary>
      </div>,
    );
    expect(screen.getByTestId("host")).toBeEmptyDOMElement();
  });

  it("keeps the personal name out of the crash fallback's text, alt and aria-label", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <ErrorBoundary fallback={<CrashFallback />}>
        <Boom />
      </ErrorBoundary>,
    );
    expect(document.body.textContent).not.toMatch(/jorge|bucio/i);
    const labels = Array.from(document.body.querySelectorAll("[alt], [aria-label]"), (el) =>
      `${el.getAttribute("alt") ?? ""} ${el.getAttribute("aria-label") ?? ""}`,
    );
    expect(labels.join(" ")).not.toMatch(/jorge|bucio/i);
  });
});
