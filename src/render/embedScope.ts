import { mediaKindOf } from "../assets/fileTypes";

/** The part of a DOM element that is needed here (keeps this file testable without a browser). */
export interface EmbedElement {
	parentElement: EmbedElement | null;
	getAttribute(name: string): string | null;
	remove(): void;
}

export interface EmbedRoot {
	querySelectorAll(selector: string): ArrayLike<EmbedElement>;
}

const EMBED = ".internal-embed";

/**
 * Obsidian loads embedded notes from the vault, including everything embedded
 * inside them. Removes every embed, at any depth, whose file is not published.
 * `resolve` is Obsidian's own lookup, so the file checked is the file shown.
 * Media files are left to the later steps, which only keep exported assets.
 */
export function removeUnpublishedEmbeds(
	root: EmbedRoot,
	sourcePath: string,
	resolve: (target: string, fromPath: string) => string | null,
	isPublished: (path: string) => boolean,
	warn: (message: string) => void,
): void {
	/** Path of the note each kept embed shows; null = embed was removed. */
	const shown = new Map<EmbedElement, string | null>();
	// Document order: an outer embed is always handled before the ones inside it.
	for (const el of Array.from(root.querySelectorAll(EMBED))) {
		let outer = el.parentElement;
		while (outer && !shown.has(outer)) {
			outer = outer.parentElement;
		}
		const from = outer ? shown.get(outer) : sourcePath;
		if (from === null || from === undefined) {
			shown.set(el, null);
			continue;
		}
		const target = (el.getAttribute("src") ?? "").split("#")[0].trim();
		// "![[#Heading]]" shows a part of the surrounding note itself.
		const path = target ? resolve(target, from) : from;
		if (mediaKindOf(path ?? target) !== null) {
			continue;
		}
		if (path !== null && isPublished(path)) {
			shown.set(el, path);
			continue;
		}
		shown.set(el, null);
		el.remove();
		warn(
			`In "${sourcePath}" ist über "${from}" die Einbettung "${target}" enthalten, die nicht veröffentlicht wird (privat, Entwurf oder nicht gefunden) - ihr Inhalt wird ausgelassen.`,
		);
	}
}

/** Obsidian puts the properties of embedded notes into the page, hidden by CSS only. */
export function removeEmbeddedProperties(root: EmbedRoot): void {
	const selector = ["pre.frontmatter", ".metadata-container"].map((s) => `${EMBED} ${s}`).join(", ");
	for (const el of Array.from(root.querySelectorAll(selector))) {
		el.remove();
	}
}
