import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CHAPTER_ITEMS, CONTACT_EMAIL, GITHUB_URL, PORTFOLIO_URL } from "../data/profileContent";

const root = path.resolve(import.meta.dirname, "../..");
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");
const PERSONAL_NAME = /jorge|bucio/i;
const noscriptOf = (html: string) => html.slice(html.indexOf("<noscript>"), html.indexOf("</noscript>"));
const decode = (text: string) => text.replaceAll("&amp;", "&").replaceAll("&#39;", "'");

describe("error surface sources", () => {
  it("404.html is noindex, uses root-absolute URLs, and pulls in the shared drawing", () => {
    const html = read("404.html");
    expect(html).toContain('<meta name="robots" content="noindex" />');
    expect(html).toContain("<!--yard:figure-->");
    expect(html).toContain("<!--yard:legend-->");
    const urls = Array.from(html.matchAll(/\s(?:href|src)="([^"]+)"/g), (match) => match[1]);
    expect(urls.filter((url) => !/^(\/|#|https:\/\/|mailto:)/.test(url))).toEqual([]);
    expect(html).toContain(`href="${PORTFOLIO_URL}"`);
  });

  it("the yard's sidings are the folio's chapters, in order", () => {
    const plan = read("src/error/yard-plan.html");
    const sidings = Array.from(
      plan.matchAll(/href="([^"]+)"><span class="yard-siding__num">([IVX]+)<\/span>.*?yard-siding__name">([^<]+)</g),
      (match) => ({ href: match[1], numeral: match[2], label: decode(match[3]) }),
    );
    expect(sidings).toEqual(CHAPTER_ITEMS.map(({ href, numeral, label }) => ({ href: `/${href}`, numeral, label })));
  });

  it("the no-JS notice links only to places that work without script", () => {
    const notice = noscriptOf(read("index.html"));
    const links = Array.from(notice.matchAll(/href="([^"]+)"/g), (match) => match[1]);
    expect(links).toEqual(["/", "/", GITHUB_URL, `mailto:${CONTACT_EMAIL}`]);
  });

  it("the no-JS notice never names the owner, hrefs included, apart from the exempt email address", () => {
    // With JavaScript on, <noscript> is one raw text node that the Hero-Only Name Rule scan reads verbatim.
    const notice = noscriptOf(read("index.html")).replaceAll(CONTACT_EMAIL, "");
    expect(notice).not.toMatch(PERSONAL_NAME);
  });

  it("public/500.html is self-contained and prints each Vercel token exactly once", () => {
    const html = read("public/500.html");
    expect(html.split("::vercel:REQUEST_ID::")).toHaveLength(2);
    expect(html.split("::vercel:ERROR_CODE::")).toHaveLength(2);
    // One small inline script, which hides the token rows on a direct visit; it must not carry a token itself,
    // or Vercel would substitute inside the script too.
    const scripts = Array.from(html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi));
    expect(html.match(/<script\b/gi)).toHaveLength(1);
    const [, attributes, body] = scripts[0];
    expect(attributes.trim()).toBe("");
    expect(body).not.toMatch(/::vercel:(?:ERROR_CODE|REQUEST_ID)::/);
    expect(body.length).toBeLessThan(600);
    expect(html).not.toMatch(/\ssrc=|<link\b[^>]*stylesheet|@import/i);
    // Only data URIs and in-file fragment references (`url(#g)`, encoded as %23 inside a data URI) are allowed.
    expect(html).not.toMatch(/url\(\s*(?!["']?(?:data:|#|%23))/i);
    // Reload re-requests the failed URL (empty href); the rest go home or to GitHub.
    const hrefs = Array.from(html.matchAll(/\shref="([^"]*)"/g), (match) => match[1]).filter((href) => !href.startsWith("data:"));
    expect(hrefs).toEqual(["/", GITHUB_URL, "", "/"]);
    expect(html).toMatch(/<meta name="robots" content="noindex"/);
    // The embedded font data is base64 too, so this also guards against a font blob that happens to spell the name.
    expect(html.replace(/<title>[^<]*<\/title>/, "")).not.toMatch(PERSONAL_NAME);
  });

  it("public/500.html draws the same yard strip as the no-JS notice, plus its lamp halo", () => {
    const html = read("public/500.html");
    const start = html.indexOf('<svg class="yard-strip yard-strip--narrow"');
    const end = html.indexOf("</svg>", html.indexOf('<svg class="yard-strip yard-strip--wide"')) + "</svg>".length;
    const lines = (text: string) =>
      text
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line && !line.includes("ys-halo"));
    expect(start).toBeGreaterThan(-1);
    expect(lines(html.slice(start, end))).toEqual(lines(read("src/error/yard-strip.svg")));
  });
});
