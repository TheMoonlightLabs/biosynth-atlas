---
name: biosynth-literature
description: Synthesize cross-disciplinary biotech and climate-tech scientific literature using the live BioSynth Atlas API (EuropePMC, arXiv, OpenAlex, Crossref).
---

# BioSynth Literature Synthesis Skill

Use this skill to rapidly search, deduplicate, compare, and cite scientific literature across **EuropePMC**, **arXiv**, **OpenAlex**, and **Crossref** via the live BioSynth Atlas Worker API (`https://an-priya-biosynth-api.moonlightlabs.workers.dev`).

## Quick Commands

1. **Check API health & active sources:**
   ```bash
   curl -sS https://an-priya-biosynth-api.moonlightlabs.workers.dev/health
   ```
2. **Search & deduplicate papers across sources:**
   ```bash
   curl -sS "https://an-priya-biosynth-api.moonlightlabs.workers.dev/api/search?q=PETase+plastic+depolymerization&limit=10"
   ```
3. **Compare two research fronts (hits, avg citations, open-access ratio):**
   ```bash
   curl -sS "https://an-priya-biosynth-api.moonlightlabs.workers.dev/api/compare?q1=PETase+depolymerization&q2=synthetic+carbon+fixation"
   ```
4. **Export BibTeX & RIS citations:**
   ```bash
   curl -sS -X POST https://an-priya-biosynth-api.moonlightlabs.workers.dev/api/cite \
     -H "Content-Type: application/json" \
     -d '{"format":"both","papers":[{"title":"...","authors":["..."],"year":2024,"venue":"Nature","doi":"..."}]}'
   ```
