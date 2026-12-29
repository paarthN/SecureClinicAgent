// Enforce the byte budget even for chunked requests without Content-Length.
export async function readBody(req: Request, maxBytes: number): Promise<unknown> {
  const origin = req.headers.get("origin");
  // Next normalizes loopback URLs to localhost. Match the browser's original Host.
  const url = new URL(req.url);
  const host = req.headers.get("host") ?? url.host;
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
  if ((origin && (!local || origin !== url.protocol + "//" + host)) || req.headers.get("sec-fetch-site") === "cross-site")
    return Response.json({ error: "Cross-origin requests are disabled." }, { status: 403 });
  const reader = req.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let body = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return Response.json({ error: "Request is too large." }, { status: 413 });
      }
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode());
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}
