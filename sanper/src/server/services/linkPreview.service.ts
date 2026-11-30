import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

import type { LinkPreview } from "../../shared/domain";

/*
 * Lee una página pública y extrae lo necesario para prellenar
 * un acontecimiento: título, medio, descripción y fecha.
 *
 * Como el servidor visita URLs que escribe cualquier persona,
 * se bloquean direcciones internas (localhost, redes privadas,
 * metadatos de la nube) en cada salto de redirección.
 */

const TIMEOUT_MS = 6_000;
const MAX_BYTES = 600_000;
const MAX_REDIRECTS = 3;

export class PreviewError extends Error {}

/* ── Protección contra direcciones internas ─────────────── */

function ipv4ToInt(ip: string): number {
  return ip
    .split(".")
    .reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;
}

const BLOCKED_V4: [string, number][] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const value = ipv4ToInt(ip);

    return BLOCKED_V4.some(([base, bits]) => {
      const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
      return (value & mask) === (ipv4ToInt(base) & mask);
    });
  }

  if (isIP(ip) === 6) {
    const lower = ip.toLowerCase();

    if (lower === "::" || lower === "::1") return true;

    /* IPv4 dentro de IPv6 (::ffff:10.0.0.1) */
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);

    return (
      lower.startsWith("fc") ||
      lower.startsWith("fd") ||
      lower.startsWith("fe8") ||
      lower.startsWith("fe9") ||
      lower.startsWith("fea") ||
      lower.startsWith("feb")
    );
  }

  return true;
}

async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;

  try {
    url = new URL(raw);
  } catch {
    throw new PreviewError("La dirección no es válida.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new PreviewError("Sólo se aceptan enlaces http o https.");
  }

  if (url.port && url.port !== "80" && url.port !== "443") {
    throw new PreviewError("Puerto no permitido.");
  }

  if (url.username || url.password) {
    throw new PreviewError("El enlace no puede llevar usuario ni contraseña.");
  }

  const host = url.hostname.replace(/^\[|\]$/g, "");

  const addresses = isIP(host)
    ? [host]
    : (await lookup(host, { all: true })).map((entry) => entry.address);

  if (addresses.length === 0 || addresses.some(isPrivateAddress)) {
    throw new PreviewError("Ese enlace apunta a una red interna.");
  }

  return url;
}

/* ── Lectura de metadatos ───────────────────────────────── */

function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/* Todas las etiquetas <meta>, como mapa nombre → contenido. */
export function readMetaTags(html: string): Map<string, string> {
  const tags = new Map<string, string>();

  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attributes = new Map<string, string>();

    for (const attr of match[0].matchAll(
      /([a-zA-Z_:.-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g,
    )) {
      attributes.set(
        attr[1].toLowerCase(),
        attr[3] ?? attr[4] ?? attr[5] ?? "",
      );
    }

    const key =
      attributes.get("property") ??
      attributes.get("name") ??
      attributes.get("itemprop");
    const content = attributes.get("content");

    if (key && content && !tags.has(key.toLowerCase())) {
      tags.set(key.toLowerCase(), decodeEntities(content));
    }
  }

  return tags;
}

export function extractPreview(html: string, finalUrl: string): LinkPreview {
  const meta = readMetaTags(html);
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];

  const published =
    meta.get("article:published_time") ??
    meta.get("og:published_time") ??
    meta.get("datepublished") ??
    meta.get("date") ??
    meta.get("dc.date") ??
    null;

  const publishedMs = published ? Date.parse(published) : Number.NaN;

  return {
    url: finalUrl,
    title:
      meta.get("og:title") ??
      meta.get("twitter:title") ??
      (titleTag ? decodeEntities(titleTag) : "") ??
      "",
    siteName:
      meta.get("og:site_name") ??
      meta.get("application-name") ??
      new URL(finalUrl).hostname.replace(/^www\./, ""),
    description:
      meta.get("og:description") ??
      meta.get("description") ??
      meta.get("twitter:description") ??
      "",
    publishedAt: Number.isNaN(publishedMs)
      ? null
      : new Date(publishedMs).toISOString(),
  };
}

async function readLimited(response: Response): Promise<string> {
  if (!response.body) return "";

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (total < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    chunks.push(value);
    total += value.byteLength;
  }

  await reader.cancel().catch(() => undefined);

  return new TextDecoder("utf-8", { fatal: false }).decode(
    Buffer.concat(chunks).subarray(0, MAX_BYTES),
  );
}

export async function fetchLinkPreview(raw: string): Promise<LinkPreview> {
  let url = await assertPublicUrl(raw);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

    let response: Response;

    try {
      response = await fetch(url, {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": "SanperBot/0.1 (+https://sanper.example)",
          Accept: "text/html,application/xhtml+xml",
        },
      });
    } catch {
      throw new PreviewError("No se pudo abrir el enlace.");
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");

      if (!location) throw new PreviewError("Redirección sin destino.");

      url = await assertPublicUrl(new URL(location, url).toString());
      continue;
    }

    if (!response.ok) {
      throw new PreviewError(`La página respondió ${response.status}.`);
    }

    const type = response.headers.get("content-type") ?? "";

    if (!type.includes("html")) {
      throw new PreviewError("El enlace no es una página web.");
    }

    return extractPreview(await readLimited(response), url.toString());
  }

  throw new PreviewError("Demasiadas redirecciones.");
}
