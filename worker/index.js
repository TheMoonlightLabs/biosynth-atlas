/**
 * BioSynth Atlas — Unified Scientific Literature Synthesis Worker
 * Aggregates live metadata from EuropePMC, arXiv, OpenAlex, and Crossref with
 * DOI/title deduplication, biotech/climate-tech topic tagging,
 * BibTeX/RIS citation export, synthesis briefs, and research-front comparison.
 */

export const VERSION = "1.1.0";
export const UPSTREAM_TIMEOUT_MS = 8500;
export const MAX_QUERY_LEN = 200;
export const MAX_LIMIT = 25;
export const SUPPORTED_SOURCES = ["europepmc", "arxiv", "openalex", "crossref"];
const POLITE_MAILTO = "open-science@moonlightlabs.dev";

export const CURATED_TOPICS = [
  {
    id: "enzymatic-plastic",
    label: "Enzymatic Plastic Depolymerization",
    domain: "climate-biotech",
    query: "PETase plastic depolymerization engineered enzyme",
    description: "Engineered hydrolases and thermostable PETases breaking down synthetic polymers into reusable monomers."
  },
  {
    id: "crispr-carbon",
    label: "Synthetic Carbon Fixation",
    domain: "climate-biotech",
    query: "synthetic carbon fixation pathway RuBisCO cyanobacteria",
    description: "Next-generation CO2 assimilation pathways (CETCH, rGlyP) and engineered carboxysomes outperforming natural photosynthesis."
  },
  {
    id: "methanotrophs",
    label: "Engineered Methanotrophs",
    domain: "climate-tech",
    query: "engineered methanotroph methane bioconversion",
    description: "Biological capture of fugitive methane emissions converted into single-cell protein, bioplastics, and platform chemicals."
  },
  {
    id: "denovo-proteins",
    label: "De Novo Protein & Enzyme Design",
    domain: "biotech",
    query: "de novo protein design diffusion RFdiffusion enzyme",
    description: "Generative structural biology creating custom biocatalysts, binders, and therapeutic scaffolds from scratch."
  },
  {
    id: "cell-free-biomanufacturing",
    label: "Cell-Free Biomanufacturing",
    domain: "synthetic-biology",
    query: "cell-free protein synthesis biomanufacturing metabolic pathway",
    description: "In-vitro enzymatic cascades enabling rapid prototyping and distributed biosynthesis without living-cell constraints."
  },
  {
    id: "bio-mineralization",
    label: "Microbial Carbon Mineralization",
    domain: "climate-tech",
    query: "microbial carbon mineralization enhanced weathering basalt",
    description: "Microbe-accelerated silicate weathering and biomineralization locking atmospheric CO2 into stable carbonates."
  }
];

const TOPIC_RULES = [
  { tag: "crispr", re: /\b(crispr|cas9|cas12|cas13|base edit|prime edit)\b/i },
  { tag: "protein-design", re: /\b(protein design|alphafold|rfdiffusion|de novo protein|directed evolution)\b/i },
  { tag: "synthetic-biology", re: /\b(synthetic biology|metabolic engineering|cell-free|biosensor|biomanufactur)\b/i },
  { tag: "carbon-capture", re: /\b(carbon fixation|co2 capture|rubisco|methanotroph|mineralization|direct air capture)\b/i },
  { tag: "bioremediation", re: /\b(petase|plastic degrad|depolymeriz|bioremediat|pfas)\b/i },
  { tag: "climate-tech", re: /\b(climate|decarboniz|greenhouse gas|methane|biofuel|bioenergy|sustainable)\b/i },
  { tag: "genomics", re: /\b(genom|transcriptom|metagenom|single-cell|rna-seq|sequencing)\b/i },
  { tag: "therapeutics", re: /\b(mrna|vaccine|antibody|car-t|gene therapy|clinical trial)\b/i }
];

export function corsHeaders(extra = {}) {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Accept",
    "X-Powered-By": `BioSynth-Atlas/${VERSION}`,
    ...extra
  };
}

export function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: corsHeaders({
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": status === 200 ? "public, max-age=120" : "no-store",
      ...extraHeaders
    })
  });
}

export function normalizeDoi(raw) {
  if (!raw || typeof raw !== "string") return null;
  return raw
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")
    .replace(/^doi:\s*/i, "")
    .toLowerCase() || null;
}

export function normalizeTitle(title) {
  if (!title || typeof title !== "string") return "";
  return title
    .toLowerCase()
    .replace(/<[^>]+>/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function cleanText(str, maxLen = 420) {
  if (!str || typeof str !== "string") return "";
  const cleaned = str
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return cleaned.slice(0, maxLen - 1).trimEnd() + "…";
}

export function classifyTopics(title, abstractText = "") {
  const haystack = `${title || ""} ${abstractText || ""}`;
  const tags = [];
  for (const rule of TOPIC_RULES) {
    if (rule.re.test(haystack)) tags.push(rule.tag);
  }
  return tags;
}

export function reconstructOpenAlexAbstract(invertedIndex) {
  if (!invertedIndex || typeof invertedIndex !== "object") return "";
  const words = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (Number.isInteger(pos) && pos >= 0 && pos < 1500) {
        words[pos] = word;
      }
    }
  }
  return words.filter(Boolean).join(" ");
}

export function parseArxivAtom(xml) {
  if (!xml || typeof xml !== "string") return [];
  const entries = [];
  const entryRegex = /<entry>([\s\S]*?)<\/entry>/gi;
  let match;
  while ((match = entryRegex.exec(xml)) !== null) {
    const block = match[1];
    const getTag = (tag) => {
      const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
      return m ? m[1].trim() : "";
    };
    const idUrl = getTag("id");
    const title = cleanText(getTag("title"), 300);
    const summary = cleanText(getTag("summary"), 420);
    const published = getTag("published");
    const year = published ? parseInt(published.slice(0, 4), 10) || null : null;
    const doiMatch = block.match(/<arxiv:doi[^>]*>([\s\S]*?)<\/arxiv:doi>/i);
    const doi = normalizeDoi(doiMatch ? doiMatch[1] : null);

    const authors = [];
    const authorRegex = /<author>\s*<name>([\s\S]*?)<\/name>/gi;
    let aMatch;
    while ((aMatch = authorRegex.exec(block)) !== null) {
      authors.push(cleanText(aMatch[1], 80));
    }

    if (!title) continue;
    entries.push({
      id: idUrl || `arxiv:${normalizeTitle(title).slice(0, 32)}`,
      title,
      authors: authors.slice(0, 8),
      year,
      venue: "arXiv",
      doi,
      url: idUrl || (doi ? `https://doi.org/${doi}` : ""),
      abstract: summary,
      citations: null,
      open_access: true,
      sources: ["arxiv"],
      topics: classifyTopics(title, summary)
    });
  }
  return entries;
}

export function normalizeEuropePmcItem(item) {
  const title = cleanText(item.title, 300);
  if (!title) return null;
  const doi = normalizeDoi(item.doi);
  const year = item.pubYear ? parseInt(String(item.pubYear), 10) || null : null;
  const authors = item.authorString
    ? item.authorString.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 8)
    : [];
  const abstract = cleanText(item.abstractText || "", 420);
  const url = doi
    ? `https://doi.org/${doi}`
    : item.pmid
      ? `https://europepmc.org/article/MED/${item.pmid}`
      : item.id
        ? `https://europepmc.org/article/${item.source || "MED"}/${item.id}`
        : "";
  return {
    id: item.pmid ? `pmid:${item.pmid}` : `epmc:${item.id || normalizeTitle(title).slice(0, 24)}`,
    title,
    authors,
    year,
    venue: cleanText(item.journalTitle || item.source || "EuropePMC", 100),
    doi,
    url,
    abstract,
    citations: typeof item.citedByCount === "number" ? item.citedByCount : null,
    open_access: item.isOpenAccess === "Y",
    sources: ["europepmc"],
    topics: classifyTopics(title, abstract)
  };
}

export function normalizeOpenAlexItem(item) {
  const title = cleanText(item.display_name || item.title || "", 300);
  if (!title) return null;
  const doi = normalizeDoi(item.doi);
  const year = typeof item.publication_year === "number" ? item.publication_year : null;
  const authors = Array.isArray(item.authorships)
    ? item.authorships
        .map((a) => a?.author?.display_name)
        .filter(Boolean)
        .slice(0, 8)
    : [];
  const abstract = cleanText(reconstructOpenAlexAbstract(item.abstract_inverted_index), 420);
  const venue = cleanText(
    item.primary_location?.source?.display_name || item.type || "OpenAlex",
    100
  );
  const url =
    item.open_access?.oa_url ||
    (doi ? `https://doi.org/${doi}` : item.id || "");
  return {
    id: item.id || `oa:${normalizeTitle(title).slice(0, 24)}`,
    title,
    authors,
    year,
    venue,
    doi,
    url,
    abstract,
    citations: typeof item.cited_by_count === "number" ? item.cited_by_count : null,
    open_access: Boolean(item.open_access?.is_oa),
    sources: ["openalex"],
    topics: classifyTopics(title, abstract)
  };
}

export function normalizeCrossrefItem(item) {
  if (!item || typeof item !== "object") return null;
  const rawTitle = Array.isArray(item.title) ? item.title[0] : item.title;
  const title = cleanText(rawTitle || "", 300);
  if (!title) return null;
  const doi = normalizeDoi(item.DOI || item.doi);
  const rawYear =
    item.published?.["date-parts"]?.[0]?.[0] ??
    item["published-print"]?.["date-parts"]?.[0]?.[0] ??
    item["published-online"]?.["date-parts"]?.[0]?.[0] ??
    item.issued?.["date-parts"]?.[0]?.[0] ??
    item.created?.["date-parts"]?.[0]?.[0] ??
    null;
  const parsedYear = rawYear !== null ? parseInt(String(rawYear), 10) : NaN;
  const year = Number.isInteger(parsedYear) ? parsedYear : null;
  const authors = Array.isArray(item.author)
    ? item.author
        .map((a) => {
          if (!a || typeof a !== "object") return "";
          if (a.given || a.family) return cleanText(`${a.given || ""} ${a.family || ""}`, 80);
          if (a.name) return cleanText(a.name, 80);
          return "";
        })
        .filter(Boolean)
        .slice(0, 8)
    : [];
  const rawVenue = Array.isArray(item["container-title"])
    ? item["container-title"][0]
    : item["container-title"];
  const venue = cleanText(rawVenue || item.publisher || item.type || "Crossref", 100);
  const abstract = cleanText(item.abstract || "", 420);
  const url = doi
    ? `https://doi.org/${doi}`
    : typeof item.URL === "string"
      ? item.URL
      : "";
  const openAccess =
    Array.isArray(item.license) &&
    item.license.some((l) => /creativecommons\.org/i.test(String(l?.URL || "")));
  return {
    id: doi ? `crossref:${doi}` : `crossref:${normalizeTitle(title).slice(0, 24)}`,
    title,
    authors,
    year,
    venue,
    doi,
    url,
    abstract,
    citations:
      typeof item["is-referenced-by-count"] === "number"
        ? item["is-referenced-by-count"]
        : null,
    open_access: openAccess,
    sources: ["crossref"],
    topics: classifyTopics(title, abstract)
  };
}

export function deduplicatePapers(papers) {
  const byKey = new Map();
  const ordered = [];

  for (const p of papers) {
    if (!p || !p.title) continue;
    const key = p.doi ? `doi:${p.doi}` : `title:${normalizeTitle(p.title)}`;
    if (!byKey.has(key)) {
      const copy = { ...p, sources: [...new Set(p.sources || [])], topics: [...new Set(p.topics || [])] };
      byKey.set(key, copy);
      ordered.push(copy);
    } else {
      const existing = byKey.get(key);
      existing.sources = [...new Set([...existing.sources, ...(p.sources || [])])];
      existing.topics = [...new Set([...existing.topics, ...(p.topics || [])])];
      if (!existing.abstract && p.abstract) existing.abstract = p.abstract;
      if (existing.citations === null && p.citations !== null) {
        existing.citations = p.citations;
      } else if (typeof existing.citations === "number" && typeof p.citations === "number") {
        existing.citations = Math.max(existing.citations, p.citations);
      }
      if (!existing.doi && p.doi) existing.doi = p.doi;
      if (!existing.open_access && p.open_access) existing.open_access = true;
      if (existing.authors.length === 0 && p.authors.length > 0) existing.authors = p.authors;
    }
  }

  // Sort: multi-source corroborated first, then citations desc, then year desc
  ordered.sort((a, b) => {
    const srcDiff = b.sources.length - a.sources.length;
    if (srcDiff !== 0) return srcDiff;
    const citDiff = (b.citations || 0) - (a.citations || 0);
    if (citDiff !== 0) return citDiff;
    return (b.year || 0) - (a.year || 0);
  });

  return ordered;
}

export function toBibTeX(paper, index = 1) {
  const firstAuthor = (paper.authors?.[0] || "unknown")
    .split(/\s+/)
    .pop()
    .replace(/[^a-zA-Z0-9]/g, "")
    .toLowerCase() || "ref";
  const year = paper.year || "nd";
  const key = `${firstAuthor}${year}_${index}`;
  const authorsStr = (paper.authors || []).join(" and ") || "Unknown";
  const esc = (s) => String(s || "").replace(/[{}]/g, "");
  const lines = [
    `@article{${key},`,
    `  title = {${esc(paper.title)}},`,
    `  author = {${esc(authorsStr)}},`,
    `  year = {${year}},`,
    `  journal = {${esc(paper.venue || "Preprint")}},`
  ];
  if (paper.doi) lines.push(`  doi = {${esc(paper.doi)}},`);
  if (paper.url) lines.push(`  url = {${esc(paper.url)}}`);
  lines.push("}");
  return lines.join("\n");
}

export function toRIS(paper) {
  const lines = ["TY  - JOUR", `TI  - ${paper.title || ""}`];
  for (const a of paper.authors || []) {
    lines.push(`AU  - ${a}`);
  }
  if (paper.year) lines.push(`PY  - ${paper.year}`);
  if (paper.venue) lines.push(`JO  - ${paper.venue}`);
  if (paper.doi) lines.push(`DO  - ${paper.doi}`);
  if (paper.url) lines.push(`UR  - ${paper.url}`);
  lines.push("ER  - ");
  return lines.join("\n");
}

async function fetchWithTimeout(url, options = {}, timeoutMs = UPSTREAM_TIMEOUT_MS, fetchImpl = fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function queryEuropePMC(query, limit, fetchImpl = fetch) {
  const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(query)}&format=json&pageSize=${limit}&resultType=core&sort=CITED%20desc`;
  const res = await fetchWithTimeout(url, { headers: { Accept: "application/json" } }, UPSTREAM_TIMEOUT_MS, fetchImpl);
  if (!res.ok) throw new Error(`EuropePMC HTTP ${res.status}`);
  const data = await res.json();
  const list = data?.resultList?.result || [];
  return {
    total: Number(data?.hitCount || list.length),
    papers: list.map(normalizeEuropePmcItem).filter(Boolean)
  };
}

export async function queryArxiv(query, limit, fetchImpl = fetch) {
  const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(query)}&start=0&max_results=${limit}&sortBy=relevance&sortOrder=descending`;
  const res = await fetchWithTimeout(url, { headers: { Accept: "application/atom+xml" } }, UPSTREAM_TIMEOUT_MS, fetchImpl);
  if (!res.ok) throw new Error(`arXiv HTTP ${res.status}`);
  const xml = await res.text();
  const totalMatch = xml.match(/<opensearch:totalResults[^>]*>(\d+)<\/opensearch:totalResults>/i);
  const papers = parseArxivAtom(xml);
  return {
    total: totalMatch ? parseInt(totalMatch[1], 10) : papers.length,
    papers
  };
}

export async function queryOpenAlex(query, limit, fetchImpl = fetch) {
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=${limit}&sort=cited_by_count:desc&mailto=${POLITE_MAILTO}`;
  const res = await fetchWithTimeout(
    url,
    { headers: { Accept: "application/json", "User-Agent": `BioSynthAtlas/${VERSION} (mailto:${POLITE_MAILTO})` } },
    UPSTREAM_TIMEOUT_MS,
    fetchImpl
  );
  if (!res.ok) throw new Error(`OpenAlex HTTP ${res.status}`);
  const data = await res.json();
  const list = data?.results || [];
  return {
    total: Number(data?.meta?.count || list.length),
    papers: list.map(normalizeOpenAlexItem).filter(Boolean)
  };
}

export async function queryCrossref(query, limit, fetchImpl = fetch) {
  const url = `https://api.crossref.org/works?query=${encodeURIComponent(query)}&rows=${limit}&mailto=${POLITE_MAILTO}`;
  const res = await fetchWithTimeout(
    url,
    { headers: { Accept: "application/json", "User-Agent": `BioSynthAtlas/${VERSION} (mailto:${POLITE_MAILTO})` } },
    UPSTREAM_TIMEOUT_MS,
    fetchImpl
  );
  if (!res.ok) throw new Error(`Crossref HTTP ${res.status}`);
  const data = await res.json();
  const list = data?.message?.items || [];
  return {
    total: Number(data?.message?.["total-results"] || list.length),
    papers: list.map(normalizeCrossrefItem).filter(Boolean)
  };
}

export async function handleSearch(query, sourcesList, limit, fetchImpl = fetch) {
  const validSources = SUPPORTED_SOURCES;
  const requested = sourcesList.filter((s) => validSources.includes(s));
  const activeSources = requested.length > 0 ? requested : validSources;
  const perSourceLimit = Math.min(Math.max(limit, 3), MAX_LIMIT);

  const tasks = activeSources.map(async (src) => {
    try {
      if (src === "europepmc") return { src, ...(await queryEuropePMC(query, perSourceLimit, fetchImpl)) };
      if (src === "arxiv") return { src, ...(await queryArxiv(query, perSourceLimit, fetchImpl)) };
      if (src === "openalex") return { src, ...(await queryOpenAlex(query, perSourceLimit, fetchImpl)) };
      if (src === "crossref") return { src, ...(await queryCrossref(query, perSourceLimit, fetchImpl)) };
    } catch (err) {
      return { src, error: err?.message || String(err), total: 0, papers: [] };
    }
  });

  const results = await Promise.all(tasks);
  const warnings = [];
  const sourceTotals = {};
  const allPapers = [];

  for (const r of results) {
    sourceTotals[r.src] = r.total;
    if (r.error) warnings.push(`${r.src}: ${r.error}`);
    allPapers.push(...r.papers);
  }

  const deduped = deduplicatePapers(allPapers).slice(0, limit);
  const oaCount = deduped.filter((p) => p.open_access).length;
  const citedValues = deduped.map((p) => p.citations).filter((c) => typeof c === "number");
  const avgCitations = citedValues.length
    ? Math.round((citedValues.reduce((a, b) => a + b, 0) / citedValues.length) * 10) / 10
    : 0;

  return {
    ok: true,
    query,
    sources_queried: activeSources,
    source_totals: sourceTotals,
    returned: deduped.length,
    metrics: {
      open_access_ratio: deduped.length ? Math.round((oaCount / deduped.length) * 100) / 100 : 0,
      avg_citations: avgCitations,
      multi_source_matches: deduped.filter((p) => p.sources.length > 1).length
    },
    warnings,
    papers: deduped
  };
}

export async function handleSynthesis(query, sourcesList, limit, fetchImpl = fetch) {
  const result = await handleSearch(query, sourcesList, limit, fetchImpl);
  const papers = result.papers;
  const years = papers.map((p) => p.year).filter((y) => Number.isInteger(y));
  const yearRange = years.length
    ? { min: Math.min(...years), max: Math.max(...years) }
    : { min: null, max: null };

  const topicCounts = new Map();
  for (const p of papers) {
    for (const tag of p.topics || []) {
      topicCounts.set(tag, (topicCounts.get(tag) || 0) + 1);
    }
  }
  const topTopics = [...topicCounts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));

  return {
    ok: true,
    query,
    paper_count: papers.length,
    year_range: yearRange,
    top_topics: topTopics,
    open_access_ratio: result.metrics.open_access_ratio,
    avg_citations: result.metrics.avg_citations,
    key_papers: papers.slice(0, 5),
    sources_queried: result.sources_queried,
    warnings: result.warnings
  };
}

export async function handleRequest(request, fetchImpl = fetch) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }

  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";

  if (path === "/health") {
    return jsonResponse({
      ok: true,
      service: "biosynth-atlas-api",
      version: VERSION,
      sources: SUPPORTED_SOURCES,
      timestamp: new Date().toISOString()
    });
  }

  if (path === "/openapi.json" && request.method === "GET") {
    return jsonResponse({
      openapi: "3.1.0",
      info: {
        title: "BioSynth Atlas API",
        version: VERSION,
        description: "Unified Biotech & Climate-Tech Literature Synthesis Engine (EuropePMC, arXiv, OpenAlex, Crossref)."
      },
      servers: [{ url: "https://an-priya-biosynth-api.moonlightlabs.workers.dev" }],
      paths: {
        "/health": { get: { summary: "Service health & active sources", responses: { "200": { description: "OK" } } } },
        "/api/topics": { get: { summary: "Curated biotech x climate-tech breakthrough tracks", responses: { "200": { description: "OK" } } } },
        "/api/search": { get: { summary: "Unified multi-source literature search with DOI deduplication", responses: { "200": { description: "OK" } } } },
        "/api/synthesis": { get: { summary: "Structured scientific synthesis brief", responses: { "200": { description: "OK" } } } },
        "/api/compare": { get: { summary: "Compare two research fronts side-by-side", responses: { "200": { description: "OK" } } } },
        "/api/cite": { post: { summary: "Export BibTeX and/or RIS citations", responses: { "200": { description: "OK" } } } }
      }
    });
  }

  if (path === "/") {
    return jsonResponse({
      service: "BioSynth Atlas API",
      version: VERSION,
      description: "Unified Biotech & Climate-Tech Literature Synthesis Engine (EuropePMC + arXiv + OpenAlex + Crossref).",
      endpoints: [
        "GET /health",
        "GET /api/topics",
        "GET /api/search?q=<query>&sources=europepmc,arxiv,openalex,crossref&limit=12",
        "GET /api/synthesis?q=<query>&limit=10",
        "GET /api/compare?q1=<topicA>&q2=<topicB>",
        "POST /api/cite  (body: { papers: [...], format: 'bibtex'|'ris'|'both' })"
      ],
      ui: "https://themoonlightlabs.github.io/biosynth-atlas/"
    });
  }

  if (path === "/api/topics" && request.method === "GET") {
    return jsonResponse({ ok: true, count: CURATED_TOPICS.length, topics: CURATED_TOPICS });
  }

  if (path === "/api/search" && request.method === "GET") {
    const q = (url.searchParams.get("q") || "").trim();
    if (!q) return jsonResponse({ ok: false, error: "Missing required query parameter 'q'." }, 400);
    if (q.length > MAX_QUERY_LEN) {
      return jsonResponse({ ok: false, error: `Query exceeds max length of ${MAX_QUERY_LEN} chars.` }, 400);
    }
    const rawLimit = parseInt(url.searchParams.get("limit") || "12", 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), MAX_LIMIT) : 12;
    const sourcesParam = (url.searchParams.get("sources") || SUPPORTED_SOURCES.join(","))
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    const payload = await handleSearch(q, sourcesParam, limit, fetchImpl);
    return jsonResponse(payload);
  }

  if (path === "/api/synthesis" && request.method === "GET") {
    const q = (url.searchParams.get("q") || "").trim();
    if (!q) return jsonResponse({ ok: false, error: "Missing required query parameter 'q'." }, 400);
    if (q.length > MAX_QUERY_LEN) {
      return jsonResponse({ ok: false, error: `Query exceeds max length of ${MAX_QUERY_LEN} chars.` }, 400);
    }
    const rawLimit = parseInt(url.searchParams.get("limit") || "10", 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), MAX_LIMIT) : 10;
    const sourcesParam = (url.searchParams.get("sources") || SUPPORTED_SOURCES.join(","))
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    const payload = await handleSynthesis(q, sourcesParam, limit, fetchImpl);
    return jsonResponse(payload);
  }

  if (path === "/api/compare" && request.method === "GET") {
    const q1 = (url.searchParams.get("q1") || "").trim();
    const q2 = (url.searchParams.get("q2") || "").trim();
    if (!q1 || !q2) {
      return jsonResponse({ ok: false, error: "Provide both 'q1' and 'q2' query parameters." }, 400);
    }
    if (q1.length > MAX_QUERY_LEN || q2.length > MAX_QUERY_LEN) {
      return jsonResponse({ ok: false, error: `Queries must be <= ${MAX_QUERY_LEN} chars.` }, 400);
    }
    const [r1, r2] = await Promise.all([
      handleSearch(q1, ["europepmc", "openalex"], 8, fetchImpl),
      handleSearch(q2, ["europepmc", "openalex"], 8, fetchImpl)
    ]);
    return jsonResponse({
      ok: true,
      comparison: [
        {
          query: q1,
          total_hits: (r1.source_totals.europepmc || 0) + (r1.source_totals.openalex || 0),
          source_totals: r1.source_totals,
          metrics: r1.metrics,
          top_papers: r1.papers.slice(0, 3)
        },
        {
          query: q2,
          total_hits: (r2.source_totals.europepmc || 0) + (r2.source_totals.openalex || 0),
          source_totals: r2.source_totals,
          metrics: r2.metrics,
          top_papers: r2.papers.slice(0, 3)
        }
      ]
    });
  }

  if (path === "/api/cite" && request.method === "POST") {
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ ok: false, error: "Invalid JSON body." }, 400);
    }
    const papers = Array.isArray(body?.papers) ? body.papers.slice(0, 25) : [];
    if (papers.length === 0) {
      return jsonResponse({ ok: false, error: "Body must include non-empty 'papers' array." }, 400);
    }
    const format = String(body?.format || "both").toLowerCase();
    const out = { ok: true, count: papers.length };
    if (format === "bibtex" || format === "both") {
      out.bibtex = papers.map((p, idx) => toBibTeX(p, idx + 1)).join("\n\n");
    }
    if (format === "ris" || format === "both") {
      out.ris = papers.map((p) => toRIS(p)).join("\n\n");
    }
    return jsonResponse(out, 200, { "Cache-Control": "no-store" });
  }

  return jsonResponse({ ok: false, error: "Not found", path }, 404);
}

export default {
  async fetch(request) {
    return handleRequest(request);
  }
};
