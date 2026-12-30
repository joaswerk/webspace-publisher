import { assetUrlFor, buildAssetManifest, createAssetLookup } from "../assets/assetManager";
import { parseArticleFrontmatter } from "../config/siteConfig";
import { YamlParser } from "../config/frontmatter";
import { ValidationError } from "../errors";
import { prepareImageSyntax } from "../render/imageText";
import { BuildWarning, resolveWikilinksInSource } from "../render/linkResolver";
import { replaceTemplatePlaceholders } from "../render/placeholder";
import { collectEmbeds, createPageContext, finalizeRenderedHtml, PageAssets, UNCLEAR_COMMENT_WARNING } from "./pagePipeline";
import { PageRenderer, SourceIO } from "./siteBuilder";

export const SNIPPET_CLASS_PREFIX = "aip-snippet-";

/** Compact stylesheet, scoped to the snippet root so it cannot leak into the page builder's CSS. */
export const SNIPPET_STYLE = `.aip-snippet-root { line-height: 1.6; overflow-wrap: anywhere; }
.aip-snippet-root img { max-width: 100%; height: auto; }
.aip-snippet-root blockquote { margin: 1rem 0; padding: 0.25rem 1rem; border-left: 4px solid currentColor; opacity: 0.85; }
.aip-snippet-root pre { padding: 0.75rem 1rem; overflow-x: auto; border: 1px solid rgba(128,128,128,0.4); border-radius: 6px; }
.aip-snippet-root code { padding: 0.1em 0.3em; border-radius: 4px; background: rgba(128,128,128,0.15); }
.aip-snippet-root pre code { padding: 0; background: transparent; }
.aip-snippet-root table { border-collapse: collapse; width: 100%; }
.aip-snippet-root th, .aip-snippet-root td { border: 1px solid rgba(128,128,128,0.4); padding: 0.4rem 0.6rem; text-align: left; vertical-align: top; }
.aip-snippet-root .aip-snippet-table-wrapper { overflow-x: auto; }
.aip-snippet-root .aip-snippet-callout { border: 1px solid rgba(128,128,128,0.4); border-left: 4px solid currentColor; border-radius: 6px; padding: 0.75rem 1rem; margin: 1rem 0; }
.aip-snippet-root .aip-snippet-callout-title { font-weight: 600; }
.aip-snippet-root .aip-snippet-callout-icon { display: none; }
`;

export interface SnippetInput {
	notePath: string;
	noteRaw: string;
	allFiles: string[];
	/** Absolute public base URL of the asset folder, e.g. "https://example.com/wissen/assets/". Empty = unknown. */
	assetBaseUrl: string;
	includeStyle: boolean;
	/** Optional wrapper template (`_templates/snippet/snippet-wrapper.html`); must contain {{CONTENT}}. */
	wrapperTemplate: string | null;
}

export interface SnippetResult {
	html: string;
	warnings: BuildWarning[];
	/** Assets that must be reachable under `assetBaseUrl`. */
	assets: Array<{ name: string; sourcePath: string; content: Uint8Array }>;
}

/** Prefix every class so Obsidian's class names cannot collide with the page builder's CSS. */
export function prefixClasses(html: string): string {
	return html.replace(/\bclass="([^"]*)"/g, (_full, value: string) => {
		const mapped = value
			.split(/\s+/)
			.filter(Boolean)
			.map((c) => {
				if (c.startsWith(SNIPPET_CLASS_PREFIX)) {
					return c;
				}
				return c.startsWith("aip-")
					? `${SNIPPET_CLASS_PREFIX}${c.slice(4)}`
					: `${SNIPPET_CLASS_PREFIX}${c}`;
			})
			.join(" ");
		return `class="${mapped}"`;
	});
}

/** A snippet is a fragment: no document shell. */
export function assertFragment(html: string): void {
	if (/<!doctype|<html[\s>]|<head[\s>]|<body[\s>]/i.test(html)) {
		throw new ValidationError(
			"Das Snippet enthält ein Dokumentgerüst (<!doctype>, <html>, <head> oder <body>). Snippets müssen reine Fragmente sein - bitte die Wrapper-Vorlage prüfen.",
		);
	}
}

export async function buildSnippet(
	input: SnippetInput,
	source: SourceIO,
	renderer: PageRenderer,
	options: { parseYaml: YamlParser; allowUnstrippableImages?: boolean },
): Promise<SnippetResult> {
	const { notePath } = input;
	const warnings: BuildWarning[] = [];
	const warn = (sourcePath: string, message: string) => warnings.push({ sourcePath, message });
	const fm = parseArticleFrontmatter(input.noteRaw, options.parseYaml);

	if (input.wrapperTemplate !== null) {
		if (!input.wrapperTemplate.includes("{{CONTENT}}")) {
			throw new ValidationError(
				"Die Snippet-Wrapper-Vorlage enthält keinen {{CONTENT}}-Platzhalter.",
			);
		}
		assertFragment(input.wrapperTemplate);
	}

	const lookup = createAssetLookup({ listAllFiles: () => input.allFiles });
	// A snippet is embedded elsewhere: relative links to other notes cannot work.
	const resolveNote = () => [] as [];
	const refs = new Set<string>();
	collectEmbeds(fm.cautiousBody, resolveNote, lookup, refs);
	const manifest = await buildAssetManifest(
		refs,
		lookup,
		(p) => source.readBinary(p),
		warn,
		{ allowUnstrippableImages: options.allowUnstrippableImages },
	);

	const base = input.assetBaseUrl.trim();
	if (manifest.size > 0 && !base) {
		throw new ValidationError(
			`Für das Snippet fehlt eine öffentliche Asset-URL, aber die Notiz verwendet ${manifest.size} Datei(en). ` +
				'Bitte in den Plugin-Einstellungen "Snippet-Asset-Basis-URL" setzen oder die Notiz in eine Site mit public_base_url legen. ' +
				"Relative Pfade würden am Einfügeort nicht funktionieren.",
		);
	}
	if (base && !/^https?:\/\//i.test(base)) {
		throw new ValidationError(
			`Die Snippet-Asset-Basis-URL "${base}" ist keine absolute http(s)-URL.`,
		);
	}
	const normalizedBase = base ? (base.endsWith("/") ? base : `${base}/`) : "";

	const assets: PageAssets = {
		lookup,
		manifest,
		urlFor: (r) => `${normalizedBase}${assetUrlFor(r.targetName, "", "").replace(/^\//, "")}`,
	};
	const warnHere = (m: string) => warn(notePath, m);
	if (fm.unclearComment) {
		warnHere(UNCLEAR_COMMENT_WARNING);
	}
	const { ctx, pdfTargets } = createPageContext({
		sourcePath: notePath,
		pdfEmbed: fm.pdfEmbed ?? false,
		relPrefix: "",
		resolveNote,
		assets,
		warn: warnHere,
	});
	const rendered = await renderer.render(
		resolveWikilinksInSource(prepareImageSyntax(fm.body), ctx),
		notePath,
		warnHere,
	);
	const content = prefixClasses(
		finalizeRenderedHtml(rendered, {
			sourcePath: notePath,
			warn: warnHere,
			ctx,
			pdfTargets,
			assets,
		}),
	);

	const style = input.includeStyle ? `<style>\n${SNIPPET_STYLE}</style>\n` : "";
	const rootOpen = `<div class="${SNIPPET_CLASS_PREFIX}root">`;
	const title = fm.title || (notePath.split("/").pop() as string).replace(/\.md$/i, "");
	const html =
		input.wrapperTemplate !== null
			? replaceTemplatePlaceholders(input.wrapperTemplate, {
					CONTENT: { raw: `${rootOpen}${content}</div>` },
					STYLE: { raw: style },
					TITLE: { escaped: title },
				})
			: `${style}${rootOpen}\n${content}\n</div>\n`;
	assertFragment(html);

	const seen = new Set<string>();
	const files: SnippetResult["assets"] = [];
	for (const r of manifest.values()) {
		if (!seen.has(r.targetName)) {
			seen.add(r.targetName);
			files.push({ name: r.targetName, sourcePath: r.sourcePath, content: r.content });
		}
	}
	return { html, warnings, assets: files };
}
