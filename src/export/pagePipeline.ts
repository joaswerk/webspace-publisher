import { AssetLookup, AssetRecord } from "../assets/assetManager";
import { LinkContext, mapOutsideCode, MD_IMAGE_RE, MD_LINK_RE, NoteTarget, PIPE_RE } from "../render/linkResolver";
import { isExternalUrl, mediaKindOf } from "../assets/fileTypes";
import {
	findUnrenderedPluginBlocks,
	injectHeadingIds,
	neutralizeLocalUrls,
	replacePdfMarkers,
	stripObsidianChrome,
	wrapTables,
} from "../render/postprocess";
import { stripHtmlComments } from "../render/comments";
import { transformImageTextCallouts } from "../render/imageText";
import { sanitizeHtml } from "../security/htmlSanitizer";
import { escapeAttr, escapeHtml, readingMinutes } from "../util/html";

/**
 * Pieces shared by every page type (site pages, shares, snippets): link
 * context, post-render clean-up pipeline and small HTML builders.
 */

export const UNCLEAR_COMMENT_WARNING =
	"Ein Kommentar (%% oder <!--) ist nicht oder erst in einem späteren Absatz geschlossen. Prüfe auf der Seite, ob dort Privates steht. In die Seitenbeschreibung kommt der Text nicht, und Dateien, die nur darin vorkommen, werden nicht exportiert.";

export function encodePath(p: string): string {
	return p
		.split("/")
		.map((s) => encodeURIComponent(s))
		.join("/");
}

const WIKILINK_RE_ALL = /(!?)\[\[([^\][\n]+?)\]\]/g;

/**
 * Collects the assets a source needs: wikilink embeds that are not notes,
 * markdown images, wikilinks/markdown links to exportable files (audio, video,
 * documents). External http(s) URLs go to `externalOut` (when given) instead.
 * `source` must be the note text without frontmatter and comments; code is skipped here,
 * so only files that are visible on the page are collected.
 */
export function collectEmbeds(
	source: string,
	resolveNote: (t: string) => NoteTarget[] | "ambiguous",
	lookup: AssetLookup,
	out: Set<string>,
	externalOut?: Set<string>,
): void {
	let raw = "";
	mapOutsideCode(source, (text) => {
		raw += `${text}\n`;
		return text;
	});
	for (const m of raw.matchAll(WIKILINK_RE_ALL)) {
		const isEmbed = m[1] === "!";
		const target = m[2].split(PIPE_RE)[0].split("#")[0].trim();
		if (!target) {
			continue;
		}
		const notes = resolveNote(target);
		if (notes === "ambiguous" || notes.length > 0) {
			continue;
		}
		if (!isEmbed && mediaKindOf(target) === null) {
			continue;
		}
		const assets = lookup.resolve(target);
		for (const a of assets) {
			out.add(a);
		}
		if (assets.length === 0 && isEmbed) {
			out.add(target);
		}
	}
	const add = (urlRaw: string, imageOnly: boolean): void => {
		const url = urlRaw.trim();
		if (/^(data:|#|mailto:|javascript:)/i.test(url)) {
			return;
		}
		if (isExternalUrl(url)) {
			if (externalOut && (imageOnly || mediaKindOf(url) !== null)) {
				externalOut.add(url);
			}
			return;
		}
		if (!imageOnly && mediaKindOf(url) === null) {
			return;
		}
		let target = url;
		try {
			target = decodeURIComponent(url);
		} catch {
			// Not percent-encoded: use it as written.
		}
		if (/\.md(#|$)/i.test(target)) {
			const notes = resolveNote(target.split("#")[0]);
			if (notes === "ambiguous" || notes.length > 0) {
				// `![](Notiz.md)` embeds a published note, it is not a file.
				return;
			}
		}
		out.add(target);
	};
	for (const m of raw.matchAll(MD_IMAGE_RE)) {
		add(m[2] ?? m[3] ?? "", true);
	}
	for (const m of raw.matchAll(MD_LINK_RE)) {
		add(m[3] ?? m[4] ?? "", false);
	}
}

/** Assets of one page: lookup, built manifest and how an asset URL is spelled on this page. */
export interface PageAssets {
	lookup: AssetLookup;
	manifest: Map<string, AssetRecord>;
	urlFor(record: AssetRecord): string;
}

export interface PageContextArgs {
	sourcePath: string;
	pdfEmbed: boolean;
	relPrefix: string;
	resolveNote: LinkContext["resolveNote"];
	assets: PageAssets;
	warn: (message: string) => void;
}

export function createPageContext(args: PageContextArgs): {
	ctx: LinkContext;
	pdfTargets: Map<string, string>;
} {
	const bySource = new Map<string, AssetRecord>();
	for (const record of args.assets.manifest.values()) {
		bySource.set(record.sourcePath, record);
	}
	const pdfTargets = new Map<string, string>();
	const ctx: LinkContext = {
		sourcePath: args.sourcePath,
		pdfEmbed: args.pdfEmbed,
		relPrefix: args.relPrefix,
		resolveNote: args.resolveNote,
		isExported: (path) => {
			const t = args.resolveNote(path);
			return t !== "ambiguous" && t.length === 1 && t[0].path === path;
		},
		assetUrl: (target) => {
			const found = args.assets.lookup.resolve(target);
			if (found.length !== 1) {
				return null;
			}
			const record = bySource.get(found[0]);
			return record ? args.assets.urlFor(record) : null;
		},
		warn: args.warn,
		registerPdf: (target) => {
			const id = `pdf${pdfTargets.size}`;
			pdfTargets.set(id, target);
			return id;
		},
	};
	return { ctx, pdfTargets };
}

/**
 * Post-render pipeline for the rendered content fragment: sanitize, drop local
 * URLs and Obsidian UI chrome, report unrendered plugin blocks, wrap tables,
 * add heading ids, replace PDF tokens.
 */
export function finalizeRenderedHtml(
	rendered: string,
	args: {
		sourcePath: string;
		warn: (message: string) => void;
		ctx: LinkContext;
		pdfTargets: Map<string, string>;
		assets: PageAssets;
	},
): string {
	const { sourcePath, warn, ctx, pdfTargets, assets } = args;
	// Exported images carry their final URL in data-aip-src while Obsidian renders:
	// Obsidian would replace a real src that matches an already exported file in the
	// vault with a local app:// URL. Restoring it before sanitizing keeps the sanitizer
	// in charge of the final attribute.
	let html = sanitizeHtml(stripHtmlComments(rendered).replace(/(\s)data-aip-src=/g, "$1src=").replace(/(\s)data-aip-href=/g, "$1href="));
	html = neutralizeLocalUrls(html, warn);
	for (const lang of findUnrenderedPluginBlocks(html)) {
		warn(
			`Plugin-Codeblock "${lang}" in "${sourcePath}" wurde nicht gerendert und erscheint als Code-Block (kein statisches Rendering verfügbar).`,
		);
	}
	html = stripObsidianChrome(html);
	html = transformImageTextCallouts(html);
	html = wrapTables(html);
	html = injectHeadingIds(html, sourcePath);

	const bySource = new Map<string, AssetRecord>();
	for (const record of assets.manifest.values()) {
		bySource.set(record.sourcePath, record);
	}
	return replacePdfMarkers(
		html,
		(id) => {
			const marker = pdfTargets.get(id);
			if (!marker) {
				return null;
			}
			const found = assets.lookup.resolve(marker);
			if (found.length !== 1) {
				return null;
			}
			const record = bySource.get(found[0]);
			if (!record) {
				return null;
			}
			return { url: assets.urlFor(record), title: marker.replace(/^.*\//, "") };
		},
		ctx.pdfEmbed,
	);
}

export function buildMetaLine(
	updated: string | undefined,
	body: string,
	readingTime = false,
): string {
	const parts: string[] = [];
	if (updated) {
		parts.push(`Stand: ${escapeHtml(updated)}`);
	}
	if (readingTime) {
		parts.push(`ca. ${readingMinutes(body)} Min. Lesezeit`);
	}
	return parts.length ? `<p class="aip-meta">${parts.join(" · ")}</p>` : "";
}

export function buildLegalFooter(impressumUrl: string, datenschutzUrl: string): string {
	const links: string[] = [];
	if (impressumUrl) {
		links.push(
			`<a href="${escapeAttr(impressumUrl)}" target="_blank" rel="noopener">Impressum</a>`,
		);
	}
	if (datenschutzUrl) {
		links.push(
			`<a href="${escapeAttr(datenschutzUrl)}" target="_blank" rel="noopener">Datenschutz</a>`,
		);
	}
	return `<footer class="aip-footer"><p>${links.join(" · ")}</p></footer>`;
}

export function stripMarkdown(s: string): string {
	return s.replace(/[#>*_`[\]!-]/g, " ").replace(/\s+/g, " ");
}

const baseName = (path: string): string => path.replace(/^.*\//, "").replace(/\.md$/i, "");

/** What a reader sees of links, images and HTML: the label, never the target or its path. */
export function visibleText(markdown: string, titleOf: (target: string) => string | null = () => null): string {
	return markdown
		.replace(/^[ \t>]*(?:```|~~~).*$/gm, "")
		.replace(/!\[\[[^\]\n]*\]\]/g, "")
		.replace(new RegExp(MD_IMAGE_RE.source, "g"), "")
		.replace(/\[\[([^\][\n]+?)\]\]/g, (_full, inner: string) => {
			const [target, ...alias] = inner.split(PIPE_RE);
			const label = alias.join("|").trim();
			if (label) {
				return label;
			}
			const [note, ...headings] = target.split("#");
			return headings.pop()?.replace(/^\^.*$/, "").trim() || titleOf(note.trim()) || baseName(note.trim());
		})
		.replace(/\[([^\]\n]*)\]\(\s*(?:<[^>\n]*>|[^)\s]*)(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)/g, "$1")
		.replace(/\[\^[^\]\n]+\]:?/g, "")
		.replace(/^([ \t>]*)\[![^\]\n]*\][+-]?/gm, "$1")
		.replace(/<\/?[a-zA-Z](?:"[^"]*"|'[^']*'|[^'">])*>/g, " ");
}

/** Plain-text excerpt for the meta description. `body` is the note text without comments. */
export function descriptionFrom(
	frontmatterDescription: string,
	body: string,
	titleOf?: (target: string) => string | null,
): string {
	return frontmatterDescription || stripMarkdown(visibleText(body, titleOf)).trim().slice(0, 200).trim();
}
