const jsonHeaders = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: jsonHeaders });
}

function constantTimeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aa = encoder.encode(a);
  const bb = encoder.encode(b);
  let diff = aa.length ^ bb.length;
  const length = Math.max(aa.length, bb.length);
  for (let i = 0; i < length; i++) {
    diff |= (aa[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
  return iso.test(value) && Number.isFinite(Date.parse(value));
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "content-type, x-family-watch-secret",
        "cache-control": "no-store",
      },
    });
  }

  if (req.method !== "GET" && req.method !== "POST") {
    return json({ error: "method not allowed" }, 405);
  }

  const expectedSecret = Deno.env.get("FAMILY_WATCH_SECRET");
  const suppliedSecret = req.headers.get("x-family-watch-secret") ?? "";
  if (!expectedSecret || !constantTimeEqual(suppliedSecret, expectedSecret)) {
    return json({ error: "unauthorized" }, 401);
  }

  let since: unknown = null;
  if (req.method === "GET") {
    since = new URL(req.url).searchParams.get("since");
  } else {
    const contentType = req.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      try {
        const body = await req.json();
        since = body?.since ?? null;
      } catch {
        return json({ error: "invalid JSON body" }, 400);
      }
    } else if (contentType.length > 0) {
      return json({ error: "content type must be application/json" }, 415);
    }
  }

  if (since !== null && since !== "" && !isIsoDate(since)) {
    return json({ error: "since must be an ISO 8601 date-time with timezone" }, 400);
  }
  const hasSince = typeof since === "string" && since.length > 0;

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return json({ error: "server configuration unavailable" }, 500);
  }

  const baseUrl = supabaseUrl.replace(/\/$/, "");
  const authHeaders = {
    apikey: serviceRoleKey,
    authorization: `Bearer ${serviceRoleKey}`,
  };

  try {
    const countUrl = new URL(`${baseUrl}/rest/v1/families`);
    countUrl.searchParams.set("select", "id");
    const countResponse = await fetch(countUrl, {
      method: "HEAD",
      headers: { ...authHeaders, "prefer": "count=exact", "range": "0-0" },
    });
    if (!countResponse.ok) {
      return json({ error: "family count unavailable" }, 502);
    }
    const contentRange = countResponse.headers.get("content-range") ?? "";
    const countMatch = contentRange.match(/\/(\d+)$/);
    if (!countMatch) {
      return json({ error: "family count unavailable" }, 502);
    }
    const totalFamilies = Number(countMatch[1]);

    if (!hasSince) {
      return json({ total_families: totalFamilies });
    }

    const rowsUrl = new URL(`${baseUrl}/rest/v1/families`);
    rowsUrl.searchParams.set("select", "name,created_at");
    rowsUrl.searchParams.set("created_at", `gt.${since}`);
    rowsUrl.searchParams.set("order", "created_at.asc");

    const rowsResponse = await fetch(rowsUrl, {
      method: "GET",
      headers: authHeaders,
    });
    if (!rowsResponse.ok) {
      return json({ error: "family list unavailable" }, 502);
    }

    const rows = await rowsResponse.json();
    if (!Array.isArray(rows)) {
      return json({ error: "family list unavailable" }, 502);
    }

    const newFamilies = rows.map((row: { name: unknown; created_at: unknown }) => ({
      name: row.name,
      created_at: row.created_at,
    }));

    return json({
      total_families: totalFamilies,
      new_families: newFamilies,
    });
  } catch {
    return json({ error: "request failed" }, 502);
  }
});
