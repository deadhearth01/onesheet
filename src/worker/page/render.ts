import { html, raw } from "hono/html";
import { languageOf, releaseUrl } from "../../shared/text";
import type { Release } from "../../shared/types";
import { DEFAULT_THEMES } from "../theme";
import script from "../../release/release.js?raw";
import styles from "../../release/release.css?raw";
import { iconFor, SHARE_ICON } from "./icons";

interface PageContext {
  studioName: string;
  siteUrl: string;
}

const FONTS =
  "https://fonts.googleapis.com/css2?family=Anek+Devanagari:wdth,wght@75..125,300..800&family=Anek+Latin:wdth,wght@75..125,300..800&family=Anek+Telugu:wdth,wght@75..125,300..800&display=swap";

/** Vite serves the source file while developing and this fixed file name after a build. */
const BACKDROP_SCRIPT = import.meta.env.DEV ? "/src/release/backdrop.ts" : "/assets/backdrop.js";

type Html = ReturnType<typeof html>;

export async function renderReleasePage(release: Release, context: PageContext): Promise<Response> {
  const { video } = release;
  const url = releaseUrl(context.siteUrl, release.slug);
  const kind = release.kind === "song" ? "Song" : "Short film";
  const date = formatDate(release.liveAt ?? release.createdAt);
  const theme = release.theme ?? DEFAULT_THEMES[release.kind];
  const colours = `--sheet:${theme.sheet};--ink:${theme.ink};--soft:${theme.soft};--belt:${theme.belt};--belt-ink:${theme.beltInk}`;
  const summary = release.description.split("\n", 1)[0]?.slice(0, 200) ?? "";

  const main = html`
    <main class="page page--${release.kind}${video?.isShort ? " page--short" : ""}" style="${colours}">
      ${video ? html`<div class="glow" data-backdrop="glow" aria-hidden="true"></div>` : ""}
      <div class="sleeve">
        ${video ? player(release) : comingSoon(release)}
        <p class="belt"><span>${context.studioName}</span><span>${kind}</span><span>${video ? date : "Coming soon"}</span></p>
      </div>
      <header class="heading">
        <h1 class="${titleSize(release.title)}" lang="${languageOf(release.title)}">${release.title}</h1>
      </header>
      <div class="details">
        <div class="story" lang="${languageOf(release.description)}">
          ${paragraphs(release.description)}
          <p class="tags">${release.hashtags.map(
            (tag) => html`<a href="https://www.youtube.com/hashtag/${encodeURIComponent(tag.slice(1))}">${tag}</a> `,
          )}</p>
        </div>
        ${linkList(release)}
        ${release.credits.length > 0 ? credits(release) : ""}
      </div>
    </main>`;

  return respond(200, {
    title: `${release.title} | ${context.studioName}`,
    head: html`
      <meta name="description" content="${summary}" />
      <meta property="og:type" content="${release.kind === "song" ? "music.song" : "video.movie"}" />
      <meta property="og:title" content="${release.title}" />
      <meta property="og:description" content="${summary}" />
      <meta property="og:url" content="${url}" />
      <meta property="og:site_name" content="${context.studioName}" />
      <meta property="og:image" content="${video ? video.cover : `${context.siteUrl}/art/share.png`}" />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="theme-color" content="${theme.sheet}" />
      <link rel="canonical" href="${url}" />
      <style>body{background:${raw(theme.sheet)}}</style>`,
    main,
    data: { slug: release.slug, waiting: video === null },
  });
}

export function renderMissingPage(): Promise<Response> {
  return respond(404, {
    title: "Page not found",
    head: html`<meta name="robots" content="noindex" />`,
    main: html`<main class="page page--missing"><img src="/art/moon.webp" alt="" width="300" height="300" /><h1>There's no release here</h1><p>Check the link, or ask whoever sent it for a new one.</p></main>`,
    data: {},
  });
}

function player({ video, title }: Release): Html {
  if (!video) return html``;
  return html`
    <div class="screen" data-video="${video.id}">
      <img src="${video.cover}" alt="" width="1280" height="720" fetchpriority="high" />
      <button type="button" class="play" aria-label="Play ${title}">
        <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z" fill="currentColor" /></svg>
        Play
      </button>
    </div>`;
}

function comingSoon({ kind }: Release): Html {
  return html`
    <div class="screen screen--empty">
      <div class="wash" data-backdrop="sleeve" aria-hidden="true"></div>
      <img class="object" src="/art/${kind}.webp" alt="" width="900" height="900" />
      <p role="status">This page opens by itself when the video is out.</p>
      <button type="button" class="pause" data-pause hidden>Pause motion</button>
    </div>`;
}

function paragraphs(text: string): Html[] {
  return text.split(/\n\s*\n/).map((block) => html`<p>${block.split("\n").map((line, i) => html`${i > 0 ? html`<br />` : ""}${line}`)}</p>`);
}

function linkList({ video, links }: Release): Html | string {
  const all = [...(video ? [{ label: "Watch on YouTube", url: `https://youtu.be/${video.id}` }] : []), ...links];
  return html`
    <nav class="links" aria-label="Links">
      <ul>
        ${all.map(({ label, url }) => html`<li><a href="${url}" rel="noopener">${raw(iconFor(url))}<span>${label}</span><small>${hostOf(url)}</small></a></li>`)}
        <li><button type="button" data-share hidden>${raw(SHARE_ICON)}<span>Share this page</span><small data-share-note></small></button></li>
      </ul>
    </nav>`;
}

function credits(release: Release): Html {
  return html`
    <section class="credits" aria-label="Credits">
      <dl>${release.credits.map(({ role, name }) => html`<div><dt>${role}</dt><dd>${name}</dd></div>`)}</dl>
    </section>`;
}

function titleSize(title: string): string {
  const length = [...title].length;
  if (length <= 22) return "title title--short";
  return length <= 48 ? "title" : "title title--long";
}

function hostOf(url: string): string {
  return new URL(url).hostname.replace(/^www\./, "");
}

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(
    new Date(iso),
  );
}

interface Document {
  title: string;
  head: Html;
  main: Html;
  data: Record<string, string | boolean>;
}

async function respond(status: number, { title, head, main, data }: Document): Promise<Response> {
  const nonce = crypto.randomUUID();
  const page = await html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>${title}</title>
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
        <link rel="stylesheet" href="${FONTS}" />
        <style>${raw(styles)}</style>
        ${head}
      </head>
      <body data-slug="${data.slug ?? ""}" data-waiting="${data.waiting === true}">
        ${main}
        <script nonce="${nonce}">${raw(script)}</script>
        <script type="module" src="${BACKDROP_SCRIPT}"></script>
      </body>
    </html>`;
  return new Response(String(page), {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-cache",
      "referrer-policy": "strict-origin-when-cross-origin",
      "x-content-type-options": "nosniff",
      "content-security-policy": [
        "default-src 'none'",
        "img-src 'self' data: https://i.ytimg.com",
        "style-src 'unsafe-inline' https://fonts.googleapis.com",
        "font-src https://fonts.gstatic.com",
        `script-src 'self' 'nonce-${nonce}'`,
        "connect-src 'self'",
        "frame-src https://www.youtube-nocookie.com",
        "base-uri 'none'",
        "frame-ancestors 'self'",
      ].join("; "),
    },
  });
}
