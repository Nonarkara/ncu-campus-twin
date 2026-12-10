export async function fetchFeed<T>(url: string, signal: AbortSignal, cache?: RequestCache, timeoutMs = 8000): Promise<T> {
  const response = await fetch(url, { cache, signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) });
  if (!response.ok) throw new Error(`Feed returned ${response.status}`);
  return response.json() as Promise<T>;
}
