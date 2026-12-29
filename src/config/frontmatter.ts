import { ValidationError } from "../errors";

export type YamlParser = (raw: string) => Record<string, unknown>;

export interface FrontmatterBlock {
	data: Record<string, unknown>;
	body: string;
}

/**
 * Split a `---` fenced frontmatter block from the markdown body and parse the
 * YAML part with the injected parser (Obsidian's parseYaml in the plugin, a
 * parser stub in tests).
 */
export function parseFrontmatter(
	raw: string,
	parseYaml: YamlParser,
): FrontmatterBlock {
	const text = raw.replace(/\r\n/g, "\n");
	if (!text.startsWith("---\n") && text !== "---\n") {
		return { data: {}, body: text };
	}
	const end = text.indexOf("\n---", 4);
	if (end === -1) {
		return { data: {}, body: text };
	}
	const yamlPart = text.slice(4, end).replace(/^\n/, "");
	const after = text.slice(end + 4).replace(/^-+/, "").replace(/^\n+/, "");
	let data: Record<string, unknown>;
	try {
		data = parseYaml(yamlPart) ?? {};
	} catch (e) {
		throw new ValidationError(
			`Ungültiges Frontmatter (YAML nicht lesbar): ${String(e)}`,
		);
	}
	return { data, body: after };
}

export function str(value: unknown): string | undefined {
	if (typeof value === "string") {
		return value;
	}
	if (typeof value === "number" || typeof value === "boolean") {
		return String(value);
	}
	return undefined;
}

/**
 * `draft` property. Only an empty value or false means "publish"; anything that is neither
 * true nor false (`ja`, `yes`, `1`, a list …) counts as a draft and is returned as `unknown`
 * so it can be reported: better a page too few online than a private one too many.
 */
export function parseDraft(value: unknown): { draft: boolean; unknown?: string } {
	if (value === undefined || value === null || typeof value === "boolean") {
		return { draft: value === true };
	}
	const text = typeof value === "string" ? value.trim() : JSON.stringify(value);
	switch (text.toLowerCase()) {
		case "":
		case "false":
			return { draft: false };
		case "true":
			return { draft: true };
		default:
			return { draft: true, unknown: text };
	}
}

export function bool(value: unknown, fallback: boolean): boolean {
	if (typeof value === "boolean") {
		return value;
	}
	if (value === "true") {
		return true;
	}
	if (value === "false") {
		return false;
	}
	return fallback;
}
