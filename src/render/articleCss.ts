import { GAP_CSS } from "./blankLines";

/** Image alignment set by `![[pic.png|mitte]]`, `|rechts`, `|links` (class on the `<img>`). */
export const IMAGE_ALIGN_CSS =
	`.aip-img-center{display:block;margin-left:auto;margin-right:auto}` +
	`.aip-img-right{display:block;margin-left:auto;margin-right:0}` +
	`.aip-img-left{display:block;margin-left:0;margin-right:auto}`;

/** CSS for the content features that actually appear in the rendered fragment. */
export function articleFeatureCss(html: string): string {
	const css: string[] = [];
	if (html.includes("aip-gap")) {
		css.push(GAP_CSS);
	}
	if (/aip-img-(?:center|right|left)/.test(html)) {
		css.push(IMAGE_ALIGN_CSS);
	}
	return css.join("");
}
