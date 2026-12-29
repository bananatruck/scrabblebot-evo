// Checks on the static landing page in site/.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const site = new URL("../site/", import.meta.url);
const read = (f: string) => readFileSync(new URL(f, site), "utf8");
const BASE = "https://bananatruck.github.io/scrabblebot-evo/";
const PAGES = ["index.html", "privacy.html"];
const scripts = () => readdirSync(site).filter((f) => f.endsWith(".js"));
const text = (html: string) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

test("each page has one h1, a title, description, canonical and a same-origin policy", () => {
  const titles = new Set<string>();
  for (const page of PAGES) {
    const html = read(page);
    assert.equal(html.match(/<h1[\s>]/g)?.length, 1, `${page}: one h1`);
    assert.match(html, /<html lang="en">/);
    titles.add(html.match(/<title>(.+?)<\/title>/)![1]!);
    assert.match(html, /<meta name="description" content="[^"]{50,170}">/, `${page}: description`);
    const url = page === "index.html" ? BASE : BASE + page;
    assert.ok(html.includes(`<link rel="canonical" href="${url}">`), `${page}: canonical`);
    assert.match(html, /http-equiv="Content-Security-Policy" content="default-src 'self'/);
    // That policy blocks inline styles, so none may be written.
    assert.doesNotMatch(html, /<style|\sstyle=/, `${page}: inline style`);
  }
  assert.equal(titles.size, PAGES.length);
});

test("the landing page carries Open Graph, Twitter and JSON-LD data", () => {
  const html = read("index.html");
  for (const tag of ["og:title", "og:description", "og:url", "og:image", "og:type"]) assert.ok(html.includes(`property="${tag}"`), tag);
  assert.ok(html.includes(`content="${BASE}og.png"`));
  assert.ok(html.includes('name="twitter:card" content="summary_large_image"'));
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]!);
  assert.equal(ld["@type"], "SoftwareApplication");
  assert.equal(ld.url, BASE);
  assert.equal(ld.aggregateRating, undefined);
});

test("og.png is 1200x630", () => {
  const png = readFileSync(new URL("og.png", site));
  assert.equal(png.toString("latin1", 1, 4), "PNG");
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
});

test("the sitemap lists both pages and the footer links to the privacy page", () => {
  const map = read("sitemap.xml");
  assert.ok(map.includes(`<loc>${BASE}</loc>`));
  assert.ok(map.includes(`<loc>${BASE}privacy.html</loc>`));
  assert.match(read("index.html"), /<footer[\s\S]*href="privacy.html"[\s\S]*<\/footer>/);
});

// The privacy page says: no cookies, no storage, no other hosts.
test("nothing on the site loads from another host", () => {
  for (const f of readdirSync(site).filter((f) => /\.(html|css|js)$/.test(f))) {
    const src = read(f);
    const loads = [
      ...src.matchAll(/<(?:script|img|source|iframe|video|audio|embed)\b[^>]*?\ssrc(?:set)?="([^"]+)"/g),
      ...src.matchAll(/<link\b(?![^>]*rel="canonical")[^>]*?\shref="([^"]+)"/g),
      ...src.matchAll(/url\(\s*["']?([^"')]+)/g),
      ...src.matchAll(/(?:fetch\(|import\s*\(|from\s+)\s*["']([^"']+)["']/g),
    ];
    for (const [, url] of loads) {
      assert.doesNotMatch(url!, /^(https?:)?\/\//, `${f} loads ${url}`);
      if (!url!.startsWith("data:")) assert.ok(existsSync(new URL(url!, site)), `${f}: missing ${url}`);
    }
    assert.doesNotMatch(src, /@import/);
  }
});

test("no script uses cookies, storage or a network channel other than fetching the match", () => {
  for (const f of scripts()) {
    assert.doesNotMatch(read(f), /document\.cookie|localStorage|sessionStorage|indexedDB|caches\.|serviceWorker|XMLHttpRequest|sendBeacon|WebSocket|EventSource/, f);
    const fetched = [...read(f).matchAll(/fetch\(([^)]*)\)/g)].map((m) => m[1]);
    for (const arg of fetched) assert.equal(arg, '"match.json"', f);
  }
});

test("the simulator figure never appears without the live figure", () => {
  const body = text(read("index.html"));
  for (const figure of ["73.3%", "34%", "17%", "99%", "31%", "67%"]) assert.ok(body.includes(figure), figure);
  assert.match(body, /recorded during the event/i);
  assert.match(body, /no licence/i);
});

const match = () => JSON.parse(read("match.json"));

test("the final standings in the HTML match the exported match", () => {
  const m = match();
  const end = m.events.at(-1);
  const html = read("index.html");
  const rows = [...html.matchAll(/<tr data-seat="(\d)">([\s\S]*?)<\/tr>/g)];
  assert.equal(rows.length, m.players.length);
  for (const [, seat, row] of rows) {
    const s = Number(seat);
    const cells = [...row!.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => c[1]!.replace(/<[^>]+>/g, "").trim());
    assert.deepEqual(cells, [String(end.places[s]), m.players[s].name, String(end.scores[s]), String(end.state.balances[s])]);
  }
});

test("every step of the match has a sentence, and auctions can be jumped between", async () => {
  const { narrate, auctionStarts } = await import(new URL("replay.js", site).href);
  const m = match();
  for (let i = 0; i < m.events.length; i++) {
    const line = narrate(m, i);
    assert.ok(line.length > 5, `step ${i}`);
    assert.doesNotMatch(line, /undefined|NaN|null/, `step ${i}: ${line}`);
  }
  const starts = auctionStarts(m);
  assert.equal(starts.length, 68);
  assert.ok(starts.every((i: number) => m.events[i].type === "auction"));
});

// WCAG AA, on the colour pairs the stylesheet uses for text.
test("text colours have at least 4.5:1 contrast", () => {
  const css = read("style.css");
  const vars = Object.fromEntries([...css.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\b/g)].map((m) => [m[1], m[2]!]));
  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const pairs = [
    ["ink", "paper"], ["ink", "card"], ["soft", "paper"], ["soft", "card"], ["link", "paper"], ["link", "card"],
    ["on-floor", "floor"], ["on-floor-soft", "floor"], ["lamp", "floor"], ["ink", "lamp"], ["sim", "paper"], ["live", "paper"],
  ];
  for (const [fg, bg] of pairs) {
    const [a, b] = [lum(vars[fg!]!), lum(vars[bg!]!)];
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    assert.ok(ratio >= 4.5, `${fg} on ${bg}: ${ratio.toFixed(2)}`);
  }
});
