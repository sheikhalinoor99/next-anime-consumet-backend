const express = require("express");
const cors = require("cors");
const { ANIME } = require("@consumet/extensions");

const app = express();
app.use(cors({ origin: true }));
app.use(express.json());

const PROVIDERS = ["Hianime", "AnimeKai", "AnimePahe", "KickAssAnime", "AnimeSaturn", "AnimeUnity", "AnimeSama"];
const instances = new Map();

function getProvider(name) {
  const key = PROVIDERS.includes(name) ? name : "Hianime";
  if (!instances.has(key)) instances.set(key, new ANIME[key]());
  return instances.get(key);
}

function text(value) {
  if (typeof value === "string") return value;
  return value?.english || value?.romaji || value?.native || value?.userPreferred || "";
}

function score(target, candidate) {
  const a = String(target).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const b = String(candidate).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.includes(b) || b.includes(a)) return 0.9;
  const aw = new Set(a.split(" "));
  const bw = new Set(b.split(" "));
  const common = [...aw].filter(x => bw.has(x)).length;
  return common / Math.max(aw.size, bw.size);
}

function titlesFromQuery(query) {
  const out = [];
  if (typeof query === "string") out.push(query);
  else {
    for (const k of ["english", "romaji", "native", "userPreferred"]) if (query?.[k]) out.push(query[k]);
    if (Array.isArray(query?.synonyms)) out.push(...query.synonyms);
  }
  return [...new Set(out.map(String).map(s => s.trim()).filter(Boolean))];
}

async function findWithProvider(providerName, titles) {
  const source = getProvider(providerName);
  let best = null;
  for (const title of titles) {
    try {
      const response = await source.search(title, 1);
      const results = Array.isArray(response?.results) ? response.results : [];
      for (const item of results) {
        if (!item?.id) continue;
        const s = score(title, text(item.title));
        if (!best || s > best.score) best = { id: item.id, title: text(item.title), score: s };
      }
      if (best && best.score >= 0.95) break;
    } catch (err) {
      console.warn(`[${providerName}] search failed:`, err?.message || err);
    }
  }
  if (!best) return null;
  try {
    const info = await source.fetchAnimeInfo(best.id);
    const episodes = Array.isArray(info?.episodes) ? info.episodes : [];
    if (!episodes.length) return null;
    return { provider: providerName, source, info, match: best };
  } catch (err) {
    console.warn(`[${providerName}] info failed:`, err?.message || err);
    return null;
  }
}

async function resolveAnime(titles, preferred) {
  const order = [preferred, ...PROVIDERS].filter((v, i, a) => v && a.indexOf(v) === i);
  for (const provider of order) {
    const found = await findWithProvider(provider, titles);
    if (found) return found;
  }
  return null;
}

function mapEpisodes(info) {
  return (Array.isArray(info?.episodes) ? info.episodes : []).map((e) => ({
    id: String(e.id),
    title: e.title || `Episode ${e.number}`,
    description: e.description || "",
    number: Number(e.number || 0),
    image: e.image || info?.image || "",
    airDate: e.airDate || ""
  }));
}

app.get("/health", (_req, res) => res.json({ ok: true, service: "next-anime-consumet-backend", providers: PROVIDERS }));

app.get("/api/provider/info", async (req, res) => {
  const titles = titlesFromQuery(req.query.title || "");
  const preferred = String(req.query.provider || "Hianime");
  if (!titles.length) return res.status(400).json({ error: "title is required" });
  try {
    const found = await resolveAnime(titles, preferred);
    if (!found) return res.status(404).json({ error: "No provider anime with episodes found" });
    return res.json({ provider: found.provider, providerId: found.match.id, episodes: mapEpisodes(found.info) });
  } catch (err) {
    console.error("provider info error:", err);
    return res.status(502).json({ error: err?.message || "Provider lookup failed" });
  }
});

app.get("/api/provider/search", async (req, res) => {
  const q = String(req.query.q || "").trim();
  if (!q) return res.status(400).json({ error: "q is required" });
  const preferred = String(req.query.provider || "Hianime");
  const order = [preferred, ...PROVIDERS].filter((v, i, a) => v && a.indexOf(v) === i);
  for (const provider of order) {
    try {
      const r = await getProvider(provider).search(q, Number(req.query.page || 1));
      if (Array.isArray(r?.results) && r.results.length) return res.json({ ...r, provider });
    } catch (err) { console.warn(`[${provider}] search failed:`, err?.message || err); }
  }
  return res.status(502).json({ error: "All providers failed" });
});

app.get("/api/provider/watch", async (req, res) => {
  const episodeId = String(req.query.episodeId || "").trim();
  if (!episodeId) return res.status(400).json({ error: "episodeId is required" });
  const preferred = String(req.query.provider || "Hianime");
  const order = [preferred, ...PROVIDERS].filter((v, i, a) => v && a.indexOf(v) === i);
  for (const provider of order) {
    try {
      const raw = await getProvider(provider).fetchEpisodeSources(episodeId);
      if (Array.isArray(raw?.sources) && raw.sources.length) {
        return res.json({ provider, headers: { Referer: raw?.headers?.Referer || raw?.headers?.referer || "" }, sources: raw.sources, download: raw?.download || "" });
      }
    } catch (err) { console.warn(`[${provider}] sources failed:`, err?.message || err); }
  }
  return res.status(502).json({ error: "All providers failed to retrieve sources" });
});

const port = Number(process.env.PORT || 10000);
app.listen(port, "0.0.0.0", () => console.log(`Consumet backend listening on ${port}`));
