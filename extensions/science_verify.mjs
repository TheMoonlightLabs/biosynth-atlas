/**
 * Pi Extension: science_verify.mjs
 * Adds a first-class `probe_worker_health` tool to quickly verify
 * any live Worker's /health endpoint and response latency.
 */

export default function (pi) {
  pi.registerTool({
    name: "probe_worker_health",
    description: "Probe a public Worker /health URL and return HTTP status, latency_ms, and parsed JSON.",
    parameters: {
      type: "object",
      properties: {
        url: { type: "string", description: "Full https:// URL to probe (e.g. https://.../health)" }
      },
      required: ["url"]
    },
    async execute(_toolCallId, params) {
      const start = Date.now();
      try {
        const res = await fetch(params.url, { headers: { Accept: "application/json" } });
        const latency_ms = Date.now() - start;
        const text = await res.text();
        let json = null;
        try { json = JSON.parse(text); } catch {}
        return {
          content: [{ type: "text", text: JSON.stringify({ ok: res.ok, status: res.status, latency_ms, json, raw_len: text.length }, null, 2) }]
        };
      } catch (err) {
        return {
          content: [{ type: "text", text: JSON.stringify({ ok: false, error: err?.message || String(err), latency_ms: Date.now() - start }) }]
        };
      }
    }
  });
}
