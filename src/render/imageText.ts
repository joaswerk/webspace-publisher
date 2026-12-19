import { findElement, getAttr } from "../util/htmlTree";
import { mapOutsideCode } from "./linkResolver";

/**
 * "Bild neben Text": the Obsidian callout `> [!bild-text]` (optionally
 * `> [!bild-text|rechts]`) becomes a two-column block: the first image on one
 * side, everything else as text on the other. On narrow screens the columns
 * stack (CSS in the page head).
 */
export function transformImageTextCallouts(html: string): string {
	let out = html;
	let from = 0;
	for (;;) {
		const el = findElement(
			out,
			(t, a) => t === "div" && getAttr(a, "data-callout")?.toLowerCase() === "bild-text",
			from,
		);
		if (!el) {
			return out;
		}
		const content = findElement(el.inner, (t, a) => t === "div" && /\bcallout-content\b/.test(getAttr(a, "class") ?? ""));
		const body = content ? content.inner : el.inner;
		const imgMatch = body.match(/<img\b[^>]*>/i);
		const meta = (getAttr(el.attrs, "data-callout-metadata") ?? "").toLowerCase();
		const right = meta.includes("rechts");
		let replacement: string;
		if (!imgMatch) {
			// no image: keep the text, drop the callout frame
			replacement = `<div class="aip-imgtext aip-imgtext--noimg"><div class="aip-imgtext-text">${body}</div></div>`;
		} else {
			// image (and the link around it, if any) leaves the text column
			const linkedImg = body.match(/<a\b[^>]*>\s*<img\b[^>]*>\s*<\/a>/i);
			const imgHtml = linkedImg ? linkedImg[0] : imgMatch[0];
			const text = body
				.replace(imgHtml, "")
				.replace(/<p\b[^>]*>\s*(?:<span\b[^>]*>\s*<\/span>\s*)?<\/p>/gi, "")
				.trim();
			replacement =
				`<div class="aip-imgtext${right ? " aip-imgtext--right" : ""}">` +
				`<div class="aip-imgtext-img">${imgHtml}</div>` +
				`<div class="aip-imgtext-text">${text}</div></div>`;
		}
		out = out.slice(0, el.start) + replacement + out.slice(el.end);
		from = el.start + replacement.length;
	}
}

export const IMAGE_TEXT_CSS = `.aip-imgtext{display:flex;gap:1.5rem;align-items:flex-start;margin:1.25rem 0}
.aip-imgtext--right{flex-direction:row-reverse}
.aip-imgtext-img{flex:0 0 40%;max-width:40%}
.aip-imgtext-img img{max-width:100%;height:auto;display:block}
.aip-imgtext-text{flex:1 1 0;min-width:0}
.aip-imgtext-text>:first-child{margin-top:0}
@media (max-width:40rem){.aip-imgtext,.aip-imgtext--right{flex-direction:column}.aip-imgtext-img{flex-basis:auto;max-width:100%}}`;

/**
 * `![alt](bild.png)[Text](https://ziel)` directly behind each other (no space
 * or line break) becomes ONE linked image; the link text becomes its title.
 * Works for `![[bild.png]]` embeds as well. Code is left alone.
 */
export function linkImagePairs(source: string): string {
	const IMG = String.raw`(!\[[^\]\n]*\]\((?:<[^>\n]*>|[^)\s\n]+)(?:\s+"[^"\n]*")?\)|!\[\[[^\]\n]+\]\])`;
	const LINK = String.raw`\[([^\]\n]*)\]\((<[^>\n]*>|[^)\s\n]+)(?:\s+"[^"\n]*")?\)`;
	const re = new RegExp(IMG + LINK, "g");
	return mapOutsideCode(source, (text) =>
		text.replace(re, (_m, img: string, label: string, url: string) => {
			const title = label.trim().replace(/"/g, "'");
			return `[${img}](${url}${title ? ` "${title}"` : ""})`;
		}),
	);
}

/**
 * An image alone on a line becomes a raw `<img>` tag during export; CommonMark
 * then treats the following text lines as part of that HTML block and does not
 * format them. Inside `> [!bild-text]` callouts a blank callout line is
 * therefore inserted after an image-only line.
 */
export function separateCalloutImages(source: string): string {
	const lines = source.split("\n");
	const out: string[] = [];
	let inCallout = false;
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		out.push(line);
		if (/^>\s*\[!bild-text/i.test(line)) {
			inCallout = true;
			continue;
		}
		if (!line.startsWith(">")) {
			inCallout = false;
			continue;
		}
		if (!inCallout) {
			continue;
		}
		const content = line.replace(/^>\s?/, "");
		const t = content
			.replace(/!\[\[[^\]]*\]\]/g, "§")
			.replace(/!\[[^\]]*\]\((?:<[^>]*>|[^)]*)\)/g, "§");
		const next = lines[i + 1];
		if (
			/^\s*(\[§\]\([^)]*\)|§)\s*$/.test(t) &&
			next !== undefined &&
			next.startsWith(">") &&
			next.replace(/^>\s?/, "").trim() !== ""
		) {
			out.push(">");
		}
	}
	return out.join("\n");
}

/** All image syntax preparation of a note body (applied before wikilink resolution). */
export function prepareImageSyntax(source: string): string {
	return separateCalloutImages(linkImagePairs(source));
}
