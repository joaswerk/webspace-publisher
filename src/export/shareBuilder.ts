import {
	buildAssetManifest,
	createAssetLookup,
	AssetLookup,
	assetUrlFor,
} from "../assets/assetManager";
import { bool, parseFrontmatter, YamlParser } from "../config/frontmatter";
import { LinkContext, resolveWikilinksInSource } from "../render/linkResolver";
import { replaceTemplatePlaceholders } from "../render/placeholder";
import { injectHeadingIds, replacePdfMarkers } from "../render/postprocess";
import { sanitizeHtml } from "../security/htmlSanitizer";
import { escapeAttr, escapeHtml } from "../util/html";
import type { BuildIO, PageRenderer } from "./siteBuilder";

export const SHARE_TEMPLATE_HTML = `<!doctype html>
<html lang="{{LANG}}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{{TITLE}}</title>
<meta name="description" content="{{DESCRIPTION}}">
<meta name="robots" content="noindex, nofollow">
<meta name="generator" content="webspace-publisher">
{{STYLESHEET_HREF}}
</head>
<body>
<main class="aip-main aip-share">
<article class="aip-article">
{{CONTENT}}
{{PDF_BLOCK}}
</article>
</main>
{{FOOTER}}
</body>
</html>
`;

export const SHARE_HTACCESS = `Options -Indexes
<IfModule mod_headers.c>
Header set X-Robots-Tag "noindex, nofollow"
</IfModule>
`;

export interface ShareBuildOptions {
	token: string;
	publicBaseUrl: string;
	footerEnabled: boolean;
	impressumUrl: string;
	datenschutzUrl: string;
	expiresAt?: string;
	language?: string;
}

export interface ShareBuildResult {
	outputDir: string;
	written: string[];
	warnings: Array<{ sourcePath: string; message: string }>;
	assets: Array<{ source: string; target: string }>;
}

const WIKILINK_EMBED_RE = /!\[\[([^\][\n]+?)\]\]/g;

/**
 * Builds a self-contained share page: `s/<token>/index.html` with its own
 * assets, `noindex, nofollow`, an `.htaccess` (Options -Indexes, X-Robots-Tag)
 * and the legal footer (default on; disabling requires an explicit setting).
 * Internal links to other notes never resolve in a share (standalone page) and
 * become plain text with a warning.
 */
export async function buildShare(input: {
	notePath: string;
	raw: string;
	io: BuildIO;
	renderer: PageRenderer;
	buildRoot: string;
	allFiles: string[];
	options: ShareBuildOptions;
	parseYaml: YamlParser;
}): Promise<ShareBuildResult> {
	const { notePath, raw, io, renderer, buildRoot, allFiles, options } = input;
	const warnings: Array<{ sourcePath: string; message: string }> = [];
	const warn = (sourcePath: string, message: string) =>
		warnings.push({ sourcePath, message });

	const { data, body } = parseFrontmatter(raw, input.parseYaml);
	if (bool(data.draft, false)) {
		throw new Error(
			`"${notePath}" ist als Entwurf markiert (draft: true) und kann nicht als Share veröffentlicht werden.`,
		);
	}
	const title = typeof data.title === "string" && data.title ? data.title : notePath.split("/").pop()?.replace(/\.md$/i, "") || "Notiz";
	const description = typeof data.description === "string" ? data.description : "";

	const lookup: AssetLookup = createAssetLookup({ listAllFiles: () => allFiles });
	const embedRefs = new Set<string>();
	for (const m of raw.matchAll(WIKILINK_EMBED_RE)) {
		const target = m[1].split("|")[0].trim();
		const matches = lookup.resolve(target).filter((f) => !f.toLowerCase().endsWith(".md"));
		if (matches.length === 0) {
			warn(
				notePath,
				`Referenz "${target}" ist keine exportierbare Datei - Inhalt wird im Share ausgelassen (keine privaten Quellnotizen im Share).`,
			);
			continue;
		}
		embedRefs.add(matches[0]);
	}
	const manifest = await buildAssetManifest(
		embedRefs,
		lookup,
		(path) => io.readBinary(path),
		warn,
	);
	const bySource = new Map<string, { targetName: string }>();
	for (const record of manifest.values()) {
		bySource.set(record.sourcePath, record);
	}

	const outputDir = `${buildRoot}/s/${options.token}`;
	const relPrefix = "../..";

	const pdfIds = new Map<string, string>();
	let pdfCounter = 0;
	const ctx: LinkContext = {
		sourcePath: notePath,
		pdfEmbed: false,
		relPrefix,
		resolveNote: () => [],
		isExported: () => false,
		assetUrl: (target) => {
			const matches = lookup.resolve(target);
			if (matches.length !== 1) {
				return null;
			}
			const record = bySource.get(matches[0]);
			if (!record) {
				return null;
			}
			return assetUrlFor(record.targetName, relPrefix, "assets");
		},
		warn: (message) => warn(notePath, message),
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
	html = injectHeadingIds(html, notePath);
	const pdfLinks = new Map<string, string>();
	for (const [id, target] of pdfIds) {
		const matches = lookup.resolve(target);
		if (matches.length !== 1) {
			continue;
		}
		const record = bySource.get(matches[0]);
		if (record) {
			pdfLinks.set(
				id,
				assetUrlFor(record.targetName, relPrefix, "assets"),
			);
		}
	}
	html = replacePdfMarkers(html, (id) => {
		const url = pdfLinks.get(id);
		if (!url) {
			return null;
		}
		const target = pdfIds.get(id) as string;
		return {
			url,
			title: target.replace(/^.*\//, ""),
		};
	}, false);

	const written: string[] = [];
	await io.ensureDir(outputDir);
	const page = replaceTemplatePlaceholders(SHARE_TEMPLATE_HTML, {
		LANG: { escaped: options.language ?? "de" },
		TITLE: { escaped: title },
		DESCRIPTION: { escaped: description },
		STYLESHEET_HREF: {
			raw: `<link rel="stylesheet" href="${escapeAttr(`${relPrefix}/share.css`)}">`,
		},
		CONTENT: { raw: html },
		PDF_BLOCK: { raw: "" },
		FOOTER: {
			raw: options.footerEnabled
				? `<footer class="aip-footer"><p>` +
					(options.impressumUrl
						? `<a href="${escapeAttr(options.impressumUrl)}" target="_blank" rel="noopener">Impressum</a>`
						: "") +
					(options.impressumUrl && options.datenschutzUrl ? " · " : "") +
					(options.datenschutzUrl
						? `<a href="${escapeAttr(options.datenschutzUrl)}" target="_blank" rel="noopener">Datenschutz</a>`
						: "") +
					(options.expiresAt
						? ` · <span class="aip-share-expiry">Gültig bis: ${escapeHtml(options.expiresAt)}</span>`
						: "") +
					`</p></footer>`
				: "",
		},
	});
	await io.writeText(`${outputDir}/index.html`, page);
	written.push(`${outputDir}/index.html`);
	await io.writeText(`${outputDir}/.htaccess`, SHARE_HTACCESS);
	written.push(`${outputDir}/.htaccess`);
	await io.ensureDir(buildRoot);
	await io.writeText(`${buildRoot}/share.css`, SHARE_STYLE_CSS);
	written.push(`${buildRoot}/share.css`);

	const assets: ShareBuildResult["assets"] = [];
	const assetsDir = `${outputDir}/assets`;
	await io.ensureDir(assetsDir);
	for (const record of manifest.values()) {
		await io.writeBinary(`${assetsDir}/${record.targetName}`, record.content);
		written.push(`${assetsDir}/${record.targetName}`);
		assets.push({ source: record.sourcePath, target: record.targetName });
	}

	return { outputDir, written, warnings, assets };
}

export const SHARE_STYLE_CSS = `/* Webspace Publisher - Lesestil fuer Share-Seiten */
:root { --aip-text:#1f2430; --aip-muted:#5b6272; --aip-accent:#2b5ea7; --aip-border:#d9dde5; --aip-bg:#fdfdfc; --aip-code-bg:#f2f4f7; }
* { box-sizing: border-box; }
body { margin:0; font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; line-height:1.65; color:var(--aip-text); background:var(--aip-bg); }
.aip-main { max-width:46rem; margin:0 auto; padding:2rem 1rem 3rem; }
.aip-article img { max-width:100%; height:auto; }
.aip-article pre { background:var(--aip-code-bg); border:1px solid var(--aip-border); border-radius:6px; padding:.75rem 1rem; overflow-x:auto; }
.aip-article code { background:var(--aip-code-bg); padding:.1em .3em; border-radius:4px; }
.aip-article pre code { background:transparent; padding:0; }
.aip-article table { border-collapse:collapse; width:100%; }
.aip-article th, .aip-article td { border:1px solid var(--aip-border); padding:.4rem .6rem; text-align:left; vertical-align:top; overflow-wrap:anywhere; }
.aip-article blockquote { margin:1rem 0; padding:.25rem 1rem; border-left:4px solid var(--aip-accent); color:var(--aip-muted); }
.aip-footer { border-top:1px solid var(--aip-border); color:var(--aip-muted); font-size:.9rem; }
.aip-footer p { max-width:46rem; margin:0 auto; padding:1rem; }
.aip-share-expiry { color:var(--aip-muted); }
@media (max-width:40rem){ .aip-main{ padding-left:.75rem; padding-right:.75rem; } }
`;
