/* ==========================================================
   PIMTC: App
   Hash-based router + Google Sheets data layer with local
   JSON fallback (also used to seed offline cache).
   ========================================================== */

/* --------- CONFIG ---------
   Paste your deployed Google Apps Script Web App URL below to
   go live with Google Sheets data. Leave empty to use the
   bundled /data/*.json files only. See apps-script/Code.gs
   and README.md for setup steps.
*/
const CONFIG = {
  SHEETS_API_URL: "https://script.google.com/macros/s/AKfycbzWz5uKVyLOxxQPCpf9PKPW9Nj4JrrN7cUKxGeXl2v0H4I1_ScsULnsucwZ9Q6cJIACGA/exec",
  CACHE_TTL_MS: 5 * 60 * 1000,
  LIVE_REFRESH_TTL_MS: 15 * 1000,
  LIVE_BACKGROUND_REFRESH_MS: 30 * 1000,
  DATA_FALLBACK_DELAY_MS: 1600,
  SEASON: "2026",
  VERSION: "pimtc-v17.0.0",
  SNAPSHOT_URL: "data/latest-data.json"
};

const state = { cache: {}, snapshotPromise: null, liveAutoRefreshTimer: null };
const PERSIST_PREFIX = "pimtc_cache_";
const LIVE_ITEMS = [
  { key: "live", local: "data/live.json" },
  { key: "updates", local: "data/updates.json" },
  { key: "liveStandings", local: "data/live-standings.json" },
  { key: "schedule", local: "data/schedule.json" }
];
const LIVE_KEYS = LIVE_ITEMS.map((item) => item.key);

function cacheFresh(entry) {
  return entry && Date.now() - entry.time < CONFIG.CACHE_TTL_MS;
}

function normalizePublishedAt(value) {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
}

function readPersistentCache(key) {
  try {
    const raw = localStorage.getItem(PERSIST_PREFIX + key);
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (!cacheFresh(entry)) return null;
    return entry;
  } catch (e) {
    return null;
  }
}

function rememberData(key, data, source = "network", publishedAt = null) {
  if (data && typeof data === "object" && data.error) {
    console.warn(`Ignoring ${source} data for ${key}: ${data.error}`);
    return state.cache[key]?.data ?? data;
  }
  const entry = {
    data,
    time: Date.now(),
    source,
    publishedAt: normalizePublishedAt(publishedAt)
  };
  state.cache[key] = entry;
  try { localStorage.setItem(PERSIST_PREFIX + key, JSON.stringify(entry)); } catch (e) {}
  return data;
}

function getCacheEntry(key) {
  const memory = state.cache[key];
  if (cacheFresh(memory)) return memory;
  const persistent = readPersistentCache(key);
  if (persistent) {
    state.cache[key] = persistent;
    return persistent;
  }
  return null;
}

function lastUpdatedLabel(keys) {
  const times = keys.map((key) => state.cache[key]?.publishedAt || state.cache[key]?.time).filter(Boolean);
  if (!times.length) return "";
  const latest = Math.max(...times);
  return new Date(latest).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function dataSourceStatus(keys, freshnessMs = CONFIG.CACHE_TTL_MS) {
  const entries = keys.map((key) => state.cache[key]).filter(Boolean);
  if (!entries.length) return { label: "Loading", detail: "Waiting for data", isFreshSheet: false };
  const now = Date.now();
  const ages = entries.map((entry) => now - (entry.time || 0));
  const newest = Math.min(...ages);
  const oldest = Math.max(...ages);
  const sources = new Set(entries.map((entry) => entry.source || "unknown"));
  const checked = lastUpdatedLabel(keys);

  if ([...sources].every((source) => source === "network") && oldest <= freshnessMs) {
    return { label: "Latest Google Sheet", detail: checked ? `Checked ${checked}` : "Fresh API data", isFreshSheet: true };
  }
  if (sources.has("network")) {
    return { label: "Cached Google Sheet", detail: checked ? `Last checked ${checked}` : "Browser cache", isFreshSheet: false };
  }
  if (sources.has("snapshot")) {
    return { label: "GitHub snapshot", detail: checked ? `Published ${checked}` : "Static snapshot", isFreshSheet: false };
  }
  if ([...sources].some((source) => String(source).includes("local"))) {
    return { label: "Local fallback", detail: "Bundled offline data", isFreshSheet: false };
  }
  return { label: "Cached data", detail: checked ? `Cached ${checked}` : "Browser cache", isFreshSheet: false };
}

function setLiveRefreshNote(status, checking = false) {
  const el = document.getElementById("liveDataSourceNote");
  if (!el || !status) return;
  el.innerHTML = `Data source <b>${esc(status.label)}</b>${status.detail ? ` · ${esc(status.detail)}` : ""}${checking ? " · checking Google Sheet…" : ""}`;
  el.classList.toggle("is-live", Boolean(status.isFreshSheet));
  el.classList.toggle("is-cache", !status.isFreshSheet);
}

function clearLiveAutoRefresh() {
  if (state.liveAutoRefreshTimer) {
    clearInterval(state.liveAutoRefreshTimer);
    state.liveAutoRefreshTimer = null;
  }
}

async function loadSnapshot() {
  if (!CONFIG.SNAPSHOT_URL) return null;
  if (!state.snapshotPromise) {
    state.snapshotPromise = fetch(CONFIG.SNAPSHOT_URL, { cache: "default" })
      .then((res) => {
        if (!res.ok) throw new Error("snapshot unavailable");
        return res.json();
      })
      .catch((e) => {
        console.warn("Static data snapshot unavailable; continuing with API/local fallback.", e);
        return null;
      });
  }
  return state.snapshotPromise;
}

async function loadSnapshotItems(items) {
  const snapshot = await loadSnapshot();
  const bundle = snapshot?.data || snapshot;
  if (!bundle || typeof bundle !== "object") return 0;
  let count = 0;
  items.forEach(({ key }) => {
    if (Object.prototype.hasOwnProperty.call(bundle, key) && bundle[key] !== undefined) {
      rememberData(key, bundle[key], "snapshot", snapshot.publishedAt || snapshot.generatedAt);
      count += 1;
    }
  });
  return count;
}

function notifyBackgroundRefresh(keys) {
  window.dispatchEvent(new CustomEvent("pimtc:background-refresh", { detail: { keys } }));
}

/* --------- Data layer --------- */
async function fetchJSON(localPath, sheetAction) {
  const cacheKey = sheetAction || localPath;
  const cached = getCacheEntry(cacheKey);
  if (cached) return cached.data;

  let networkPromise = null;
  if (CONFIG.SHEETS_API_URL && sheetAction) {
    const url = `${CONFIG.SHEETS_API_URL}?action=${sheetAction}`;
    networkPromise = fetch(url, { cache: "no-store" })
      .then((res) => {
        if (!res.ok) throw new Error("bad response");
        return res.json();
      })
      .then((data) => {
        rememberData(cacheKey, data, "network");
        notifyBackgroundRefresh([cacheKey]);
        return data;
      })
      .catch((e) => {
        console.warn(`Sheets fetch failed for ${sheetAction}; using snapshot/local fallback if available.`, e);
        return null;
      });
  }

  const loaded = await loadSnapshotItems([{ key: cacheKey, local: localPath }]);
  if (loaded) {
    networkPromise?.catch(() => {});
    return state.cache[cacheKey].data;
  }

  if (networkPromise) {
    const data = await networkPromise;
    if (data !== null) return data;
  }

  const res = await fetch(localPath);
  const data = await res.json();
  return rememberData(cacheKey, data, "local");
}

/* Fetches several sheetAction keys in a single Apps Script round-trip instead
   of one request per key (Apps Script cold-starts are slow, and several
   simultaneous requests from one visitor don't reliably run in parallel).
   Shares the same in-memory cache as fetchJSON, so a key fetched here is
   also a cache hit later if some other page calls its individual getX(). */
async function loadLocalBundleItems(items, source = "local") {
  await Promise.all(items.map(async ({ key, local }) => {
    const res = await fetch(local);
    rememberData(key, await res.json(), source);
  }));
}

function fetchBundleFromSheets(items) {
  if (!CONFIG.SHEETS_API_URL || !items.length) return null;
  const keyParam = items.map((i) => i.key).join(",");
  const url = `${CONFIG.SHEETS_API_URL}?action=bundle&keys=${encodeURIComponent(keyParam)}`;
  return fetch(url, { cache: "no-store" })
    .then((res) => {
      if (!res.ok) throw new Error("bad response");
      return res.json();
    })
    .then((data) => {
      items.forEach(({ key }) => {
        if (Object.prototype.hasOwnProperty.call(data, key)) rememberData(key, data[key], "network");
      });
      return true;
    });
}

/* Fetches several sheetAction keys in a single Apps Script round-trip.
   v16: the first render uses the GitHub-hosted static snapshot when available,
   then Apps Script refreshes in the background. This avoids slow public first
   loads caused by Apps Script cold starts while preserving live Sheet data. */
async function fetchBundle(items) {
  let stale = items.filter(({ key }) => !getCacheEntry(key));

  if (stale.length) {
    const networkPromise = fetchBundleFromSheets(stale);
    networkPromise?.catch(() => {}); // offline: handled below, once the snapshot has loaded
    const snapshotCount = await loadSnapshotItems(stale);

    stale = items.filter(({ key }) => !getCacheEntry(key));

    if (snapshotCount > 0) {
      if (stale.length) await loadLocalBundleItems(stale, "local-after-partial-snapshot");
      networkPromise?.then(() => notifyBackgroundRefresh(items.map((i) => i.key))).catch((e) => {
        console.warn("Background Sheet refresh failed after snapshot load.", e);
      });
    } else if (networkPromise) {
      const quickResult = await Promise.race([
        networkPromise.catch((e) => {
          console.warn("Bundle fetch failed, falling back to local data.", e);
          return false;
        }),
        new Promise((resolve) => setTimeout(() => resolve("timeout"), CONFIG.DATA_FALLBACK_DELAY_MS))
      ]);

      if (quickResult === "timeout") {
        await loadLocalBundleItems(stale, "local-quick");
        networkPromise.then(() => notifyBackgroundRefresh(items.map((i) => i.key))).catch(() => {});
      } else if (quickResult === false) {
        await loadLocalBundleItems(stale, "local");
      }
    } else if (stale.length) {
      await loadLocalBundleItems(stale, "local");
    }
  }

  // A key the Sheet script doesn't know yet (such as "events" before the script
  // is redeployed) comes back as an error and isn't cached. Use the local copy.
  const missing = items.filter(({ key }) => !state.cache[key]);
  if (missing.length) await loadLocalBundleItems(missing, "local");

  const result = {};
  items.forEach(({ key }) => { result[key] = state.cache[key].data; });
  return result;
}

const LOCAL_FILES = {
  home: "home", men: "men", women: "women", doubles: "doubles", tournaments: "tournaments", results: "results",
  standings: "standings", playoffs: "playoffs", live: "live", updates: "updates", events: "events", gallery: "gallery", homeGallery: "home-gallery"
};
const getData = (...keys) => fetchBundle(keys.map((key) => ({ key, local: `data/${LOCAL_FILES[key]}.json` })));

/* --------- Helpers --------- */
function esc(str) {
  return String(str ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* Lighter copies of the club photos in /media. The Google Sheet keeps pointing
   at the full-size originals; photos not listed here load from their own URL. */
const SMALL_PHOTOS = {
  "RPsPPb0.jpg": ["media/small/RPsPPb0.jpg", 1600, 1067],
  "ZddSRle.jpg": ["media/small/ZddSRle.jpg", 1600, 1067],
  "GtjaBpC.jpg": ["media/small/GtjaBpC.jpg", 1024, 1536],
  "Q3zga5E.jpg": ["media/small/Q3zga5E.jpg", 853, 1280],
  "df2dbf64-b854-4b70-90bb-d3f3be9ba507.png": ["media/small/df2dbf64-b854-4b70-90bb-d3f3be9ba507.jpg", 1122, 1402]
};

function photoImg(url, alt, loading = "lazy") {
  const clean = String(url || "");
  const own = clean.match(/(?:osaftari-source\.github\.io\/PIMTC\/|^)media\/([^/?#]+)$/i);
  const small = own && SMALL_PHOTOS[own[1]];
  return small
    ? `<img src="${small[0]}" width="${small[1]}" height="${small[2]}" alt="${esc(alt)}" loading="${loading}">`
    : `<img src="${esc(clean)}" alt="${esc(alt)}" loading="${loading}">`;
}

/* Sheet dates are YYYY-MM-DD. Anything else ("July 2026") is shown as typed. */
function formatDate(value) {
  const m = String(value || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return String(value || "");
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" })
    .format(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function pairName(name) {
  return String(name || "").replace(/\s*\/\s*/g, " & ");
}

/* The five pages offered at the bottom of every page and in the menu. */
const PAGES = [
  ["schedule", "Schedule", "Tournaments, friendlies and training"],
  ["rankings", "Rankings", "Every player, every record"],
  ["results", "Results", "Finals, semifinals and rounds"],
  ["tournaments", "Tournaments", "Format, groups and standings"],
  ["gallery", "Gallery", "Photos and posters"],
  ["contact", "Contact", "Join us or find the court"]
];

function pageLinks(withHome = true) {
  const list = withHome ? [["home", "Home", "Back to the start"], ...PAGES] : PAGES;
  const here = currentRoute();
  return `<nav class="pages" aria-label="Pages">${list.map(([route, name, note]) =>
    `<a href="#/${route}"${route === here ? ' aria-current="page"' : ""}><b>${name}</b><span>${note}</span></a>`).join("")}</nav>`;
}

function pageHead(title, lede = "") {
  return `<header class="page-top${title.length > 14 ? " is-long" : title.length > 10 ? " is-mid" : ""}">${lede ? `<p>${lede}</p>` : ""}<h1>${title}</h1></header>`;
}

/* Every page except Home, Live and Site health is a title, a white sheet and the page links. */
function page(title, lede, body) {
  return `${pageHead(title, lede)}
    <div class="light sheet"><div class="inner">${body}</div></div>
    <section class="links"><h2 class="big">Next page</h2>${pageLinks()}</section>`;
}

const emptyNote = (text) => `<div class="state-msg">${text}</div>`;

/* --------- Media embeds for the Live update feed --------- */
function youtubeId(url) {
  const m = String(url || "").match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/))([\w-]{6,})/);
  return m ? m[1] : null;
}

let igScriptLoaded = false;
function ensureInstagramEmbedScript() {
  if (igScriptLoaded) {
    if (window.instgrm) window.instgrm.Embeds.process();
    return;
  }
  igScriptLoaded = true;
  const s = document.createElement("script");
  s.src = "https://www.instagram.com/embed.js";
  s.async = true;
  s.onload = () => window.instgrm && window.instgrm.Embeds.process();
  document.body.appendChild(s);
}

function embedBlock(update) {
  const type = (update.type || "text").toLowerCase();
  const url = update.url || "";

  if (type === "youtube" && url) {
    const id = youtubeId(url);
    if (id) return `<div class="embed-wrap yt"><iframe src="https://www.youtube-nocookie.com/embed/${id}" title="Video update" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>`;
  }
  if (type === "instagram" && url) {
    return `<div class="embed-wrap ig"><blockquote class="instagram-media" data-instgrm-permalink="${esc(url)}" data-instgrm-version="14" style="width:100%;"></blockquote></div>`;
  }
  if (type === "photo" && url) {
    return `<div class="embed-wrap photo">${photoImg(url, update.caption || update.event || "Club photo")}</div>`;
  }
  if (url) {
    return `<a class="plain" href="${esc(url)}" target="_blank" rel="noopener">Open link</a>`;
  }
  return "";
}

function updateCard(u, isLatest = false) {
  return `
    <div class="update-card ${isLatest ? "is-latest" : ""}">
      <div class="update-date">${esc(formatDate(u.date))}</div>
      <h3 class="update-round">${esc(u.round || "")}</h3>
      ${u.caption ? `<p class="update-caption">${esc(u.caption)}</p>` : ""}
      ${embedBlock(u)}
    </div>`;
}

/* --------- Rankings: every match is a ball, won ones are filled --------- */
const byRank = (rows) => [...(Array.isArray(rows) ? rows : [])].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));

function rankRow(p) {
  const wins = Number(p.wins) || 0, losses = Number(p.losses) || 0, total = wins + losses;
  const note = p.partner || p.pair
    ? [p.result, p.partner ? `with ${p.partner}` : ""].filter(Boolean).join(", ")
    : p.dept || "";
  return `<li class="row"><span class="no">${esc(p.rank ?? "-")}</span>
    <div><h3>${esc(p.name || p.player || pairName(p.pair))}</h3>${note ? `<p>${esc(note)}</p>` : ""}</div>
    <span class="rec" role="img" aria-label="${wins} won, ${losses} lost">${wins}&ndash;${losses}</span>
    <span class="dots" style="--n:${total}" aria-hidden="true">${Array.from({ length: Math.min(total, 40) }, (_, i) => `<i${i < wins ? ' class="won"' : ""} style="--i:${i}"></i>`).join("")}</span></li>`;
}

/* The full Rankings page adds playing style, racket and points under each name. */
function rankDetails(p) {
  const diff = Number(p.diff);
  return [
    p.plays, p.racket, p.age ? `Age ${p.age}` : "",
    p.points !== undefined && p.points !== "" ? `${p.points} points` : "",
    p.diff !== undefined && p.diff !== "" && Number.isFinite(diff) ? `Game difference ${diff > 0 ? "+" : ""}${diff}` : ""
  ].filter(Boolean).join(", ");
}

function rankList(rows, detailed = false) {
  if (!rows.length) return emptyNote("No players have been ranked yet.");
  return `<ol>${rows.map((p) => {
    const details = detailed && rankDetails(p);
    return details ? rankRow(p).replace('<span class="rec"', `<span class="details">${esc(details)}</span><span class="rec"`) : rankRow(p);
  }).join("")}</ol>`;
}

/* --------- Upcoming events (the Events tab of the Sheet) --------- */
const EVENT_KINDS = { all: "All", tournament: "Tournaments", friendly: "Friendlies", training: "Training" };
const EVENT_NAMES = { tournament: "Tournament", friendly: "Friendly match", training: "Training" };
let eventKind = "all";

const dayOf = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };

function upcomingEvents(events) {
  const today = new Date().setHours(0, 0, 0, 0);
  return (Array.isArray(events) ? events : [])
    .filter((e) => isIsoDate(e.date) && e.title && dayOf(e.date) >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || String(a.time || "").localeCompare(String(b.time || "")));
}

function eventRow(e) {
  const d = dayOf(e.date), now = new Date();
  const away = Math.round((d - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
  const time = /^\d{1,2}:\d{2}$/.test(e.time || "") ? e.time.padStart(5, "0") : "";
  const place = e.place || "PIM Tennis Arena";
  const kind = EVENT_NAMES[e.kind] ? e.kind : "training";
  const start = e.date.replace(/-/g, "");
  // Two hours long in the calendar when a time is given, otherwise the whole day.
  let dates;
  if (time) {
    const end = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Number(time.slice(0, 2)) + 2, Number(time.slice(3)));
    const p = (n) => String(n).padStart(2, "0");
    dates = `${start}T${time.replace(":", "")}00/${end.getFullYear()}${p(end.getMonth() + 1)}${p(end.getDate())}T${p(end.getHours())}${p(end.getMinutes())}00`;
  } else {
    const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    dates = `${start}/${next.getFullYear()}${String(next.getMonth() + 1).padStart(2, "0")}${String(next.getDate()).padStart(2, "0")}`;
  }
  const calendar = "https://calendar.google.com/calendar/render?" + new URLSearchParams({ action: "TEMPLATE", text: `PIMTC: ${e.title}`, dates, ctz: "Asia/Jakarta", location: place });
  const when = [d.toLocaleDateString("en-GB", { weekday: "long" }), time && `${time} WIB`, away === 0 ? "today" : away === 1 ? "tomorrow" : `in ${away} days`].filter(Boolean).join(", ");
  return `<li class="event ${kind}">
    <time datetime="${esc(e.date)}${time ? `T${time}` : ""}"><b>${d.getDate()}</b><span>${d.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</span></time>
    <div><span class="kind">${EVENT_NAMES[kind]}</span><h3>${esc(e.title)}</h3><p class="when">${when}</p>
    <p>${e.note ? `${esc(String(e.note).replace(/\.$/, ""))}. ` : ""}${esc(place)}.</p>
    <a href="${esc(calendar)}" target="_blank" rel="noopener">Add to calendar</a></div></li>`;
}

function eventsBlock(events, limit = Infinity) {
  const coming = upcomingEvents(events);
  if (!coming.length) return `<p class="none">No dates are set yet. New tournaments, friendly matches and training sessions will appear here.</p>`;
  const shown = coming.filter((e) => eventKind === "all" || e.kind === eventKind);
  return `<div class="tabs" role="group" aria-label="Show">${Object.entries(EVENT_KINDS).map(([k, n]) =>
      `<button type="button" data-event-kind="${k}" aria-pressed="${k === eventKind}">${n}</button>`).join("")}</div>
    ${shown.length ? `<ol>${shown.slice(0, limit).map(eventRow).join("")}</ol>` : `<p class="none">Nothing of this kind is planned yet.</p>`}
    ${shown.length > limit ? `<a class="plain" href="#/schedule">All ${shown.length} dates</a>` : ""}`;
}

/* One champion per category: the playoff winner, or first place in the last
   ungrouped round when a category has no final (the women's round robin). */
function championsList(playoffs = {}, standings = {}) {
  const labels = { men: "Men's singles", women: "Women's singles", doubles: "Doubles" };
  const cats = orderCats(new Set([...tournamentCats(playoffs), ...tournamentCats(standings)]));
  return cats.map((cat) => {
    const lastRound = Object.values(standings[cat] || {}).pop();
    const leader = Array.isArray(lastRound) ? lastRound.find((r) => Number(r.ranking) === 1) : null;
    const name = playoffs[cat]?.final?.winner || leader?.player || leader?.pair;
    return name ? { name: pairName(name), label: labels[cat] || catLabel(cat) } : null;
  }).filter(Boolean);
}

/* How each title was won: the final, or the top two of a round robin. */
function titleBoards(playoffs = {}, standings = {}) {
  const names = { men: "Men's", women: "Women's", doubles: "Doubles" };
  const cats = orderCats(new Set([...tournamentCats(playoffs), ...tournamentCats(standings)]));
  const boards = cats.map((cat) => {
    const label = names[cat] || catLabel(cat);
    const final = playoffs[cat]?.final;
    if (final?.winner) {
      const games = String(final.score || "").match(/(\d+)\D+(\d+)/);
      const loser = final.winner === final.p1 ? final.p2 : final.p1;
      if (!games || !loser) return null;
      const [high, low] = [Number(games[1]), Number(games[2])].sort((a, b) => b - a);
      return [`${label} final`, pairName(final.winner), high, pairName(loser), low];
    }
    const lastRound = Object.values(standings[cat] || {}).pop();
    const top = Array.isArray(lastRound) ? [...lastRound].sort((a, b) => a.ranking - b.ranking) : [];
    return top.length > 1 ? [`${label} round robin, matches won`, top[0].player || top[0].pair, top[0].w, top[1].player || top[1].pair, top[1].w] : null;
  }).filter(Boolean);
  return boards.map(([title, a, x, b, y], i) => `<article class="board" style="--k:${i}"><h3>${esc(title)}</h3><dl>
    <div class="win"><dt>${esc(a)}</dt><dd>${esc(x)}</dd></div><div><dt>${esc(b)}</dt><dd>${esc(y)}</dd></div></dl></article>`).join("");
}

function mapsLink(home = {}) {
  return home.lat && home.lng ? `https://www.google.com/maps?q=${encodeURIComponent(`${home.lat},${home.lng}`)}` : "";
}

const HOME_KEYS = ["home", "men", "women", "doubles", "events", "playoffs", "standings", "gallery", "homeGallery", "updates", "live"];
const RANK_CATS = [["men", "Men"], ["women", "Women"], ["doubles", "Doubles"]];
const PHOTO_NOTES = { "RPsPPb0.jpg": "The team at PIM Tennis Arena", "ZddSRle.jpg": "Ready for the next match" };
const INSTAGRAM = "https://www.instagram.com/pimtennisclub/";
const COURT = '<div class="half a"></div><div class="half b"></div>';

function homeHTML(data) {
  const { home, playoffs, standings, live } = data;
  const champions = championsList(playoffs, standings);
  const counts = [[data.men, "men in the singles rankings"], [data.women, "women in the singles rankings"], [data.doubles, "players in the doubles rankings"]]
    .filter(([rows]) => Array.isArray(rows) && rows.length);
  const photos = (data.homeGallery?.length ? [...data.homeGallery].sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))
    : (data.gallery || []).filter((g) => (g.type || "photo") === "photo" && g.url)).slice(0, 2);
  const posters = (data.updates || []).filter((u) => u.type === "photo" && u.url)
    .sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(-6);
  const boards = titleBoards(playoffs, standings);
  const maps = mapsLink(home);
  const isLive = (live?.status || "").toLowerCase() === "ongoing";

  return `<div class="home">
    <div class="play"><div class="pin">
      <div class="floor" aria-hidden="true"></div>
      <section class="serve"><h1>Work ends. Tennis begins.</h1><p>PIM Tennis Club, the tennis community of Pupuk Iskandar Muda in Lhokseumawe, Aceh.</p>
        <img class="still-crest" src="icons/crest.webp" width="840" height="782" alt="PIM Tennis Club crest: a crowned elephant in front of two rackets"></section>
      <section class="about"><p>Same colleagues. Different uniform.</p><p>On this court, everyone is a player.</p></section>
      <section class="rally" aria-label="The club in numbers"><ol>${counts.map(([rows, label]) => `<li><b>${rows.length}</b><span>${label}</span></li>`).join("")}</ol></section>
      <section class="champs"><img class="gold" src="icons/crest-gold.webp" width="600" height="559" alt=""><h2>And these are the champions.</h2>
        <ul>${champions.map((c) => `<li><b>${esc(c.name)}</b><span>${esc(c.label)}, ${CONFIG.SEASON}</span></li>`).join("")}</ul></section>
      <div class="court" aria-hidden="true">${COURT}</div>
    </div></div>
    <section class="flow next dark pad" data-sky="#0A1F3D #17447A"><div class="inner"><h2 class="big">Next on court</h2>
      <p class="lede">Tournaments, friendly matches and training.${upcomingEvents(data.events).length ? " Pick a date and come along." : ""}</p>
      ${isLive ? `<div class="now"><span class="live-badge"><span class="live-dot"></span>Live now</span><h3>${esc(live.name || "Tournament")}</h3><p>${esc(live.venue || "")}</p><a class="pill" href="#/live">Follow the scores</a></div>` : ""}
      <div data-events="4">${eventsBlock(data.events, 4)}</div></div></section>
    <section class="flow dark pad" data-sky="#17447A #0A1F3D"><div class="inner"><h2 class="big">The top five</h2>
      <p class="lede">Each ball is a match. Yellow ones were won, empty ones were lost.</p>
      <div class="tabs" role="tablist" aria-label="Top five">${RANK_CATS.map(([c, n], i) => `<button type="button" role="tab" id="top-${c}" aria-controls="topfive-${c}" aria-selected="${!i}" tabindex="${i ? -1 : 0}">${n}</button>`).join("")}</div>
      ${RANK_CATS.map(([c], i) => `<div role="tabpanel" id="topfive-${c}" aria-labelledby="top-${c}"${i ? " hidden" : ""}>${rankList(byRank(data[c]).slice(0, 5))}</div>`).join("")}
    </div></section>
    ${boards ? `<section class="flow titles pad" data-sky="#20568F #20568F"><div class="inner"><h2 class="big">How the titles were won</h2>${boards}</div></section>` : ""}
    ${posters.length ? `<section class="flow posters" data-sky="#20568F #20568F"><div class="inner"><h2 class="big">Match days</h2><div class="strip" tabindex="0" role="region" aria-label="Tournament posters">${posters.map((u) => photoImg(u.url, `Tournament poster, ${formatDate(u.date)}`)).join("")}</div></div></section>` : ""}
    <section class="people" aria-label="Our players"><div class="pin">${photos.map((p, i) => {
      const note = p.caption || PHOTO_NOTES[String(p.url).split("/").pop()] || p.event || "";
      return `<figure style="--at:${i ? "72% 62%" : "30% 40%"}">${photoImg(p.url, note || "Club members on court", "eager")}${note ? `<figcaption>${esc(note)}</figcaption>` : ""}</figure>`;
    }).join("")}<div class="flood"></div></div></section>
    <section class="flow yellow join pad" data-sky="#D9E44A #D9E44A"><div class="inner"><h2>Come and play</h2>
      <p>Send us a message on Instagram with your name and whether you have played before.</p>
      <div class="go"><a class="pill" href="${esc(home.instagram || INSTAGRAM)}" target="_blank" rel="noopener">Message @pimtennisclub</a>${maps ? `<a class="plain" href="${esc(maps)}" target="_blank" rel="noopener">Find the court</a>` : ""}</div></div></section>
    <section class="flow links" data-sky="#20568F #2F7AC4"><div class="inner"><h2 class="big">See more</h2>${pageLinks(false)}</div></section>
  </div>`;
}

function rankingsHTML(data) {
  const cats = RANK_CATS.map(([c]) => c);
  const cat = selectedTab(cats);
  const ledes = { men: "Players in order. Each ball is a match: yellow for won, empty for lost.", doubles: "Each player is ranked on their pair's tournament results." };
  return page("Rankings", ledes[cat] || ledes.men, `${tabBar(cats, cat)}<div id="tabPanel" role="tabpanel" aria-labelledby="tab-${cat}">${rankList(byRank(data[cat]), true)}</div>`);
}

function scheduleHTML(data) {
  return page("Schedule", "Upcoming tournaments, friendly matches and training.", `<div data-events>${eventsBlock(data.events)}</div>`);
}

function formatStats(fmt, cat = "") {
  if (!fmt) return "";
  const pairs = cat === "doubles";
  const count = pairs ? (fmt.teams ?? fmt.players) : fmt.players;
  const facts = [
    [pairs ? "Pairs" : "Players", count],
    ["Sets per match", fmt.sets],
    ["Games per set", fmt.games],
    ["Tiebreak", fmt.tiebreak ? String(fmt.tiebreak).replace(/^(\d+)\s*pt\b/i, "$1 points") : ""]
  ].filter(([, value]) => value !== undefined && value !== null && value !== "");
  return `<dl class="facts">${facts.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl>`;
}

function standingsTable(rows, caption = "Tournament standings", entityLabel = "Player") {
  return `<div class="table-scroll"><table class="standings-table">
    <caption>${esc(caption)}</caption>
    <thead><tr><th scope="col">#</th><th scope="col">${esc(entityLabel)}</th><th scope="col">MP</th><th scope="col">W</th><th scope="col">Pts</th></tr></thead>
    <tbody>
      ${rows.map((r) => `
        <tr class="${r.qualified ? "qualified" : r.qualified === false ? "eliminated" : ""}">
          <td data-label="#">${r.ranking}</td>
          <td data-label="${esc(entityLabel)}" class="p-name">${esc(r.player)}${r.nickname ? ` <span class="nick">(${esc(r.nickname)})</span>` : ""}</td>
          <td data-label="MP">${r.mp}</td><td data-label="W">${r.w}</td><td data-label="Pts">${r.points}</td>
        </tr>`).join("")}
    </tbody>
  </table></div>`;
}

function standingsBlock(roundName, roundData, cat = "") {
  const entityLabel = cat === "doubles" ? "Pair" : "Player";
  const isGrouped = !Array.isArray(roundData);
  return `
    <div class="round-block">
      <h2 class="round-title">${esc(roundName)} standings</h2>
      ${isGrouped
        ? `<div class="standings-grid">
            ${Object.entries(roundData).map(([group, rows]) => `
              <div class="standings-group">
                <h3>${esc(group)}</h3>
                ${standingsTable(rows, `${group} standings`, entityLabel)}
              </div>`).join("")}
          </div>
          <p class="standings-note"><span class="q">Went through to the next round</span></p>`
        : `<div class="narrow">${standingsTable(roundData, `${roundName} standings`, entityLabel)}</div>`
      }
    </div>`;
}

function pairTable(rows, caption = "Live pair standings") {
  return `<div class="table-scroll"><table class="standings-table pair-table">
    <caption>${esc(caption)}</caption>
    <thead><tr><th scope="col">#</th><th scope="col">Pair</th><th scope="col">MP</th><th scope="col">W</th><th scope="col">L</th><th scope="col">GW</th><th scope="col">GL</th><th scope="col">+/-</th><th scope="col">Pts</th></tr></thead>
    <tbody>
      ${rows.map((r) => `
        <tr>
          <td data-label="#">${r.ranking}</td>
          <td data-label="Pair" class="p-name">${esc(r.pair)}</td>
          <td data-label="MP">${r.mp}</td><td data-label="W">${r.w}</td><td data-label="L">${r.l}</td><td data-label="GW">${r.gw}</td><td data-label="GL">${r.gl}</td>
          <td data-label="+/-">${r.diff > 0 ? "+" : ""}${r.diff}</td><td data-label="Pts">${r.points}</td>
        </tr>`).join("")}
    </tbody>
  </table></div>`;
}

function pairStandingsBlock(roundName, groups) {
  return `
    <div class="round-block">
      <h2 class="round-title">${esc(roundName)} standings</h2>
      <div class="standings-grid">
        ${Object.entries(groups).map(([group, rows]) => `
          <div class="standings-group">
            <h3>${esc(group)}</h3>
            ${pairTable(rows, `${roundName} ${group} pair standings`)}
          </div>`).join("")}
      </div>
    </div>`;
}

function normalizeLiveRound(match) {
  const explicit = String(match?.round || "").trim().toLowerCase();
  const label = `${match?.team1 || ""} ${match?.team2 || ""}`.toLowerCase();
  if (/semi\s*-?\s*final|semifinal/.test(explicit) || /semi\s*-?\s*final|semifinal/.test(label)) return "Semifinal";
  if (/\bfinal\b/.test(explicit) || /\bfinal\b/.test(label)) return "Final";
  return explicit ? String(match.round).trim() : "Group Stage";
}

function getKnockoutMatches(matches = []) {
  return getSortedSchedule(matches).filter((match) => {
    const round = normalizeLiveRound(match);
    return round === "Semifinal" || round === "Final";
  });
}

function getCurrentLivePhase(matches = []) {
  const knockout = getKnockoutMatches(matches);
  if (!knockout.length) return "Group Stage";
  const earliestKnockout = Math.min(...knockout.map(scheduleDateTimeValue).filter(Number.isFinite));
  if (Number.isFinite(earliestKnockout) && Date.now() >= earliestKnockout) return "Knockout Stage";
  const groupStage = (Array.isArray(matches) ? matches : []).filter((m) => normalizeLiveRound(m) === "Group Stage");
  const hasUpcomingGroup = groupStage.some((m) => Number.isFinite(scheduleDateTimeValue(m)) && scheduleDateTimeValue(m) >= Date.now());
  return hasUpcomingGroup ? "Group Stage" : "Knockout Stage";
}

function knockoutMatchCard(match, index) {
  if (!match) {
    return `<article class="knockout-match-card is-tbc"><p>Match to be confirmed</p></article>`;
  }
  const round = normalizeLiveRound(match);
  const stageLabel = round === "Semifinal" ? `Semifinal ${index + 1}` : "Final";
  const placeholder = !match.team2 && /^semi\s*-?\s*final|^semifinal|^final$/i.test(String(match.team1 || "").trim());
  const team1 = placeholder ? "Pair TBC" : (match.team1 || "Pair TBC");
  const team2 = placeholder ? "Pair TBC" : (match.team2 || "Pair TBC");
  const winner = String(match.winner || "").trim();
  const score = String(match.score || "").trim();
  const meta = [formatDate(match.date), match.day, match.time, match.court].filter(Boolean).map(esc).join(", ");
  return `<article class="knockout-match-card ${winner ? "is-complete" : ""}">
    <div class="knockout-match-head">
      <span class="knockout-stage-label">${esc(stageLabel)}</span>
      ${score ? `<span class="knockout-score">${esc(score)}</span>` : ""}
    </div>
    <div class="knockout-team ${winner && winner.toLowerCase() === String(team1).toLowerCase() ? "is-winner" : ""}"><span>${esc(team1)}</span>${winner && winner.toLowerCase() === String(team1).toLowerCase() ? `<span class="winner-mark">Winner</span>` : ""}</div>
    <div class="knockout-team ${winner && winner.toLowerCase() === String(team2).toLowerCase() ? "is-winner" : ""}"><span>${esc(team2)}</span>${winner && winner.toLowerCase() === String(team2).toLowerCase() ? `<span class="winner-mark">Winner</span>` : ""}</div>
    ${meta ? `<div class="knockout-match-meta">${meta}</div>` : ""}
  </article>`;
}

function knockoutBracket(matches = []) {
  const semifinals = matches.filter((m) => normalizeLiveRound(m) === "Semifinal").slice(0, 2);
  const final = matches.find((m) => normalizeLiveRound(m) === "Final") || null;
  return `<div class="live-knockout-bracket" role="group" aria-label="Semifinals and final bracket">
    <div class="knockout-round knockout-semifinals">
      <div class="knockout-round-title">Semifinals</div>
      ${[0, 1].map((i) => knockoutMatchCard(semifinals[i] || null, i)).join("")}
    </div>
    <div class="knockout-connector" aria-hidden="true"></div>
    <div class="knockout-round knockout-final">
      <div class="knockout-round-title">Final</div>
      ${knockoutMatchCard(final, 0)}
    </div>
  </div>`;
}

function isSameScheduleMatch(a, b) {
  if (!a || !b) return false;
  return ["date", "time", "court", "team1", "team2"].every((key) => String(a[key] || "") === String(b[key] || ""));
}

function splitSchedule(matches = []) {
  const sorted = getSortedSchedule(matches);
  const now = Date.now();
  const upcoming = [];
  const earlier = [];
  const tbc = [];
  sorted.forEach((match) => {
    const value = scheduleDateTimeValue(match);
    if (!Number.isFinite(value)) {
      tbc.push(match);
    } else if (value >= now) {
      upcoming.push(match);
    } else {
      earlier.push(match);
    }
  });
  return { upcoming, earlier, tbc };
}

function scheduleTable(matches, { caption = "Match schedule", nextMatch = null, compact = false } = {}) {
  const rows = Array.isArray(matches) ? matches : [];
  if (!rows.length) return "";

  const matchCell = (m) => m.team2
    ? `<span class="schedule-match">${esc(m.team1)}<span class="vs">vs</span>${esc(m.team2)}</span>`
    : `<span class="schedule-match schedule-label">${esc(m.team1)}</span>`;

  const row = (m) => {
    const isNext = isSameScheduleMatch(m, nextMatch);
    return `
      <tr class="${isNext ? "is-next-match" : ""}">
        <td data-label="Date">${m.date
          ? `<span class="schedule-date">${esc(formatDate(m.date))}${m.day ? `<span class="day">${esc(m.day)}</span>` : ""}</span>${isNext ? `<span class="schedule-row-badge">Next</span>` : ""}`
          : `<span class="schedule-tbc-label">Date TBC</span>`}</td>
        <td data-label="Time">${m.time ? `<span class="schedule-time">${esc(m.time)}</span>` : ""}</td>
        <td data-label="Court">${m.court ? `<span class="schedule-court">${esc(m.court)}</span>` : `<span class="schedule-tbc-label">Court TBC</span>`}</td>
        <td data-label="Match">${matchCell(m)}</td>
      </tr>`;
  };

  return `<div class="table-scroll ${compact ? "is-compact-schedule" : ""}"><table class="schedule-table">
    <caption>${esc(caption)}</caption>
    <thead><tr><th scope="col">Date</th><th scope="col">Time</th><th scope="col">Court</th><th scope="col">Match</th></tr></thead>
    <tbody>${rows.map(row).join("")}</tbody>
  </table></div>`;
}

function schedulePanel(matches = []) {
  const allMatches = Array.isArray(matches) ? matches : [];
  if (!allMatches.length) return `<div class="state-msg">No matches scheduled yet.</div>`;

  const next = getNextMatch(allMatches);
  const { upcoming, earlier, tbc } = splitSchedule(allMatches);
  const upcomingOrTbc = [...upcoming, ...tbc];
  const upcomingHtml = upcomingOrTbc.length
    ? scheduleTable(upcomingOrTbc, { caption: "Upcoming match schedule", nextMatch: next })
    : `<div class="state-msg">No upcoming matches listed. Earlier scheduled matches are available below.</div>`;

  const earlierHtml = earlier.length
    ? `<details class="schedule-history">
        <summary><span>Earlier schedule</span><small>${earlier.length} match${earlier.length === 1 ? "" : "es"}</small></summary>
        ${scheduleTable(earlier.reverse(), { caption: "Earlier match schedule", compact: true })}
      </details>`
    : "";

  return `<div class="schedule-panel">
    ${upcomingHtml}
    ${earlierHtml}
  </div>`;
}


function scheduleDateTimeValue(match) {
  if (!match || !match.date) return Number.POSITIVE_INFINITY;
  const time = String(match.time || "00:00").trim() || "00:00";
  const parsed = Date.parse(`${match.date}T${time.length === 5 ? time : "00:00"}:00`);
  return Number.isNaN(parsed) ? Number.POSITIVE_INFINITY : parsed;
}

function getSortedSchedule(matches = []) {
  return [...(Array.isArray(matches) ? matches : [])].sort((a, b) => {
    const av = scheduleDateTimeValue(a);
    const bv = scheduleDateTimeValue(b);
    if (av !== bv) return av - bv;
    return String(a.time || "").localeCompare(String(b.time || ""));
  });
}

function getNextMatch(matches = []) {
  const now = Date.now();
  const sorted = getSortedSchedule(matches);
  const future = sorted.find((m) => Number.isFinite(scheduleDateTimeValue(m)) && scheduleDateTimeValue(m) >= now);
  return future || (Array.isArray(matches) ? matches.find((m) => !m.date) : null) || null;
}

function matchLabel(match) {
  if (!match) return "";
  return match.team2 ? `${match.team1} vs ${match.team2}` : (match.team1 || "Match TBC");
}

function nextMatchCard(match) {
  if (!match) {
    return `<div class="live-spotlight-card is-empty">
      <h2>No match scheduled</h2>
      <p>The next match will appear here once it has a date.</p>
    </div>`;
  }
  return `<div class="live-spotlight-card">
    <div class="live-spotlight-kicker"><span class="live-dot"></span>Next match</div>
    <h2>${esc(matchLabel(match))}</h2>
    <div class="live-spotlight-meta">
      ${match.date ? `<span>${esc(formatDate(match.date))}${match.day ? ` (${esc(match.day)})` : ""}</span>` : `<span>Date TBC</span>`}
      ${match.time ? `<span>${esc(match.time)}</span>` : ""}
      ${match.court ? `<span>${esc(match.court)}</span>` : ""}
    </div>
  </div>`;
}

function catLabel(cat) {
  if (cat === "men") return "Men";
  if (cat === "women") return "Women";
  return cat.charAt(0).toUpperCase() + cat.slice(1);
}

/* The tournaments data also carries plain text such as "title" and "venue".
   Only entries that hold a group of values are tournament categories. */
function tournamentCats(data) {
  return Object.keys(data || {}).filter((key) => data[key] && typeof data[key] === "object");
}

function orderCats(cats) {
  const priority = { men: 0, women: 1, doubles: 2 };
  return [...cats].sort((a, b) => (priority[a] ?? 2) - (priority[b] ?? 2) || a.localeCompare(b));
}

function tabBar(cats, selected) {
  return `<div class="tabs" role="tablist" aria-label="Category">${cats.map((c) =>
    `<button type="button" role="tab" id="tab-${esc(c)}" aria-controls="tabPanel" aria-selected="${c === selected}" tabindex="${c === selected ? "0" : "-1"}" data-cat="${esc(c)}">${esc(catLabel(c))}</button>`).join("")}</div>`;
}

/* The open tab lives in the address (#/results?tab=women), so it can be shared.
   The older addresses #/men, #/women and #/doubles open that tab of Rankings. */
function selectedTab(cats) {
  const [route, query] = location.hash.replace(/^#\//, "").split("?");
  const wanted = new URLSearchParams(query || "").get("tab") || route;
  return cats.includes(wanted) ? wanted : cats[0];
}

function tournamentsHTML({ tournaments: data, standings }) {
  const cats = orderCats(new Set([...tournamentCats(data), ...tournamentCats(standings)]));
  const lede = `Format, rounds and group standings from ${esc(data.venue || "PIM Tennis Arena")}.`;
  if (!cats.length) return page("Tournaments", lede, emptyNote("No tournaments published yet."));
  const cat = selectedTab(cats);
  const rounds = data[cat]?.rounds || [];
  const fmt = data[cat]?.format;
  const catStandings = standings[cat] || {};
  const rules = rounds.map((r) => `
    <div class="round-block"><h2 class="round-title">${esc(r.name)}</h2>
      <ul class="round-points">${(r.points || []).map((pt) => `<li>${esc(pt)}</li>`).join("")}</ul></div>`).join("");
  const body = formatStats(fmt, cat) + (rules ? `<div class="rules">${rules}</div>` : "")
    + Object.entries(catStandings).map(([name, round]) => standingsBlock(name, round, cat)).join("");
  return page("Tournaments", lede, `${tabBar(cats, cat)}<div id="tabPanel" role="tabpanel" aria-labelledby="tab-${esc(cat)}">${body || emptyNote("The format for this category hasn't been published yet.")}</div>`);
}

function bracketHTML(playoffs) {
  if (!playoffs || !playoffs.final) return "";
  const side = (m, name) => `<div class="match-side ${m.winner === name ? "winner" : ""}"><span>${esc(pairName(name))}</span>${m.winner === name ? `<small>Won</small>` : ""}</div>`;
  const matchCard = (m, label) => `
    <article class="match-card">
      <header><h3>${label}</h3><b class="score">${esc(m.score)}</b></header>
      ${side(m, m.p1)}
      ${side(m, m.p2)}
    </article>`;
  const semis = playoffs.semifinals || [];
  return `
    <div class="champion-panel">
      <p>Champion</p>
      <h2>${esc(pairName(playoffs.final.winner))}</h2>
    </div>
    <div class="bracket ${semis.length ? "" : "is-final-only"}">
      ${semis.length ? `<div class="bracket-col">${semis.map((m, i) => matchCard(m, `Semifinal ${i + 1}`)).join("")}</div>` : ""}
      <div class="bracket-col">${matchCard(playoffs.final, "Final")}</div>
    </div>`;
}

function resultsHTML({ results: data, playoffs }) {
  const cats = orderCats(new Set([...tournamentCats(data), ...tournamentCats(playoffs)]));
  const lede = "Finals, semifinals and round summaries for the season.";
  if (!cats.length) return page("Results", lede, emptyNote("No results published yet."));
  const cat = selectedTab(cats);
  const rows = data[cat] || [];
  const list = rows.length
    ? `<div class="result-list">${rows.map((r) => `<div class="result-row"><h3>${esc(r.round)}</h3><p>${esc(r.summary || "")}</p></div>`).join("")}</div>`
    : emptyNote("Results haven't been posted for this category yet.");
  return page("Results", lede, `${tabBar(cats, cat)}<div id="tabPanel" role="tabpanel" aria-labelledby="tab-${esc(cat)}">${bracketHTML(playoffs[cat])}<h2 class="round-title">Round by round</h2>${list}</div>`);
}

function completedLiveArchivePage(live = {}) {
  return page("No live tournament", `${esc(live.name || "The latest tournament")} has finished. Scores and standings will appear here when the next one starts.`,
    `<div class="go"><a class="pill" href="#/results">See the results</a><a class="plain" href="#/schedule">What's coming next</a></div>`);
}

async function renderLive() {
  const app = document.getElementById("app");
  app.innerHTML = `
    <header class="page-top is-long">
      <span class="live-badge" id="liveStatusBadge"><span class="live-dot"></span>Live</span>
      <h1 id="liveTitle">Loading&hellip;</h1>
      <p id="liveDesc"></p>
      <div class="live-meta" id="liveMeta"></div>
    </header>
    <div class="light">
    <section class="section live-spotlight-section" aria-label="Live tournament spotlight">
      <div class="wrap" id="nextMatchBody"><div class="skeleton" style="height:110px"></div></div>
    </section>
    <nav class="live-section-nav" aria-label="Live tournament sections">
      <button type="button" data-live-target="live-standings">Standings</button>
      <button type="button" data-live-target="live-knockout">Bracket</button>
      <button type="button" data-live-target="live-schedule">Schedule</button>
      <button type="button" data-live-target="live-updates">Updates</button>
    </nav>
    <section class="section live-compact-section" id="live-standings">
      <div class="wrap">
        <details class="live-details" open>
          <summary><h2>Standings</h2></summary>
          <div id="liveStandingsBody"><div class="skeleton" style="height:200px"></div></div>
        </details>
      </div>
    </section>
    <section class="section live-compact-section live-knockout-section" id="live-knockout" hidden>
      <div class="wrap">
        <details class="live-details" open>
          <summary><h2>Semifinals and final</h2></summary>
          <div id="liveKnockoutBody"><div class="skeleton" style="height:220px"></div></div>
        </details>
      </div>
    </section>
    <section class="section live-compact-section" id="live-schedule">
      <div class="wrap">
        <details class="live-details" open>
          <summary><h2>Upcoming matches</h2></summary>
          <div id="scheduleBody"><div class="skeleton" style="height:160px"></div></div>
        </details>
      </div>
    </section>
    <section class="section live-compact-section" id="live-updates">
      <div class="wrap">
        <details class="live-details" open>
          <summary><h2>Latest updates</h2></summary>
          <div class="update-feed" id="updateFeed"><div class="skeleton" style="height:120px; margin-bottom:20px;"></div></div>
        </details>
      </div>
    </section>
    </div>
    <section class="links"><h2 class="big">Next page</h2>${pageLinks()}</section>`;

  const initialData = await fetchBundle(LIVE_ITEMS);
  if ((initialData.live?.status || "").toLowerCase() !== "ongoing") {
    app.innerHTML = completedLiveArchivePage(initialData.live || {});
    return;
  }

  setupLiveSectionNavStickiness();
  populateLivePage(initialData);
  refreshLiveFromSheets({ visible: true });
  startLiveAutoRefresh();
}

function populateLivePage({ live = {}, updates = [], liveStandings = {}, schedule = [] } = {}) {
  const title = document.getElementById("liveTitle");
  const desc = document.getElementById("liveDesc");
  const meta = document.getElementById("liveMeta");
  const badge = document.getElementById("liveStatusBadge");
  if (!title || !desc || !meta || !badge) return;

  title.textContent = live.name || "Live Tournament";
  desc.textContent = live.description || "";
  badge.innerHTML = `<span class="live-dot"></span>Live`;
  if ((live.status || "").toLowerCase() !== "ongoing") {
    badge.innerHTML = `Completed`;
  }

  const fmt = live.format || {};
  const metaParts = [];
  if (live.venue) metaParts.push(`<span><b>${esc(live.venue)}</b></span>`);
  if (live.startDate) metaParts.push(`<span>Started <b>${esc(formatDate(live.startDate))}</b></span>`);
  if (fmt.teams) metaParts.push(`<span><b>${esc(fmt.teams)}</b> pairs</span>`);
  if (fmt.sets) metaParts.push(`<span><b>${esc(fmt.sets)}</b> set</span>`);
  if (fmt.games) metaParts.push(`<span><b>${esc(fmt.games)}</b> games</span>`);
  if (fmt.tiebreak) metaParts.push(`<span><b>${esc(fmt.tiebreak)}</b> tiebreak</span>`);
  const standingsBody = document.getElementById("liveStandingsBody");
  const roundNames = Object.keys(liveStandings || {});
  if (standingsBody) {
    standingsBody.innerHTML = roundNames.length
      ? roundNames.map((name) => pairStandingsBlock(name, liveStandings[name])).join("")
      : `<div class="state-msg">Standings haven't been posted yet.</div>`;
  }

  const knockoutSection = document.getElementById("live-knockout");
  const knockoutBody = document.getElementById("liveKnockoutBody");
  const knockoutMatches = getKnockoutMatches(schedule);
  if (knockoutSection && knockoutBody) {
    const hasKnockout = knockoutMatches.length > 0;
    knockoutSection.hidden = !hasKnockout;
    knockoutBody.innerHTML = hasKnockout
      ? knockoutBracket(knockoutMatches)
      : `<div class="state-msg">Knockout bracket has not been posted yet.</div>`;
  }

  const bracketNavButton = document.querySelector('[data-live-target="live-knockout"]');
  if (bracketNavButton) bracketNavButton.hidden = knockoutMatches.length === 0;

  const currentPhase = getCurrentLivePhase(schedule);
  if (currentPhase) metaParts.push(`<span class="live-phase-meta">Now playing <b>${esc(currentPhase)}</b></span>`);
  meta.innerHTML = metaParts.join("");

  const scheduleBody = document.getElementById("scheduleBody");
  if (scheduleBody) {
    scheduleBody.innerHTML = schedulePanel(schedule);
  }

  const nextMatchBody = document.getElementById("nextMatchBody");
  if (nextMatchBody) {
    nextMatchBody.innerHTML = nextMatchCard(getNextMatch(schedule));
  }

  const sorted = [...(Array.isArray(updates) ? updates : [])].sort((a, b) => {
    const d = String(b.date || "").localeCompare(String(a.date || ""));
    return d !== 0 ? d : (Number(a.order) || 0) - (Number(b.order) || 0);
  });

  const feed = document.getElementById("updateFeed");
  const VISIBLE_UPDATES = 5;
  if (!feed) return;

  if (!sorted.length) {
    feed.innerHTML = `<div class="state-msg">No updates have been posted yet.</div>`;
  } else {
    const visible = sorted.slice(0, VISIBLE_UPDATES);
    const rest = sorted.slice(VISIBLE_UPDATES);
    feed.innerHTML = visible.map((u, idx) => updateCard(u, idx === 0)).join("");
    if (visible.some((u) => (u.type || "").toLowerCase() === "instagram")) ensureInstagramEmbedScript();
    if (rest.length) {
      const moreBtn = document.createElement("button");
      moreBtn.className = "load-more-btn";
      moreBtn.textContent = `Show ${rest.length} older update${rest.length === 1 ? "" : "s"}`;
      moreBtn.addEventListener("click", () => {
        moreBtn.insertAdjacentHTML("beforebegin", rest.map((u) => updateCard(u, false)).join(""));
        moreBtn.remove();
        if (rest.some((u) => (u.type || "").toLowerCase() === "instagram")) ensureInstagramEmbedScript();
      });
      feed.appendChild(moreBtn);
    }
  }
}

async function refreshLiveFromSheets({ visible = false } = {}) {
  if (!CONFIG.SHEETS_API_URL) return false;
  if (!location.hash.startsWith("#/live")) return false;
  if (visible) setLiveRefreshNote(dataSourceStatus(LIVE_KEYS, CONFIG.LIVE_REFRESH_TTL_MS * 4), true);
  try {
    await fetchBundleFromSheets(LIVE_ITEMS);
    if (!location.hash.startsWith("#/live")) return true;
    const data = {};
    LIVE_KEYS.forEach((key) => { data[key] = state.cache[key]?.data; });
    populateLivePage(data);
    return true;
  } catch (e) {
    console.warn("Live Google Sheet refresh failed.", e);
    if (visible) setLiveRefreshNote(dataSourceStatus(LIVE_KEYS, CONFIG.LIVE_REFRESH_TTL_MS * 4), false);
    return false;
  }
}

function startLiveAutoRefresh() {
  clearLiveAutoRefresh();
  state.liveAutoRefreshTimer = setInterval(() => {
    if (!location.hash.startsWith("#/live")) {
      clearLiveAutoRefresh();
      return;
    }
    refreshLiveFromSheets({ visible: false });
  }, CONFIG.LIVE_BACKGROUND_REFRESH_MS);
}

let liveNavStickyCleanup = null;

function setupLiveSectionNavStickiness() {
  // v15.2.7: JS-pinned Live sub-nav.
  // Native CSS sticky is constrained by the parent container on the Live page,
  // so it disappears before the Updates section. This version fixes the nav
  // only after the user reaches it, keeps a same-height placeholder in the
  // original flow, and calculates the top position from the actual sticky header.
  if (liveNavStickyCleanup) {
    liveNavStickyCleanup();
    liveNavStickyCleanup = null;
  }

  const nav = document.querySelector(".live-section-nav");
  if (!nav) return;

  const placeholder = document.createElement("div");
  placeholder.className = "live-section-nav-placeholder";
  placeholder.setAttribute("aria-hidden", "true");
  nav.parentNode.insertBefore(placeholder, nav);

  let navStartY = 0;
  let ticking = false;

  const headerBottom = () => {
    const header = document.querySelector(".site-header");
    if (!header) return 0;
    const rect = header.getBoundingClientRect();
    return Math.max(0, Math.round(rect.bottom));
  };

  const setMeasurements = () => {
    const height = Math.ceil(nav.getBoundingClientRect().height || nav.offsetHeight || 0);
    nav.style.setProperty("--live-nav-height", `${height}px`);
    placeholder.style.setProperty("--live-nav-height", `${height}px`);
    nav.style.setProperty("--live-nav-fixed-top", `${headerBottom()}px`);
  };

  const pin = () => {
    if (nav.classList.contains("is-pinned")) return;
    placeholder.classList.add("is-active");
    nav.classList.add("is-pinned");
  };

  const unpin = () => {
    if (!nav.classList.contains("is-pinned")) return;
    nav.classList.remove("is-pinned");
    placeholder.classList.remove("is-active");
  };

  const update = () => {
    ticking = false;
    setMeasurements();
    const top = headerBottom();
    if (window.scrollY + top >= navStartY) pin();
    else unpin();
  };

  const requestUpdate = () => {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(update);
  };

  const recalc = () => {
    unpin();
    setMeasurements();
    navStartY = nav.getBoundingClientRect().top + window.scrollY;
    update();
  };

  window.addEventListener("scroll", requestUpdate, { passive: true });
  window.addEventListener("resize", recalc);
  recalc();

  liveNavStickyCleanup = () => {
    window.removeEventListener("scroll", requestUpdate);
    window.removeEventListener("resize", recalc);
    nav.classList.remove("is-pinned");
    nav.style.removeProperty("--live-nav-height");
    nav.style.removeProperty("--live-nav-fixed-top");
    placeholder.remove();
  };
}

function scrollToLiveSection(targetId) {
  const target = document.getElementById(targetId);
  if (!target) return;
  const details = target.querySelector("details");
  if (details) details.open = true;
  const header = document.querySelector(".site-header");
  const liveNav = document.querySelector(".live-section-nav");
  const headerOffset = (header ? header.getBoundingClientRect().height : 0) +
    (liveNav ? liveNav.getBoundingClientRect().height : 0) + 14;
  const top = target.getBoundingClientRect().top + window.scrollY - headerOffset;
  window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
}

function bindGlobalLiveSectionNav() {
  document.addEventListener("click", (event) => {
    const control = event.target.closest("[data-live-target]");
    if (!control) return;
    event.preventDefault();
    scrollToLiveSection(control.dataset.liveTarget);
  });
}

function galleryCard(item) {
  return `
    <div class="gallery-card">
      ${embedBlock(item)}
      ${item.caption || item.date ? `
        <div class="gallery-card-caption">
          ${item.caption ? esc(item.caption) : ""}
          ${item.date ? `<span class="gallery-card-date">${esc(formatDate(item.date))}</span>` : ""}
        </div>` : ""}
    </div>`;
}

function galleryHTML({ gallery: items }) {
  const lede = "Photos and videos of the club, on and off the court.";
  if (!items.length) return page("Gallery", lede, emptyNote("No photos have been posted yet."));
  const groups = {};
  items.forEach((item) => { (groups[item.event || "More photos"] ||= []).push(item); });
  const latest = (g) => g.reduce((max, i) => ((i.date || "") > max ? i.date : max), "");
  const order = Object.keys(groups).sort((a, b) => latest(groups[b]).localeCompare(latest(groups[a])));
  return page("Gallery", lede, order.map((event) => `
    <div class="gallery-group"><h2>${esc(event)}</h2><div class="gallery-grid">${groups[event].map(galleryCard).join("")}</div></div>`).join(""));
}

function contactHTML({ home }) {
  const maps = mapsLink(home);
  return page("Contact", "Join a session, enter the next tournament, or ask us anything about the club.", `
    <div class="ways">
      <div><h2>Message us</h2><p>Instagram is the quickest way to reach the club. Tell us your name and whether you have played before.</p>
        <a class="pill" href="${esc(home.instagram || INSTAGRAM)}" target="_blank" rel="noopener">Message @pimtennisclub</a></div>
      <div><h2>Visit the court</h2><address>PIM Tennis Arena<br>Pupuk Iskandar Muda, Lhokseumawe, Aceh</address>
        ${maps ? `<a class="pill" href="${esc(maps)}" target="_blank" rel="noopener">Open in Google Maps</a>` : ""}</div>
    </div>
    ${home.mapEmbed ? `<div class="map-frame"><iframe src="${esc(home.mapEmbed)}" loading="lazy" title="Map of the club's court"></iframe></div>` : ""}`);
}

async function fetchAppsScriptHealth() {
  if (!CONFIG.SHEETS_API_URL) return { ok: false, skipped: true, message: "Apps Script URL is not configured." };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${CONFIG.SHEETS_API_URL}?action=health`, { cache: "no-store", signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return { ok: true, data };
  } catch (error) {
    clearTimeout(timeout);
    return { ok: false, message: error?.name === "AbortError" ? "Apps Script health check timed out." : (error?.message || "Apps Script health check failed.") };
  }
}

function normalizeBundle(raw) {
  if (!raw || typeof raw !== "object") return {};
  return raw.data && typeof raw.data === "object" ? raw.data : raw;
}

function isIsoDate(value) {
  if (!value) return false;
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value).trim()) && !Number.isNaN(Date.parse(String(value).trim()));
}

function mediaUrlLooksDirect(type, url) {
  const clean = String(url || "").trim();
  if (!clean) return type === "text";
  if (type === "photo") {
    return /\.(jpg|jpeg|png|webp|gif|svg)(\?.*)?$/i.test(clean) || clean.includes("osaftari-source.github.io/PIMTC/media/");
  }
  if (type === "instagram") return /instagram\.com\/(p|reel|tv)\//i.test(clean);
  if (type === "youtube") return /(youtube\.com|youtu\.be)/i.test(clean);
  return true;
}

function addHealthIssue(issues, severity, area, message, detail = "") {
  issues.push({ severity, area, message, detail });
}

function evaluateSiteHealth(snapshot, apiHealth) {
  const data = normalizeBundle(snapshot);
  const issues = [];
  const expected = ["home", "men", "women", "doubles", "tournaments", "results", "standings", "playoffs", "live", "updates", "liveStandings", "schedule", "events", "gallery", "homeGallery"];

  expected.forEach((key) => {
    if (!Object.prototype.hasOwnProperty.call(data, key)) addHealthIssue(issues, "error", "Snapshot", `Missing data key: ${key}`);
  });

  if (!snapshot?.version) addHealthIssue(issues, "warn", "Snapshot", "Snapshot version is missing.");
  if (!snapshot?.publishedAt && !snapshot?.generatedAt) addHealthIssue(issues, "warn", "Snapshot", "Snapshot published/generated timestamp is missing.");

  const home = data.home || {};
  ["name", "tagline", "about"].forEach((field) => {
    if (!String(home[field] || "").trim()) addHealthIssue(issues, "warn", "Home", `Home.${field} is blank.`);
  });

  const live = data.live || {};
  if (!String(live.name || "").trim()) addHealthIssue(issues, "error", "Live", "Live tournament name is blank.");
  const liveStatus = String(live.status || "").trim().toLowerCase();
  if (liveStatus && !["ongoing", "completed"].includes(liveStatus)) addHealthIssue(issues, "warn", "Live", `Unknown live status: ${live.status}`, "Use ongoing or completed.");
  if (live.startDate && !isIsoDate(live.startDate)) addHealthIssue(issues, "warn", "Live", `Live startDate is not YYYY-MM-DD: ${live.startDate}`);

  const checkRankings = (key, rows) => {
    if (!Array.isArray(rows)) {
      addHealthIssue(issues, "error", key, `${key} data should be a list.`);
      return;
    }
    const ranks = new Map();
    rows.forEach((row, i) => {
      const n = i + 1;
      if (!String(row.name || "").trim()) addHealthIssue(issues, "error", key, `Row ${n} has blank player name.`);
      if (row.rank === "" || row.rank === undefined || row.rank === null || Number.isNaN(Number(row.rank))) {
        addHealthIssue(issues, "warn", key, `Row ${n} has invalid rank: ${row.rank ?? "blank"}`);
      } else {
        const rank = String(row.rank);
        if (ranks.has(rank)) addHealthIssue(issues, "warn", key, `Duplicate rank ${rank}.`, `Rows ${ranks.get(rank)} and ${n}.`);
        ranks.set(rank, n);
      }
      ["wins", "losses"].forEach((field) => {
        if (row[field] !== "" && row[field] !== undefined && Number.isNaN(Number(row[field]))) addHealthIssue(issues, "warn", key, `Row ${n} has invalid ${field}: ${row[field]}`);
      });
    });
  };
  checkRankings("Men", data.men || []);
  checkRankings("Women", data.women || []);
  // Doubles rankings are individual players, with pair/partner kept as context.
  checkRankings("Doubles", (data.doubles || []).map((row) => ({ ...row, name: row.name || row.player || row.pair })));

  const allowedMedia = ["text", "photo", "instagram", "youtube"];
  const checkMediaList = (area, rows) => {
    if (!Array.isArray(rows)) {
      addHealthIssue(issues, "error", area, `${area} data should be a list.`);
      return;
    }
    rows.forEach((row, i) => {
      const n = i + 1;
      const type = String(row.type || "text").trim().toLowerCase();
      if (!allowedMedia.includes(type)) addHealthIssue(issues, "error", area, `Row ${n} has invalid media type: ${row.type}`, "Use text, photo, instagram, or youtube.");
      if (area === "Updates" && !isIsoDate(row.date)) addHealthIssue(issues, "warn", area, `Row ${n} has invalid date: ${row.date || "blank"}`, "Use YYYY-MM-DD.");
      if (area === "Gallery" && row.date && !isIsoDate(row.date)) addHealthIssue(issues, "warn", area, `Row ${n} has invalid date: ${row.date}`, "Use YYYY-MM-DD or leave blank.");
      if (type !== "text" && !String(row.url || "").trim()) addHealthIssue(issues, "error", area, `Row ${n} has ${type} type but blank URL.`);
      if (!mediaUrlLooksDirect(type, row.url)) addHealthIssue(issues, "warn", area, `Row ${n} URL may not embed correctly.`, String(row.url || ""));
      if (area === "Updates" && !String(row.caption || "").trim()) addHealthIssue(issues, "warn", area, `Row ${n} has blank caption.`);
    });
  };
  checkMediaList("Updates", data.updates || []);
  checkMediaList("Gallery", data.gallery || []);
  checkMediaList("HomeGallery", data.homeGallery || []);

  const schedule = data.schedule || [];
  if (!Array.isArray(schedule)) {
    addHealthIssue(issues, "error", "Schedule", "Schedule data should be a list.");
  } else {
    schedule.forEach((row, i) => {
      const n = i + 1;
      ["date", "time", "court", "team1", "team2"].forEach((field) => {
        if (!String(row[field] || "").trim()) addHealthIssue(issues, "warn", "Schedule", `Row ${n} has blank ${field}.`);
      });
      if (row.date && !isIsoDate(row.date)) addHealthIssue(issues, "warn", "Schedule", `Row ${n} has invalid date: ${row.date}`, "Use YYYY-MM-DD.");
    });
  }

  ["tournaments", "results", "standings", "playoffs", "liveStandings"].forEach((key) => {
    const value = data[key];
    if (value && typeof value === "object" && !Array.isArray(value)) {
      Object.keys(value).forEach((category) => {
        if (!String(category || "").trim()) addHealthIssue(issues, "warn", key, `${key} contains a blank category name.`);
      });
    } else if (value !== undefined) {
      addHealthIssue(issues, "warn", key, `${key} should be grouped by category/round.`);
    }
  });

  if (apiHealth && !apiHealth.ok) addHealthIssue(issues, apiHealth.skipped ? "warn" : "error", "Apps Script", apiHealth.message || "Apps Script health check failed.");
  if (apiHealth?.ok && apiHealth.data?.status && !["ok", "healthy"].includes(String(apiHealth.data.status).toLowerCase())) {
    addHealthIssue(issues, "warn", "Apps Script", `Apps Script returned status: ${apiHealth.data.status}`);
  }

  const counts = {
    errors: issues.filter((i) => i.severity === "error").length,
    warnings: issues.filter((i) => i.severity === "warn").length,
    ok: issues.length === 0
  };
  return { issues, counts, data };
}

function healthStatusClass(counts) {
  if (counts.errors) return "bad";
  if (counts.warnings) return "warn";
  return "good";
}

function healthStatusText(counts) {
  if (counts.errors) return "Needs Fix";
  if (counts.warnings) return "Warnings";
  return "OK";
}

function healthIssueHTML(issue) {
  return `<div class="health-issue ${esc(issue.severity)}">
    <div><strong>${esc(issue.area)}</strong><span>${esc(issue.message)}</span>${issue.detail ? `<small>${esc(issue.detail)}</small>` : ""}</div>
  </div>`;
}


async function checkLiveDataSourceForHealth() {
  const started = Date.now();
  let networkOk = false;
  let message = "Live data source check did not run.";

  try {
    await loadSnapshotItems(LIVE_ITEMS);
    if (CONFIG.SHEETS_API_URL) {
      await fetchBundleFromSheets(LIVE_ITEMS);
      networkOk = true;
      message = `Fresh Google Sheet bundle checked in ${Date.now() - started} ms.`;
    } else {
      message = "Apps Script URL is not configured; using snapshot/local data.";
    }
  } catch (error) {
    message = error?.message || "Live Google Sheet bundle check failed.";
  }

  const status = dataSourceStatus(LIVE_KEYS, CONFIG.LIVE_REFRESH_TTL_MS * 4);
  return { ...status, networkOk, message };
}

async function renderHealth() {
  const app = document.getElementById("app");
  app.innerHTML = `
    ${pageHead("Site health", "Checks the GitHub snapshot, the Apps Script connection and common Google Sheet problems before visitors notice them.")}
    <div class="light"><section class="section">
      <div class="wrap" id="healthBody"><div class="skeleton" style="height:220px"></div></div>
    </section></div>`;

  const body = document.getElementById("healthBody");
  const [snapshot, apiHealth, liveSource] = await Promise.all([loadSnapshot(), fetchAppsScriptHealth(), checkLiveDataSourceForHealth()]);
  const result = evaluateSiteHealth(snapshot || {}, apiHealth);
  const statusClass = healthStatusClass(result.counts);
  const statusText = healthStatusText(result.counts);
  const snapshotVersion = snapshot?.version || "Unknown";
  const snapshotTime = snapshot?.publishedAt || snapshot?.generatedAt || "Unknown";
  const apiSummary = apiHealth?.ok ? "Reachable" : (apiHealth?.skipped ? "Skipped" : "Failed");

  body.innerHTML = `
    <div class="health-summary ${statusClass}">
      <div>
        <h2>${esc(statusText)}</h2>
        <p>${result.counts.errors} error${result.counts.errors === 1 ? "" : "s"}, ${result.counts.warnings} warning${result.counts.warnings === 1 ? "" : "s"}</p>
      </div>
          </div>

    <div class="health-grid">
      <div class="health-card">
        <span>Snapshot</span>
        <strong>${esc(snapshotVersion)}</strong>
        <small>Published: ${esc(snapshotTime)}</small>
      </div>
      <div class="health-card">
        <span>Apps Script API</span>
        <strong>${esc(apiSummary)}</strong>
        <small>${esc(apiHealth?.message || apiHealth?.data?.message || "Health endpoint checked")}</small>
      </div>
      <div class="health-card ${liveSource?.isFreshSheet ? "good" : "warn"}">
        <span>Live page data source</span>
        <strong>${esc(liveSource?.label || "Unknown")}</strong>
        <small>${esc(liveSource?.detail || liveSource?.message || "Live source checked")}</small>
        <small>Data refreshed: ${esc(lastUpdatedLabel(LIVE_KEYS) || "Unknown")}</small>
      </div>
      <div class="health-card">
        <span>Data counts</span>
        <strong>${(result.data.men || []).length} men / ${(result.data.women || []).length} women / ${(result.data.doubles || []).length} doubles</strong>
        <small>${(result.data.schedule || []).length} schedule rows, ${(result.data.updates || []).length} updates</small>
      </div>
    </div>

    <div class="health-section">
      <div class="health-section-head">
        <h2>Findings</h2>
        <p>Use these messages to correct the Google Sheet or snapshot file.</p>
      </div>
      ${result.issues.length ? `<div class="health-list">${result.issues.map(healthIssueHTML).join("")}</div>` : `<div class="state-msg">No issues found in the current snapshot/API check.</div>`}
    </div>`;
}

/* --------- Router --------- */
/* A page is the data it needs, a function that draws it, and its tab title.
   Live and Site health draw themselves because they load in steps. */
const ROUTES = {
  home: { keys: HOME_KEYS, html: homeHTML, title: "" },
  schedule: { keys: ["events"], html: scheduleHTML, title: "Schedule" },
  rankings: { keys: ["men", "women", "doubles"], html: rankingsHTML, title: "Rankings" },
  results: { keys: ["results", "playoffs"], html: resultsHTML, title: "Results" },
  tournaments: { keys: ["tournaments", "standings"], html: tournamentsHTML, title: "Tournaments" },
  gallery: { keys: ["gallery"], html: galleryHTML, title: "Gallery" },
  contact: { keys: ["home"], html: contactHTML, title: "Contact" },
  live: { render: renderLive, title: "Live" },
  health: { render: renderHealth, title: "Site health" }
};
const OLD_ROUTES = { men: "rankings", women: "rankings", doubles: "rankings", inquiry: "contact" };
const HOME_TITLE = document.title;
const appEl = document.getElementById("app");
const kept = {};              // how far down each page was left, for the Back button
let openRoute = "", openData = null, viaLink = false;

function currentRoute() {
  const name = location.hash.replace(/^#\//, "").split("?")[0];
  const route = OLD_ROUTES[name] || name;
  return ROUTES[route] ? route : "home";
}

function draw(route, data) {
  openData = data;
  appEl.innerHTML = ROUTES[route].html(data);
  if (appEl.querySelector(".instagram-media")) ensureInstagramEmbedScript();
  if (route === "home") Scenes.mount(appEl.querySelector(".home"));
}

async function router() {
  const route = currentRoute();
  const { keys, render, title } = ROUTES[route];
  const place = viaLink ? 0 : kept[route] || 0;
  viaLink = false;
  if (liveNavStickyCleanup) { liveNavStickyCleanup(); liveNavStickyCleanup = null; }
  if (route !== "live") clearLiveAutoRefresh();
  document.title = title ? `${title} | PIM Tennis Club` : HOME_TITLE;
  document.getElementById("menuPages").innerHTML = pageLinks();

  const first = openRoute === "";
  openRoute = route;
  if (render) {
    Scenes.unmount();
    window.scrollTo({ top: 0, behavior: "instant" });
    await render();
  } else {
    const data = await getData(...keys);
    if (currentRoute() !== route) return;                 // the visitor has already moved on
    if (route !== "home") Scenes.unmount();
    draw(route, data);
    window.scrollTo({ top: place, behavior: "instant" });
    Scenes.jump();
  }
  if (!first) focusPageHeading();
}

/* When newer Sheet data arrives in the background, redraw the open page in place,
   unless the visitor is using a control on it. */
window.addEventListener("pimtc:background-refresh", () => {
  const route = currentRoute();
  const { keys } = ROUTES[route];
  if (!keys || route !== openRoute || !openData || Scenes.busy()) return;
  const data = Object.fromEntries(keys.map((key) => [key, state.cache[key]?.data ?? openData[key]]));
  if (JSON.stringify(data) === JSON.stringify(openData)) return;
  const active = document.activeElement;
  if (appEl.contains(active) && active.matches("a, button, summary, [tabindex='0']")) return;
  const y = window.scrollY;
  draw(route, data);
  window.scrollTo({ top: y, behavior: "instant" });
});

function focusPageHeading() {
  const heading = appEl.querySelector("h1");
  if (!heading) return;
  heading.setAttribute("tabindex", "-1");
  heading.focus({ preventScroll: true });
}

/* Links between pages: the court closes, the page changes, the court opens. */
function goTo(hash) {
  if (Scenes.busy()) return;
  const menu = document.getElementById("menu");
  if (menu.open) menu.close();
  if (hash === location.hash || (hash === "#/home" && currentRoute() === "home")) {
    window.scrollTo({ top: 0, behavior: "instant" });
    Scenes.jump();
    return;
  }
  const left = openRoute;
  const y = window.scrollY;
  Scenes.gate(() => { kept[left] = y; viaLink = true; location.hash = hash; });
}

window.addEventListener("hashchange", router);
window.addEventListener("scroll", () => { if (!Scenes.busy() && openRoute === currentRoute()) kept[openRoute] = window.scrollY; }, { passive: true });

document.addEventListener("click", (e) => {
  const link = e.target.closest('a[href^="#/"]');
  if (link && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    e.preventDefault();
    goTo(link.getAttribute("href"));
    return;
  }
  const kind = e.target.closest("[data-event-kind]")?.dataset.eventKind;
  if (kind) {
    const box = e.target.closest("[data-events]");
    eventKind = kind;
    box.innerHTML = eventsBlock(openData.events, Number(box.dataset.events) || Infinity);
    box.querySelector(`[data-event-kind="${kind}"]`).focus({ preventScroll: true });
    Scenes.measure();
    return;
  }
  const tab = e.target.closest('[role="tab"]');
  if (tab) pickTab(tab);
});

function pickTab(tab) {
  if (tab.dataset.cat) {                                   // a whole page per tab
    history.replaceState(null, "", `#/${currentRoute()}?tab=${encodeURIComponent(tab.dataset.cat)}`);
    const y = window.scrollY;
    draw(openRoute, openData);
    window.scrollTo({ top: y, behavior: "instant" });
    document.getElementById(tab.id)?.focus({ preventScroll: true });
    return;
  }
  tab.parentElement.querySelectorAll('[role="tab"]').forEach((t) => {   // top five on Home
    const on = t === tab;
    t.setAttribute("aria-selected", String(on));
    t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
  });
  tab.focus({ preventScroll: true });
  Scenes.measure();
}

document.addEventListener("keydown", (e) => {
  const tab = e.target.closest?.('[role="tab"]');
  if (!tab || !["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
  e.preventDefault();
  const tabs = [...tab.parentElement.querySelectorAll('[role="tab"]')], i = tabs.indexOf(tab), n = tabs.length;
  pickTab(tabs[{ ArrowRight: (i + 1) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key]]);
});

window.addEventListener("DOMContentLoaded", () => {
  history.scrollRestoration = "manual";
  bindGlobalLiveSectionNav();
  router();

  document.getElementById("footYear").textContent = new Date().getFullYear();
  document.getElementById("appVersion").textContent = CONFIG.VERSION;
  const menu = document.getElementById("menu");
  document.getElementById("menuOpen").addEventListener("click", () => menu.showModal());
  document.getElementById("menuClose").addEventListener("click", () => menu.close());

  // The address after # is the page, so the skip link moves focus itself.
  document.getElementById("skipLink").addEventListener("click", (e) => {
    e.preventDefault();
    focusPageHeading();
  });

  getData("live").then(({ live }) => {
    document.getElementById("livePill").hidden = (live?.status || "").toLowerCase() !== "ongoing";
  }).catch(() => {});
});

/* --------- PWA: service worker + install prompt --------- */
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("service-worker.js").catch((e) => console.warn("SW registration failed", e));
  });

  // Auto-reload once when a new version of the app takes over, so a normal
  // refresh (not just a hard refresh) is enough to see a fresh deploy.
  let refreshedOnce = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (refreshedOnce) return;
    refreshedOnce = true;
    window.location.reload();
  });
}

let deferredPrompt = null;
const installToast = document.getElementById("installToast");
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
  if (!sessionStorage.getItem("pimtc_install_dismissed")) {
    installToast.classList.add("show");
  }
});
document.getElementById("installBtn")?.addEventListener("click", async () => {
  installToast.classList.remove("show");
  if (deferredPrompt) {
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
  }
});
document.getElementById("dismissInstall")?.addEventListener("click", () => {
  installToast.classList.remove("show");
  sessionStorage.setItem("pimtc_install_dismissed", "1");
});
