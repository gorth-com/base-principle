export async function fetchServiceHealth(
  fetcher: (options: {
    url: URL;
    method: "GET";
    timeout: number;
    signal: AbortSignal;
    redirect: "manual";
    maxContentLength: number;
    responseType: "text";
    validateStatus: (status: number) => boolean;
  }) => Promise<{
    status: number;
    data: string;
    headers: Headers | Record<string, unknown>;
  }>,
  url: URL,
  timeout: number,
  signal: AbortSignal,
  headers: Record<string, string>,
) {
  const upstream = await fetcher({
    url,
    method: "GET",
    timeout,
    signal,
    redirect: "manual",
    maxContentLength: 64 * 1024,
    responseType: "text",
    validateStatus: () => true,
  });
  const contentType = String(
    (upstream.headers instanceof Headers
      ? upstream.headers.get("content-type")
      : upstream.headers["content-type"]) ?? "",
  ).split(";")[0];
  const body = [204, 205, 304].includes(upstream.status) ? null : upstream.data;
  return new Response(body, {
    status: upstream.status,
    headers: {
      ...headers,
      "Content-Type":
        contentType === "application/json"
          ? "application/json"
          : "text/plain; charset=utf-8",
    },
  });
}
