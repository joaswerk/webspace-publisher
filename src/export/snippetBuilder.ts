import {
	buildAssetManifest,
	createAssetLookup,
	AssetLookup,
	AssetRecord,
	assetUrlFor,
} from "../assets/assetManager";
import { parseFrontmatter, YamlParser } from "../config/frontmatter";
import { LinkContext, resolveWikilinksInSource } from "../render/linkResolver";
import { replacePdfMarkers } from "../render/postprocess";
import { sanitizeHtml } from "../security/htmlSanitizer";

const WIKILINK_EMBED_RE = /!\[\[([^\][\n]+?)\]\]/g;

/**
 * Self-contained snippet CSS, uniquely prefixed with `.aip-snippet-*` so it
 * cannot collide with website-builder CSS (plan section 8).
 */
export const SNIPPET_CSS = `.aip-snippet{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;line-height:1.65;color:#1f2430;}
.aip-snippet img{max-width:100%;height:auto;}
.aip-snippet pre{background:#f2f4f7;border:1px solid #d9dde5;border-radius:6px;padding:.75rem 1rem;overflow-x:auto;}
.aip-snippet code{background:#f2f4f7;padding:.1em .3em;border-radius:4px;}
.aip-snippet pre code{background:transparent;padding:0;}
.aip-snippet table{border-collapse:collapse;width:100%;}
.aip-snippet th,.aip-snippet td{border:1px solid #d9dde5;padding:.4rem .6rem;text-align:left;vertical-align:top;overflow-wrap:anywhere;}
.aip-snippet blockquote{margin:1rem 0;padding:.25rem 1rem;border-left:4px solid #2b5ea7;color:#5b6272;}
`;

export interface SnippetBuildInput {
	raw: string;
	notePath: string;
	renderer: {
		render(markdown: string, sourcePath: string): Promise<string>;
	};
	allFiles: string[];
	parseYaml: YamlParser;
	readBinary(path: string): Promise<Uint8Array | null>;
	/** Absolute public base URL for snippet assets (e.g. a site's public_base_url). Empty = not configured. */
	assetBaseUrl: string;
	includeStyles: boolean;
}

export interface SnippetBuildResult {
	html: string;
	usedAssets: AssetRecord[];
	/** True when assets are used but no public base URL is configured (shown before copying). */
	assetBaseUrlMissing: boolean;
	warnings: string[];
}

/**
 * Renders the current note as an HTML fragment for the website builder's HTML
 * element (plan section 8): no document shell (no doctype/html/head/body),
 * prefixed wrapper classes, assets referenced via absolute public URLs
 * (`assetBaseUrl` + asset path). PDFs become mobile-friendly download links.
 */
export async function buildSnippet(input: SnippetBuildInput): Promise<SnippetBuildResult> {
	const { raw, notePath, renderer, allFiles, parseYaml } = input;
	const warnings: string[] = [];

	const { body } = parseFrontmatter(raw, parseYaml);
	const lookup: AssetLookup = createAssetLookup({ listAllFiles: () => allFiles });

	const embedRefs = new Set<string>();
	for (const m of raw.matchAll(WIKILINK_EMBED_RE)) {
		const target = m[1].split("|")[0].trim();
		const matches = lookup.resolve(target).filter((f) => !f.toLowerCase().endsWith(".md"));
		if (matches.length === 0) {
			warnings.push(
				`Referenz "${target}" ist keine exportierbare Datei - wird im Snippet ausgelassen.`,
			);
			continue;
		}
		embedRefs.add(matches[0]);
	}
	const manifest = await buildAssetManifest(
		embedRefs,
		lookup,
		(path) => input.readBinary(path),
		(_s, message) => warnings.push(message),
	);
	const bySource = new Map<string, AssetRecord>();
	for (const record of manifest.values()) {
		bySource.set(record.sourcePath, record);
	}

	const base = input.assetBaseUrl.trim().replace(/\/+$/, "");
	const assetBaseUrlMissing = embedRefs.size > 0 && !base;
	const assetUrl = (targetName: string): string => {
		const rel = assetUrlFor(targetName, "", "assets");
		return base ? `${base}/${rel}` : rel;
	};

	const pdfIds = new Map<string, string>();
	let pdfCounter = 0;
	const ctx: LinkContext = {
		sourcePath: notePath,
		pdfEmbed: false,
		relPrefix: "",
		resolveNote: () => [],
		isExported: () => false,
		assetUrl: (target) => {
			const matches = lookup.resolve(target).filter((f) => !f.toLowerCase().endsWith(".md"));
			if (matches.length !== 1) {
				return null;
			}
			const record = bySource.get(matches[0]);
			if (!record) {
				return null;
			}
			return assetUrl(record.targetName);
		},
		warn: (message) => warnings.push(message),
		registerPdf: (target) => {
			const id = `pdf${pdfCounter}`;
			pdfCounter += 1;
			pdfIds.set(id, target);
			return id;
		},
	};

	const preprocessed = resolveWikilinksInSource(body, ctx);
	const rendered = await renderer.render(preprocessed, notePath);
	let html = sanitizeHtml(rendered);
	const pdfUrls = new Map<string, string>();
	for (const [id, target] of pdfIds) {
		const matches = lookup.resolve(target).filter((f) => !f.toLowerCase().endsWith(".md"));
		if (matches.length !== 1) {
			continue;
		}
		const record = bySource.get(matches[0]);
		if (record) {
			pdfUrls.set(id, assetUrl(record.targetName));
		}
	}
	html = replacePdfMarkers(html, (id) => {
		const url = pdfUrls.get(id);
		if (!url) {
			return null;
		}
		const target = pdfIds.get(id) as string;
		return { url, title: target.replace(/^.*\//, "") };
	}, false);

	const styleBlock = input.includeStyles
		? `<style>\n${SNIPPET_CSS}</style>\n`
		: "";
	const fragment = `${styleBlock}<div class="aip-snippet">\n${html}\n</div>`;

	return {
		html: fragment,
		usedAssets: [...manifest.values()],
		assetBaseUrlMissing,
		warnings,
	};
}
