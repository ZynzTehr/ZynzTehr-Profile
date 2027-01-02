import fs from "node:fs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { RESUMES } from "./src/data/resumes.ts";

const mediaDir = path.resolve(import.meta.dirname, "public/media");
const errorDir = path.resolve(import.meta.dirname, "src/error");

function readMediaFlags() {
  return {
    hasHeroIntroVideo:
      fs.existsSync(path.join(mediaDir, "hero-monarch-intro.webm")) ||
      fs.existsSync(path.join(mediaDir, "hero-monarch-intro.mp4")),
    hasHeroVideo:
      fs.existsSync(path.join(mediaDir, "hero-monarch-loop.webm")) ||
      fs.existsSync(path.join(mediaDir, "hero-monarch-loop.mp4")),
    hasPortfolioVideo:
      fs.existsSync(path.join(mediaDir, "portfolio-porch-loop.webm")) ||
      fs.existsSync(path.join(mediaDir, "portfolio-porch-loop.mp4")),
  };
}

function watchAtelierMediaPlugin(): Plugin {
  return {
    name: "watch-atelier-media",
    configureServer(server) {
      server.watcher.add(mediaDir);
      const onMediaChange = (file: string) => {
        if (file.startsWith(mediaDir) && /\.(webm|mp4)$/i.test(file)) {
          void server.restart();
        }
      };
      server.watcher.on("add", onMediaChange);
      server.watcher.on("unlink", onMediaChange);
    },
  };
}

// Inlines the shared Wrong Spur yard drawing into static HTML entries (404.html) at dev and build time.
function yardPartialsPlugin(): Plugin {
  const read = (file: string) => fs.readFileSync(path.join(errorDir, file), "utf8").trim();
  // Function replacers: the art must never be read as a `$&` replacement pattern.
  const fill = (text: string, token: string, value: string) => {
    if (!text.includes(token)) throw new Error(`yard-partials: ${token} is missing`);
    return text.replace(token, () => value);
  };
  return {
    name: "yard-partials",
    configureServer(server) {
      server.watcher.add(errorDir);
      server.watcher.on("change", (file) => {
        if (file.startsWith(errorDir) && /\.(svg|html)$/.test(file)) server.ws.send({ type: "full-reload" });
      });
    },
    transformIndexHtml: {
      order: "pre",
      handler(html) {
        if (!html.includes("<!--yard:")) return html;
        let page = html;
        if (page.includes("<!--yard:figure-->")) {
          let figure = fill(read("yard-plan.html"), "<!--yard:wide-->", read("yard-plan.svg"));
          figure = fill(figure, "<!--yard:tall-->", read("yard-tall.svg"))
            .replaceAll("__STATE__", "lost")
            .replaceAll("__CAR__", "404")
            .replaceAll("__ORDER__", "");
          page = fill(page, "<!--yard:figure-->", figure);
        }
        if (page.includes("<!--yard:legend-->")) page = fill(page, "<!--yard:legend-->", read("yard-legend.html"));
        if (page.includes("<!--yard:strip-->")) page = fill(page, "<!--yard:strip-->", read("yard-strip.svg"));
        if (/<!--yard:|__[A-Z]+__/.test(page)) throw new Error("yard-partials: unknown placeholder left in the page");
        return page;
      },
    },
  };
}

// Mirrors Vercel in `vite preview`: an unmatched path gets dist/404.html with HTTP 404.
function previewNotFoundPlugin(): Plugin {
  return {
    name: "preview-not-found",
    configurePreviewServer(server) {
      const outDir = path.resolve(server.config.root, server.config.build.outDir);
      return () => {
        server.middlewares.use((req, res, next) => {
          if (req.method !== "GET" && req.method !== "HEAD") return next();
          const pathname = (req.url ?? "/").split("?")[0] ?? "/";
          const target = path.resolve(outDir, `.${pathname}`);
          // `/` and other real pages were rewritten to an existing .html; Vite's own HTML middleware serves those.
          if (pathname.endsWith(".html") && target.startsWith(outDir + path.sep) && fs.existsSync(target)) return next();
          const page = path.join(outDir, "404.html");
          if (!fs.existsSync(page)) return next();
          res.statusCode = 404;
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          res.end(req.method === "HEAD" ? undefined : fs.readFileSync(page));
        });
      };
    },
  };
}

// The AI and Logistics versions are the finished home page with their own address and link preview in the head, and a
// JavaScript notice that leads back to them.
function resumeVersionsPlugin(): Plugin {
  return {
    name: "resume-versions",
    enforce: "post",
    generateBundle(_, bundle) {
      const { source } = bundle["index.html"] as { source: string };
      for (const { home, title, description } of RESUMES) {
        if (!title || !description) continue;
        const name = `Jorge Bucio | ${title}`;
        const address = `https://jorgebucio.com${home.slice(0, -1)}`;
        let page = source;
        for (const [tag, value] of [
          [/(?<=<title>)[^<]+/, name],
          [/(?<=name="description"\s+content=")[^"]+/, description],
          [/(?<=rel="canonical" href=")[^"]+/, address],
          [/(?<=property="og:title" content=")[^"]+/, name],
          [/(?<=property="og:description"\s+content=")[^"]+/, description],
          [/(?<=property="og:url" content=")[^"]+/, address],
          [/(?<=href=")\/(?=")/g, home],
        ] as const) {
          if (!tag.test(page)) throw new Error(`resume-versions: index.html has nothing for ${tag}`);
          page = page.replace(tag, () => value);
        }
        this.emitFile({ type: "asset", fileName: `${home.slice(1)}index.html`, source: page });
      }
    },
  };
}

const mediaFlags = readMediaFlags();

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    watchAtelierMediaPlugin(),
    yardPartialsPlugin(),
    previewNotFoundPlugin(),
    resumeVersionsPlugin(),
  ],
  publicDir: "public",
  // No client-side routes: unknown paths should 404 locally the way they do on Vercel, not fall back to index.html.
  appType: "mpa",
  define: {
    __HAS_HERO_INTRO_VIDEO__: JSON.stringify(mediaFlags.hasHeroIntroVideo),
    __HAS_HERO_VIDEO__: JSON.stringify(mediaFlags.hasHeroVideo),
    __HAS_PORTFOLIO_VIDEO__: JSON.stringify(mediaFlags.hasPortfolioVideo),
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
    rollupOptions: {
      input: {
        main: path.resolve(import.meta.dirname, "index.html"),
        notFound: path.resolve(import.meta.dirname, "404.html"),
        resume: path.resolve(import.meta.dirname, "resume/index.html"),
        resumeAi: path.resolve(import.meta.dirname, "resume/ai/index.html"),
        resumeLogistics: path.resolve(import.meta.dirname, "resume/logistics/index.html"),
      },
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/three")) return "three";
          if (id.includes("node_modules/motion")) return "motion";
          if (id.includes("node_modules/gsap") || id.includes("node_modules/lenis")) return "gsap";
          return undefined;
        },
      },
    },
  },
});
