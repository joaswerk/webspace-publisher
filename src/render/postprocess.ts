import { CollisionError } from "../errors";
import { slugify } from "../slug";
import { escapeAttr, escapeHtml, stripTags } from "../util/html";

/**
 * Add deterministic, slug-based id attributes to headings in rendered HTML
 * (plan section 5.2: same documented slug function for exported heading IDs).
 * Heading slug collisions inside one document abort the build with all
 * affected headings - no automatic suffixing.
 */
export function injectHeadingIds(html: string, sourcePath: string): string {
	const seen = new Map<string, string>();
	const collisions: string[] = [];
	const result = html.replace(
		/<h([1-6])((?:\s[^>]*)?)>([\s\S]*?)<\/h\1>/gi,
		(full, level: string, attrs: string, inner: string) => {
			const text = stripTags(inner).trim();
			if (!text) {
				return full;
			}
			const slug = slugify(text);
			if (!slug) {
				collisions.push(
					`Überschrift "${text}" in "${sourcePath}" erzeugt einen leeren Anker (leeres Ergebnis ist ein Fehler)`,
				);
				return full;
			}
			if (seen.has(slug)) {
				collisions.push(
					`Anker-Kollision "${slug}" in "${sourcePath}": Überschrift "${text}" kollidiert mit "${seen.get(slug)}"`,
				);
				return full;
			}
			seen.set(slug, text);
			const idAttr = ` id="${escapeAttr(slug)}"`;
			if (/\sid\s*=/.test(attrs)) {
				return `<h${level}${attrs}>${inner}</h${level}>`;
			}
			return `<h${level}${attrs}${idAttr}>${inner}</h${level}>`;
		},
	);
	if (collisions.length > 0) {
		throw new CollisionError(
			`Heading-Anker-Kollisionen - Export abgebrochen (keine automatische Suffix-Vergabe):\n${collisions.join("\n")}`,
		);
	}
	return result;
}

/**
 * Replace PDF tokens (`@@AIP-PDF-<id>@@`, see linkResolver.pdfToken) with
 * either a mobile-friendly open/download link (default) or an iframe with
 * title and fallback link when pdf_embed is explicitly enabled (plan 5.6).
 * A token alone in a paragraph replaces the whole paragraph.
 */
export function replacePdfMarkers(
	html: string,
	resolve: (id: string) => { url: string; title: string } | null,
	pdfEmbed: boolean,
): string {
	const render = (id: string, inline: boolean): string => {
		const pdf = resolve(id);
		if (!pdf) {
			return "";
		}
		const url = escapeAttr(pdf.url);
		const title = escapeHtml(pdf.title);
		if (!pdfEmbed) {
			const link = `<a class="aip-pdf-link" href="${url}" target="_blank" rel="noopener">📄 ${title} öffnen (PDF)</a>`;
			return inline ? link : `<p>${link}</p>`;
		}
		return `<figure class="aip-pdf-embed"><iframe src="${url}" title="${title}"></iframe><figcaption>PDF-Einbettung ist auf Mobilgeräten unzuverlässig: <a href="${url}" target="_blank" rel="noopener">${title} öffnen</a></figcaption></figure>`;
	};
	return html
		.replace(
			/<p\b[^>]*>\s*@@AIP-PDF-(\w+)@@\s*<\/p>/g,
			(_full, id: string) => render(id, false),
		)
		.replace(/@@AIP-PDF-(\w+)@@/g, (_full, id: string) => render(id, true));
}

/**
 * Remove Obsidian UI chrome that the renderer adds for the app but that has
 * no meaning in a static page (copy button, collapse indicators, fold icon).
 */
export function stripObsidianChrome(html: string): string {
	return html
		.replace(/<button\b[^>]*\bcopy-code-button\b[^>]*>[\s\S]*?<\/button>/gi, "")
		.replace(
			/<div\b[^>]*class="[^"]*\b(?:[a-z-]*collapse-indicator|callout-fold|edit-block-button)\b[^"]*"[^>]*>[\s\S]*?<\/div>/gi,
			"",
		);
}

/** Wrap tables so they can scroll horizontally on narrow viewports (plan 6). */
export function wrapTables(html: string): string {
	return html.replace(
		/<table\b[\s\S]*?<\/table>/gi,
		(table) => `<div class="aip-table-wrapper">${table}</div>`,
	);
}

/**
 * Obsidian-internal URLs (app://, file://, ...) must never end up in the
 * export - they expose local paths and do not work online. The attribute is
 * removed and the page is reported.
 */
export function neutralizeLocalUrls(
	html: string,
	warn: (message: string) => void,
): string {
	return html.replace(
		/\s(src|href)\s*=\s*(?:"((?:app|file|capacitor|obsidian):[^"]*)"|'((?:app|file|capacitor|obsidian):[^']*)')/gi,
		(_full, attr: string, dq?: string, sq?: string) => {
			const scheme = ((dq ?? sq) as string).split(":")[0].toLowerCase();
			warn(
				`Lokale URL (${scheme}://) in ${attr}-Attribut entfernt - das Bild/der Link ist im Export nicht verfügbar (Datei im Vault vorhanden und eingebettet?).`,
			);
			return "";
		},
	);
}

/**
 * Replace the SERIES_LIST content marker in rendered index content with
 * ordered links to non-draft articles (plan section 5.7). Missing marker means
 * no list is inserted. Returns [html, markerWasPresent].
 */
export interface SeriesListEntry {
	title: string;
	/** Link target; absent for a folder heading without an overview page. */
	url?: string;
	/** Entry is a sub folder (not an article). */
	folder?: boolean;
	/** Entries below a folder heading. */
	children?: SeriesListEntry[];
}

function renderEntries(entries: SeriesListEntry[], level: number): string {
	const items = entries
		.map((a) => {
			const label = a.url
				? `<a href="${escapeAttr(a.url)}">${escapeHtml(a.title)}</a>`
				: `<strong>${escapeHtml(a.title)}</strong>`;
			const kids = a.children && a.children.length ? `\n${renderEntries(a.children, level + 1)}` : "";
			return `<li${a.folder ? ` class="aip-series-folder"` : ""}>${label}${kids}</li>`;
		})
		.join("\n");
	return `<ul class="aip-series-list">\n${items}\n</ul>`;
}

export function replaceSeriesList(
	html: string,
	articles: SeriesListEntry[],
): [string, boolean] {
	if (!html.includes("SERIES_LIST")) {
		return [html, false];
	}
	const paragraph = /<p\b[^>]*>\s*SERIES_LIST\s*<\/p>/;
	const list = articles.length
		? renderEntries(articles, 0)
		: `<p class="aip-series-list aip-series-list--empty">Diese Serie enthält noch keine veröffentlichten Artikel.</p>`;
	// A marker alone in a paragraph replaces the whole paragraph (no <ul> inside <p>).
	return [
		paragraph.test(html)
			? html.replace(paragraph, () => list)
			: html.replace("SERIES_LIST", () => list),
		true,
	];
}

/**
 * Code block languages that belong to Obsidian plugins. If they still appear
 * as plain code blocks after rendering, the plugin did not render them; the
 * export then shows the escaped source and the report names the language
 * (plan section 5.1: nothing may disappear silently).
 */
const PLUGIN_BLOCK_LANGUAGES = new Set([
	"mermaid",
	"dataview",
	"dataviewjs",
	"query",
	"tasks",
	"base",
	"chart",
	"excalidraw",
	"plantuml",
	"tikz",
	"dataview-inline",
]);

export function findUnrenderedPluginBlocks(html: string): string[] {
	const found = new Set<string>();
	for (const m of html.matchAll(/<code\b[^>]*\bclass="[^"]*\blanguage-([A-Za-z0-9_-]+)[^"]*"/g)) {
		const lang = m[1].toLowerCase();
		if (PLUGIN_BLOCK_LANGUAGES.has(lang)) {
			found.add(lang);
		}
	}
	return [...found];
}
