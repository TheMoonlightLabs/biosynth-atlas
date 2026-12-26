const API_BASE = "https://an-priya-biosynth-api.moonlightlabs.workers.dev";

let lastPapers = [];

const el = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function checkHealth() {
  const statusEl = el("apiStatus");
  try {
    const res = await fetch(`${API_BASE}/health`);
    const data = await res.json();
    if (data.ok) {
      statusEl.textContent = `● Live API v${data.version} · Sources: ${data.sources.join(", ")}`;
      statusEl.className = "api-status ok";
    } else {
      throw new Error("Unhealthy");
    }
  } catch (err) {
    statusEl.textContent = `● API unreachable (${err.message})`;
    statusEl.className = "api-status err";
  }
}

async function loadTopics() {
  const bar = el("topicsBar");
  try {
    const res = await fetch(`${API_BASE}/api/topics`);
    const data = await res.json();
    bar.innerHTML = "";
    for (const topic of data.topics || []) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "topic-chip";
      btn.textContent = topic.label;
      btn.title = topic.description;
      btn.addEventListener("click", () => {
        el("queryInput").value = topic.query;
        runSearch(topic.query);
      });
      bar.appendChild(btn);
    }
  } catch {
    // Non-fatal
  }
}

async function runSearch(query) {
  const btn = el("searchBtn");
  const list = el("resultsList");
  const title = el("resultsTitle");
  const metricsBar = el("metricsBar");
  const warningsBar = el("warningsBar");
  const exportActions = el("exportActions");

  const sources = Array.from(document.querySelectorAll('input[name="source"]:checked')).map((c) => c.value);
  const limit = el("limitSelect").value;

  btn.disabled = true;
  title.textContent = `Synthesizing "${query}"…`;
  list.innerHTML = `<p class="muted">Querying ${sources.join(", ")} in parallel…</p>`;
  metricsBar.classList.add("hidden");
  warningsBar.classList.add("hidden");
  exportActions.classList.add("hidden");

  try {
    const params = new URLSearchParams({ q: query, sources: sources.join(","), limit });
    const res = await fetch(`${API_BASE}/api/search?${params.toString()}`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || "Search failed");

    lastPapers = data.papers || [];
    title.textContent = `${data.returned} Deduplicated Papers for "${data.query}"`;

    if (data.warnings && data.warnings.length > 0) {
      warningsBar.textContent = `Partial upstream warnings: ${data.warnings.join(" | ")}`;
      warningsBar.classList.remove("hidden");
    }

    const totalHits = Object.values(data.source_totals || {}).reduce((a, b) => a + (Number(b) || 0), 0);
    metricsBar.innerHTML = `
      <div class="metric-card"><div class="metric-val">${totalHits.toLocaleString()}</div><div class="metric-label">Total Upstream Hits</div></div>
      <div class="metric-card"><div class="metric-val">${data.metrics.avg_citations}</div><div class="metric-label">Avg Citations (Top Set)</div></div>
      <div class="metric-card"><div class="metric-val">${Math.round(data.metrics.open_access_ratio * 100)}%</div><div class="metric-label">Open Access Ratio</div></div>
      <div class="metric-card"><div class="metric-val">${data.metrics.multi_source_matches}</div><div class="metric-label">Multi-Source Corroborated</div></div>
    `;
    metricsBar.classList.remove("hidden");

    if (lastPapers.length > 0) exportActions.classList.remove("hidden");

    if (lastPapers.length === 0) {
      list.innerHTML = `<p class="muted">No papers found. Try broadening your query.</p>`;
      return;
    }

    list.innerHTML = lastPapers
      .map((p) => {
        const authors = (p.authors || []).slice(0, 4).join(", ") + (p.authors?.length > 4 ? " et al." : "");
        const citText = typeof p.citations === "number" ? ` · ${p.citations} citations` : "";
        const sourceTags = (p.sources || []).map((s) => `<span class="tag source">${escapeHtml(s)}</span>`).join("");
        const topicTags = (p.topics || []).map((t) => `<span class="tag">#${escapeHtml(t)}</span>`).join("");
        const oaTag = p.open_access ? `<span class="tag oa">Open Access</span>` : "";
        const link = p.url ? `<a href="${escapeHtml(p.url)}" target="_blank" rel="noopener">${escapeHtml(p.title)}</a>` : escapeHtml(p.title);
        return `
          <article class="paper-card">
            <h3 class="paper-title">${link}</h3>
            <div class="paper-meta">${escapeHtml(authors || "Unknown authors")} · ${escapeHtml(p.venue || "Preprint")} (${escapeHtml(p.year || "n.d.")})${citText}</div>
            ${p.abstract ? `<p class="paper-abstract">${escapeHtml(p.abstract)}</p>` : ""}
            <div class="tags-row">${sourceTags}${oaTag}${topicTags}</div>
          </article>
        `;
      })
      .join("");
  } catch (err) {
    title.textContent = "Search failed";
    list.innerHTML = `<p class="muted">Error: ${escapeHtml(err.message)}</p>`;
  } finally {
    btn.disabled = false;
  }
}

async function exportCitations(format) {
  if (!lastPapers.length) return;
  const modal = el("citeModal");
  const out = el("citeOutput");
  el("citeModalTitle").textContent = `Export ${format.toUpperCase()} (${lastPapers.length} papers)`;
  out.value = "Generating citations…";
  modal.classList.remove("hidden");

  try {
    const res = await fetch(`${API_BASE}/api/cite`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ format, papers: lastPapers })
    });
    const data = await res.json();
    out.value = format === "bibtex" ? data.bibtex : data.ris;
  } catch (err) {
    out.value = `Failed to generate citations: ${err.message}`;
  }
}

async function runCompare(q1, q2) {
  const btn = el("compareBtn");
  const grid = el("compareResults");
  btn.disabled = true;
  grid.innerHTML = `<p class="muted">Comparing "${escapeHtml(q1)}" vs "${escapeHtml(q2)}"…</p>`;
  try {
    const params = new URLSearchParams({ q1, q2 });
    const res = await fetch(`${API_BASE}/api/compare?${params.toString()}`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || "Compare failed");
    grid.innerHTML = data.comparison
      .map(
        (c) => `
      <div class="compare-card">
        <h3>${escapeHtml(c.query)}</h3>
        <p><strong>Total Hits:</strong> ${Number(c.total_hits).toLocaleString()}</p>
        <p><strong>Avg Citations (top set):</strong> ${c.metrics.avg_citations}</p>
        <p><strong>Open Access Ratio:</strong> ${Math.round(c.metrics.open_access_ratio * 100)}%</p>
        <p class="muted"><strong>Top Paper:</strong> ${escapeHtml(c.top_papers?.[0]?.title || "N/A")}</p>
      </div>`
      )
      .join("");
  } catch (err) {
    grid.innerHTML = `<p class="muted">Compare error: ${escapeHtml(err.message)}</p>`;
  } finally {
    btn.disabled = false;
  }
}

el("searchForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const q = el("queryInput").value.trim();
  if (q) runSearch(q);
});

el("compareForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const q1 = el("q1Input").value.trim();
  const q2 = el("q2Input").value.trim();
  if (q1 && q2) runCompare(q1, q2);
});

el("exportBibBtn").addEventListener("click", () => exportCitations("bibtex"));
el("exportRisBtn").addEventListener("click", () => exportCitations("ris"));
el("closeModalBtn").addEventListener("click", () => el("citeModal").classList.add("hidden"));
el("copyCiteBtn").addEventListener("click", async () => {
  await navigator.clipboard.writeText(el("citeOutput").value);
  el("copyCiteBtn").textContent = "Copied!";
  setTimeout(() => (el("copyCiteBtn").textContent = "Copy to Clipboard"), 1500);
});

checkHealth();
loadTopics();
