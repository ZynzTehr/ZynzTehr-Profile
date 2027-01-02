import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildPage, PHONE } from "../../scripts/sync-resumes.mjs";
import { RESUMES, resumeFor } from "./resumes";

const root = path.resolve(import.meta.dirname, "../..");
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");
const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const attribute = (page: Document, selector: string, name: string) => page.querySelector(selector)?.getAttribute(name);

describe("matching a resume to the address", () => {
  it.each([
    ["/", "Full Stack"],
    ["/ai", "AI Applications"],
    ["/ai/", "AI Applications"],
    ["/logistics", "Logistics Software"],
    ["/logistics/", "Logistics Software"],
    ["/air", "Full Stack"],
    ["/ai/more", "Full Stack"],
  ])("%s gets %s", (pathname, label) => {
    expect(resumeFor(pathname).label).toBe(label);
  });
});

describe.each(RESUMES)("the $label resume page", ({ label, home, href }) => {
  const html = read(`${href}index.html`);
  const page = parse(html);

  it("holds no phone number", () => {
    expect(PHONE.test(html)).toBe(false);
  });

  it("names itself and its own address to search engines and share previews", () => {
    const address = `https://jorgebucio.com${href.slice(0, -1)}`;
    expect(page.title).toBe(`Jorge Bucio | ${label} Resume`);
    expect(attribute(page, "meta[property='og:title']", "content")).toBe(page.title);
    expect(attribute(page, "link[rel=canonical]", "href")).toBe(address);
    expect(attribute(page, "meta[property='og:url']", "content")).toBe(address);
  });

  it("opens a PDF that exists and leads back to its own version of the site", () => {
    expect(fs.existsSync(path.join(root, "public", attribute(page, ".resume-pdf", "href")!))).toBe(true);
    expect(attribute(page, ".yard-bar__home", "href")).toBe(home);
    expect(page.querySelector(`.yard-bar a[href="${home}#connect"]`)).not.toBeNull();
    expect(page.querySelector(`article a[href="https://jorgebucio.com${home.replace(/(.)\/$/, "$1")}"]`)).not.toBeNull();
  });
});

describe("the search engine rule", () => {
  const rule = JSON.parse(read("vercel.json")).headers.find((entry: { headers: { key: string }[] }) =>
    entry.headers.some(({ key }) => key === "X-Robots-Tag"),
  );
  const blocked = (address: string) => new RegExp(`^${rule.source}$`).test(address);
  const pdfs = RESUMES.map(({ href }) => attribute(parse(read(`${href}index.html`)), ".resume-pdf", "href")!);

  it("blocks the AI and Logistics versions and every PDF, with or without a final slash", () => {
    const addresses = RESUMES.slice(1).flatMap(({ home, href }) => [home, home.slice(0, -1), href, href.slice(0, -1)]);
    expect([...addresses, ...pdfs].filter((address) => !blocked(address))).toEqual([]);
    expect(rule.headers).toEqual([{ key: "X-Robots-Tag", value: "noindex" }]);
  });

  it("leaves the home page, the Full Stack page and everything else alone", () => {
    expect(["/", "/resume", "/resume/", "/air", "/media/hero-monarch.jpg"].filter(blocked)).toEqual([]);
  });
});

describe("building a page from a resume file", () => {
  const source = `# ALEX EXAMPLE

**Developer | Boats**

Harbor, CA | (555) 010-0199 | alex@example.com

[Profile](https://example.com/) | [GitHub](https://github.com/example)

## Summary

Builds boats & software. Ships both.

## Selected Projects

### Tug

*TypeScript, React* | [GitHub](https://github.com/example/tug)

- Pulls <barges> upriver.

**Additional work:** [Raft](https://example.com/raft) with oars.

## Experience

**Deckhand | 2020 - Present**

Harbor Co. (since 2019)

- Tied knots.

## Education and Training

**Sea School | Knots** | 2019
`;
  const words = (text: string) => text.toLowerCase().match(/[a-z0-9]+/g)!.sort();
  const articleWords = (html: string) => {
    const article = parse(html).querySelector("article")!;
    article.querySelector(".resume-pdf")!.remove();
    return words(article.textContent!);
  };
  const plain = source.replace(/\]\([^)]*\)/g, "]");

  it("keeps every word and drops only the phone number", () => {
    expect(articleWords(buildPage(source, RESUMES[0]))).toEqual(words(plain.replace("(555) 010-0199", "")));
  });

  it("keeps the phone number only when asked to", () => {
    expect(articleWords(buildPage(source, RESUMES[0], { keepPhone: true }))).toEqual(words(plain));
  });

  it("shows & and < as written", () => {
    const page = parse(buildPage(source, RESUMES[0]));
    expect(page.querySelector("li")!.textContent).toBe("Pulls <barges> upriver.");
    expect(attribute(page, "meta[name=description]", "content")).toBe("Builds boats & software.");
  });

  it("stops unless the contact line has exactly one phone number", () => {
    expect(() => buildPage(source.replace("(555) 010-0199 | ", ""), RESUMES[0])).toThrow(/line 5/);
    expect(() => buildPage(source.replace("alex@", "555-010-0198 | alex@"), RESUMES[0])).toThrow(/line 5/);
  });

  it("stops when the number shares its place with other words", () => {
    expect(() => buildPage(source.replace("(555)", "Phone: (555)"), RESUMES[0])).toThrow(/line 5/);
    expect(() => buildPage(source.replace("0199 | ", "0199, "), RESUMES[0])).toThrow(/line 5/);
  });

  // The third is what an iPhone copies: a non-breaking space and non-breaking hyphens.
  it.each(["555.010.0198", "5550100198", "(555)\u00a0010\u20110198", "555\u2013010\u20130198", "(555) - 010 - 0198", "+52 55 5501 0198"])(
    "stops when a phone number typed as %s sits anywhere else",
    (number) => {
      expect(() => buildPage(source.replace("Tied knots", `Call ${number}`), RESUMES[0])).toThrow(/line 29: .*phone/);
    },
  );

  it.each([
    "555, 010, 0199",
    "555 010 01 99",
    "010-0199",
    "\uff15\uff15\uff15 \uff10\uff11\uff10 \uff10\uff11\uff19\uff19",
    "[(555)](https://example.com/) 010-0199",
    "[here](https://example.com/?tel=555%20010%200199)",
  ])("stops when the contact line's own number sits elsewhere, even typed as %s", (number) => {
    expect(() => buildPage(source.replace("Tied knots", `Call ${number}`), RESUMES[0])).toThrow(/phone number/);
  });

  it.each([
    "Saved $150,000 (2023), 09/2024 - 12/2026 (14 weeks)",
    "On time +15% (2019 - 2023)",
    "CCNA 200-301 (2023), EDI 204/214 (2024)",
    "C++17 (2019 - 2023), UTC+8 (2019 - 2023)",
    "[profile](https://example.com/in/alex-876543219/)",
  ])("does not take ordinary text for a phone number: %s", (text) => {
    expect(() => buildPage(source.replace("Tied knots", text), RESUMES[0])).not.toThrow();
  });

  it("takes only the number out of the contact line, not the item beside it", () => {
    expect("+1 (555) 010-0199 | 24 Pier Road".replace(PHONE, "")).toBe(" | 24 Pier Road");
  });

  it("links only the address when the email has a label", () => {
    const page = parse(buildPage(source.replace("alex@", "Email: alex@"), RESUMES[0]));
    expect(attribute(page, "a[href^='mailto:']", "href")).toBe("mailto:alex@example.com");
  });

  it("takes links out of the texts that cannot hold them", () => {
    const linked = source.replace("Builds boats", "Builds [boats](https://example.com/boats)").replace("### Tug", "### [Tug](https://example.com/tug)");
    const page = parse(buildPage(linked, RESUMES[0]));
    expect(attribute(page, "meta[name=description]", "content")).toBe("Builds boats & software.");
    expect(attribute(page, "a[href$='example/tug']", "aria-label")).toBe("Tug on GitHub (opens in a new tab)");
  });

  it.each(["Hauls U.S. Class 8 freight.", "Builds sites for Pier Co. with maps.", "Builds software with AI.", "Writes C#."])(
    "previews the first sentence whole and alone: %s",
    (sentence) => {
      const page = parse(buildPage(source.replace("Builds boats & software.", sentence), RESUMES[0]));
      expect(attribute(page, "meta[name=description]", "content")).toBe(sentence);
    },
  );

  it("stops when a line continues the one above", () => {
    expect(() => buildPage(source.replace("Tied knots.", "Tied knots\nand sails."), RESUMES[0])).toThrow(/line 30/);
    expect(() => buildPage(source.replace("software. Ships", "software.\nShips"), RESUMES[0])).toThrow(/line 12/);
  });

  it.each(["*tight*", "_tight_", "~~loose~~", "R\\&D", "R&amp;D", "<!-- ask Sam -->", "![chart](https://example.com/a.png)"])(
    "stops at Markdown it would show as typed: %s",
    (mark) => {
      expect(() => buildPage(source.replace("Tied knots", `Tied ${mark}`), RESUMES[0])).toThrow(/line 29/);
    },
  );

  it("takes an abbreviation before a semicolon as written", () => {
    expect(buildPage(source.replace("Tied knots", "Led S&OP; cut costs"), RESUMES[0])).toContain("Led S&amp;OP; cut costs");
  });

  it("stops at a line it does not know, naming the line and never its text", () => {
    const odd = source.replace("Harbor Co. (since 2019)", "> Harbor Co. (since 2019)");
    expect(() => buildPage(odd, RESUMES[0])).toThrow(/line 27/);
    expect(() => buildPage(odd, RESUMES[0])).not.toThrow(/Harbor/);
  });
});
