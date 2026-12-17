import { AssetLookup, sanitizeAssetName } from "./assetManager";
import { isExternalUrl, mediaKindOf } from "./fileTypes";
import { sha256Hex } from "../util/sha256";

/** Downloads one URL; throws with a readable message on any failure. */
export interface ExternalFetcher {
	fetch(url: string): Promise<{ bytes: Uint8Array; contentType: string }>;
}

export interface ExternalLimits {
	maxFileBytes: number;
	maxTotalBytes: number;
	maxFiles: number;
}

export const DEFAULT_EXTERNAL_LIMITS: ExternalLimits = {
	maxFileBytes: 25 * 1024 * 1024,
	maxTotalBytes: 150 * 1024 * 1024,
	maxFiles: 100,
};

export interface ExternalAssets {
	/** url -> virtual source path used as manifest key (never a real vault path). */
	virtualByUrl: Map<string, string>;
	bytesByVirtual: Map<string, Uint8Array>;
}

const CONTENT_TYPE_EXT: Record<string, string> = {
	"image/jpeg": "jpg",
	"image/png": "png",
	"image/gif": "gif",
	"image/webp": "webp",
	"image/svg+xml": "svg",
	"image/avif": "avif",
	"image/bmp": "bmp",
	"audio/mpeg": "mp3",
	"audio/mp4": "m4a",
	"audio/ogg": "ogg",
	"audio/wav": "wav",
	"video/mp4": "mp4",
	"video/webm": "webm",
	"application/pdf": "pdf",
};

/** Hosts that must never be fetched (own machine / private network). */
export function isPrivateHost(hostname: string): boolean {
	const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
	if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h === "::1") {
		return true;
	}
	const m = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
	if (m) {
		const [a, b] = [Number(m[1]), Number(m[2])];
		return (
			a === 0 ||
			a === 10 ||
			a === 127 ||
			(a === 169 && b === 254) ||
			(a === 172 && b >= 16 && b <= 31) ||
			(a === 192 && b === 168)
		);
	}
	return h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80");
}

function extensionFor(url: URL, contentType: string): string | null {
	if (mediaKindOf(url.pathname) !== null) {
		return (url.pathname.split(".").pop() as string).toLowerCase().replace(/[^a-z0-9]/g, "");
	}
	const ct = contentType.split(";")[0].trim().toLowerCase();
	return CONTENT_TYPE_EXT[ct] ?? null;
}

/**
 * Downloads external files (images, linked audio/video/documents) so they can be
 * exported as ordinary assets. Failures never abort the export: the original URL
 * simply stays in the page and a warning is reported.
 */
export async function downloadExternalAssets(
	urls: Iterable<string>,
	fetcher: ExternalFetcher | undefined,
	warn: (sourcePath: string, message: string) => void,
	limits: ExternalLimits = DEFAULT_EXTERNAL_LIMITS,
): Promise<ExternalAssets> {
	const result: ExternalAssets = { virtualByUrl: new Map(), bytesByVirtual: new Map() };
	const list = [...new Set(urls)].filter(isExternalUrl);
	if (list.length === 0) {
		return result;
	}
	if (!fetcher) {
		warn(list[0], `${list.length} externe Datei(en) sollten geladen werden, aber hier ist kein Download möglich - die Original-URLs bleiben stehen.`);
		return result;
	}
	let total = 0;
	for (const url of list) {
		if (result.virtualByUrl.size >= limits.maxFiles) {
			warn(url, `Grenze von ${limits.maxFiles} externen Dateien erreicht - weitere werden nicht geladen.`);
			break;
		}
		let parsed: URL;
		try {
			parsed = new URL(url);
		} catch {
			warn(url, `Ungültige externe URL "${url}" - bleibt unverändert.`);
			continue;
		}
		if (isPrivateHost(parsed.hostname)) {
			warn(url, `Externe URL "${url}" zeigt auf den eigenen Rechner oder ein privates Netz und wird nicht geladen.`);
			continue;
		}
		try {
			const { bytes, contentType } = await fetcher.fetch(url);
			if (/^text\/html/i.test(contentType)) {
				warn(url, `"${url}" lieferte eine HTML-Seite statt einer Datei - nicht exportiert, URL bleibt stehen.`);
				continue;
			}
			if (bytes.length > limits.maxFileBytes) {
				warn(url, `"${url}" ist größer als ${Math.round(limits.maxFileBytes / 1048576)} MB - nicht exportiert, URL bleibt stehen.`);
				continue;
			}
			if (total + bytes.length > limits.maxTotalBytes) {
				warn(url, `Gesamtgrenze von ${Math.round(limits.maxTotalBytes / 1048576)} MB für externe Dateien erreicht - "${url}" nicht exportiert.`);
				continue;
			}
			const ext = extensionFor(parsed, contentType);
			if (!ext) {
				warn(url, `Dateityp von "${url}" nicht erkennbar (${contentType || "kein Content-Type"}) - nicht exportiert, URL bleibt stehen.`);
				continue;
			}
			const lastSeg = decodeURIComponentSafe(parsed.pathname.split("/").pop() ?? "");
			const stem = sanitizeAssetName(lastSeg.replace(/\.[A-Za-z0-9]+$/, "") || parsed.hostname);
			const virtual = `external/${parsed.hostname}/${stem}-${sha256Hex(url).slice(0, 6)}.${ext}`;
			result.virtualByUrl.set(url, virtual);
			result.bytesByVirtual.set(virtual, bytes);
			total += bytes.length;
		} catch (e) {
			warn(url, `Download von "${url}" fehlgeschlagen (${e instanceof Error ? e.message : String(e)}) - URL bleibt unverändert stehen.`);
		}
	}
	return result;
}

function decodeURIComponentSafe(s: string): string {
	try {
		return decodeURIComponent(s);
	} catch {
		return s;
	}
}

/** Lookup that additionally resolves downloaded external URLs; http(s) targets never fall back to vault files. */
export function withExternalAssets(base: AssetLookup, ext: ExternalAssets): AssetLookup {
	if (ext.virtualByUrl.size === 0) {
		return base;
	}
	return {
		resolve(target: string): string[] {
			const t = target.trim();
			if (isExternalUrl(t)) {
				const v = ext.virtualByUrl.get(t);
				return v ? [v] : [];
			}
			return base.resolve(target);
		},
	};
}
