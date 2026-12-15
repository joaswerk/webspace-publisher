import { slugify } from "../slug";
import { escapeAttr } from "../util/html";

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
 * Pre-render wikilink handling on the markdown source (plan section 5.2/5.3):
 * - `[[Note|Text]]` / `[[Note#Heading|Text]]` -> relative .html link (alias only
 *   as visible text), heading anchors via the shared slug function.
 * - Unresolved/ambiguous targets are never guessed: plain visible text and a
 *   report entry.
 * - `![[Note]]` transclusions only resolve inside the publication scope;
 *   out-of-scope content is omitted entirely (no placeholder, no private path)
 *   and reported.
 * - `![[image]]` embeds become markdown images pointing at the hashed asset
 *   URL; `![[file.pdf]]` becomes a marker replaced after rendering.
 */
export function resolveWikilinksInSource(
	source: string,
	ctx: LinkContext,
): string {
	return source.replace(
		WIKILINK_RE,
		(full, embed: string, innerRaw: string) => {
			const isEmbed = embed === "!";
			const parts = innerRaw.split("|");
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

			const resolved = ctx.resolveNote(noteRef);
			if (resolved === "ambiguous") {
				ctx.warn(
					`Mehrdeutiger Wikilink "[[${targetRaw}]]" in "${ctx.sourcePath}" - wird als einfacher Text ausgegeben.`,
				);
				return alias || noteRef;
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
			return `<!--AIP-PDF:${marker}-->`;
		}
		return `![${alias || noteRef}](${asset})`;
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
	return label.replace(/([\[\]])/g, "\\$1");
}

export { escapeAttr };
