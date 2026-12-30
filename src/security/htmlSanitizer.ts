import { decodeEntities } from "../util/htmlTree";

const URL_ATTRS = new Set(["href", "src", "action", "xlink:href"]);

/** Removes white space and control characters, which browsers ignore inside a URL scheme. */
function compactUrl(value: string): string {
	let out = "";
	for (const c of decodeEntities(value)) {
		if (c.charCodeAt(0) > 32) {
			out += c;
		}
	}
	return out.toLowerCase();
}

/**
 * Cleans one start tag beginning at `start` (`<` plus a letter), reading attributes the way
 * a browser does: quotes only count directly after "=". Event handlers are dropped, URLs that
 * would run code become "#". Returns the cleaned tag and the index after it.
 */
function cleanTag(html: string, start: number): { tag: string; end: number } {
	const name = /^<[^\s/>]+/.exec(html.slice(start, start + 200)) as RegExpExecArray;
	let i = start + name[0].length;
	let tag = name[0];
	while (i < html.length) {
		const from = i;
		while (i < html.length && /[\s/]/.test(html[i])) {
			i++;
		}
		if (i >= html.length) {
			return { tag: tag + html.slice(from), end: i };
		}
		if (html[i] === ">") {
			return { tag: tag + html.slice(from, i + 1), end: i + 1 };
		}
		const nameStart = i;
		i++;
		while (i < html.length && !/[\s/>=]/.test(html[i])) {
			i++;
		}
		const attr = html.slice(nameStart, i).toLowerCase();
		let value: string | null = null;
		let j = i;
		while (j < html.length && /\s/.test(html[j])) {
			j++;
		}
		if (html[j] === "=") {
			j++;
			while (j < html.length && /\s/.test(html[j])) {
				j++;
			}
			const quote = html[j];
			if (quote === '"' || quote === "'") {
				const close = html.indexOf(quote, j + 1);
				value = html.slice(j + 1, close === -1 ? html.length : close);
				i = close === -1 ? html.length : close + 1;
			} else {
				const valueStart = j;
				while (j < html.length && !/[\s>]/.test(html[j])) {
					j++;
				}
				value = html.slice(valueStart, j);
				i = j;
			}
		}
		if (/^on[a-z]/.test(attr)) {
			continue;
		}
		if (value !== null && URL_ATTRS.has(attr) && /^(javascript:|data:text\/html)/.test(compactUrl(value))) {
			tag += `${html.slice(from, nameStart)}${attr}="#"`;
			continue;
		}
		tag += html.slice(from, i);
	}
	return { tag, end: i };
}

/** Applies `cleanTag` to every start tag; text between tags and comments is never touched. */
function cleanTags(html: string): string {
	let out = "";
	let i = 0;
	while (i < html.length) {
		const lt = html.indexOf("<", i);
		if (lt === -1) {
			break;
		}
		out += html.slice(i, lt);
		const comment = /^<!--(?:-?>|[\s\S]*?(?:-->|--!>))/.exec(html.startsWith("<!--", lt) ? html.slice(lt) : "");
		if (comment) {
			out += comment[0];
			i = lt + comment[0].length;
		} else if (/[a-zA-Z]/.test(html[lt + 1] ?? "")) {
			const { tag, end } = cleanTag(html, lt);
			out += tag;
			i = end;
		} else {
			out += "<";
			i = lt + 1;
		}
	}
	return out + html.slice(i);
}

/**
 * Conservative allowlist-oriented sanitization of rendered content
 * (plan section 5.8): removes script elements, event handler attributes,
 * javascript: URLs and unsafe embeds. Raw HTML in Markdown is treated as
 * untrusted even after Obsidian rendering. Attributes are only looked for
 * inside tags, so ordinary text such as "online = kostenlos" stays complete.
 */
export function sanitizeHtml(html: string): string {
	let out = html;
	out = out.replace(/<script\b[\s\S]*?<\/script\s*>/gi, "");
	out = out.replace(/<script\b[^>]*\/?>/gi, "");
	out = out.replace(/<(iframe|object|embed|base|form)\b[\s\S]*?<\/\1\s*>/gi, "");
	out = out.replace(/<(iframe|object|embed|base|form)\b[^>]*\/?>/gi, "");
	return cleanTags(out);
}

/**
 * Sanitize an SVG document that is published as a file (plan section 5.8:
 * dangerous SVG content is removed). Scripts, foreignObject, event handlers,
 * javascript:/data:text/html URLs and CSS @import are dropped.
 */
export function sanitizeSvg(svg: string): string {
	let out = sanitizeHtml(svg);
	out = out.replace(/<foreignObject\b[\s\S]*?<\/foreignObject\s*>/gi, "");
	out = out.replace(/<foreignObject\b[^>]*\/>/gi, "");
	out = out.replace(/@import\s+[^;]+;?/gi, "");
	return out;
}
