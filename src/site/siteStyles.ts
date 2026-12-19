import { ExternalFetcher } from "../assets/externalAssets";

/**
 * Stylesheets of the main website for the export.
 * - link mode: the pages link the main site's stylesheets (URLs incl. ?v= are
 *   read again at every export).
 * - copy mode: stylesheets and their font files are copied into the export
 *   (`site-css/`), so the export does not need the main site at all.
 * In both modes a stylesheet that references another host (fonts, @import) is
 * NOT used: nothing may connect to third parties (privacy).
 */
export type CssMode = "link" | "copy";

export interface SiteStyleFile {
	/** Path relative to the site export root, e.g. "site-css/main.css". */
	path: string;
	text?: string;
	bytes?: Uint8Array;
}

export interface SiteStylesResult {
	/** Absolute URLs (link mode) or paths relative to the site root (copy mode). */
	hrefs: string[];
	mode: CssMode;
	files: SiteStyleFile[];
}

const FONT_EXT = /\.(woff2?|ttf|otf|eot)(?:[?#].*)?$/i;

interface CssRef {
	full: string;
	ref: string;
}

function cssRefs(css: string): CssRef[] {
	const refs: CssRef[] = [];
	for (const m of css.matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/gi)) {
		refs.push({ full: m[0], ref: m[2].trim() });
	}
	for (const m of css.matchAll(/@import\s+(?!url\()(["'])(.*?)\1/gi)) {
		refs.push({ full: m[0], ref: m[2].trim() });
	}
	return refs;
}

function resolveRef(ref: string, cssUrl: string): URL | null {
	if (!ref || ref.startsWith("data:") || ref.startsWith("#")) {
		return null;
	}
	try {
		return new URL(ref, cssUrl);
	} catch {
		return null;
	}
}

/** Hosts (other than `origin`) that a stylesheet would contact. */
export function foreignRefs(css: string, cssUrl: string, origin: string): string[] {
	const out = new Set<string>();
	for (const { ref } of cssRefs(css)) {
		const u = resolveRef(ref, cssUrl);
		if (u && u.origin !== origin) {
			out.add(u.origin);
		}
	}
	return [...out];
}

function safeName(url: URL): string {
	const base = decodeURIComponent(url.pathname.split("/").pop() || "file").replace(/[^\w.-]+/g, "_");
	return base || "file";
}

export async function prepareSiteStyles(
	stylesheets: string[],
	mode: CssMode,
	fetcher: ExternalFetcher | undefined,
	warn: (message: string) => void,
): Promise<SiteStylesResult> {
	const result: SiteStylesResult = { hrefs: [], mode, files: [] };
	const used = new Set<string>();
	const unique = (dir: string, name: string): string => {
		let candidate = `${dir}/${name}`;
		for (let i = 2; used.has(candidate); i++) {
			const dot = name.lastIndexOf(".");
			candidate = `${dir}/${dot > 0 ? `${name.slice(0, dot)}-${i}${name.slice(dot)}` : `${name}-${i}`}`;
		}
		used.add(candidate);
		return candidate;
	};

	for (const sheetUrl of stylesheets) {
		const origin = new URL(sheetUrl).origin;
		let css: string | null = null;
		if (fetcher) {
			try {
				css = new TextDecoder("utf-8").decode((await fetcher.fetch(sheetUrl)).bytes);
			} catch (e) {
				warn(`Stylesheet ${sheetUrl} konnte nicht geladen werden (${e instanceof Error ? e.message : String(e)}).`);
			}
		}
		if (css === null) {
			if (mode === "copy") {
				warn(`css_modus "kopie": ${sheetUrl} wird nur verlinkt, weil der Download fehlschlug.`);
			} else {
				warn(`Stylesheet ${sheetUrl} wird verlinkt, konnte aber nicht auf fremde Hosts geprüft werden.`);
			}
			result.hrefs.push(sheetUrl);
			continue;
		}
		const foreign = foreignRefs(css, sheetUrl, origin);
		if (foreign.length > 0) {
			warn(
				`Stylesheet ${sheetUrl} verweist auf fremde Hosts (${foreign.join(", ")}) und wird NICHT übernommen (keine Verbindung zu Dritten).`,
			);
			continue;
		}
		if (mode === "link") {
			result.hrefs.push(sheetUrl);
			continue;
		}

		// copy mode: copy fonts, make every other reference absolute
		let rewritten = css;
		const done = new Map<string, string>();
		for (const { full, ref } of cssRefs(css)) {
			const target = resolveRef(ref, sheetUrl);
			if (!target) {
				continue;
			}
			let replacement = done.get(full);
			if (replacement === undefined) {
				replacement = target.toString();
				if (FONT_EXT.test(target.pathname) && fetcher) {
					try {
						const bytes = (await fetcher.fetch(target.toString())).bytes;
						const path = unique("site-css/fonts", safeName(target));
						result.files.push({ path, bytes });
						replacement = `fonts/${path.split("/").pop()}`;
					} catch (e) {
						warn(
							`Schrift ${target.toString()} konnte nicht kopiert werden (${e instanceof Error ? e.message : String(e)}); sie bleibt als Verweis auf die Hauptseite.`,
						);
					}
				}
				done.set(full, replacement);
			}
			const quoted = full.startsWith("@import") ? `@import "${replacement}"` : `url("${replacement}")`;
			rewritten = rewritten.split(full).join(quoted);
		}
		const path = unique("site-css", safeName(new URL(sheetUrl)));
		result.files.push({ path, text: rewritten });
		result.hrefs.push(path);
	}
	return result;
}
