import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { handleX402Route } from "../worker/x402.js";

describe("biosynth-atlas x402 /api/batch-synthesis", () => {
  it("serves /.well-known/x402 discovery manifest", async () => {
    const res = await handleX402Route(new Request("https://biosynth.example/.well-known/x402"));
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.x402Version, 2);
    assert.equal(data.routes[0].path, "/api/batch-synthesis");
    assert.equal(data.routes[0].priceUsd, 0.002);
  });

  it("gates POST /api/batch-synthesis with HTTP 402 + PAYMENT-REQUIRED", async () => {
    const res = await handleX402Route(
      new Request("https://biosynth.example/api/batch-synthesis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ queries: ["CRISPR base editing", "direct air capture MOF"] }),
      })
    );
    assert.equal(res.status, 402);
    const hdr = res.headers.get("PAYMENT-REQUIRED");
    assert.ok(hdr);
    const decoded = JSON.parse(Buffer.from(hdr, "base64").toString("utf8"));
    assert.equal(decoded.accepts[0].amount, "2000");
  });

  it("executes batch synthesis with valid sandbox payment header", async () => {
    const sig = Buffer.from(JSON.stringify({ x402Version: 2, scheme: "exact", network: "eip155:84532", payload: { sig: "0xmock" } })).toString("base64");
    const res = await handleX402Route(
      new Request("https://biosynth.example/api/batch-synthesis", {
        method: "POST",
        headers: { "Content-Type": "application/json", "PAYMENT-SIGNATURE": sig, "X-Sandbox-Test": "valid-mock" },
        body: JSON.stringify({ queries: ["CRISPR", "electrolysis"] }),
      }),
      {},
      async (q) => ({ papers: 3, topic: q })
    );
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.count, 2);
  });
});
