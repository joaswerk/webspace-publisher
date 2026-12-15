import { ValidationError } from "../errors";

export interface TemplateSet {
	/** Resolved origin of template.html ("project" | "template-dir" | "default"). */
	htmlOrigin: string;
	templateHtml: string;
	/** Resolved origin of style.css. */
	styleOrigin: string;
	styleCss: string;
}

export interface TemplateReader {
	readText(path: string): Promise<string | null>;
}

export interface TemplatePaths {
	/** Optional `template_dir` value from `_site.md`. */
	templateDir: string;
	/** Site project folder path (vault-relative), e.g. "_WebPublish/sites/einfuehrung". */
	sitePath: string;
}

export const DEFAULT_TEMPLATE_DIR = "_WebPublish/_templates/default";

/**
 * Template resolution order, exactly per plan section 6:
 * `template_dir` from `_site.md` (if set and valid) -> `template/` in the site
 * project folder -> plugin default `_templates/default/`. Missing project
 * files fall back level by level, separately for template.html and style.css.
 * Path traversal in `template_dir` is rejected.
 */
export async function resolveTemplate(
	paths: TemplatePaths,
	reader: TemplateReader,
): Promise<TemplateSet> {
	const candidates: Array<{ origin: string; dir: string }> = [];
	if (paths.templateDir) {
		validateTemplateDir(paths.templateDir);
		candidates.push({ origin: "template-dir", dir: paths.templateDir });
	}
	candidates.push({ origin: "project", dir: `${paths.sitePath}/template` });
	candidates.push({ origin: "default", dir: DEFAULT_TEMPLATE_DIR });

	let htmlOrigin = "";
	let templateHtml: string | null = null;
	for (const c of candidates) {
		const content = await reader.readText(`${c.dir}/template.html`);
		if (content !== null && content.trim()) {
			templateHtml = content;
			htmlOrigin = c.origin;
			break;
		}
	}
	if (templateHtml === null) {
		throw new ValidationError(
			`Kein gültiges template.html gefunden (geprüft: ${candidates
				.map((c) => `${c.dir}/template.html`)
				.join(", ")}). Bitte eine Vorlage anlegen.`,
		);
	}

	let styleOrigin = "";
	let styleCss: string | null = null;
	for (const c of candidates) {
		const content = await reader.readText(`${c.dir}/style.css`);
		if (content !== null) {
			styleCss = content;
			styleOrigin = c.origin;
			break;
		}
	}
	if (styleCss === null) {
		throw new ValidationError(
			`Keine style.css gefunden (geprüft: ${candidates
				.map((c) => `${c.dir}/style.css`)
				.join(", ")}). Bitte Stylesheet anlegen.`,
		);
	}

	return { htmlOrigin, templateHtml, styleOrigin, styleCss };
}

function validateTemplateDir(dir: string): void {
	if (dir.includes("..") || dir.startsWith("/") || /^[a-zA-Z]:/.test(dir)) {
		throw new ValidationError(
			`Ungültiges template_dir "${dir}": Pfad-Traversal und absolute Pfade sind nicht erlaubt.`,
		);
	}
}
