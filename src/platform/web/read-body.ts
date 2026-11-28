const MAX_BODY_CHARS = 4096;

// The dashboard's forms send small JSON. Anything else, too big or not JSON, comes back as null.
export async function readBody(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_CHARS) return null;
  const text = await request.text().catch(() => "");
  if (text.length > MAX_BODY_CHARS) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
