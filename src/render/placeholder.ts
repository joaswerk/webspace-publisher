import { escapeHtml } from "../util/html";

/**
 * Template placeholder replacement (plan section 6). Only the fixed marker set
 * is replaced; every value except {{CONTENT}} is HTML-escaped contextually.
 * No naive global replacement that interprets user input as markup.
 */
export type PlaceholderValue =
	| { raw: string }
	| { escaped: string };

export function replaceTemplatePlaceholders(
	template: string,
	values: Record<string, PlaceholderValue>,
): string {
	return template.replace(/\{\{([A-Z_]+)\}\}/g, (full, key: string) => {
		const v = values[key];
		if (v === undefined) {
			return "";
		}
		if ("raw" in v) {
			return v.raw;
		}
		return escapeHtml(v.escaped);
	});
}
