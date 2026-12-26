import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeDoi,
  classifyTopics,
  parseArxivAtom,
  deduplicatePapers,
  toBibTeX,
  toRIS,
  reconstructOpenAlexAbstract,
  handleRequest
} from "../worker/index.js";

test("normalizeDoi strips URL prefixes and lowercases", () => {
  assert.equal(normalizeDoi("https://doi.org/10.1038/S41586-020-2149-4"), "10.1038/s41586-020-2149-4");
  assert.equal(normalizeDoi("doi: 10.1126/science.abc1234"), "10.1126/science.abc1234");
  assert.equal(normalizeDoi(""), null);
});

test("classifyTopics tags biotech and climate-tech terms", () => {
  const tags = classifyTopics(
    "Engineered PETase via RFdiffusion for plastic depolymerization",
    "Synthetic biology enables rapid carbon fixation."
  );
  assert.ok(tags.includes("bioremediation"));
  assert.ok(tags.includes("protein-design"));
  assert.ok(tags.includes("synthetic-biology"));
  assert.ok(tags.includes("carbon-capture"));
});

test("parseArxivAtom extracts structured papers from Atom XML", () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <feed xmlns="http://www.w3.org/2005/Atom" xmlns:arxiv="http://arxiv.org/schemas/atom">
    <entry>
      <id>http://arxiv.org/abs/2501.00001v1</id>
      <published>2025-01-05T12:00:00Z</published>
      <title>De Novo Protein Design for Methane Capture</title>
      <summary>We design methanotroph enzymes using diffusion models.</summary>
      <author><name>Ada Lovelace</name></author>
      <author><name>Rosalind Franklin</name></author>
      <arxiv:doi>10.1000/test.doi</arxiv:doi>
    </entry>
  </feed>`;
  const items = parseArxivAtom(xml);
  assert.equal(items.length, 1);
  assert.equal(items[0].year, 2025);
  assert.equal(items[0].doi, "10.1000/test.doi");
  assert.deepEqual(items[0].authors, ["Ada Lovelace", "Rosalind Franklin"]);
  assert.ok(items[0].topics.includes("protein-design"));
});

test("deduplicatePapers merges same DOI across sources and ranks multi-source first", () => {
  const merged = deduplicatePapers([
    {
      id: "epmc:1",
      title: "Engineered PETase",
      authors: ["A. Smith"],
      year: 2023,
      doi: "10.1038/pet1",
      abstract: "",
      citations: 42,
      open_access: false,
      sources: ["europepmc"],
      topics: ["bioremediation"]
    },
    {
      id: "oa:1",
      title: "Engineered PETase",
      authors: ["A. Smith"],
      year: 2023,
      doi: "10.1038/pet1",
      abstract: "Full abstract here.",
      citations: 50,
      open_access: true,
      sources: ["openalex"],
      topics: ["climate-tech"]
    },
    {
      id: "oa:2",
      title: "Other High Cited Paper",
      authors: ["B. Jones"],
      year: 2022,
      doi: "10.1038/other",
      abstract: "Other.",
      citations: 500,
      open_access: true,
      sources: ["openalex"],
      topics: []
    }
  ]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].doi, "10.1038/pet1");
  assert.deepEqual(merged[0].sources.sort(), ["europepmc", "openalex"]);
  assert.equal(merged[0].citations, 50);
  assert.equal(merged[0].abstract, "Full abstract here.");
  assert.equal(merged[0].open_access, true);
});

test("reconstructOpenAlexAbstract rebuilds text from inverted index", () => {
  const text = reconstructOpenAlexAbstract({
    Engineered: [0],
    enzymes: [1],
    capture: [2],
    carbon: [3]
  });
  assert.equal(text, "Engineered enzymes capture carbon");
});

test("toBibTeX and toRIS format citations cleanly", () => {
  const paper = {
    title: "Synthetic Carbon Fixation",
    authors: ["Jane Doe", "John Smith"],
    year: 2024,
    venue: "Nature",
    doi: "10.1038/s41586-024-00001-1",
    url: "https://doi.org/10.1038/s41586-024-00001-1"
  };
  const bib = toBibTeX(paper, 1);
  assert.ok(bib.includes("@article{doe2024_1,"));
  assert.ok(bib.includes("Jane Doe and John Smith"));
  const ris = toRIS(paper);
  assert.ok(ris.includes("TY  - JOUR"));
  assert.ok(ris.includes("DO  - 10.1038/s41586-024-00001-1"));
});

test("handleRequest /health, /api/topics, /api/cite, and validation", async () => {
  const healthRes = await handleRequest(new Request("https://example.workers.dev/health"));
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.ok, true);
  assert.equal(health.service, "biosynth-atlas-api");

  const badSearch = await handleRequest(new Request("https://example.workers.dev/api/search"));
  assert.equal(badSearch.status, 400);

  const citeRes = await handleRequest(
    new Request("https://example.workers.dev/api/cite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        format: "both",
        papers: [{ title: "Test Paper", authors: ["A. Researcher"], year: 2025, venue: "Science" }]
      })
    })
  );
  assert.equal(citeRes.status, 200);
  const citeData = await citeRes.json();
  assert.ok(citeData.bibtex.includes("Test Paper"));
  assert.ok(citeData.ris.includes("TI  - Test Paper"));
});
