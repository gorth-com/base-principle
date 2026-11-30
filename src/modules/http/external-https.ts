import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { BlockList, isIP } from "node:net";

const blockedIPv4 = new BlockList();
const reservedIPv4 = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const;
for (const [address, prefix] of reservedIPv4)
  blockedIPv4.addSubnet(address, prefix);

const globalIPv6 = new BlockList();
globalIPv6.addSubnet("2000::", 3, "ipv6");
const blockedIPv6 = new BlockList();
for (const [address, prefix] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
] as const)
  blockedIPv6.addSubnet(address, prefix, "ipv6");

export function parseExternalHttpsUrl(value: string | URL) {
  const target = new URL(value);
  const hostname = target.hostname.replace(/\.$/, "");
  if (
    target.protocol !== "https:" ||
    target.username ||
    target.password ||
    target.hash ||
    !hostname.includes(".") ||
    isIP(hostname) ||
    hostname.startsWith("[") ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    target.hostname !== hostname
  )
    throw new Error("invalid_external_https_url");
  return target;
}

function isPublicAddress({
  address,
  family,
}: {
  address: string;
  family: number;
}) {
  if (family === 4) return !blockedIPv4.check(address);
  return (
    family === 6 &&
    globalIPv6.check(address, "ipv6") &&
    !blockedIPv6.check(address, "ipv6")
  );
}

export async function fetchExternalHttps(
  value: string | URL,
  {
    signal,
    maxBytes = 1_048_576,
  }: { signal?: AbortSignal; maxBytes?: number } = {},
) {
  const target = parseExternalHttpsUrl(value);
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 1_048_576)
    throw new RangeError("invalid_external_response_limit");

  const timeout = AbortSignal.timeout(10_000);
  const deadline = signal ? AbortSignal.any([signal, timeout]) : timeout;
  deadline.throwIfAborted();
  const addresses = await lookup(target.hostname, { all: true });
  deadline.throwIfAborted();

  const address = addresses[0];
  if (!address || !addresses.every(isPublicAddress))
    throw new Error("external_network_not_allowed");

  // Connect to the validated IP and verify the certificate for the original hostname.
  return new Promise<Response>((resolve, reject) => {
    const req = request(
      {
        protocol: "https:",
        hostname: address.address,
        port: target.port || 443,
        path: target.pathname + target.search,
        servername: target.hostname,
        rejectUnauthorized: true,
        agent: false,
        signal: deadline,
        headers: { host: target.host, "accept-encoding": "identity" },
      },
      async (response) => {
        const status = response.statusCode ?? 502;
        if (status < 200 || status >= 300) {
          response.destroy();
          reject(new Error("external_https_request_failed"));
          return;
        }

        try {
          const chunks: Buffer[] = [];
          let size = 0;
          for await (const chunk of response) {
            const bytes = Buffer.from(chunk);
            size += bytes.length;
            if (size > maxBytes) throw new Error("external_response_too_large");
            chunks.push(bytes);
          }
          const type = response.headers["content-type"];
          const body =
            status === 204 || status === 205 ? null : Buffer.concat(chunks);
          resolve(
            new Response(body, {
              status,
              headers: type ? { "content-type": type } : {},
            }),
          );
        } catch (error) {
          response.destroy();
          reject(error);
        }
      },
    );
    req.on("error", reject);
    req.end();
  });
}
