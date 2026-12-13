/**
 * Safely parse a Fetch Response body as JSON without throwing
 * `SyntaxError: Unexpected token '<'` if an upstream proxy or
 * Next.js route returns an HTML error or warmup page.
 */
export async function safeParseJson<T = unknown>(res: Response): Promise<T | null> {
  const contentType = res.headers.get("content-type") || "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return null;
  }
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}
