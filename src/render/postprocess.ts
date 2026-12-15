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
 * Replace PDF markers (`<!--AIP-PDF:<id>-->`) with either a mobile-friendly
 * open/download link (default) or an iframe with title and fallback link when
 * pdf_embed is explicitly enabled (plan section 5.6).
 */
export function replacePdfMarkers(
	html: string,
	resolve: (id: string) => { url: string; title: string } | null,
	pdfEmbed: boolean,
): string {
	return html.replace(
		/<!--AIP-PDF:([^>-]+)-->/g,
		(full, id: string) => {
			const pdf = resolve(id);
			if (!pdf) {
				return "";
			}
			const url = escapeAttr(pdf.url);
			const title = escapeHtml(pdf.title);
			if (!pdfEmbed) {
				return `<p><a class="aip-pdf-link" href="${url}" target="_blank" rel="noopener">📄 ${title} öffnen (PDF)</a></p>`;
			}
			return `<figure class="aip-pdf-embed"><iframe src="${url}" title="${title}"></iframe><figcaption>PDF-Einbettung ist auf Mobilgeräten unzuverlässig: <a href="${url}" target="_blank" rel="noopener">${title} öffnen</a></figcaption></figure>`;
		},
	);
}

/**
 * Replace the SERIES_LIST content marker in rendered index content with
 * ordered links to non-draft articles (plan section 5.7). Missing marker means
 * no list is inserted. Returns [html, markerWasPresent].
 */
export function replaceSeriesList(
	html: string,
	articles: Array<{ title: string; url: string }>,
): [string, boolean] {
	if (!html.includes("SERIES_LIST")) {
		return [html, false];
	}
	const items = articles
		.map(
			(a) =>
				`<li><a href="${escapeAttr(a.url)}">${escapeHtml(a.title)}</a></li>`,
		)
		.join("\n");
	const list = articles.length
		? `<ul class="aip-series-list">\n${items}\n</ul>`
		: `<p class="aip-series-list aip-series-list--empty">Diese Serie enthält noch keine veröffentlichten Artikel.</p>`;
	return [html.replace("SERIES_LIST", () => list), true];
}
