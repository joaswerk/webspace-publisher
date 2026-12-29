import { slugify } from "../slug";
import { escapeAttr } from "../util/html";
import { isExternalUrl, mediaKindOf } from "../assets/fileTypes";

export interface BuildWarning {
	sourcePath: string;
	message: string;
}

export interface NoteTarget {
	/** Vault path of the resolved note. */
	path: string;
	/** Resolved note title (file name without extension unless known). */
	title: string;
	/** Output file relative to the site build root, e.g. "reihe-a/01-einstieg.html". */
	outputFile: string;
}

export interface LinkContext {
	/** Resolve a wikilink target to exported notes; "ambiguous" for multiple matches. */
	resolveNote(target: string): NoteTarget[] | "ambiguous";
	/** True if the note is part of the current publication scope. */
	isExported(path: string): boolean;
	/** Resolve an embedded file (image/pdf) to a URL relative to the current page; null if unknown. */
	assetUrl(target: string): string | null;
	/** Path of the note being processed (for warnings). */
	sourcePath: string;
	/** Site-level pdf_embed setting. */
	pdfEmbed: boolean;
	/** Relative prefix from the current page to the site build root, e.g. "../..". */
	relPrefix: string;
	/** Adds a warning to the export report. */
	warn(message: string): void;
	/** Registers a pending PDF embed marker; returns the marker id. */
	registerPdf(target: string): string;
}

const WIKILINK_RE = /(!?)\[\[([^\][\n]+?)\]\]/g;
/**
 * `![alt](url)`, `![alt](<url with spaces>)` and `![alt](url "title")`.
 * Groups: 1 = `![alt]`, 2 = url in angle brackets, 3 = plain url.
 */
export const MD_IMAGE_RE =
	/(!\[[^\]\n]*\])\(\s*(?:<([^>\n]+)>|([^)\s]+))(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)/g;
/** `[text](url)` that is not an image. Groups: 1 = prefix char, 2 = label, 3 = angle url, 4 = plain url. */
export const MD_LINK_RE =
	/(^|[^!\\])\[([^\]\n]*)\]\(\s*(?:<([^>\n]+)>|([^)\s]+))(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)/gm;
/** Separator inside links and images; in tables Obsidian writes it as `\|`. */
export const PIPE_RE = /\\?\|/;
const IMAGE_SIZE_RE = /^\d+(x\d+)?$/;

/**
 * Exported images are emitted as raw HTML. Obsidian keeps raw `<img>` tags
 * verbatim, whereas `![](relative/path)` pointing at a file that is not in the
 * vault is rendered as "could not be found" (verified against Obsidian 1.15).
 * The URL is carried in `data-aip-src` (restored to `src` after rendering) because
 * Obsidian rewrites a plain `src` to a local app:// URL when an exported file with
 * that path already exists in the vault (export target inside the vault).
 */
function imageHtml(assetUrl: string, alt: string, size: string, align: ImageAlign = ""): string {
	const m = size.match(/^(\d+)(?:x(\d+))?$/);
	const dims = m ? ` width="${m[1]}"${m[2] ? ` height="${m[2]}"` : ""}` : "";
	const cls = align ? ` class="aip-img-${align}"` : "";
	return `<img data-aip-src="${escapeAttr(assetUrl)}" alt="${escapeAttr(alt)}"${dims}${cls}>`;
}

export type ImageAlign = "" | "left" | "center" | "right";

const ALIGN_WORDS: Record<string, ImageAlign> = {
	links: "left",
	left: "left",
	mitte: "center",
	zentriert: "center",
	center: "center",
	rechts: "right",
	right: "right",
};

/**
 * Splits the part after the first `|` of an image embed into size, alignment and alt text:
 * `300`, `300x200`, `mitte`/`rechts`/`links` (also `center`/`right`/`left`) in any order;
 * everything else is the alt text.
 */
export function splitImageAlias(alias: string): { size: string; align: ImageAlign; alt: string } {
	let size = "";
	let align: ImageAlign = "";
	const alt: string[] = [];
	for (const raw of alias.split(PIPE_RE)) {
		const token = raw.trim();
		if (!token) {
			continue;
		}
		if (IMAGE_SIZE_RE.test(token) && !size) {
			size = token;
		} else if (ALIGN_WORDS[token.toLowerCase()] !== undefined && !align) {
			align = ALIGN_WORDS[token.toLowerCase()];
		} else {
			alt.push(token);
		}
	}
	return { size, align, alt: alt.join(" ") };
}

/** Text token for a pending PDF embed; survives Obsidian's renderer (HTML comments may not). */
export function pdfToken(id: string): string {
	return `@@AIP-PDF-${id}@@`;
}

/**
 * Apply `fn` only to the parts of a markdown source that are not fenced code
 * blocks or inline code, so wikilinks/images inside code stay literal.
 */
export function mapOutsideCode(source: string, fn: (text: string) => string): string {
	const CODE_RE = /^(```|~~~)[^\n]*\n[\s\S]*?^\1[ \t]*$|`[^`\n]+`/gm;
	let out = "";
	let last = 0;
	for (const m of source.matchAll(CODE_RE)) {
		const start = m.index as number;
		out += fn(source.slice(last, start)) + m[0];
		last = start + m[0].length;
	}
	return out + fn(source.slice(last));
}

/**
 * Pre-render wikilink handling on the markdown source (plan section 5.2/5.3):
 * - `[[Note|Text]]` / `[[Note#Heading|Text]]` -> relative .html link (alias only
 *   as visible text), heading anchors via the shared slug function.
 * - Unresolved/ambiguous targets are never guessed: plain visible text and a
 *   report entry.
 * - `![[Note]]` transclusions only resolve inside the publication scope;
 *   out-of-scope content is omitted entirely (no placeholder, no private path)
 *   and reported.
 * - `![[image]]` embeds become raw HTML `<img>` tags pointing at the hashed asset
 *   URL; `![[file.pdf]]` becomes a marker replaced after rendering.
 */
export function resolveWikilinksInSource(
	source: string,
	ctx: LinkContext,
): string {
	return mapOutsideCode(source, (text) =>
		resolveWikilinksInText(rewriteMarkdownFileLinks(rewriteMarkdownImages(text, ctx), ctx), ctx),
	);
}

/**
 * `![alt](path/to/pic.png)` -> `<img>` pointing at the exported, hashed
 * asset. External URLs and data URIs are left alone; unresolved paths are
 * left as written (the asset manifest already reports missing files).
 */
function decodeUrl(url: string): string {
	try {
		return decodeURIComponent(url);
	} catch {
		return url;
	}
}

function rewriteMarkdownImages(text: string, ctx: LinkContext): string {
	return text.replace(MD_IMAGE_RE, (full, head: string, angle: string | undefined, plain: string | undefined) => {
		const url = (angle ?? plain ?? "").trim();
		if (/^(data:|#|mailto:)/i.test(url)) {
			return full;
		}
		// External URLs are only rewritten when they were downloaded (site option).
		const asset = isExternalUrl(url) ? ctx.assetUrl(url) : ctx.assetUrl(decodeUrl(url));
		if (asset === null) {
			return full;
		}
		// `![Alt|300|mitte](...)`: Obsidian's size syntax plus alignment keywords inside the label.
		const label = head.slice(2, -1);
		const parts = splitImageAlias(label);
		return imageHtml(asset, parts.alt, parts.size, parts.align);
	});
}

/**
 * `[text](file.mp3)` / `[text](https://host/file.pdf)` -> link to the exported
 * asset. Only for file types in fileTypes.ts that were actually exported;
 * everything else (pages, notes, unknown types) is left as written.
 */
function rewriteMarkdownFileLinks(text: string, ctx: LinkContext): string {
	return text.replace(
		MD_LINK_RE,
		(full, pre: string, label: string, angle: string | undefined, plain: string | undefined) => {
			const url = (angle ?? plain ?? "").trim();
			if (/^(data:|#|mailto:|javascript:)/i.test(url) || mediaKindOf(url) === null) {
				return full;
			}
			const asset = isExternalUrl(url) ? ctx.assetUrl(url) : ctx.assetUrl(decodeUrl(url));
			return asset === null ? full : `${pre}${linkHtml(asset, label)}`;
		},
	);
}

/** Link to an exported file; the URL is restored from data-aip-href after rendering (see imageHtml). */
function linkHtml(assetUrl: string, label: string): string {
	return `<a data-aip-href="${escapeAttr(assetUrl)}">${label.replace(/\\?\|/g, "&#124;")}</a>`;
}

function mediaHtml(kind: "audio" | "video", assetUrl: string, size: string): string {
	const m = size.match(/^(\d+)(?:x(\d+))?$/);
	const dims = kind === "video" && m ? ` width="${m[1]}"${m[2] ? ` height="${m[2]}"` : ""}` : "";
	return kind === "audio"
		? `<audio controls preload="none" data-aip-src="${escapeAttr(assetUrl)}"></audio>`
		: `<video controls preload="metadata" data-aip-src="${escapeAttr(assetUrl)}"${dims}></video>`;
}

function resolveWikilinksInText(source: string, ctx: LinkContext): string {
	return source.replace(
		WIKILINK_RE,
		(full, embed: string, innerRaw: string) => {
			const isEmbed = embed === "!";
			const parts = innerRaw.split(PIPE_RE);
			const targetRaw = parts[0].trim();
			const alias = parts.length > 1 ? parts.slice(1).join("|").trim() : "";

			const hashIndex = targetRaw.indexOf("#");
			const noteRef =
				hashIndex === -1 ? targetRaw : targetRaw.slice(0, hashIndex).trim();
			const headingRef =
				hashIndex === -1 ? "" : targetRaw.slice(hashIndex + 1).trim();

			if (isEmbed) {
				return resolveEmbed(noteRef, alias, ctx);
			}

			if (headingRef.startsWith("^")) {
				ctx.warn(
					`Blockreferenz "[[${targetRaw}]]" in "${ctx.sourcePath}" ist im Export nicht auflösbar - wird als einfacher Text ausgegeben.`,
				);
				return alias || noteRef || headingRef;
			}
			if (!noteRef && headingRef) {
				// Anchor inside the same note: [[#Heading]]
				return `[${escapeMarkdownLabel(alias || headingRef)}](#${encodeURIComponent(slugify(headingRef))})`;
			}
			const resolved = ctx.resolveNote(noteRef);
			if (resolved === "ambiguous") {
				ctx.warn(
					`Mehrdeutiger Wikilink "[[${targetRaw}]]" in "${ctx.sourcePath}" - wird als einfacher Text ausgegeben.`,
				);
				return alias || noteRef;
			}
			if (resolved.length === 0 && mediaKindOf(noteRef) !== null) {
				const fileAsset = ctx.assetUrl(noteRef);
				if (fileAsset !== null) {
					return linkHtml(fileAsset, alias || noteRef.replace(/^.*\//, ""));
				}
			}
			const match = resolved.length === 1 ? resolved[0] : null;
			if (!match) {
				ctx.warn(
					`Unaufgelöster Wikilink "[[${targetRaw}]]" in "${ctx.sourcePath}" - wird als einfacher Text ausgegeben.`,
				);
				return alias || noteRef;
			}
			const label = alias || headingRef || match.title;
			const url = linkUrlFor(
				match.outputFile,
				headingRef ? slugify(headingRef) : "",
				ctx.relPrefix,
			);
			return `[${escapeMarkdownLabel(label)}](${url})`;
		},
	);
}

function resolveEmbed(
	noteRef: string,
	alias: string,
	ctx: LinkContext,
): string {
	const asset = ctx.assetUrl(noteRef);
	if (asset !== null) {
		if (/\.pdf$/i.test(noteRef)) {
			const marker = ctx.registerPdf(noteRef);
			return pdfToken(marker);
		}
		const name = noteRef.replace(/^.*\//, "");
		const kind = mediaKindOf(noteRef);
		if (kind === "audio" || kind === "video") {
			return mediaHtml(kind, asset, alias);
		}
		if (kind === "file") {
			return linkHtml(asset, alias || name);
		}
		// `![[pic.png|300]]`, `![[pic.png|300x200]]`, `![[pic.png|mitte]]`, `![[pic.png|rechts|300]]`:
		// size and alignment keywords are not alt text.
		const parts = splitImageAlias(alias);
		return imageHtml(asset, parts.alt || name, parts.size, parts.align);
	}
	const resolved = ctx.resolveNote(noteRef);
	if (resolved === "ambiguous") {
		ctx.warn(
			`Mehrdeutige Transklusion "![[${noteRef}]]" in "${ctx.sourcePath}" - Inhalt wird ausgelassen.`,
		);
		return "";
	}
	if (resolved.length === 1 && ctx.isExported(resolved[0].path)) {
		return `![[${noteRef}]]`;
	}
	ctx.warn(
		resolved.length === 0
			? `Transklusion "![[${noteRef}]]" in "${ctx.sourcePath}" nicht aufgelöst - Inhalt wird ausgelassen und im Bericht aufgeführt.`
			: `Transklusion "![[${noteRef}]]" in "${ctx.sourcePath}" liegt außerhalb des Publikationsumfangs - kein Inhalt und kein privater Pfad werden ausgegeben.`,
	);
	return "";
}

/** Build a relative link to an output file (percent-encoded segments) plus optional heading anchor. */
export function linkUrlFor(
	outputFile: string,
	headingSlug: string,
	relPrefix: string,
): string {
	const encoded = outputFile
		.split("/")
		.map((seg) => encodeURIComponent(seg))
		.join("/");
	const base = relPrefix ? `${relPrefix}/${encoded}` : encoded;
	return headingSlug ? `${base}#${encodeURIComponent(headingSlug)}` : base;
}

function escapeMarkdownLabel(label: string): string {
	// An escaped pipe reads the same everywhere and does not split a table cell.
	return label.replace(/([[\]|])/g, "\\$1");
}

export { escapeAttr };
