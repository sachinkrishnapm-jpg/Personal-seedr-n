const MAX_STORAGE = 5 * 1024 * 1024 * 1024;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" }
  });
}

function auth(request, env) {
  return env.APP_PASSWORD &&
    request.headers.get("x-app-password") === env.APP_PASSWORD;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (!url.pathname.startsWith("/api/")) {
      return env.ASSETS.fetch(request);
    }

    if (!auth(request, env)) {
      return json({ error: "Unauthorized" }, 401);
    }

    if (!env.FILES) {
      return json({ error: "Storage not configured" }, 500);
    }

    if (url.pathname === "/api/health") {
      return json({
        status: "online",
        app: "Personal Seedr"
      });
    }

    if (url.pathname === "/api/files" && request.method === "GET") {
      const result = await env.FILES.list({ limit: 1000 });
      const files = result.objects.map(file => ({
        key: file.key,
        size: file.size,
        name: file.customMetadata?.name || file.key
      }));

      const used = files.reduce((sum, file) => sum + file.size, 0);

      return json({
        files,
        used,
        maxStorage: MAX_STORAGE,
        remaining: Math.max(0, MAX_STORAGE - used)
      });
    }

    if (url.pathname === "/api/upload" && request.method === "POST") {
      const form = await request.formData();
      const file = form.get("file");

      if (!file || typeof file.stream !== "function") {
        return json({ error: "File required" }, 400);
      }

      const result = await env.FILES.list({ limit: 1000 });
      const used = result.objects.reduce(
        (sum, item) => sum + item.size, 0
      );

      if (used + file.size > MAX_STORAGE) {
        return json({ error: "Storage limit exceeded" }, 413);
      }

      const key = crypto.randomUUID();

      await env.FILES.put(key, file.stream(), {
        customMetadata: { name: file.name }
      });

      return json({ success: true, key });
    }

    if (url.pathname.startsWith("/api/files/")) {
      const key = decodeURIComponent(
        url.pathname.slice("/api/files/".length)
      );

      if (request.method === "DELETE") {
        await env.FILES.delete(key);
        return json({ success: true });
      }

      if (request.method === "GET") {
        const file = await env.FILES.get(key);

        if (!file) return json({ error: "Not found" }, 404);

        return new Response(file.body, {
          headers: {
            "content-type": "application/octet-stream",
            "content-disposition":
              `attachment; filename="${file.customMetadata?.name || key}"`
          }
        });
      }
    }

    if (url.pathname === "/api/torrents" &&
        request.method === "POST") {
      return json({
        error: "Torrent engine not connected yet"
      }, 501);
    }

    return json({ error: "Not found" }, 404);
  }
};
