export async function forwardRouteRequest(
  {
    url,
    method,
    headers,
    body,
  }: { url: URL; method: string; headers: Headers; body?: ArrayBuffer },
  {
    transport = fetch,
    noStore = false,
  }: { transport?: typeof fetch; noStore?: boolean } = {},
) {
  const upstream = await transport(url, {
    method,
    headers,
    body,
    redirect: "manual",
    cache: "no-store",
  });
  if (!noStore) return upstream;
  const responseHeaders = new Headers(upstream.headers);
  responseHeaders.set("Cache-Control", "no-store");
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
}
