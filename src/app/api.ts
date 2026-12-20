/** Calls our own server. Every failure arrives as an Error whose message can be shown as it is. */
export async function api<T>(path: string, options: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? "GET",
      headers: options.body === undefined ? {} : { "content-type": "application/json" },
      body: options.body === undefined ? null : JSON.stringify(options.body),
      signal: options.signal ?? null,
    });
  } catch {
    throw new Error("Can't reach the server. Check your internet connection.");
  }
  const reply = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(reply.error ?? "Something broke on our side. Try again.");
  return reply;
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Something broke on our side. Try again.";
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
