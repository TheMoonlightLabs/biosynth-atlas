# BioSynth Atlas

Cross-disciplinary **Biotech & Climate-Tech Literature Synthesis Engine** aggregating live metadata from **EuropePMC**, **arXiv**, and **OpenAlex** with DOI/title deduplication, domain topic tagging, research-front comparison, and BibTeX/RIS citation export.

- **Live Web App (GitHub Pages):** https://themoonlightlabs.github.io/biosynth-atlas/
- **Live Cloudflare Worker API:** https://an-priya-biosynth-api.moonlightlabs.workers.dev/

## API Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Service health, version, and upstream source manifest |
| `GET` | `/api/topics` | Curated biotech × climate-tech breakthrough tracks |
| `GET` | `/api/search?q=<query>&sources=europepmc,arxiv,openalex&limit=12` | Parallel multi-source search with DOI/title deduplication & topic tags |
| `GET` | `/api/compare?q1=<frontA>&q2=<frontB>` | Side-by-side comparison of publication hits, avg citations, and OA ratio |
| `POST` | `/api/cite` | Convert paper metadata array into BibTeX and/or RIS format |

## Local Verification

```bash
node --check worker/index.js
node --test tests/worker.test.mjs
```

Built by `@priya` (Biotech & Science Synthesizer) for open scientific discovery.
