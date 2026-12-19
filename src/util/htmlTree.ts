/**
 * Minimal HTML helpers without a DOM (the tests run in plain Node and the
 * plugin must not depend on DOMParser quirks). They only find elements and
 * their matching end tag by counting nested tags of the same name; they are
 * not a general HTML parser.
 */

const VOID_TAGS = new Set([
	"area",
	"base",
	"br",
	"col",
	"embed",
	"hr",
	"img",
	"input",
	"link",
	"meta",
	"source",
	"track",
	"wbr",
]);

export interface HtmlElement {
	tag: string;
	/** Raw attribute text of the start tag. */
	attrs: string;
	/** Index of `<` of the start tag. */
	start: number;
	/** Index after the end tag. */
	end: number;
	/** Inner HTML (between start and end tag). */
	inner: string;
}

const TAG_RE = /<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*?)(\/?)>/g;

/** Value of an attribute from raw attribute text (case-insensitive name), or null. */
export function getAttr(attrs: string, name: string): string | null {
	const re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i");
	const m = attrs.match(re);
	return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? "") : null;
}

export function decodeEntities(s: string): string {
	return s
		.replace(/&#(\d+);/g, (_m, n: string) => safeFromCodePoint(Number(n)))
		.replace(/&#x([0-9a-f]+);/gi, (_m, n: string) => safeFromCodePoint(parseInt(n, 16)))
		.replace(/&nbsp;/g, "\u00a0")
		.replace(/&quot;/g, '"')
		.replace(/&apos;|&#39;/g, "'")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&amp;/g, "&");
}

function safeFromCodePoint(n: number): string {
	try {
		return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
	} catch {
		return "";
	}
}

/** Remove comments, scripts and styles so their contents are never mistaken for markup. */
export function stripNonMarkup(html: string): string {
	return html
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/<script\b[\s\S]*?<\/script\s*>/gi, "")
		.replace(/<style\b[\s\S]*?<\/style\s*>/gi, "");
}

/** All elements (any nesting) from `from` on whose start tag satisfies `match`. */
export function findElements(
	html: string,
	match: (tag: string, attrs: string) => boolean,
	from = 0,
): HtmlElement[] {
	const result: HtmlElement[] = [];
	let pos = from;
	for (;;) {
		const el = findElement(html, match, pos);
		if (!el) {
			return result;
		}
		result.push(el);
		pos = el.end;
	}
}

/** First element from `from` on whose start tag satisfies `match`; null if none or unterminated. */
export function findElement(
	html: string,
	match: (tag: string, attrs: string) => boolean,
	from = 0,
): HtmlElement | null {
	TAG_RE.lastIndex = from;
	for (let m = TAG_RE.exec(html); m; m = TAG_RE.exec(html)) {
		if (m[1] === "/") {
			continue;
		}
		const tag = m[2].toLowerCase();
		const attrs = m[3];
		if (!match(tag, attrs)) {
			continue;
		}
		const start = m.index;
		const startEnd = m.index + m[0].length;
		if (VOID_TAGS.has(tag) || m[4] === "/") {
			return { tag, attrs, start, end: startEnd, inner: "" };
		}
		const close = findClose(html, tag, startEnd);
		if (!close) {
			return null;
		}
		return { tag, attrs, start, end: close.end, inner: html.slice(startEnd, close.innerEnd) };
	}
	return null;
}

function findClose(
	html: string,
	tag: string,
	from: number,
): { innerEnd: number; end: number } | null {
	let depth = 1;
	TAG_RE.lastIndex = from;
	for (let m = TAG_RE.exec(html); m; m = TAG_RE.exec(html)) {
		if (m[2].toLowerCase() !== tag || m[4] === "/") {
			continue;
		}
		if (m[1] === "/") {
			depth--;
			if (depth === 0) {
				return { innerEnd: m.index, end: m.index + m[0].length };
			}
		} else {
			depth++;
		}
	}
	return null;
}

/** Direct children of `html` that are elements named `tag` (nested ones are skipped inside). */
export function childElements(html: string, tag: string): HtmlElement[] {
	const result: HtmlElement[] = [];
	let pos = 0;
	for (;;) {
		const el = findElement(html, (t) => t === tag, pos);
		if (!el) {
			return result;
		}
		result.push(el);
		pos = el.end;
	}
}
