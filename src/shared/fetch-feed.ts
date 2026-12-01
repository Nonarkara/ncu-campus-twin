export async function fetchFeed<T>(url: string, signal: AbortSignal, cache?: RequestCache): Promise<T> {
  const response = await fetch(url, { cache, signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]) });
  if (!response.ok) throw new Error(`Feed returned ${response.status}`);
  return response.json() as Promise<T>;
}
