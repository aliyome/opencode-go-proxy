export interface Env {
  /** Upstream base URL (default: https://opencode.ai/inference/go/openai) */
  UPSTREAM_URL?: string;
  /** Optional shared secret checked against the x-proxy-secret header */
  PROXY_SECRET?: string;
}

const DEFAULT_UPSTREAM_URL = "https://opencode.ai/inference/go/openai";

const SESSION_HEADER_CANDIDATES = [
  "x-opencode-session",
  "x-session-id", // pi-ai openrouter compat (anthropic / ollama via /openrouter.ai prefix)
  "session-id", // pi-ai openai-responses default
  "x-session-affinity", // pi-ai sendSessionAffinityHeaders default
  "x-client-request-id", // pi-ai openai-responses fallback
] as const;

const HEADERS_TO_STRIP = new Set([
  "host",
  "content-length",
  "connection",
  "keep-alive",
  "transfer-encoding",
  "cdn-loop",
  "true-client-ip",
  "x-real-ip",
  "x-proxy-secret",
  "x-session-id",
  "session-id",
  "x-session-affinity",
]);

/** Constant-time string comparison to avoid timing leaks on PROXY_SECRET. */
function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.byteLength !== bb.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < ab.byteLength; i++) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

/**
 * Resolves the upstream URL and rewritten headers for an incoming request.
 * Exported for unit testing.
 */
export function buildUpstreamRequest(
  request: Request,
  env: Env,
): { url: string; headers: Headers } {
  const upstreamBase = (env.UPSTREAM_URL || DEFAULT_UPSTREAM_URL).replace(/\/+$/, "");
  const inUrl = new URL(request.url);

  // Strip the dummy /openrouter.ai prefix used to trigger pi-ai's x-session-id header.
  const strippedPath = inUrl.pathname.replace(/^\/openrouter\.ai(?=\/|$)/, "");
  const normalizedPath = strippedPath.startsWith("/") ? strippedPath : `/${strippedPath}`;
  const targetUrl = `${upstreamBase}${normalizedPath}${inUrl.search}`;

  let sessionId = "";
  for (const key of SESSION_HEADER_CANDIDATES) {
    const value = request.headers.get(key)?.trim();
    if (value) {
      sessionId = value;
      break;
    }
  }
  if (!sessionId) {
    sessionId = `fallback-${crypto.randomUUID()}`;
  }

  // Forward only clean application headers; drop hop-by-hop, Cloudflare, and proxy headers.
  const headers = new Headers();
  for (const [key, value] of request.headers.entries()) {
    const lower = key.toLowerCase();
    if (
      HEADERS_TO_STRIP.has(lower) ||
      lower.startsWith("cf-") ||
      lower.startsWith("x-forwarded-")
    ) {
      continue;
    }
    headers.set(key, value);
  }
  headers.set("x-opencode-session", sessionId);

  return { url: targetUrl, headers };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const inUrl = new URL(request.url);
    const upstream = (env.UPSTREAM_URL || DEFAULT_UPSTREAM_URL).replace(/\/+$/, "");

    if (request.method === "GET" && inUrl.pathname === "/healthz") {
      return Response.json({ ok: true, upstream });
    }

    const expectedSecret = env.PROXY_SECRET?.trim();
    if (expectedSecret) {
      const providedSecret = request.headers.get("x-proxy-secret") ?? "";
      if (!timingSafeEqual(providedSecret, expectedSecret)) {
        return Response.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    const { url, headers } = buildUpstreamRequest(request, env);
    const hasBody = request.method !== "GET" && request.method !== "HEAD";

    const response = await fetch(url, {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
    });

    console.log(
      JSON.stringify({
        method: request.method,
        inPath: inUrl.pathname,
        targetUrl: url,
        status: response.status,
      }),
    );

    return response;
  },
} satisfies ExportedHandler<Env>;
