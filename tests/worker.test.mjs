import test from "node:test";
import assert from "node:assert/strict";
import {
  VERSION,
  normalizeDoi,
  classifyTopics,
  parseArxivAtom,
  normalizeCrossrefItem,
  deduplicatePapers,
  toBibTeX,
  toRIS,
  reconstructOpenAlexAbstract,
  queryOpenAlex,
  queryCrossref,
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
  assert.equal(health.version, VERSION);
  assert.equal(health.version, "1.1.0");
  assert.deepEqual(health.sources, ["europepmc", "arxiv", "openalex", "crossref"]);

  const badSearch = await handleRequest(new Request("https://example.workers.dev/api/search"));
  assert.equal(badSearch.status, 400);

  const badSynthesis = await handleRequest(new Request("https://example.workers.dev/api/synthesis"));
  assert.equal(badSynthesis.status, 400);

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

test("normalizeCrossrefItem normalizes Crossref works metadata and strips JATS tags", () => {
  const item = normalizeCrossrefItem({
    DOI: "10.1038/S41586-024-07123-X",
    title: ["Engineered PETase for Rapid Plastic Depolymerization"],
    author: [
      { given: "Elena", family: "Vance" },
      { name: "BioSynth Consortium" }
    ],
    published: { "date-parts": [[2024, 5, 12]] },
    "container-title": ["Nature Biotechnology"],
    abstract: "<jats:p>We use synthetic biology to improve PETase plastic degradation.</jats:p>",
    "is-referenced-by-count": 87,
    license: [{ URL: "https://creativecommons.org/licenses/by/4.0/" }],
    URL: "http://dx.doi.org/10.1038/s41586-024-07123-x"
  });

  assert.ok(item);
  assert.equal(item.id, "crossref:10.1038/s41586-024-07123-x");
  assert.equal(item.doi, "10.1038/s41586-024-07123-x");
  assert.equal(item.url, "https://doi.org/10.1038/s41586-024-07123-x");
  assert.equal(item.year, 2024);
  assert.equal(item.venue, "Nature Biotechnology");
  assert.deepEqual(item.authors, ["Elena Vance", "BioSynth Consortium"]);
  assert.equal(item.abstract, "We use synthetic biology to improve PETase plastic degradation.");
  assert.equal(item.citations, 87);
  assert.equal(item.open_access, true);
  assert.deepEqual(item.sources, ["crossref"]);
  assert.ok(item.topics.includes("bioremediation"));
  assert.ok(item.topics.includes("synthetic-biology"));

  const fallback = normalizeCrossrefItem({
    title: ["Carbon Mineralization in Basalt"],
    issued: { "date-parts": [[2021]] },
    publisher: "Climate Press",
    URL: "https://example.org/basalt"
  });
  assert.ok(fallback);
  assert.equal(fallback.year, 2021);
  assert.equal(fallback.venue, "Climate Press");
  assert.equal(fallback.url, "https://example.org/basalt");
  assert.equal(fallback.citations, null);
  assert.equal(fallback.open_access, false);

  assert.equal(normalizeCrossrefItem({}), null);
  assert.equal(normalizeCrossrefItem(null), null);
});

test("queryOpenAlex and queryCrossref send polite-pool mailto parameters", async () => {
  const requestedUrls = [];
  const mockFetch = async (url) => {
    requestedUrls.push(String(url));
    if (String(url).startsWith("https://api.openalex.org/works")) {
      return new Response(
        JSON.stringify({
          meta: { count: 1 },
          results: [
            {
              id: "https://openalex.org/W1",
              display_name: "OpenAlex Carbon Fixation",
              publication_year: 2024,
              cited_by_count: 15,
              open_access: { is_oa: true }
            }
          ]
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (String(url).startsWith("https://api.crossref.org/works")) {
      return new Response(
        JSON.stringify({
          message: {
            "total-results": 2,
            items: [
              {
                DOI: "10.1000/cr.1",
                title: ["Crossref Methanotroph Enzyme"],
                published: { "date-parts": [[2023]] },
                "is-referenced-by-count": 12
              }
            ]
          }
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response("Not found", { status: 404 });
  };

  const oa = await queryOpenAlex("carbon fixation", 5, mockFetch);
  assert.equal(oa.total, 1);
  assert.equal(oa.papers.length, 1);
  assert.ok(requestedUrls[0].includes("&mailto=open-science@moonlightlabs.dev"));

  const cr = await queryCrossref("methanotroph", 5, mockFetch);
  assert.equal(cr.total, 2);
  assert.equal(cr.papers.length, 1);
  assert.equal(
    requestedUrls[1],
    "https://api.crossref.org/works?query=methanotroph&rows=5&mailto=open-science@moonlightlabs.dev"
  );
});

test("GET /api/synthesis aggregates sources into a structured synthesis brief", async () => {
  const seenUrls = [];
  const mockFetch = async (url) => {
    const u = String(url);
    seenUrls.push(u);

    if (u.startsWith("https://www.ebi.ac.uk/europepmc/")) {
      return new Response(
        JSON.stringify({
          hitCount: 1,
          resultList: {
            result: [
              {
                pmid: "99001",
                title: "Thermostable PETase via Directed Evolution",
                authorString: "A. Chen, B. Patel",
                pubYear: "2022",
                journalTitle: "Nature",
                doi: "10.1038/pet-shared",
                abstractText: "Directed evolution improves plastic depolymerization for climate sustainability.",
                citedByCount: 100,
                isOpenAccess: "Y"
              }
            ]
          }
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (u.startsWith("https://export.arxiv.org/api/query")) {
      return new Response(
        `<?xml version="1.0" encoding="UTF-8"?>
        <feed xmlns="http://www.w3.org/2005/Atom" xmlns:opensearch="http://a9.com/-/spec/opensearch/1.1/">
          <opensearch:totalResults>1</opensearch:totalResults>
          <entry>
            <id>http://arxiv.org/abs/2502.12345v1</id>
            <published>2025-02-10T00:00:00Z</published>
            <title>De Novo Protein Design for PETase Engineering</title>
            <summary>RFdiffusion creates thermostable plastic degrading enzymes.</summary>
            <author><name>C. Lin</name></author>
          </entry>
        </feed>`,
        { status: 200, headers: { "Content-Type": "application/atom+xml" } }
      );
    }

    if (u.startsWith("https://api.openalex.org/works")) {
      return new Response(
        JSON.stringify({
          meta: { count: 1 },
          results: [
            {
              id: "https://openalex.org/W42",
              display_name: "Thermostable PETase via Directed Evolution",
              doi: "https://doi.org/10.1038/pet-shared",
              publication_year: 2022,
              cited_by_count: 120,
              open_access: { is_oa: true, oa_url: "https://doi.org/10.1038/pet-shared" },
              authorships: [{ author: { display_name: "A. Chen" } }],
              primary_location: { source: { display_name: "Nature" } }
            }
          ]
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (u.startsWith("https://api.crossref.org/works")) {
      return new Response(
        JSON.stringify({
          message: {
            "total-results": 1,
            items: [
              {
                DOI: "10.1126/science.pet2020",
                title: "Industrial Plastic Depolymerization Bioreactor",
                author: [{ given: "D.", family: "Kim" }],
                published: { "date-parts": [[2020, 4, 8]] },
                "container-title": ["Science"],
                abstract: "<jats:p>Synthetic biology enables sustainable bioremediation.</jats:p>",
                "is-referenced-by-count": 60
              }
            ]
          }
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    return new Response("Unexpected URL", { status: 500 });
  };

  const res = await handleRequest(
    new Request("https://example.workers.dev/api/synthesis?q=PETase+plastic&limit=10"),
    mockFetch
  );
  assert.equal(res.status, 200);
  const body = await res.json();

  assert.equal(body.ok, true);
  assert.equal(body.query, "PETase plastic");
  assert.equal(body.paper_count, 3);
  assert.deepEqual(body.year_range, { min: 2020, max: 2025 });
  assert.equal(body.open_access_ratio, 0.67);
  assert.equal(body.avg_citations, 90);
  assert.equal(body.key_papers.length, 3);
  // Multi-source corroborated paper (europepmc + openalex) ranks first with max citations (120)
  assert.equal(body.key_papers[0].doi, "10.1038/pet-shared");
  assert.deepEqual(body.key_papers[0].sources.sort(), ["europepmc", "openalex"]);
  assert.equal(body.key_papers[0].citations, 120);

  // Verify top_topics structure and descending sort
  assert.ok(Array.isArray(body.top_topics));
  assert.equal(body.top_topics[0].tag, "bioremediation");
  assert.equal(body.top_topics[0].count, 2);
  assert.ok(body.top_topics.some((t) => t.tag === "protein-design" && t.count === 2));

  // Verify all 4 sources were queried including polite-pool mailto on OpenAlex & Crossref
  assert.equal(seenUrls.length, 4);
  assert.ok(seenUrls.some((u) => u.includes("api.openalex.org/works") && u.includes("mailto=open-science@moonlightlabs.dev")));
  assert.ok(seenUrls.some((u) => u.includes("api.crossref.org/works") && u.includes("mailto=open-science@moonlightlabs.dev")));
});
