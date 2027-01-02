#!/usr/bin/env node
// Turns the three resume .md files into the web pages, the public PDFs (no phone number) and the private PDFs.
// Messages name a file and a line, never the text: the .md files hold a phone number and this repo is public.
// Needs macOS, Google Chrome and Node 22.18 or newer (it imports a .ts file).

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { RESUMES } from "../src/data/resumes.ts";

const root = path.resolve(import.meta.dirname, "..");
const SITE = "https://jorgebucio.com";
const NEW_TAB = 'target="_blank" rel="noopener noreferrer"';
const SEPARATOR = ' <span class="resume-sep">|</span> ';
const LINK = /(?<!!)\[([^\]]+)\]\((https:\/\/[^()\s]+)\)/g;
/** Marks that would be shown as typed: emphasis, code, images, escapes, strikes, comments and entities. */
const UNKNOWN_MARKS = /[*`[\]]|\\[^\w\s]|~~|(?<!\w)_\S|<!--|&(?:[a-z]\w+|#\w+);/;
/** What may sit between two digits of a phone number: up to four spaces, dashes, dots or brackets of any kind. */
const GAP = "[^\\p{L}\\d,%|\\n]{0,4}";
/** The same inside a US number, where no bracket opens, so that "200-301 (2023)" is not one. */
const INNER_GAP = `(?!${GAP}\\()${GAP}`;
/**
 * Ten digits, because the LinkedIn address already has nine in a row, or any number that starts with +.
 * shortcut: a number other than the contact line's own is missed in a rare form, add the form here if one ever turns up.
 */
export const PHONE = new RegExp(
  `(?<![\\p{L}\\d+])\\+\\d(?:${GAP}\\d){7,14}(?!\\d)|(?<!\\d)(?:1${GAP})?\\d{3}${INNER_GAP}\\d{3}${INNER_GAP}\\d{4}(?!\\d)`,
  "u",
);
/** Every digit of a text in one row, so that a number is found however it is spaced, split or encoded. */
const digits = (text) => text.normalize("NFKC").replace(/%[\da-f]{2}|\D/gi, "");

const escapeHtml = (text) =>
  text.replace(/[&<>"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[character]);
const pdfAddress = (label) => `/resume/Jorge-Bucio-${label.replaceAll(" ", "-")}-Resume.pdf`;
const link = (text, href, name = text) =>
  `<a href="${href}" ${NEW_TAB} aria-label="${name} (opens in a new tab)">${text}</a>`;
const withoutTags = (html) => html.replace(/<[^>]+>/g, "");
const head = (left, right) => `<div class="resume-head"><h3>${left}</h3>${SEPARATOR}${right}</div>`;

/** One resume .md as a web page. The phone number is dropped unless `keepPhone` is set, for the private PDF. */
export function buildPage(markdown, { label, home, href }, { keepPhone = false } = {}) {
  const lines = markdown
    .split("\n")
    .map((text, index) => ({ text: text.trim(), number: index + 1 }))
    .filter(({ text }) => text);
  let at = -1;
  let contactAt;
  const stop = (reason = "this kind of line is not known") => {
    throw new Error(`line ${lines[at]?.number ?? "after the last one"}: ${reason}`);
  };
  const next = (pattern) => lines[++at]?.text.match(pattern) ?? stop();
  const inline = (text) => {
    if (at !== contactAt && PHONE.test(text)) stop("this looks like a phone number, and only the contact line may have one");
    if (UNKNOWN_MARKS.test(text.replace(LINK, "$1"))) stop("this Markdown is not known");
    return escapeHtml(text).replace(LINK, (_, name, url) => link(name, url));
  };

  const name = inline(next(/^# (.+)$/)[1]);
  const role = inline(next(/^\*\*([^*]+)\*\*$/)[1]);
  const contact = next(/@/).input.split(" | ");
  contactAt = at;
  const phones = contact.filter((item) => PHONE.test(item));
  if (phones.length !== 1 || /[\p{L}\d]/u.test(phones[0].replace(PHONE, ""))) {
    stop("expected one phone number here, alone between two | marks");
  }
  const ownNumber = digits(phones[0]).slice(-7); // without the area code, so that it is found with and without one
  const contactLine = contact
    .filter((item) => keepPhone || !PHONE.test(item))
    .map((item) => inline(item).replace(/[\w.+-]+@[\w.-]+\w/, '<a href="mailto:$&">$&</a>'))
    .join(SEPARATOR);
  const links = next(/^\[/).input.split(" | ").map(inline).join(SEPARATOR);
  const firstHeading = inline(next(/^## (.+)$/)[1]);
  const summary = inline(next(/^\p{L}/u).input);

  const body = [];
  while (++at < lines.length) {
    const { text } = lines[at];
    let match;
    if ((match = text.match(/^## (.+)$/))) {
      body.push("</div></section>", `<section><h2>${inline(match[1])}</h2><div>`);
    } else if ((match = text.match(/^### (.+)$/))) {
      const project = inline(match[1]);
      const [, stack, repo] = next(/^\*([^*]+)\* \| \[GitHub\]\((https:\/\/[^)\s]+)\)$/);
      body.push(head(project, link("GitHub", repo, `${withoutTags(project)} on GitHub`)), `<p><em>${inline(stack)}</em></p>`);
    } else if ((match = text.match(/^- (.+)$/))) {
      body.push(`<li>${inline(match[1])}</li>`);
    } else if ((match = text.match(/^\*\*([^*]+:)\*\* (.+)$/))) {
      body.push(`<p><strong>${inline(match[1])}</strong> ${inline(match[2])}</p>`);
    } else if ((match = text.match(/^\*\*([^*|]+) \| ([^*|]+)\*\*$/))) {
      body.push(head(inline(match[1]), `<strong>${inline(match[2])}</strong>`));
    } else if ((match = text.match(/^\*\*([^*|]+) \| ([^*|]+)\*\* \| (.+)$/))) {
      body.push(head(inline(match[1]) + SEPARATOR + inline(match[2]), `<span>${inline(match[3])}</span>`));
    } else if (/^[\p{L}\p{N}]/u.test(text)) {
      if (lines[at - 1].number === lines[at].number - 1) {
        stop("this continues the line above, so join the two or put an empty line between them");
      }
      body.push(`<p>${inline(text)}</p>`);
    } else {
      stop();
    }
  }
  const sections = body.join("\n          ").replace(/(?:<li>.*<\/li>\s*)+/g, "<ul>$&</ul>\n          ");

  const title = `Jorge Bucio | ${label} Resume`;
  // Not after a single capital or before a small letter, so that "U.S. Class 8" and "Pier Co. with" stay in one piece
  const description = withoutTags(summary).split(/(?<=\.)(?<!\b[A-Z]\.) (?=\p{Lu})/u)[0];
  const address = SITE + href.slice(0, -1);
  const page = `<!doctype html>
<!-- Made by scripts/sync-resumes.mjs. Edit the resume .md and run it again instead of editing this file. -->
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title}</title>
    <meta name="description" content="${description}" />
    <link rel="canonical" href="${address}" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${address}" />
    <meta property="og:image" content="${SITE}/media/hero-monarch.jpg" />
    <meta name="theme-color" content="#DDD2C0" />
    <link rel="icon" href="/icon.svg" type="image/svg+xml" />
    <link rel="icon" href="/favicon.ico" sizes="32x32" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <link rel="stylesheet" href="/src/styles/index.css" />
    <link rel="stylesheet" href="/src/styles/resume.css" />
  </head>
  <body class="yard-page resume-page material-travertine antialiased selection:bg-[#A64028]/20 selection:text-[#211813]">
    <a class="yard-skip" href="#main">Skip to main content</a>
    <header class="yard-bar">
      <div class="yard-bar__inner">
        <a class="yard-bar__home editorial-link-line" href="${home}"><span>Menifee<span class="opacity-0">, </span><span class="block max-[390px]:sr-only">Southern California</span></span></a>
        <nav class="yard-bar__nav" aria-label="Site">
          <a class="editorial-link-line" href="https://work.jorgebucio.com/" ${NEW_TAB}>Portfolio<span aria-hidden="true">&nbsp;↗</span><span class="sr-only"> (opens in a new tab)</span></a>
          <a class="editorial-link-line" href="${home}#connect">Connect</a>
        </nav>
      </div>
    </header>
    <main id="main" class="resume yard-sheet surface-cotton-rag" tabindex="-1">
      <article>
        <header>
          <div>
            <h1 class="chapter-display-heading">${name}</h1>
            <p class="resume-role">${role}</p>
            <p>${contactLine}</p>
            <p>${links}</p>
          </div>
          <a class="resume-pdf yard-go editorial-btn-sheen" href="${pdfAddress(label)}" ${NEW_TAB}>Open PDF<span class="sr-only"> (opens in a new tab)</span></a>
        </header>
        <section><h2>${firstHeading}</h2><div>
          <p>${summary}</p>
          ${sections}
        </div></section>
      </article>
    </main>
  </body>
</html>
`;
  // As typed in the file and as a visitor reads it
  if (!keepPhone && [page, withoutTags(page)].some((text) => PHONE.test(text) || digits(text).includes(ownNumber))) {
    throw new Error("a phone number is left outside the contact line");
  }
  return page;
}

/** Reads a PDF back with the Mac's own reader, because its text is compressed and an ordinary search cannot see it. */
const READ_PDF = `ObjC.import("Quartz");
function run([file]) {
  const pdf = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(file));
  const links = [];
  for (let index = 0; index < pdf.pageCount; index++) {
    for (const note of pdf.pageAtIndex(index).annotations.js) if (note.URL.js) links.push(note.URL.absoluteString.js);
  }
  return JSON.stringify({ pages: Number(pdf.pageCount), text: pdf.string.js, links });
}`;
const words = (text) => (text.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).sort().join(" ");
/** A PDF without the two dates that change on every run. */
const undated = (data) => data.toString("latin1").replace(/\/(?:Creation|Mod)Date \([^)]*\)/g, "");

/** Prints a page to one PDF and returns it once it holds exactly the words and links of its Markdown. */
async function printPdf(tab, html, markdown, file) {
  await tab.setContent(html);
  await tab.addStyleTag({ path: path.join(root, "src/styles/resume.css") });
  await tab.pdf({ path: file, preferCSSPageSize: true, tagged: true });
  const read = JSON.parse(execFileSync("osascript", ["-l", "JavaScript", "-e", READ_PDF, file], { encoding: "utf8" }));
  if (read.pages !== 1) throw new Error(`the PDF runs to ${read.pages} pages and has to fit on one`);
  if (words(read.text) !== words(markdown.replace(/\]\([^)]*\)/g, "]"))) throw new Error("the PDF lost or gained words");
  const urls = new Set(Array.from(markdown.matchAll(/\]\(([^)]*)\)/g), (match) => new URL(match[1]).href));
  const printed = new Set(read.links.filter((url) => !url.startsWith("mailto:")));
  if (urls.symmetricDifference(printed).size) throw new Error("the PDF lost or gained links");
  return fs.readFileSync(file);
}

async function syncResumes(folder) {
  const { chromium } = await import("@playwright/test");
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "resumes-"));
  const browser = await chromium.launch({ channel: "chrome" });
  const outputs = [];
  const staleWordFiles = [];
  try {
    const tab = await browser.newPage();
    for (const resume of RESUMES) {
      const file = path.join(folder, `Jorge_Bucio_${resume.label.replaceAll(" ", "_")}_Resume`);
      const markdown = fs.readFileSync(`${file}.md`, "utf8");
      const pdf = path.join(scratch, "resume.pdf");
      try {
        const page = buildPage(markdown, resume);
        outputs.push(
          [path.join(root, resume.href, "index.html"), Buffer.from(page)],
          [path.join(root, "public", pdfAddress(resume.label)), await printPdf(tab, page, markdown.replace(PHONE, ""), pdf)],
          [`${file}.pdf`, await printPdf(tab, buildPage(markdown, resume, { keepPhone: true }), markdown, pdf)],
        );
      } catch (error) {
        throw new Error(`${file}.md: ${error.message}`);
      }
      const wordFile = execFileSync("textutil", ["-convert", "txt", "-stdout", `${file}.docx`], { encoding: "utf8" });
      if (words(wordFile) !== words(markdown.replace(/\]\([^)]*\)/g, "]"))) staleWordFiles.push(`${file}.docx`);
    }
  } finally {
    await browser.close();
    fs.rmSync(scratch, { recursive: true });
  }

  const changed = outputs.filter(([file, data]) => !fs.existsSync(file) || undated(fs.readFileSync(file)) !== undated(data));
  for (const [file, data] of changed) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
    console.log(`Updated ${file}`);
  }
  if (!changed.length) console.log("Everything is already up to date.");
  for (const file of staleWordFiles) console.log(`This Word file does not match its .md, so make the same edit in it: ${file}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [folder] = process.argv.slice(2);
  try {
    if (!folder) throw new Error('Usage: npm run sync:resumes -- "<folder that holds the three resume .md files>"');
    await syncResumes(folder);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
