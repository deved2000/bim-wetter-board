// Cloudflare Worker: tiny CORS proxy for the Wiener Linien realtime API.
// Deploy at dash.cloudflare.com → Workers & Pages → Create → "Hello World" worker,
// replace its code with this file, then click Deploy.
//
// Usage from the dashboard:  https://<your-worker>.workers.dev/?url=<encoded WL URL>
// Quick test in the browser:  https://<your-worker>.workers.dev/?url=https%3A%2F%2Fwww.wienerlinien.at%2Fogd_realtime%2Fmonitor%3FstopId%3D350%26aArea%3D1

const ALLOWED_HOST = "www.wienerlinien.at";
const ALLOWED_PATH = "/ogd_realtime/";
const UPSTREAM_TIMEOUT_MS = 8000;

export default {
  async fetch(request) {
    const cors = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "*",
      "Cache-Control": "no-store",
    };
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });

    const target = new URL(request.url).searchParams.get("url");
    let url;
    try { url = new URL(target); } catch { url = null; }

    // Only allow the Wiener Linien realtime API – nothing else can be proxied.
    if (!url || url.hostname !== ALLOWED_HOST || !url.pathname.startsWith(ALLOWED_PATH)) {
      return json({ error: "Forbidden – only Wiener Linien ogd_realtime URLs allowed" }, 403, cors);
    }

    try {
      const upstream = await fetch(url.toString(), {
        headers: {
          "Accept": "application/json",
          // Some servers ignore requests without a normal browser User-Agent
          "User-Agent": "Mozilla/5.0 (compatible; abfahrtstafel/1.0)",
        },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
      const body = await upstream.text();
      const headers = new Headers(cors);
      headers.set("Content-Type", upstream.headers.get("Content-Type") || "application/json");
      return new Response(body, { status: upstream.status, headers });
    } catch (e) {
      const timeout = e && (e.name === "TimeoutError" || e.name === "AbortError");
      return json({ error: timeout ? "Wiener Linien antwortet nicht (Timeout im Worker)" : String(e) },
                  timeout ? 504 : 502, cors);
    }
  },
};

function json(obj, status, cors) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...cors, "Content-Type": "application/json; charset=utf-8" },
  });
}
